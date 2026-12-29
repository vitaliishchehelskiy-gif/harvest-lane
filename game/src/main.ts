import './ui/style.css';
import { ADS_MODE, BALANCE, DEBUG_ECONOMY, ItemId, LAYOUT, MachineType, Vec2 } from './config';
import { createPlatform, PlatformService } from './platform/PlatformService';
import { World, GameEvent } from './game/world';
import { SaveState, bestScore, dayIndex, deserialize, newState, prestigeState, serialize, ResolvedQuality } from './game/state';
import * as eco from './game/economy';
import { Renderer } from './render/renderer';
import { Overlay } from './render/overlay';
import { Input } from './core/input';
import { timers } from './core/timers';
import { AudioService, Sfx } from './services/audio';
import { SampleAudio } from './services/samples';
import { loadIcons, own } from './ui/icons';
import { ICON } from './render/overlay';
import { createAds, RewardedAds } from './services/ads';
import { analytics } from './services/analytics';
import { PerfSampler } from './services/perf';
import { fmt, resolveLanguage, setLanguage, t } from './services/i18n';
import { BonusId, UI } from './ui/ui';

const VERSION = '0.2.0';
const STEP = 1 / 60;
/** Workshop sounds by kind: frying, bubbling pots, chopping, grinding. */
const CRAFT_SFX: Partial<Record<MachineType, Sfx>> = {
  fryer: 'sizzle', grill: 'sizzle', smokehouse: 'sizzle', oven: 'sizzle', bakery: 'sizzle',
  jamkitchen: 'bubble', cheese: 'bubble', creamery: 'bubble', pickler: 'bubble', gingerhouse: 'bubble',
  saladbar: 'chop', blender: 'chop', mill: 'whir', press: 'whir',
};
/** What the player has done when `tutorial` leaves 0, 1, 2 and 3. */
const TUTORIAL_STEPS = ['build_shelf', 'pick_tomato', 'stock_shelf', 'take_money'];
const QUALITY_STEPS: ResolvedQuality[] = ['high', 'medium', 'low'];

class Game {
  world!: World;
  renderer!: Renderer;
  overlay!: Overlay;
  input!: Input;
  ui!: UI;
  ads!: RewardedAds;
  readonly audio = __PORTAL__ ? new SampleAudio() : new AudioService();
  private pauseReasons = new Set<string>();
  private acc = 0;
  private payTick = 0;
  private payNote = 0;
  private last = 0;
  private lastRender = 0;
  private saveT = 0;
  private prevBlob: string | null = null;
  private fpsFrames = 0;
  private fpsTime = 0;
  private fpsAvg = 60;
  private idleT = 0;
  private stuckPulsed = false;
  private started = false;
  /** A replacement save (reset, new farm) is being written: ordinary saves must not overwrite it. */
  private leaving = false;
  private cancelSoon: (() => void) | null = null;
  private resizePending = false;
  private frozenAnims: Animation[] = [];
  private onUnfreeze: (() => void) | null = null;
  private rafId = 0;
  private perf = new PerfSampler();
  private tutorialSeen = 0;
  private waitsForMove = false;

  constructor(private platform: PlatformService) {}

  get s(): SaveState { return this.world.s; }
  get paused() { return this.pauseReasons.size > 0; }
  /** Platform pause (YouTube onPause): all execution stops, rendering included. Modals only pause the simulation. */
  private get frozen() { return this.pauseReasons.has('platform'); }

