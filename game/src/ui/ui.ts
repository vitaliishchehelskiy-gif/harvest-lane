import { ADS_MODE, BALANCE, CATEGORIES, CRYSTAL_UPS, CosmeticSlot, DECOR_IDS, DEBUG_ECONOMY, ItemId, MACHINE_TYPES, PRODUCER_TYPES, ROLES, Role } from '../config';
import { activeBazaar, cosmeticPrice, ownsCosmetic, useCosmetic } from '../game/features';
import {
  achievementProgress, achievementsReady, buyCrystalUp, buyDecor, buyFridge, claimAchievement, crystalCost, decorOpen, fridgeAvailable, prestigeReady, seasonLeft,
} from '../game/extras';
import * as eco from '../game/economy';
import { dayIndex, Quality, Settings } from '../game/state';
import type { World } from '../game/world';
import { LANGUAGES, fmt, fmtDuration, fmtTime, getLanguage, onLanguageChange, t } from '../services/i18n';
import type { RewardedAds } from '../services/ads';
import { analytics } from '../services/analytics';
import { timers } from '../core/timers';
import { coin, h } from './dom';
import { claimQuest, questDone } from '../game/quests';
import { ICON } from '../render/overlay';
import { own, rich } from './icons';

export type BonusId = 'income2x' | 'superSpeed' | 'tempHelper' | 'wheel';

export interface UIHost {
  world: World;
  ads: RewardedAds;
  isTouch(): boolean;
  inputMoved(): boolean;
  setPaused(reason: string, on: boolean): void;
  applySettings(): void;
  setLanguage(code: string): void;
  resetProgress(): void;
  /** "Move to a new farm": start over with a permanent income multiplier. */
  prestige(): void;
  activateBonus(id: BonusId): Promise<void>;
  bonusReadyIn(id: BonusId): number;
  sfx(name: 'click' | 'buy' | 'hire' | 'fanfare'): void;
  platformMuted(): boolean;
  /** The player has just finished something: a moment when an ad does not interrupt play. */
  naturalPause(placement: string): void;
  debugStats(): string;
  version: string;
}

/** The wheel is a game of chance, which Playgama does not accept. */
const BONUSES: BonusId[] = __PLAYGAMA__ ? ['income2x', 'superSpeed', 'tempHelper'] : ['income2x', 'superSpeed', 'tempHelper', 'wheel'];
const watchLabel = () => `▶ ${t(__PLAYGAMA__ ? 'ui.watchAd' : 'ui.watch')}`;

type Tab = 'workers' | 'machines' | 'animals' | 'market';

export class UI {
  private root: HTMLElement;
  private moneyEl!: HTMLSpanElement;
  private badges!: HTMLDivElement;
  private goal!: HTMLDivElement;
  private questEl!: HTMLButtonElement;
  private questHtml = '';
  private contestEl!: HTMLDivElement;
  private contestHtml = '';
  private rateEl!: HTMLDivElement;
  private upBtn!: HTMLButtonElement;
  private muteBtn: HTMLButtonElement | null = null;
  private bonusBtn!: HTMLButtonElement;
  private bonusTimer!: HTMLSpanElement;
  private trophyBtn!: HTMLButtonElement;
  private crystalEl!: HTMLSpanElement;
  private crystalBox!: HTMLDivElement;
  private skyEl!: HTMLDivElement;
  private hint!: HTMLDivElement;
  private debug!: HTMLDivElement;
  private modal: HTMLDivElement | null = null;
  private modalKind = '';
  private tab: Tab = 'workers';
  private shownMoney = 0;
  private lastRefresh = 0;
  private toastEl: HTMLDivElement | null = null;

  constructor(private host: UIHost) {
    this.root = document.getElementById('ui')!;
    this.root.addEventListener('pointerdown', () => { this.pressing = true; });
    window.addEventListener('pointerup', () => { this.pressing = false; });
    window.addEventListener('pointercancel', () => { this.pressing = false; });
    this.buildHud();
    onLanguageChange(() => this.relabel());
  }

  get w() { return this.host.world; }
  get modalOpen() { return this.modal !== null; }

  // ---------- HUD ----------
  private buildHud() {
    const btn = (cls: string, label: string, icon: string, on: () => void) =>
      h('button', { class: `hud-btn ${cls}`, 'aria-label': label, onclick: () => { this.host.sfx('click'); on(); } }, h('span', { class: 'ico', html: icon }));

    const gear = btn('gear', t('ui.settings'), GEAR_SVG, () => this.openSettings());
    this.upBtn = btn('up', t('ui.upgrades'), UP_SVG, () => this.openUpgrades());
    this.upBtn.append(h('i', { class: 'dot' }));
    this.bonusBtn = btn('bonus', t('ui.bonus'), '<b>▶</b><b>x2</b>', () => this.openBonuses());
    this.bonusTimer = h('span', { class: 'timer' });
    const bonusWrap = h('div', { class: 'bonus-wrap' }, this.bonusBtn, this.bonusTimer);
    this.trophyBtn = btn('trophy', t('ui.trophies'), '🏆', () => this.openTrophies());
    this.trophyBtn.append(h('i', { class: 'dot' }));
    if (__PLAYGAMA__) this.muteBtn = btn('mute', t('set.sound'), '', () => this.toggleMute());
    this.root.append(h('div', { class: 'hud-left' }, gear, this.muteBtn, this.upBtn, this.trophyBtn, bonusWrap));
    this.renderMute();

    this.goal = h('div', { class: 'goal', onclick: () => { if (!this.w.currentZone) this.openTrophies(); } });
    const tasks = h('div', { class: 'tasks' }, this.goal);
    this.root.append(tasks);
    this.questEl = h('button', { class: 'quest', onclick: () => { if (claimQuest(this.w)) this.host.sfx('fanfare'); } });
    this.questEl.style.display = 'none';
    this.contestEl = h('div', { class: 'quest contest' });
    this.contestEl.style.display = 'none';
    tasks.append(this.questEl, this.contestEl);

    this.moneyEl = h('span', { class: 'amount' }, '0');
    this.badges = h('div', { class: 'badges' });
    this.crystalEl = h('span', { class: 'amount' }, '0');
    this.crystalBox = h('div', { class: 'money crystals' }, h('span', { class: 'gem' }, '💎'), this.crystalEl);
    this.skyEl = h('div', { class: 'sky' });
    this.rateEl = h('div', { class: 'rate' });
    this.root.append(h('div', { class: 'hud-right' }, h('div', { class: 'money' }, coin(), this.moneyEl), this.rateEl, this.crystalBox, this.skyEl, this.badges));

    this.hint = h('div', { class: 'hint' });
    this.root.append(this.hint);
    this.debug = h('div', { class: 'debug' });
    if (DEBUG_ECONOMY) this.root.append(this.debug);
    this.relabel();
  }