  async boot() {
    if (this.platform.init) await this.platform.init(VERSION);
    this.stage('sdk');
    // Subscribed before anything else: the host may pause or mute while the game is still loading.
    this.bindPlatform();
    const blob = await this.loadSave();
    try { this.prevBlob = blob ? (JSON.parse(blob)?.cur ?? null) : null; } catch { this.prevBlob = null; }
    this.stage('save');
    const loaded = deserialize(blob);
    const state = loaded ?? newState();
    const lang = resolveLanguage(await this.platform.getLanguage(), state.settings.lang);
    setLanguage(lang);
    if (this.frozen) await new Promise<void>((resolve) => { this.onUnfreeze = resolve; });

    if (this.audio instanceof SampleAudio) {
      this.platform.loadProgress?.(0.4);
      await loadIcons();
      this.stage('pictures');
      this.platform.loadProgress?.(0.8);
      void this.audio.load();
      this.audio.layers = this.musicLayers(state.zoneIndex);
    }

    const now = Date.now();
    const offline = loaded ? eco.offlineEarnings(state, now) : { seconds: 0, amount: 0 };
    this.world = new World(state);
    if (offline.seconds >= BALANCE.offline.minSeconds) this.world.applyOfflineProduction(offline.seconds);

    const canvas = document.getElementById('scene') as HTMLCanvasElement;
    try { this.renderer = new Renderer(canvas, this.world); } catch (e) {
      this.platform.logError(`no 3D graphics: ${e}`);
      this.stage('no_webgl');
      this.platform.loadProgress?.(1);
      this.showNoGraphics();
      return;
    }
    this.renderer.onCashArrive = () => this.ui?.popMoney();
    this.overlay = new Overlay(document.getElementById('overlay')!, this.world, this.renderer);
    const device = this.platform.deviceType;
    this.input = new Input(canvas, (x, y) => this.renderer.screenToGround(x, y), device && (device === 'mobile' || device === 'tablet' ? 'touch' : 'keyboard'));
    this.ads = createAds(this.platform, ADS_MODE, BALANCE.bonuses.mockAdSeconds, (sec) => this.ui.showMockAd(sec));
    this.ui = new UI({
      world: this.world,
      ads: this.ads,
      isTouch: () => this.input.device === 'touch',
      inputMoved: () => this.input.moved,
      setPaused: (r, on) => this.setPaused(r, on),
      applySettings: () => { this.applySettings(); this.saveSoon(); },
      setLanguage: (c) => setLanguage(c),
      resetProgress: () => this.resetProgress(),
      prestige: () => this.prestige(),
      activateBonus: (id) => this.activateBonus(id),
      bonusReadyIn: (id) => this.bonusReadyIn(id),
      sfx: (n) => this.audio.play(n),
      platformMuted: () => this.audio.platformMuted,
      naturalPause: (placement) => { if (this.s.zoneIndex >= 4) this.platform.showInterstitialAd?.(placement); },
      debugStats: () => this.debugStats(),
      version: VERSION,
    });

    this.bindSystem();
    this.onResize();
    this.applySettings();
    this.renderer.snapCamera();

    // First interactive frame as early as possible, then report readiness.
    this.renderer.render(1, 0, 0, null);
    this.platform.loadProgress?.(1);
    this.platform.firstFrameReady();
    this.platform.gameReady();
    analytics.log('session_start', { returning: !!loaded, platform: this.platform.name });

    if (offline.amount > 0) {
      analytics.log('offline_offer', { amount: offline.amount, seconds: Math.round(offline.seconds) });
      this.ui.showOffline(offline.seconds, offline.amount, this.ads.isAvailable('offline2x'), (double) => this.claimOffline(offline.amount, double));
    }
    this.stage('ready');
    this.tutorialSeen = state.tutorial;
    this.waitsForMove = state.tutorial === 0;
    document.addEventListener('visibilitychange', () => this.perf.skip());
    this.started = true;
    this.reportGameplay();
    this.rafId = requestAnimationFrame(this.frame);
  }

  /** How far loading got and when, to see where players give up. */
  private stage(id: string) { this.platform.track?.('loading_stage', { stage_id: id, ms: Math.round(performance.now()) }); }

  /** One step of the farm's progress, in the order they are walked: the first move, the first plot, the tutorial, then every zone. */
  private progress(id: string, index: number) {
    this.platform.track?.('progression_completed', { step_id: id, step_index: index, play_sec: Math.round(this.s.playTime) });
  }

  private trackProgress(ts: number) {
    if (!this.platform.track) return;
    if (this.waitsForMove && this.input.moved) { this.waitsForMove = false; this.progress('first_move', 1); }
    for (; this.tutorialSeen < Math.min(this.s.tutorial, TUTORIAL_STEPS.length); this.tutorialSeen++) {
      this.progress(TUTORIAL_STEPS[this.tutorialSeen], 3 + this.tutorialSeen);
    }
    if (this.paused) { this.perf.skip(); return; }
    const sample = this.perf.frame(ts, this.s.settings.fps);
    if (sample) this.platform.track('performance_sample', { ...sample, game_version: VERSION });
  }

  /** Without WebGL there is nothing to draw with: say so instead of leaving an empty green page. */
  private showNoGraphics() {
    const box = document.createElement('div'), text = document.createElement('div');
    box.className = 'modal';
    text.className = 'panel no-graphics';
    text.textContent = t('ui.noWebgl');
    box.append(text);
    document.getElementById('ui')!.append(box);
  }