  private relabel() {
    this.upBtn.setAttribute('aria-label', t('ui.upgrades'));
    this.renderHint();
    if (this.modal) this.reopen();
  }

  renderHint() {
    if (this.host.isTouch()) {
      this.hint.className = 'hint touch';
      this.hint.innerHTML = this.host.inputMoved() ? '' : `<span>${t('hint.drag')}</span>`;
    } else {
      this.hint.className = 'hint';
      const k = (key: string, label: string) => `<span class="key">${key}</span><span>${label}</span>`;
      this.hint.innerHTML = `<span class="key">W</span><span class="key">A</span><span class="key">S</span><span class="key">D</span><span>${t('hint.move')}</span>`
        + k('U', t('hint.upgrades')) + (__PLAYGAMA__ ? k('M', t('hint.sound')) : k('Esc', t('hint.menu')));
    }
  }

  /** One switch for music and effects together. */
  toggleMute() {
    const st = this.w.s.settings;
    const on = !(st.musicOn || st.sfxOn);
    st.musicOn = on;
    st.sfxOn = on;
    this.host.applySettings();
    this.renderMute();
    if (this.modalKind === 'settings') this.refreshSettings();
  }

  private renderMute() {
    if (!this.muteBtn) return;
    const st = this.w.s.settings;
    const on = st.musicOn || st.sfxOn;
    this.muteBtn.setAttribute('aria-pressed', String(!on));
    this.muteBtn.firstElementChild!.innerHTML = rich(on ? ':ic-sound:' : ':ic-muted:');
  }

  /** Bounce the money counter, e.g. as banknotes reach the player. */
  popMoney() {
    const box = this.moneyEl.parentElement!;
    box.classList.remove('pop'); void box.offsetWidth; box.classList.add('pop');
  }

  /** Coins fly from a point on screen into the money counter, which pops on arrival. */
  flyCoins(x: number, y: number, n: number) {
    const box = this.moneyEl.parentElement!;
    const pop = () => { box.classList.remove('pop'); void box.offsetWidth; box.classList.add('pop'); };
    if (document.documentElement.classList.contains('reduce-motion') || !box.animate) { pop(); return; }
    const r = box.getBoundingClientRect();
    const tx = r.left + 22, ty = r.top + r.height / 2;
    for (let i = 0; i < n; i++) {
      const el = h('span', { class: 'coin fly-coin' });
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
      this.root.append(el);
      const dx = tx - x, dy = ty - y;
      const sx = (Math.random() - 0.5) * 90, sy = -40 - Math.random() * 60;
      const anim = el.animate([
        { transform: 'translate(-50%, -50%) scale(0.4)', opacity: 0.6 },
        { transform: `translate(calc(-50% + ${sx}px), calc(-50% + ${sy}px)) scale(1.15)`, opacity: 1, offset: 0.35 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.7)`, opacity: 1 },
      ], { duration: 620 + i * 40, delay: i * 55, easing: 'cubic-bezier(.45,0,.7,1)', fill: 'forwards' });
      anim.onfinish = () => { el.remove(); pop(); };
    }
  }

  /** Called every frame; heavy DOM work is throttled to 5 Hz. */
  update(dt: number, now: number) {
    const s = this.w.s;
    this.shownMoney += (s.money - this.shownMoney) * Math.min(1, dt * 12);
    if (Math.abs(s.money - this.shownMoney) < 1) this.shownMoney = s.money;
    this.moneyEl.textContent = fmt(this.shownMoney);
    if (now - this.lastRefresh < 200) return;
    this.lastRefresh = now;

    const z = this.w.currentZone;
    if (z) {
      const pct = Math.min(100, ((s.money + s.zonePaid) / z.cost) * 100);
      this.goal.style.display = '';
      this.goal.innerHTML = `<small>${t('ui.nextGoal')}</small><div class="row"><b>${t(`zone.${z.id}`)}</b><span>${coinHtml()}${fmt(this.w.zoneLeft)}</span></div><i class="bar"><i style="width:${pct.toFixed(0)}%"></i></i>`;
    } else {
      // Every zone is bought: say so and point at the move to a new farm.
      this.goal.style.display = '';
      this.goal.classList.add('done');
      this.goal.innerHTML = rich(`<small>${t('ui.farmDone')}</small><div class="row"><b>${t('ui.farmDoneGo')}</b></div>`);
    }
    this.renderQuest();
    this.renderContest();
    // Real income over the last half minute.
    const rate = this.w.incomeRate;
    this.rateEl.style.display = s.zoneIndex >= 3 && rate > 0 ? '' : 'none';
    this.rateEl.textContent = t('ui.perSec', { n: fmt(Math.round(rate * 10) / 10) });

    // Crystals, weather and season.
    const showGems = s.crystals > 0 || this.w.isUnlocked('board') || s.prestige > 0;
    this.crystalBox.style.display = showGems ? '' : 'none';
    this.crystalEl.textContent = fmt(s.crystals);
    const wIcon = this.w.weather === 'rain' ? (this.w.season === 'winter' ? '🌨️' : '🌧️') : this.w.weather === 'cloud' ? '⛅' : '☀️';
    const skyHtml = rich(`<span title="${t(`weather.${this.w.weather}`)}">${wIcon}</span><span>${t(`season.${this.w.season}Icon`)} <span class="nm">${t(`season.${this.w.season}`)} · </span>${fmtTime(seasonLeft(s.playTime))}</span>`);
    if (this.skyEl.innerHTML !== skyHtml) this.skyEl.innerHTML = skyHtml;
    this.skyEl.style.display = s.zoneIndex >= 2 ? '' : 'none';
    this.trophyBtn.style.display = s.tutorial >= 1 && s.zoneIndex >= 3 ? '' : 'none';
    this.trophyBtn.classList.toggle('has-dot', achievementsReady(this.w) > 0 || (prestigeReady(this.w) && s.prestige === 0));

    // Start money is only for the first plot and stall: upgrades open after both are built.
    const upgradesOpen = s.tutorial >= 1;
    this.upBtn.style.display = upgradesOpen ? '' : 'none';
    this.upBtn.classList.toggle('has-dot', upgradesOpen && this.anyAffordable());

    const adsOn = this.host.ads.enabled;
    const bonusVisible = adsOn && (s.playTime >= BALANCE.bonuses.firstOfferAfter || s.firstBonusSeen);
    this.bonusBtn.parentElement!.style.display = bonusVisible ? '' : 'none';
    if (bonusVisible) {
      if (!s.firstBonusSeen) { s.firstBonusSeen = true; analytics.log('bonus_offer', { placement: 'hud' }); }
      const wait = this.host.bonusReadyIn('income2x');
      const active = s.active.income2x ?? 0;
      this.bonusTimer.textContent = active > 0 ? fmtTime(active) : wait > 0 ? fmtTime(wait) : fmtTime(BALANCE.bonuses.income2x.duration);
      const anyReady = BONUSES.some((b) => this.host.bonusReadyIn(b) <= 0);
      this.bonusBtn.classList.toggle('pulse', anyReady && active <= 0);
    }

    this.badges.innerHTML = '';
    const badge = (key: string, secs: number, icon: string) => this.badges.append(h('div', { class: 'badge', html: `${icon}<span class="nm"> ${t(key)}</span> · ${fmtTime(secs)}` }));
    if (s.active.income2x) badge('bonus.income2x.badge', s.active.income2x, '💰');
    if (s.active.superSpeed) badge('bonus.superSpeed.badge', s.active.superSpeed, '👟');
    if (s.active.tempHelper) badge('bonus.tempHelper.badge', s.active.tempHelper, '🧑‍🌾');
    const bz = activeBazaar(this.w);
    if (bz) this.badges.append(h('div', { class: 'badge bazaar', html: `🎪<span class="nm"> ${t(`stall.${bz.cat}`)}</span> ×${BALANCE.bazaar.mult} · ${fmtTime(bz.left)}` }));
    if (s.combo >= 2) {
      const pct = Math.round((s.combo - 1) * BALANCE.customers.comboStep * 100);
      this.badges.append(h('div', { class: `badge combo${s.combo >= BALANCE.customers.comboMax ? ' max' : ''}` }, `🔥 ×${s.combo} · +${pct}%`));
    }

    if (DEBUG_ECONOMY) this.debug.textContent = this.host.debugStats();
    if (this.modalKind === 'upgrades' || this.modalKind === 'bonuses' || this.modalKind === 'trophies') this.refreshModal();
  }

  pulseBonus() { this.bonusBtn.classList.add('pulse'); }

  /** Side task card: progress while running, a "claim" button once complete. */
  private renderQuest() {
    const q = this.w.s.quest;
    let html = '';
    if (q) {
      const ready = questDone(q);
      const what = t(`quest.${q.kind}`, { n: q.goal, icon: q.item ? ICON[q.item] : '' });
      const pct = Math.min(100, (q.progress / q.goal) * 100);
      html = `<small>${t('ui.quest')}${ready ? '' : `<em>${q.progress}/${q.goal}</em>`}</small><div class="row"><b>${what}</b><span>${coinHtml()}${fmt(q.reward)}</span></div>`
        + (ready ? `<span class="claim">${t('ui.claim')}</span>` : `<i class="bar"><i style="width:${pct.toFixed(0)}%"></i></i>`);
      html += ready ? '|r' : '';
    }
    if (html === this.questHtml) return;
    this.questHtml = html;
    this.questEl.style.display = html ? '' : 'none';
    this.questEl.classList.toggle('ready', html.endsWith('|r'));
    this.questEl.innerHTML = rich(html.replace(/\|r$/, ''));
  }

  private anyAffordable(): boolean {
    const s = this.w.s;
    for (const r of ROLES) if (this.w.canHire(r)) return true;
    return this.allLines().some((l) => !eco.isMaxed(eco.level(s, l.key), l) && s.money >= eco.upgradeCost(l, eco.level(s, l.key)));
  }

  private allLines(): eco.UpgradeLine[] {
    const w = this.w;
    const out: eco.UpgradeLine[] = [eco.lines.playerSpeed, eco.lines.playerStack];
    for (const r of ROLES) if (w.hasRole(r)) { out.push(eco.lines.helperSpeed(r)); if (r !== 'cashier') out.push(eco.lines.helperStack(r)); }
    for (const p of PRODUCER_TYPES) if (w.isUnlocked(p)) out.push(eco.lines.production(p));
    for (const m of MACHINE_TYPES) if (w.isUnlocked(m)) out.push(eco.lines.machine(m), eco.lines.machineCap(m));
    for (const c of CATEGORIES) if (eco.categoryOpen(w.s, c)) out.push(eco.lines.price(c));
    for (const st of w.stalls.values()) if (w.isUnlocked(st.id)) out.push(eco.lines.stallCap(st.id));
    out.push(eco.lines.flow);
    if (w.s.zoneIndex >= 2) out.push(eco.lines.offline);
    return out;
  }

  // ---------- modal framework ----------
  private open(kind: string, title: string, icon: string, body: HTMLElement, opts: { pause?: boolean; closable?: boolean; cls?: string } = {}) {
    this.close(false);
    this.modalKind = kind;
    const closeBtn = opts.closable === false ? null : h('button', { class: 'close', 'aria-label': t('ui.close'), onclick: () => { this.host.sfx('click'); this.close(); } }, '✕');
    const panel = h('div', { class: `panel ${opts.cls ?? ''}` },
      h('div', { class: 'panel-head' }, h('span', { class: 'ico', html: icon }), h('h2', {}, title), closeBtn),
      h('div', { class: 'panel-body' }, body));
    this.modal = h('div', { class: 'modal', onpointerdown: (e: Event) => { if (e.target === this.modal && opts.closable !== false) this.close(); } }, panel);
    this.root.append(this.modal);
    if (opts.pause) this.host.setPaused('modal', true);
  }

  close(resume = true) {
    if (!this.modal) return;
    const kind = this.modalKind;
    this.modal.remove();
    this.modal = null;
    this.modalKind = '';
    if (!resume) return;
    this.host.setPaused('modal', false);
    if (kind === 'upgrades' || kind === 'trophies') this.host.naturalPause('menu_closed');
    else if (kind === 'daily') this.host.naturalPause('daily_claimed');
  }

  private reopen() {
    const k = this.modalKind;
    if (k === 'upgrades') this.openUpgrades();
    else if (k === 'settings') this.openSettings();
    else if (k === 'bonuses') this.openBonuses();
    else if (k === 'trophies') this.openTrophies();
  }

  /** Force-refresh the HUD and open list after a game event. */
  refreshHud() { this.lastRefresh = 0; }

  /** Rebuilds the open list only when its content changed, and never under a pressed finger. */
  private refreshModal(force = false) {
    const body = this.modal?.querySelector('.panel-body');
    if (!body || (this.pressing && !force)) return;
    const next = this.modalKind === 'upgrades' ? this.upgradesBody() : this.modalKind === 'trophies' ? this.trophiesBody() : this.bonusesBody();
    if (!force && next.outerHTML === body.firstElementChild?.outerHTML) return;
    const scroll = body.scrollTop;
    body.replaceChildren(next);
    body.scrollTop = scroll;
  }

  private pressing = false;

  /** Harvest contest card: goal, progress and the clock. */
  private renderContest() {
    const c = this.w.s.contest;
    const html = c ? `<small>🏆 ${fmtTime(c.time)}<em>${c.progress}/${c.goal}</em></small><div class="row"><b>${t('ui.contestGoal', { n: c.goal, icon: ICON[c.item] })}</b><span>💎 ${BALANCE.contest.crystals}</span></div><i class="bar"><i style="width:${Math.min(100, (c.progress / c.goal) * 100).toFixed(0)}%"></i></i>` : '';
    if (html === this.contestHtml) return;
    this.contestHtml = html;
    this.contestEl.style.display = html ? '' : 'none';
    this.contestEl.innerHTML = rich(html);
  }

  toggleUpgrades() { if (this.modalKind === 'upgrades') this.close(); else this.openUpgrades(); }
  toggleSettings() { if (this.modal) this.close(); else this.openSettings(); }

  toast(text: string) {
    this.toastEl?.remove();
    const el = h('div', { class: 'toast' }, text);
    this.toastEl = el;
    this.root.append(el);
    timers.after(2600, () => el.remove());
  }

  // ---------- upgrades ----------
  openUpgrades() {
    if (this.w.s.tutorial < 1) return;
    analytics.log('ui_upgrades_open');
    this.open('upgrades', t('ui.upgrades'), UP_SVG, this.upgradesBody(), { cls: 'upgrades' });
  }

  private upgradesBody(): HTMLElement {
    const tabList: Tab[] = ['workers', 'machines', 'animals'];
    const marketOpen = this.w.s.tutorial >= 1 || decorOpen(this.w) || (Object.keys(BALANCE.fridges.cost) as ItemId[]).some((i) => this.w.isUnlocked(`shelf_${i}`));
    if (marketOpen) tabList.push('market');
    if (this.tab === 'market' && !marketOpen) this.tab = 'workers';
    const tabs = h('div', { class: 'tabs' }, ...tabList.map((tb) =>
      h('button', { class: tb === this.tab ? 'tab on' : 'tab', onclick: () => { this.tab = tb; this.host.sfx('click'); this.refreshModal(); } }, t(`tab.${tb}`))));
    const list = h('div', { class: 'cards' });
    const w = this.w;
    const s = w.s;

    const lineBtn = (line: eco.UpgradeLine, labelKey: string) => {
      const lvl = eco.level(s, line.key);
      const maxed = eco.isMaxed(lvl, line);
      const cost = eco.upgradeCost(line, lvl);
      const can = !maxed && s.money >= cost;
      return h('button', {
        class: `buy ${can ? '' : 'off'}`,
        onclick: () => { if (w.buyUpgrade(line)) { this.host.sfx('buy'); this.refreshModal(); } },
      }, h('span', {}, `${t(labelKey)} · ${t('ui.lvl', { n: lvl + 1 })}`), h('span', { class: 'cost' }, maxed ? t('ui.max') : h('span', {}, coin(), fmt(cost))));
    };
    const card = (avatar: string, name: string, ...rows: (HTMLElement | null)[]) =>
      h('div', { class: 'card' }, h('div', { class: 'who' }, h('div', { class: 'avatar', html: avatar }), h('b', {}, name)), h('div', { class: 'lines' }, ...rows));
    const locked = (name: string, why: string) =>
      h('div', { class: 'card locked' }, h('div', { class: 'who' }, h('div', { class: 'avatar sil', html: SIL })), h('div', { class: 'lines' }, h('b', {}, name), h('small', {}, why)));

    if (this.tab === 'workers') {
      list.append(card(person('#3b7be8', '#e8453c'), t('role.you'), lineBtn(eco.lines.playerSpeed, 'up.speed'), lineBtn(eco.lines.playerStack, 'up.stack')));
      for (const r of ROLES) {
        const def = BALANCE.helpers.roles[r];
        const name = t(`role.${r}`);
        if (w.hasRole(r)) {
          list.append(card(person(def.color, '#f2d06b'), name, lineBtn(eco.lines.helperSpeed(r), 'up.speed'), r !== 'cashier' ? lineBtn(eco.lines.helperStack(r), 'up.stack') : null));
        } else if (w.currentZone?.hire === r) {
          // Next in line: hired by stepping into its frame on the map.
          list.append(locked(name, `${t(`role.${r}.desc`)}. ${t('ui.cashierFrame', { cost: fmt(w.currentZone.cost) })}`));
        } else {
          list.append(locked(name, t('ui.opensAfter', { what: t(`zone.${def.unlockAfterZone}`) })));
        }
      }
      if (this.host.ads.enabled) {
        const wait = this.host.bonusReadyIn('tempHelper');
        list.append(h('div', { class: 'card promo' },
          h('div', { class: 'lines' }, h('b', {}, t('bonus.tempHelper.title')), h('small', {}, t('bonus.tempHelper.desc'))),
          h('button', { class: `watch ${wait > 0 ? 'off' : ''}`, onclick: () => { if (wait <= 0) void this.host.activateBonus('tempHelper'); } },
            wait > 0 ? fmtTime(wait) : watchLabel())));
      }
    } else if (this.tab === 'machines') {
      for (const m of MACHINE_TYPES) {
        if (w.isUnlocked(m)) list.append(card(ITEM_AV[BALANCE.machines[m].output], t(`zone.${m}`), lineBtn(eco.lines.machine(m), 'up.production'), lineBtn(eco.lines.machineCap(m), 'up.capacity')));
        else list.append(locked('???', t('ui.opensAfter', { what: t(`zone.${prevZone(m)}`) })));
      }
      for (const c of CATEGORIES) {
        // The category's first shelf in the zone list opens its price upgrade.
        const id = BALANCE.zones.find((z) => z.id.startsWith('shelf_') && (BALANCE.items as Record<string, { category: string }>)[z.id.slice(6)]?.category === c)!.id;
        if (eco.categoryOpen(w.s, c)) list.append(card(STALL_AV[c], t(`stall.${c}`), lineBtn(eco.lines.price(c), 'up.price')));
        else list.append(locked('???', t('ui.opensAfter', { what: t(`zone.${prevZone(id)}`) })));
      }
      list.append(card('🧺', t('ui.market'), lineBtn(eco.lines.flow, 'up.flow')));
      if (s.zoneIndex >= 2) {
        list.append(card('🌙', t('ui.offline'), lineBtn(eco.lines.offline, 'up.offline'),
          h('small', { class: 'desc' }, t('ui.offlineNow', { time: fmtDuration(eco.offlineLimitSec(s)) }))));
      }
    } else if (this.tab === 'market') {
      // Shelf capacity: more places per shelf.
      for (const st of w.stalls.values()) {
        if (!w.isUnlocked(st.id)) continue;
        const line = eco.lines.stallCap(st.id);
        const now = eco.stallSlots(s, st.id);
        const maxed = eco.isMaxed(eco.level(s, line.key), line);
        list.append(card(ITEM_AV[st.item], t(`zone.${st.id}`), lineBtn(line, 'up.capacity'),
          h('small', { class: 'desc' }, maxed ? t('ui.shelfPlaces', { n: now }) : t('ui.shelfPlacesNext', { n: now, m: now + BALANCE.stalls.capStep }))));
      }
      const buyRow = (label: string, cost: number, can: boolean, done: boolean, on: () => boolean) => h('button', {
        class: `buy ${can && !done ? '' : 'off'}`,
        onclick: () => { if (!done && on()) { this.host.sfx('buy'); this.refreshModal(true); } },
      }, h('span', {}, label), h('span', { class: 'cost' }, done ? '✓' : h('span', {}, coin(), fmt(cost))));
      for (const item of Object.keys(BALANCE.fridges.cost) as ItemId[]) {
        const cost = BALANCE.fridges.cost[item]!;
        const has = s.fridges.includes(item);
        if (!w.isUnlocked(`shelf_${item}`)) { list.append(locked(`❄️ ${ICON[item]}`, t('ui.opensAfter', { what: t(`zone.shelf_${item}`) }))); continue; }
        list.append(card(`❄️${ICON[item]}`, t('ui.fridge', { item: t(`item.${item}`) }),
          h('small', { class: 'desc' }, t('ui.fridgeDesc', { p: Math.round((BALANCE.fridges.priceMult - 1) * 100), q: Math.round((BALANCE.fridges.patienceMult - 1) * 100) })),
          buyRow(t('ui.install'), cost, fridgeAvailable(w, item) && s.money >= cost, has, () => buyFridge(w, item))));
      }
      for (const d of DECOR_IDS) {
        const def = BALANCE.decor[d];
        const has = s.decor.includes(d);
        if (!decorOpen(w)) { list.append(locked(own(d, def.icon), t('ui.decorLocked'))); continue; }
        list.append(card(own(d, def.icon), t(`decor.${d}`),
          h('small', { class: 'desc' }, t('ui.decorDesc', { n: Math.round(def.attract * 100) })),
          buyRow(t('ui.buy'), def.cost, s.money >= def.cost, has, () => buyDecor(w, d))));
      }
    } else {
      for (const p of PRODUCER_TYPES) {
        if (w.isUnlocked(p)) list.append(card(ITEM_AV[BALANCE.producers[p].product], t(`zone.${p}`), lineBtn(eco.lines.production(p), 'up.production')));
        else list.append(locked('???', t('ui.opensAfter', { what: t(`zone.${prevZone(p)}`) })));
      }
    }
    return h('div', {}, tabs, list);
  }

  // ---------- achievements, crystal shop, the move ----------
  openTrophies() {
    analytics.log('ui_trophies_open');
    this.open('trophies', t('ui.trophies'), '🏆', this.trophiesBody(), { cls: 'upgrades trophies' });
  }

  private trophiesBody(): HTMLElement {
    const w = this.w, s = w.s;
    const wrap = h('div', {});
    wrap.append(h('div', { class: 'gem-total' }, '💎 ', h('b', {}, fmt(s.crystals)), h('small', {}, t('ui.crystalsHow'))));

    // Crystal shop.
    wrap.append(h('h3', {}, t('ui.crystalShop')));
    const shop = h('div', { class: 'cards' });
    const upIcon: Record<string, string> = { fair: '🎪', scarecrow: own('scarecrow', '🎃'), goldTouch: '✨', rainDance: '🌧️' };
    for (const up of CRYSTAL_UPS) {
      const cost = crystalCost(w, up);
      const lvl = s.crystalUps[up] ?? 0;
      shop.append(h('div', { class: 'card' },
        h('div', { class: 'who' }, h('div', { class: 'avatar', html: upIcon[up] ?? '💎' }), h('b', {}, t(`crystal.${up}`))),
        h('div', { class: 'lines' },
          h('small', { class: 'desc' }, t(`crystal.${up}.desc`, { n: Math.round(BALANCE.crystalShop.fairStep * 100 * Math.max(1, lvl)) })),
          h('button', {
            class: `buy ${cost !== null && s.crystals >= cost ? '' : 'off'}`,
            onclick: () => { if (buyCrystalUp(w, up)) { this.host.sfx('buy'); this.refreshModal(true); } },
          }, h('span', {}, up === 'fair' ? t('ui.lvl', { n: lvl + 1 }) : t('ui.buy')), h('span', { class: 'cost' }, cost === null ? (up === 'fair' ? t('ui.max') : '✓') : `💎 ${cost}`)))));
    }
    wrap.append(shop);

    // Achievements album.
    wrap.append(h('h3', {}, t('ui.achievements')));
    const album = h('div', { class: 'cards album' });
    for (const a of BALANCE.achievements) {
      const p = achievementProgress(w, a.id);
      const pct = Math.min(100, (p.have / p.goal) * 100);
      album.append(h('div', { class: `card ach ${p.claimed ? 'claimed' : p.done ? 'ready' : ''}` },
        h('div', { class: 'who' }, h('div', { class: 'avatar', html: a.icon })),
        h('div', { class: 'lines' },
          h('b', {}, t(`ach.${a.id}`)),
          p.claimed ? h('small', {}, `✓ ${t('ui.claimed')}`)
            : p.done ? h('button', { class: 'buy', onclick: () => { if (claimAchievement(w, a.id)) { this.host.sfx('fanfare'); this.refreshModal(true); } } }, h('span', {}, t('ui.claim')), h('span', { class: 'cost' }, `💎 ${a.crystals}`))
              : h('div', {}, h('i', { class: 'bar' }, h('i', { style: `width:${pct.toFixed(0)}%` })), h('small', {}, `${fmt(p.have)}/${fmt(p.goal)} · 💎 ${a.crystals}`)))));
    }
    wrap.append(album);

    // Rare visitor album.
    const got = s.cards.length, all = BALANCE.cards.set.length;
    wrap.append(h('h3', {}, `${t('ui.album')} · ${got}/${all}`));
    wrap.append(h('small', { class: 'desc' }, s.cardsPaid ? `✓ ${t('ui.albumDone')}` : t('ui.albumHow', { n: BALANCE.cards.setCrystals })));
    wrap.append(h('div', { class: 'album-grid' }, ...BALANCE.cards.set.map((c) => {
      const has = s.cards.includes(c.id);
      return h('div', { class: `vcard ${has ? 'on' : ''}` }, h('span', {}, has ? own(c.id, c.icon) : '❔'), h('small', {}, has ? t(`card.${c.id}`) : '???'));
    })));

    // Wardrobe.
    wrap.append(h('h3', {}, t('ui.wardrobe')));
    const slots: CosmeticSlot[] = ['hat', 'outfit', 'dog'];
    const icons: Record<string, string> = {
      'hat.cap': '🧢', 'hat.straw': '👒', 'hat.cowboy': '🤠', 'hat.beanie': '🧶', 'hat.crown': own('hat-crown', '👑'),
      'outfit.blue': '🟦', 'outfit.red': '🟥', 'outfit.green': '🟩', 'outfit.purple': '🟪', 'outfit.gold': '🟨',
      'dog.brown': '🐕', 'dog.black': '🐕‍🦺', 'dog.white': '🐩', 'dog.spotted': '🐶',
    };
    for (const slot of slots) {
      if (slot === 'dog' && !w.isUnlocked('pet')) continue;
      const row = h('div', { class: 'wardrobe' }, h('small', {}, t(`look.${slot}`)));
      for (const id of Object.keys(BALANCE.cosmetics[slot])) {
        const own = ownsCosmetic(w, slot, id), worn = s.look[slot] === id, price = cosmeticPrice(slot, id);
        row.append(h('button', {
          class: `look ${worn ? 'worn' : ''} ${!own && s.crystals < price ? 'off' : ''}`,
          title: t(`look.${slot}.${id}`),
          onclick: () => { if (!worn && useCosmetic(w, slot, id)) { this.host.sfx(own ? 'click' : 'buy'); this.refreshModal(true); } },
        }, h('span', {}, icons[`${slot}.${id}`] ?? '❔'), h('small', {}, worn ? '✓' : own ? t(`look.${slot}.${id}`) : `💎 ${price}`)));
      }
      wrap.append(row);
    }

    // The move.
    wrap.append(h('h3', {}, t('ui.move')));
    const mult = 1 + (s.prestige + 1) * BALANCE.prestige.step;
    const ready = prestigeReady(w);
    const moveBtn = h('button', { class: `danger ${ready ? '' : 'off'}` }, ready ? t('ui.moveGo') : t('ui.moveLocked', { what: t(`zone.${BALANCE.prestige.afterZone}`) }));
    let armed = 0;
    moveBtn.addEventListener('click', () => {
      if (!ready) return;
      armed++;
      if (armed === 1) { moveBtn.textContent = t('ui.moveConfirm'); moveBtn.classList.add('armed'); } else this.host.prestige();
    });
    wrap.append(h('div', { class: 'card move' },
      h('div', { class: 'who' }, h('div', { class: 'avatar', html: '🚜' })),
      h('div', { class: 'lines' },
        h('small', { class: 'desc' }, t('ui.moveDesc', { now: `x${(1 + s.prestige * BALANCE.prestige.step).toFixed(1)}`, next: `x${mult.toFixed(1)}`, gems: BALANCE.prestige.crystals })),
        moveBtn)));
    return wrap;
  }

  // ---------- settings ----------
  openSettings() {
    analytics.log('ui_settings_open');
    this.open('settings', t('ui.settings'), GEAR_SVG, this.settingsBody(), { pause: true, cls: 'settings' });
  }

  private settingsBody(): HTMLElement {
    const s = this.w.s.settings;
    const set = <K extends keyof Settings>(k: K, v: Settings[K]) => {
      s[k] = v;
      if (k === 'musicOn' || k === 'sfxOn') this.renderMute();
      analytics.log('setting_change', { key: k, value: v as unknown as string });
      this.host.applySettings();
    };
    const slider = (key: 'master' | 'music' | 'sfx') => {
      const val = h('span', { class: 'val' }, String(s[key]));
      const input = h('input', { type: 'range', min: 0, max: 100, value: s[key], 'aria-label': t(`set.${key}`) }) as HTMLInputElement;
      input.addEventListener('input', () => { val.textContent = input.value; set(key, Number(input.value)); });
      return h('label', { class: 'row' }, h('span', {}, t(`set.${key}`)), input, val);
    };
    const toggle = (key: 'musicOn' | 'sfxOn' | 'shadows' | 'reduceMotion' | 'vibration' | 'leftHanded' | 'largeText', label: string) => {
      const b = h('button', { class: `switch ${s[key] ? 'on' : ''}`, role: 'switch', 'aria-checked': String(s[key]), 'aria-label': label }, h('i'));
      b.addEventListener('click', () => { set(key, !s[key]); b.classList.toggle('on', s[key] as boolean); b.setAttribute('aria-checked', String(s[key])); this.host.sfx('click'); });
      return h('div', { class: 'row' }, h('span', {}, label), b);
    };
    const seg = <T extends string | number>(opts: { v: T; label: string }[], cur: T, on: (v: T) => void) => {
      const wrap = h('div', { class: 'seg' });
      for (const o of opts) {
        wrap.append(h('button', { class: o.v === cur ? 'on' : '', onclick: () => { on(o.v); this.host.sfx('click'); this.refreshSettings(); } }, o.label));
      }
      return wrap;
    };
    const section = (key: string) => h('h3', {}, t(key));

    const resetBtn = h('button', { class: 'danger' }, t('set.reset'));
    let armed = 0;
    resetBtn.addEventListener('click', () => {
      armed++;
      if (armed === 1) { resetBtn.textContent = t('set.resetConfirm'); resetBtn.classList.add('armed'); }
      else this.host.resetProgress();
    });

    const muted = this.host.platformMuted() ? h('div', { class: 'note' }, t('set.platformMuted')) : null;
    const auto = s.quality === 'auto' ? ` (${t(`q.${s.autoQuality}`)})` : '';

    return h('div', {},
      section('set.sound'), muted, slider('music'), slider('sfx'),
      toggle('musicOn', t('set.musicOn')), toggle('sfxOn', t('set.sfxOn')),
      section('set.graphics'),
      seg<Quality>((['auto', 'low', 'medium', 'high'] as Quality[]).map((q) => ({ v: q, label: t(`q.${q}`) + (q === 'auto' ? auto : '') })), s.quality, (v) => set('quality', v)),
      seg<number>([{ v: 30, label: '30 FPS' }, { v: 60, label: '60 FPS' }], s.fps, (v) => set('fps', v as 30 | 60)),
      h('div', { class: 'row' }, h('span', {}, t('set.particles')),
        seg<Settings['particles']>([{ v: 'low', label: t('q.low') }, { v: 'medium', label: t('q.medium') }, { v: 'high', label: t('q.high') }], s.particles, (v) => set('particles', v))),
      h('div', { class: 'row' }, h('span', {}, t('set.resolution')),
        seg<number>([{ v: 0.6, label: '60%' }, { v: 0.8, label: '80%' }, { v: 1, label: '100%' }], s.resolution, (v) => set('resolution', v))),
      toggle('shadows', t('set.shadows')),
      ...(__PLAYGAMA__ && !this.host.isTouch() ? [] : [
        section('set.controls'),
        seg<Settings['joystick']>([{ v: 'floating', label: t('set.floating') }, { v: 'fixed', label: t('set.fixed') }], s.joystick, (v) => set('joystick', v)),
        toggle('leftHanded', t('set.leftHanded')),
        toggle('vibration', t('set.vibration')),
      ]),
      __PLAYGAMA__ ? h('h3', {}, `:ic-globe: ${t('set.language')}`) : section('set.language'),
      h('div', { class: 'langs' }, ...LANGUAGES.map((l) => h('button', {
        class: l.code === getLanguage() ? 'on' : '', lang: l.code,
        onclick: () => { s.lang = l.code; this.host.setLanguage(l.code); this.host.applySettings(); },
      }, l.native))),
      section('set.access'),
      toggle('reduceMotion', t('set.reduceMotion')),
      toggle('largeText', t('set.largeText')),
      section('set.data'),
      h('div', { class: 'row foot' }, resetBtn, h('small', {}, `${__PLAYGAMA__ ? 'Harvest Lane · ' : ''}${t('set.version')} ${this.host.version}`)),
      h('small', { class: 'credits' }, t('set.credits')),
    );
  }

  private refreshSettings() {
    const body = this.modal?.querySelector('.panel-body');
    if (!body) return;
    const sc = body.scrollTop;
    body.replaceChildren(this.settingsBody());
    body.scrollTop = sc;
  }

  // ---------- bonuses ----------
  openBonuses() {
    analytics.log('bonus_offer', { placement: 'menu' });
    this.open('bonuses', t('ui.bonus'), '▶', this.bonusesBody(), { cls: 'bonuses' });
  }

  private bonusesBody(): HTMLElement {
    const list = h('div', { class: 'cards' });
    const items: { id: BonusId; icon: string }[] = [
      { id: 'income2x', icon: '💰' }, { id: 'superSpeed', icon: '⚡' }, { id: 'tempHelper', icon: '🧑‍🌾' }, { id: 'wheel', icon: '🎡' },
    ];
    for (const it of items.filter((i) => BONUSES.includes(i.id))) {
      const wait = this.host.bonusReadyIn(it.id);
      const active = this.w.s.active[it.id] ?? 0;
      const label = active > 0 ? `${t('ui.active')} ${fmtTime(active)}` : wait > 0 ? fmtTime(wait) : watchLabel();
      list.append(h('div', { class: 'card promo' },
        h('div', { class: 'avatar', html: it.icon }),
        h('div', { class: 'lines' }, h('b', {}, t(`bonus.${it.id}.title`)), h('small', {}, t(`bonus.${it.id}.desc`))),
        h('button', { class: `watch ${wait > 0 || active > 0 ? 'off' : ''}`, onclick: () => { if (wait <= 0 && active <= 0) void this.host.activateBonus(it.id); } }, label)));
    }
    return list;
  }

  // ---------- offline / daily / wheel / ad ----------
  showOffline(seconds: number, amount: number, adsAvailable: boolean, onClaim: (double: boolean) => Promise<boolean>) {
    const coins = h('div', { class: 'coins-anim' }, ...Array.from({ length: 6 }, (_, i) => h('span', { class: 'coin big', style: `--i:${i}` })));
    const busy = { v: false };
    const claim = async (double: boolean) => {
      if (busy.v) return;
      busy.v = true;
      const ok = await onClaim(double);
      busy.v = false;
      if (ok) this.close();
    };
    const body = h('div', { class: 'center' },
      h('h2', { class: 'title' }, t('offline.title')),
      h('small', {}, t('offline.sub', { time: fmtDuration(seconds) })),
      coins,
      h('div', { class: 'big-amount' }, coin(), `+${fmt(amount)}`),
      adsAvailable ? h('button', { class: 'cta', onclick: () => void claim(true) }, `▶ ${t(__PLAYGAMA__ ? 'offline.claim2xAd' : 'offline.claim2x')}`, h('span', { class: 'pill' }, fmt(amount * 2))) : null,
      h('button', { class: 'secondary', onclick: () => void claim(false) }, t('offline.claim', { n: fmt(amount) })),
      h('small', { class: 'note' }, t('offline.limit', { time: fmtDuration(eco.offlineLimitSec(this.w.s)) })),
    );
    this.open('offline', t('offline.title'), '🌙', body, { pause: true, closable: false, cls: 'offline' });
  }

  showDaily(streakDay: number, onClaim: () => void) {
    const days = h('div', { class: 'days' }, ...BALANCE.daily.rewards.map((r, i) =>
      h('div', { class: `day ${i < streakDay ? 'past' : i === streakDay ? 'today' : ''}` }, h('small', {}, t('daily.day', { n: i + 1 })), coin(), h('b', {}, fmt(r)), eco.dailyCrystals(i) ? h('small', { class: 'gem' }, `💎+${eco.dailyCrystals(i)}`) : '')));
    const body = h('div', { class: 'center' }, h('h2', { class: 'title' }, t('daily.title')), h('small', {}, t('daily.sub')), days,
      h('button', { class: 'cta', onclick: () => { onClaim(); this.close(); } }, t('daily.claim', { n: fmt(eco.dailyReward(streakDay)) })));
    this.open('daily', t('daily.title'), '🎁', body, { pause: true, closable: false, cls: 'daily' });
  }

  showWheel(prizes: string[], spin: () => number, onDone: (i: number) => void) {
    const n = prizes.length;
    const wheel = h('div', { class: 'wheel' }, ...prizes.map((p, i) => h('div', { class: 'slice', style: `--a:${(360 / n) * i}deg;--n:${n}` }, h('span', {}, p))));
    const pointer = h('div', { class: 'wheel-ptr' }, '▼');
    const btn = h('button', { class: 'cta' }, t('wheel.spin'));
    btn.addEventListener('click', () => {
      btn.setAttribute('disabled', '');
      const idx = spin();
      const turns = 5 * 360 + (360 - (360 / n) * idx - 180 / n);
      wheel.style.transform = `rotate(${turns}deg)`;
      timers.after(3300, () => { onDone(idx); this.close(); });
    });
    this.open('wheel', t('bonus.wheel.title'), '🎡', h('div', { class: 'center' }, h('div', { class: 'wheel-wrap' }, pointer, wheel), btn), { pause: true, closable: false });
  }

  /** MockAds: a countdown in place of a real ad. Closing early gives no reward. */
  showMockAd(seconds: number): Promise<boolean> {
    return new Promise((resolve) => {
      const left = h('b', { class: 'count' }, String(seconds));
      const wrap = h('div', { class: 'mock-ad' }, h('small', {}, t('ad.mock')), left,
        h('button', { class: 'secondary', onclick: () => { clearInterval(id); wrap.remove(); this.host.setPaused('ad', false); resolve(false); } }, t('ui.close')));
      this.root.append(wrap);
      this.host.setPaused('ad', true);
      let n = seconds;
      const id = window.setInterval(() => {
        n--;
        left.textContent = String(n);
        if (n <= 0) { clearInterval(id); wrap.remove(); this.host.setPaused('ad', false); resolve(true); }
      }, 1000);
    });
  }

  dailyDue(): boolean {
    const d = this.w.s.daily;
    return d.lastClaimDay !== dayIndex(Date.now());
  }
}

function prevZone(id: string): string {
  const i = BALANCE.zones.findIndex((z) => z.unlocks.includes(id));
  return BALANCE.zones[Math.max(0, i - 1)]?.id ?? BALANCE.zones[0].id;
}

function coinHtml() { return '<span class="coin"></span>'; }

const ITEM_AV: Record<string, string> = {
  tomato: '🍅', corn: '🌽', egg: '🐔', milk: '🐄', truffle: '🐷', juice: '🧃', cheese: '🧀', pie: '🥧',
  honey: '🐝', apple: '🍎', cider: '🍾', icecream: '🍦', wheat: '🌾', flour: '🌾', bread: '🍞', pumpkin: '🎃', gingerbread: '🍪', fish: '🎣', smoked: own('smokehouse', '🔥'),
  carrot: '🥕', potato: '🥔', chips: '🍟', cucumber: '🥒', pickles: '🫙', strawberry: '🍓', jam: '🍓', cabbage: '🥬', salad: '🥗', burger: '🍔',
};
const STALL_AV: Record<string, string> = { veg: '🥕', dairy: '🥛', food: '🍽️', sea: '🐟' };

function person(body: string, hat: string) {
  return `<svg viewBox="0 0 40 40"><circle cx="20" cy="13" r="8" fill="#f6c9a6"/><path d="M11 12a9 7 0 0 1 18 0z" fill="${hat}"/><rect x="11" y="21" width="18" height="16" rx="8" fill="${body}"/></svg>`;
}
const SIL = '<svg viewBox="0 0 40 40"><circle cx="20" cy="13" r="8" fill="#2e3a44"/><rect x="11" y="21" width="18" height="16" rx="8" fill="#2e3a44"/></svg>';
const GEAR_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';
const UP_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V6M6 12l6-6 6 6M5 21h14"/></svg>';

export { ADS_MODE };
export type { Role };