  /** A failed load must not look like "no save": retry before starting a fresh farm. */
  private async loadSave(): Promise<string> {
    for (let i = 0; ; i++) {
      try { return await this.platform.loadData(); } catch (e) {
        if (i >= 2) { this.platform.logError(`load failed: ${e}`); return ''; }
        await new Promise((r) => setTimeout(r, 400 * (i + 1)));
      }
    }
  }

  // ---------- platform, pause, input ----------
  private bindPlatform() {
    // While frozen no input gets through. Capture phase, and registered before every other listener.
    const block = (e: Event) => { if (this.frozen) e.stopImmediatePropagation(); };
    for (const type of ['keydown', 'pointerdown', 'click', 'input']) window.addEventListener(type, block, true);
    this.platform.onPause(() => this.setPaused('platform', true));
    this.platform.onResume(() => this.setPaused('platform', false));
    this.audio.setPlatformEnabled(this.platform.isAudioEnabled());
    this.platform.onAudioEnabledChange((on) => this.audio.setPlatformEnabled(on));
  }

  private bindSystem() {
    window.addEventListener('resize', () => this.onResize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.onResize(), 200));
    // Audio may start only after the first touch or key press.
    window.addEventListener('user-gesture', () => { this.audio.unlock(); this.audio.applySettings(this.s.settings); });

    this.input.on('KeyU', () => this.ui.toggleUpgrades());
    // Playgama reserves Esc (it leaves full screen), so its build has a sound key instead.
    if (__PORTAL__) this.input.on('KeyM', () => this.ui.toggleMute());
    else this.input.on('Escape', () => this.ui.toggleSettings());
    this.input.onDeviceChange(() => this.ui.renderHint());
  }

  setPaused(reason: string, on: boolean) {
    const wasPaused = this.paused, wasFrozen = this.frozen;
    if (on) this.pauseReasons.add(reason); else this.pauseReasons.delete(reason);
    // Menus stop only the simulation; music plays on. Every other reason silences the game,
    // even when a menu was already open.
    this.audio.setPaused([...this.pauseReasons].some((r) => r !== 'modal'));
    if (this.started) {
      if (this.paused && !wasPaused) {
        this.input.reset();
        this.world.input = { x: 0, z: 0 };
      }
      if ((this.paused && !wasPaused) || (this.frozen && !wasFrozen)) this.save();
      if (!this.paused && wasPaused) this.acc = 0;
    }
    if (this.frozen !== wasFrozen) this.setFrozen(this.frozen);
    this.reportGameplay();
  }

  /** Menus are a break in the gameplay; a hidden tab is not, the host notices that itself. */
  private reportGameplay() {
    if (this.started) this.platform.gameplay?.(![...this.pauseReasons].some((r) => r !== 'platform'));
  }

  /** Stops or restarts everything that runs outside the simulation: rendering, timers, animations, UI. */
  private setFrozen(on: boolean) {
    document.getElementById('app')!.inert = on;
    if (on) {
      cancelAnimationFrame(this.rafId);
      timers.pause();
      this.frozenAnims = document.getAnimations().filter((a) => a.playState === 'running');
      this.frozenAnims.forEach((a) => a.pause());
      return;
    }
    timers.resume();
    this.frozenAnims.forEach((a) => a.play());
    this.frozenAnims = [];
    this.audio.setPlatformEnabled(this.platform.isAudioEnabled());
    this.onUnfreeze?.();
    this.onUnfreeze = null;
    if (!this.started) return;
    if (this.resizePending) this.onResize();
    this.last = performance.now(); // no time jump after resume
    this.rafId = requestAnimationFrame(this.frame);
  }

  private onResize() {
    // Resizing clears the canvas and nothing may be drawn while frozen: catch up on resume.
    this.resizePending = this.frozen;
    if (this.frozen) return;
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.resize(w, h);
    document.documentElement.classList.toggle('portrait', h > w);
  }

  private resolvedQuality(): ResolvedQuality {
    const q = this.s.settings.quality;
    return q === 'auto' ? this.s.settings.autoQuality : q;
  }

  applySettings() {
    const st = this.s.settings;
    const q = this.resolvedQuality();
    this.renderer.applySettings(st, q);
    this.world.maxCustomers = q === 'low' ? BALANCE.customers.maxOnScreenLow : BALANCE.customers.maxOnScreen;
    this.audio.applySettings(st);
    this.input.joystickMode = st.joystick;
    this.input.leftHanded = st.leftHanded;
    this.input.updateFixedStick();
    const root = document.documentElement.classList;
    root.toggle('large-text', st.largeText);
    root.toggle('reduce-motion', st.reduceMotion);
    root.toggle('left-handed', st.leftHanded);
  }

  // ---------- main loop ----------
  private frame = (ts: number) => {
    this.rafId = requestAnimationFrame(this.frame);
    const minGap = this.s.settings.fps === 30 ? 1000 / 30 - 2 : 0;
    if (ts - this.lastRender < minGap) return;
    const dt = Math.min(0.25, Math.max(0, (ts - (this.last || ts)) / 1000));
    this.last = ts;
    this.lastRender = ts;

    if (!this.paused) {
      this.acc += dt;
      while (this.acc >= STEP) {
        this.tick();
        this.acc -= STEP;
      }
      this.saveT += dt;
      if (this.saveT >= BALANCE.save.autosaveSeconds) { this.saveT = 0; this.save(); }
      this.checkPacing(dt);
    }
    this.flushEvents();
    const alpha = this.paused ? 1 : this.acc / STEP;
    const guide = this.guideTarget();
    this.renderer.render(alpha, this.paused ? 0 : dt, ts / 1000, guide);
    if (this.world.paying && !this.paused) {
      this.payTick += dt;
      if (this.payTick > 0.07) { this.payTick = 0; this.audio.play('tick', this.payNote++); }
    } else { this.payTick = 0; this.payNote = 0; }
    this.overlay.update(dt, ts / 1000, this.s.tutorial < 4 ? guide : null);
    this.ui.update(dt, ts);
    this.measureFps(dt);
    this.trackProgress(ts);
  };

  private tick() {
    const v = this.input.read();
    // The tilted camera foreshortens screen-vertical motion (~0.64x); boost it so walking
    // up/down the screen looks as fast as walking sideways.
    const vy = v.y * 1.45;
    let x = (v.x + vy) / Math.SQRT2;
    let z = (-v.x + vy) / Math.SQRT2;
    const mt = this.input.mouseTarget;
    if (mt && !x && !z) {
      const p = this.world.player;
      const dx = mt.x - p.x, dz = mt.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.15) { x = dx / d * Math.min(1, d); z = dz / d * Math.min(1, d); this.input.moved = true; }
    }
    this.world.input = { x, z };
    this.world.step(STEP);
  }

  private flushEvents() {
    const w = this.world;
    const events = w.events;
    if (!events.length) return;
    w.events = [];
    for (const e of events) {
      this.renderer.handle(e);
      this.onEvent(e);
    }
  }

  private musicLayers(zone: number) { return zone >= 5 ? 3 : zone >= 2 ? 2 : 1; }

  private vibrate(ms: number) {
    if (this.s.settings.vibration && this.input.device === 'touch' && navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(ms);
  }

  private onEvent(e: GameEvent) {
    const w = this.world;
    switch (e.type) {
      case 'collect':
        if (e.actor === w.player) { this.audio.play('pop', e.stack - 1); this.vibrate(8); analytics.once('funnel_first_collect', { t: Math.round(this.s.playTime) }); }
        break;
      case 'sale':
        this.audio.play('coin');
        this.overlay.floatText(`+${fmt(e.amount)}`, LAYOUT.entities.register.x, 1.6, LAYOUT.entities.register.z);
        if (e.tip > 0) this.overlay.floatText(`${t('ui.tip')} +${fmt(e.tip)}`, e.x, 2.3, e.z, 'float-tip');
        if (e.combo >= 3) this.overlay.floatText(`🔥 ${t('ui.combo', { n: e.combo })}`, e.x, 2.9, e.z, 'float-combo');
        analytics.once('funnel_first_sale', { t: Math.round(this.s.playTime) });
        break;
      case 'cash':
        this.audio.play('coin');
        if (e.fromPet) this.audio.play('bark');
        this.vibrate(12);
        this.overlay.floatText(`+${fmt(e.amount)}`, e.x, 2.0, e.z, 'float-money big');
        break;
      case 'zone':
        this.audio.play('buy');
        this.vibrate(35);
        analytics.log('zone_buy', { id: e.id, t: Math.round(this.s.playTime) });
        // The first plot comes right after the first move; the first shelf is a tutorial step.
        if (e.id !== 'shelf_tomato') this.progress(e.id, e.id === 'plot_tomato' ? 2 : 4 + this.s.zoneIndex);
        analytics.once('funnel_first_purchase', { t: Math.round(this.s.playTime) });
        this.audio.layers = this.musicLayers(this.s.zoneIndex);
        this.announceZone(e.id);
        if (!this.world.currentZone) { this.audio.play('fanfare'); this.ui.toast(`${t('ui.farmDone')} ${t('ui.farmDoneGo')}`); }
        this.save();
        break;
      case 'hire':
        this.audio.play('hire');
        analytics.log('helper_hire', { role: e.role });
        analytics.once('funnel_first_helper', { t: Math.round(this.s.playTime) });
        this.save();
        break;
      case 'upgrade':
        analytics.log('upgrade_buy', { key: e.key, level: this.s.upgrades[e.key] });
        this.saveSoon();
        break;
      case 'customerLeft':
        if (!e.happy) this.audio.play('sad');
        break;
      case 'comboLost':
        if (e.combo >= 3) this.overlay.floatText(t('ui.comboLost'), e.x, 2.6, e.z, 'float-lost');
        break;
      case 'questReady':
        this.audio.play('buy');
        this.vibrate(20);
        break;
      case 'questClaim': {
        analytics.log('quest_claim', { n: this.s.questsDone });
        const el = document.querySelector('.quest');
        const r = el?.getBoundingClientRect();
        if (r) this.ui.flyCoins(r.left + r.width / 2, r.top + r.height / 2, 7);
        this.save();
        break;
      }
      case 'feed': {
        const tr = w.trough(w.producers.get(e.producer)!);
        if (Math.hypot(tr.x - w.player.x, tr.z - w.player.z) < 5) this.audio.play('feed');
        break;
      }
      case 'drop':
        // Only the player's own actions click, so helpers do not flood the mix.
        if (e.actor === w.player) {
          this.audio.play(e.target === 'machine' ? 'machine' : e.target === 'board' ? 'order' : 'place', e.n);
          this.vibrate(6);
        }
        break;
      case 'trash':
        this.audio.play('trash');
        this.vibrate(10);
        break;
      case 'hungry': {
        const p = w.producers.get(e.producer)!;
        this.audio.play('hungry');
        this.overlay.floatText(t('ui.hungry'), p.rect.x, 2.2, p.rect.z, 'float-lost');
        break;
      }
      case 'truckArrive':
        this.audio.play(e.courier ? 'card' : 'horn');
        this.overlay.floatText(t(e.courier ? 'ui.courierArrive' : 'ui.truckArrive'), LAYOUT.truck.x, 2.8, LAYOUT.truck.z, 'float-combo');
        break;
      case 'truckDone':
        this.audio.play('fanfare');
        this.vibrate(30);
        this.overlay.floatText(`${t('ui.truckDone')} +${fmt(e.amount)}${e.crystals ? `  💎+${e.crystals}` : ''}`, e.x, 2.8, e.z, 'float-money big');
        this.save();
        break;
      case 'truckLeft':
        this.audio.play('sad');
        this.overlay.floatText(t('ui.truckLeft'), e.x, 2.6, e.z, 'float-lost');
        break;
      case 'golden':
        this.audio.play('golden');
        this.vibrate(30);
        this.overlay.floatText(`⭐ ${t('ui.golden')} +${fmt(e.amount)}`, e.x, 2.4, e.z, 'float-golden');
        this.save();
        break;
      case 'goldenGrown': {
        const p = w.producers.get(e.producer)!;
        this.overlay.floatText(`⭐ ${t('ui.goldenGrown')}`, p.rect.x, 2.0, p.rect.z, 'float-golden');
        break;
      }
      case 'weather':
        if (e.weather === 'rain') this.audio.play('rain');
        this.overlay.floatText(t(`weather.${e.weather}Hint`), w.player.x, 2.6, w.player.z, 'float-combo');
        break;
      case 'season':
        this.audio.play('fanfare');
        this.ui.toast(`${t(`season.${e.season}Icon`)} ${t('ui.seasonNow', { s: t(`season.${e.season}`) })}`);
        break;
      case 'pestArrive':
        this.audio.play('caw');
        this.overlay.floatText(t(e.kind === 'crow' ? 'ui.crowCame' : 'ui.rabbitCame'), e.x, 2.2, e.z, 'float-lost');
        break;
      case 'pestScared':
        this.audio.play('scare');
        this.overlay.floatText(t('ui.scared'), e.x, 1.8, e.z, 'float-tip');
        break;
      case 'pestAte':
        this.audio.play('sad');
        this.overlay.floatText(t('ui.pestAte', { n: e.lost }), e.x, 2.2, e.z, 'float-lost');
        break;
      case 'petGrab':
        this.audio.play('bark');
        break;
      case 'orderNew':
        break;
      case 'orderExpired':
        this.overlay.floatText(t('ui.orderExpired'), LAYOUT.entities.board.x, 2.4, LAYOUT.entities.board.z, 'float-lost');
        break;
      case 'orderDone':
        this.audio.play('order');
        this.vibrate(25);
        this.overlay.floatText(`💎+${e.crystals}  +${fmt(e.coins)}`, e.x, 2.6, e.z, 'float-golden');
        this.ui.refreshHud();
        this.save();
        break;
      case 'achievementReady':
        this.audio.play('achievement');
        this.ui.toast(`🏆 ${t('ui.achReady')}: ${t(`ach.${e.id}`)}`);
        break;
      case 'achievement':
        this.audio.play('buy');
        this.save();
        break;
      case 'special':
        this.overlay.floatText(t(e.kind === 'gourmet' ? 'ui.gourmetCame' : 'ui.grannyCame'), e.x, 2.4, e.z, 'float-combo');
        break;
      case 'craft': {
        const m = w.machines.get(e.machine)!;
        if (Math.hypot(m.rect.x - w.player.x, m.rect.z - w.player.z) < 6) this.audio.play(CRAFT_SFX[e.machine] ?? 'craft');
        break;
      }
      case 'bazaar':
        this.audio.play('horn');
        this.ui.toast(`🎪 ${t('ui.bazaarNow', { cat: t(`stall.${e.cat}`), n: BALANCE.bazaar.mult })}`);
        break;
      case 'contestStart':
        this.audio.play('order');
        this.ui.toast(`🏆 ${t('ui.contestNow', { n: e.goal, icon: ICON[e.item] })}`);
        break;
      case 'contestWin':
        this.audio.play('achievement');
        this.vibrate(40);
        this.ui.toast(`🏆 ${t('ui.contestWin', { n: e.crystals })}`);
        this.save();
        break;
      case 'contestLost':
        this.audio.play('sad');
        this.ui.toast(t('ui.contestLost'));
        break;
      case 'card':
        this.audio.play('card');
        this.overlay.floatText(`${own(e.id, e.icon)} ${t('ui.cardGot', { name: t(`card.${e.id}`) })}`, e.x, 2.8, e.z, 'float-golden');
        if (e.crystals) this.ui.toast(`📒 ${t('ui.cardSet', { n: e.crystals })}`);
        this.save();
        break;
      case 'look':
        this.save();
        break;
      default: break;
    }
  }

  /** A short toast for every new building: what it is and, for workshops, the recipe. */
  private announceZone(id: string) {
    const mach = (BALANCE.machines as Record<string, { inputs: Partial<Record<ItemId, number>>; output: ItemId }>)[id];
    const prod = (BALANCE.producers as Record<string, { product: ItemId }>)[id];
    if (mach) {
      const recipe = Object.entries(mach.inputs).map(([i, n]) => `${n! > 1 ? n : ''}${ICON[i as ItemId]}`).join(' + ');
      this.ui.toast(`✨ ${t('ui.newThing', { name: t(`zone.${id}`) })}: ${recipe} → ${ICON[mach.output]}`);
    } else if (prod) {
      this.ui.toast(`✨ ${t('ui.newThing', { name: t(`zone.${id}`) })} ${ICON[prod.product]}`);
    } else if (id === 'greenhouse') {
      this.ui.toast(`✨ ${t('ui.newThing', { name: t('zone.greenhouse') })}: ${t('ui.greenhouseHint')}`);
    }
  }

  /** Where the ground arrow (and, during onboarding, the hand) points. */
  private guideTarget(): Vec2 | null {
    const w = this.world;
    const s = this.s;
    const zone = w.currentZone;
    const zoneTarget = zone && s.money >= w.zoneLeft ? w.zoneRect(zone) : null;
    switch (s.tutorial) {
      case 0: return zone ? w.zoneRect(zone) : null;
      case 1: return LAYOUT.entities.plot_tomato;
      case 2: return w.player.stack.length ? w.stalls.get('tomato')!.front : LAYOUT.entities.plot_tomato;
      case 3: return w.register.pile > 0 ? LAYOUT.entities.register : null;
      default:
        if (zoneTarget) return zoneTarget;
        if (w.sinceLastPurchase > BALANCE.pacing.stuckHintSeconds && w.register.pile > 0) return LAYOUT.entities.register;
        return null;
    }
  }

  private checkPacing(dt: number) {
    const w = this.world;
    // Stuck for a while: point at the money and offer a boost.
    if (w.sinceLastPurchase > BALANCE.pacing.stuckHintSeconds && !this.stuckPulsed) {
      this.stuckPulsed = true;
      this.ui.pulseBonus();
      analytics.log('stuck_hint');
    }
    if (w.sinceLastPurchase < 1) this.stuckPulsed = false;
    // Daily bonus: no free money while the farm is starting up, and never while the player is busy.
    this.idleT = w.player.moving ? 0 : this.idleT + dt;
    if (this.idleT > 1.5 && this.s.zoneIndex >= BALANCE.quests.firstAfterZone + 2 && !this.ui.modalOpen && this.ui.dailyDue()) this.offerDaily();
  }

  private offerDaily() {
    const d = this.s.daily;
    const today = dayIndex(Date.now());
    const day = d.lastClaimDay === today - 1 ? d.streak % BALANCE.daily.rewards.length : 0;
    analytics.log('daily_offer', { day });
    this.ui.showDaily(day, () => {
      const amount = eco.dailyReward(day);
      this.world.addMoney(amount);
      this.s.crystals += eco.dailyCrystals(day);
      d.streak = day + 1;
      d.lastClaimDay = today;
      this.audio.play('fanfare');
      this.overlay.floatText(`+${fmt(amount)}`, this.world.player.x, 2, this.world.player.z, 'float-money big');
      analytics.log('daily_claim', { day, amount });
      this.save();
    });
  }

  // ---------- bonuses ----------
  bonusReadyIn(id: BonusId): number {
    const at = this.s.cooldowns[id] ?? 0;
    const B = BALANCE.bonuses;
    const max = id === 'wheel' ? B.wheel.cooldown : B[id].duration + B[id].cooldown;
    // Clock moved back: never wait longer than one full cooldown.
    const left = Math.min((at - Date.now()) / 1000, max);
    return Math.max(0, left);
  }

  async activateBonus(id: BonusId) {
    if (this.bonusReadyIn(id) > 0) return;
    analytics.log('bonus_accept', { id });
    if (!this.ads.isAvailable(id)) { this.ui.toast(t('toast.adUnavailable')); return; }
    const { rewarded } = await this.ads.show(id);
    if (!rewarded) { this.ui.toast(t('toast.adNoReward')); return; }
    const B = BALANCE.bonuses;
    if (!__PORTAL__ && id === 'wheel') {
      this.s.cooldowns.wheel = Date.now() + B.wheel.cooldown * 1000;
      this.ui.close();
      this.spinWheel();
      return;
    }
    const { duration, cooldown } = B[id as Exclude<BonusId, 'wheel'>];
    this.s.active[id] = duration;
    this.s.cooldowns[id] = Date.now() + (duration + cooldown) * 1000;
    this.audio.play('fanfare');
    this.ui.close();
    this.save();
  }

  private spinWheel() {
    const rate = Math.max(1, eco.incomePerSec(this.s));
    const small = Math.max(50, Math.round(rate * 60));
    const mid = Math.max(120, Math.round(rate * 180));
    const big = Math.max(300, Math.round(rate * 420));
    const prizes = [
      { label: `🪙${fmt(small)}`, apply: () => this.world.addMoney(small) },
      { label: '⚡', apply: () => { this.s.active.superSpeed = 60; } },
      { label: `🪙${fmt(mid)}`, apply: () => this.world.addMoney(mid) },
      { label: '🧑‍🌾', apply: () => { this.s.active.tempHelper = 180; } },
      { label: 'x2', apply: () => { this.s.active.income2x = 60; } },
      { label: `🪙${fmt(big)}`, apply: () => this.world.addMoney(big) },
    ];
    const weights = [30, 15, 20, 12, 15, 8];
    this.ui.showWheel(prizes.map((p) => p.label), () => {
      let r = Math.random() * weights.reduce((a, b) => a + b, 0);
      let i = 0;
      while ((r -= weights[i]) > 0) i++;
      return i;
    }, (i) => {
      prizes[i].apply();
      this.audio.play('fanfare');
      analytics.log('wheel_prize', { i });
      this.save();
    });
  }

  private async claimOffline(amount: number, double: boolean): Promise<boolean> {
    if (double) {
      const { rewarded } = await this.ads.show('offline2x');
      if (!rewarded) { this.ui.toast(t('toast.adNoReward')); return false; }
    }
    const total = double ? amount * 2 : amount;
    this.world.addMoney(total);
    this.audio.play(double ? 'fanfare' : 'coin');
    this.overlay.floatText(`+${fmt(total)}`, this.world.player.x, 2, this.world.player.z, 'float-money big');
    analytics.log('offline_claim', { amount: total, double });
    this.s.lastSeen = Date.now();
    this.save();
    return true;
  }

  // ---------- persistence ----------
  /** Saves within a second; bursts (upgrade taps, dragging a slider) become one write. */
  private saveSoon() {
    this.cancelSoon ??= timers.after(1000, () => this.save());
  }

  save() {
    this.cancelSoon?.();
    this.cancelSoon = null;
    if (!this.started || this.leaving) return;
    const st = this.world.snapshot();
    st.lastSeen = Date.now();
    const best = st.bestScore = this.s.bestScore = bestScore(st);
    const blob = serialize(st, this.prevBlob);
    this.prevBlob = JSON.stringify(st);
    // The score goes out only once the save holding it is stored, so the two always match.
    void this.platform.saveData(blob)
      .then(() => this.platform.sendScore(best), (e) => this.platform.logError(`save failed: ${e}`));
  }

  /** "Move to a new farm": a fresh farm with a permanent income multiplier and bonus crystals. */
  private prestige() {
    const st = this.world.snapshot();
    analytics.log('prestige', { n: st.prestige + 1, t: Math.round(st.playTime) });
    this.replaceSave(prestigeState(st));
  }

  private resetProgress() {
    analytics.log('progress_reset');
    const fresh = newState();
    fresh.settings = { ...this.s.settings };
    fresh.bestScore = bestScore(this.s); // the best score sent to YouTube outlives a reset
    this.replaceSave(fresh);
  }

  /** Writes a new farm and restarts on it; if the write fails, the current farm simply goes on. */
  private replaceSave(next: SaveState) {
    if (this.leaving) return;
    this.leaving = true;
    this.platform.saveData(serialize(next, null)).then(() => this.platform.flush?.()).then(() => location.reload(), (e) => {
      this.leaving = false;
      this.platform.logError(`save failed: ${e}`);
      this.ui.toast(t('toast.saveFailed'));
    });
  }

  // ---------- quality ----------
  private measureFps(dt: number) {
    if (this.paused || dt <= 0) return;
    this.fpsFrames++;
    this.fpsTime += dt;
    if (this.fpsTime < 5) return;
    this.fpsAvg = this.fpsFrames / this.fpsTime;
    this.fpsFrames = 0;
    this.fpsTime = 0;
    const st = this.s.settings;
    analytics.log('fps_bucket', { fps: Math.round(this.fpsAvg / 5) * 5 });
    // Auto steps down one level when below 45 (or 27 under a 30 FPS cap); never up on its own.
    const threshold = st.fps === 60 ? 45 : 27;
    if (st.quality === 'auto' && this.fpsAvg < threshold) {
      const i = QUALITY_STEPS.indexOf(st.autoQuality);
      if (i < QUALITY_STEPS.length - 1) {
        st.autoQuality = QUALITY_STEPS[i + 1];
        analytics.log('auto_quality_down', { to: st.autoQuality, fps: Math.round(this.fpsAvg) });
        this.applySettings();
      }
    }
  }

  private debugStats(): string {
    const s = this.s;
    const rate = eco.incomePerSec(s);
    const z = this.world.currentZone;
    const need = z ? Math.max(0, this.world.zoneLeft - s.money) : 0;
    return [
      `income/s ≈ ${rate.toFixed(2)}`,
      z ? `next ${z.id}: ${need > 0 ? `${Math.ceil(need / Math.max(rate, 0.01))}s` : 'ready'}` : 'all zones built',
      `fps ${this.fpsAvg.toFixed(0)} · calls ${this.renderer.drawCalls}`,
      `play ${Math.round(s.playTime)}s · customers ${this.world.customers.length} · helpers ${this.world.helpers.length}`,
    ].join('\n');
  }
}

const game = new Game(createPlatform());
void game.boot();
if (DEBUG_ECONOMY) (window as unknown as { game: Game }).game = game;
