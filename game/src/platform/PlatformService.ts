/**
 * The only place that knows about the host platform.
 * Release: YouTube Playables SDK (global `ytgame`), in the Playgama build Playgama Bridge (global `bridge`),
 * in the CrazyGames build the CrazyGames SDK v3 (global `CrazyGames.SDK`).
 * Development: a browser stub with the same methods.
 * Verify method names against the current Playables docs before release.
 */
export interface PlatformService {
  readonly name: string;
  /** Must finish before anything else is used, loaded or drawn. */
  init?(version: string): Promise<void>;
  /** Share of the game that is loaded, 0..1. */
  loadProgress?(share: number): void;
  /** What the host says the player holds; undefined when it does not tell. */
  readonly deviceType?: 'mobile' | 'tablet' | 'desktop' | 'tv';
  firstFrameReady(): void;
  gameReady(): void;
  /** The player starts playing, or stops because a menu opened. */
  gameplay?(active: boolean): void;
  loadData(): Promise<string>;
  saveData(data: string): Promise<void>;
  /** Pushes buffered saves out before the page goes away. */
  flush?(): Promise<void>;
  getLanguage(): Promise<string | null>;
  isAudioEnabled(): boolean;
  onAudioEnabledChange(cb: (enabled: boolean) => void): void;
  onPause(cb: () => void): void;
  onResume(cb: () => void): void;
  sendScore(value: number): void;
  logError(message: string): void;
  /** Anonymous game statistics, where the host collects them. Names are fixed, changing values go into the data. */
  track?(name: string, data: Record<string, string | number | boolean>): void;
  /** Optional rewarded-ad hook; undefined when the platform has none. */
  showRewardedAd?(placement: string): Promise<boolean>;
  /** Optional full-screen ad for a natural pause; how often it really appears is up to the platform. */
  showInterstitialAd?(placement: string): void;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window { ytgame?: any; CrazyGames?: any }
}

class YouTubePlatform implements PlatformService {
  readonly name = 'youtube';
  constructor(private yt: any) {}
  firstFrameReady() { this.yt.game.firstFrameReady?.(); }
  gameReady() { this.yt.game.gameReady?.(); }
  private loaded = false;
  async loadData() {
    const data = (await this.yt.game.loadData()) ?? '';
    this.loaded = true;
    return data;
  }
  /** Saving is allowed only after a successful load, or it could overwrite existing progress. */
  async saveData(data: string) {
    if (!this.loaded) throw new Error('save data was not loaded');
    await this.yt.game.saveData(data);
  }
  async getLanguage() {
    try { return (await this.yt.system.getLanguage?.()) ?? null; } catch { return null; }
  }
  isAudioEnabled() { return this.yt.system.isAudioEnabled?.() ?? true; }
  onAudioEnabledChange(cb: (e: boolean) => void) { this.yt.system.onAudioEnabledChange?.(cb); }
  onPause(cb: () => void) { this.yt.system.onPause?.(cb); }
  onResume(cb: () => void) { this.yt.system.onResume?.(cb); }
  private bestSent = -1;
  sendScore(value: number) {
    const v = Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(value)));
    if (v <= this.bestSent) return;
    this.bestSent = v;
    void Promise.resolve(this.yt.engagement?.sendScore?.({ value: v })).catch(() => { this.bestSent = -1; });
  }
  logError(message: string) { this.yt.health?.logError?.(message); }
  get showRewardedAd() {
    const fn = this.yt.ads?.requestRewardedAd;
    if (typeof fn !== 'function') return undefined;
    return async (placement: string) => {
      try { const r = await fn.call(this.yt.ads, placement); return r === true; } catch { return false; }
    };
  }
}

/** Playgama Bridge: one SDK in front of all the platforms Playgama publishes to. */
export class BridgePlatform implements PlatformService {
  readonly name = 'playgama';
  private loaded = false;
  private adBusy = false;
  constructor(private b: any) {}

  async init(version: string) {
    this.b.gameVersion = version; // before initialize, so that every error report carries it
    await this.b.initialize();
  }
  track(name: string, data: Record<string, string | number | boolean>) {
    try { this.b.analytics.send(name, data); } catch { /* statistics must never disturb the game */ }
  }
  loadProgress(share: number) { this.b.setGameLoadingProgress(Math.round(Math.min(1, Math.max(0, share)) * 100)); }
  get deviceType() { return this.b.device.type; }
  firstFrameReady() { /* Bridge has one message, sent by gameReady */ }
  gameReady() { this.message('game_ready'); }
  private message(name: string) { void Promise.resolve(this.b.platform.sendMessage(name)).catch(() => {}); }

  async loadData() {
    // `false`: the save is a string, it must not come back parsed.
    const data = await this.b.storage.get('save', false);
    this.loaded = true;
    if (data === null || data === undefined) return '';
    return typeof data === 'string' ? data : JSON.stringify(data);
  }
  /** Saving is allowed only after a successful load, or it could overwrite existing progress. */
  async saveData(data: string) {
    if (!this.loaded) throw new Error('save data was not loaded');
    await this.b.storage.set('save', data);
  }
  async flush() { await this.b.storage.flush?.(); }

  async getLanguage() { return this.b.platform.language ?? null; }
  isAudioEnabled() { return this.b.platform.isAudioEnabled !== false; }
  onAudioEnabledChange(cb: (e: boolean) => void) { this.b.platform.on(this.b.EVENT_NAME.AUDIO_STATE_CHANGED, cb); }
  onPause(cb: () => void) {
    this.b.platform.on(this.b.EVENT_NAME.PAUSE_STATE_CHANGED, (paused: boolean) => { if (paused) cb(); });
    if (this.b.platform.isPaused) cb();
  }
  onResume(cb: () => void) {
    this.b.platform.on(this.b.EVENT_NAME.PAUSE_STATE_CHANGED, (paused: boolean) => { if (!paused) cb(); });
  }
  sendScore() { /* no leaderboard */ }
  logError(message: string) { console.error('[harvest-lane]', message); }

  get showRewardedAd() {
    const ads = this.b.advertisement;
    if (!ads.isRewardedSupported) return undefined;
    return (placement: string) => new Promise<boolean>((resolve) => {
      if (this.adBusy) { resolve(false); return; }
      this.adBusy = true;
      const event = this.b.EVENT_NAME.REWARDED_STATE_CHANGED;
      let rewarded = false;
      const onState = (state: string) => {
        if (state === 'rewarded') rewarded = true;
        if (state !== 'closed' && state !== 'failed') return;
        ads.off(event, onState);
        this.adBusy = false;
        resolve(rewarded);
      };
      ads.on(event, onState);
      ads.showRewarded(placement);
    });
  }
  showInterstitialAd(placement: string) {
    const ads = this.b.advertisement;
    if (ads.isInterstitialSupported && !this.adBusy) ads.showInterstitial(placement);
  }
}

const SAVE_KEY = 'harvest-lane-save';

/**
 * Stand-in used only outside YouTube Playables (local dev, the GitHub Pages demo).
 * Inside Playables none of this runs: saves, pause and language come from the SDK only.
 */
class BrowserPlatform implements PlatformService {
  readonly name = 'browser';
  firstFrameReady() { console.info('[platform] firstFrameReady'); }
  gameReady() { console.info('[platform] gameReady'); }
  async loadData() {
    try { return localStorage.getItem(SAVE_KEY) ?? ''; } catch { return ''; }
  }
  async saveData(data: string) {
    try { localStorage.setItem(SAVE_KEY, data); } catch { /* storage full or blocked */ }
  }
  async getLanguage() { return new URLSearchParams(location.search).get('lang'); }
  isAudioEnabled() { return true; }
  onAudioEnabledChange() { /* browser has no platform mute */ }
  onPause(cb: () => void) { document.addEventListener('visibilitychange', () => { if (document.hidden) cb(); }); }
  onResume(cb: () => void) { document.addEventListener('visibilitychange', () => { if (!document.hidden) cb(); }); }
  sendScore() { /* no-op */ }
  logError(message: string) { console.error('[platform]', message); }
}

/**
 * CrazyGames, Basic Launch: ads are switched off there and offers without effect are not allowed, so this class has none
 * and the game hides every "watch ad" button.
 */
export class CrazyGamesPlatform implements PlatformService {
  readonly name = 'crazygames';
  private loaded = false;
  private playing = false;
  constructor(private sdk: any) {}

  async init() {
    await this.sdk.init();
    this.sdk.game.loadingStart();
  }
  get deviceType() { return this.sdk.user.systemInfo?.device?.type; }
  firstFrameReady() { /* CrazyGames measures loading up to the first gameplayStart */ }
  gameReady() { this.sdk.game.loadingStop(); }
  gameplay(active: boolean) {
    if (active === this.playing) return;
    this.playing = active;
    if (active) this.sdk.game.gameplayStart(); else this.sdk.game.gameplayStop();
  }

  async loadData() {
    const data = this.sdk.data.getItem('save') ?? '';
    this.loaded = true;
    return data;
  }
  /** Saving is allowed only after a successful load, or it could overwrite existing progress. */
  async saveData(data: string) {
    if (!this.loaded) throw new Error('save data was not loaded');
    this.sdk.data.setItem('save', data);
  }
  /** The SDK sends writes to the account about a second later and offers nothing to wait for. */
  async flush() { await new Promise((r) => setTimeout(r, 1500)); }

  async getLanguage() { return this.sdk.user.systemInfo?.locale ?? null; }
  isAudioEnabled() { return !this.sdk.game.settings?.muteAudio; }
  onAudioEnabledChange(cb: (e: boolean) => void) {
    this.sdk.game.addSettingsChangeListener((s: { muteAudio?: boolean }) => cb(!s.muteAudio));
  }
  onPause(cb: () => void) { document.addEventListener('visibilitychange', () => { if (document.hidden) cb(); }); }
  onResume(cb: () => void) { document.addEventListener('visibilitychange', () => { if (!document.hidden) cb(); }); }
  sendScore() { /* no leaderboard */ }
  logError(message: string) { console.error('[harvest-lane]', message); }
}

export function createPlatform(): PlatformService {
  // Without the SDK script (blocked or offline) the game still runs, saving in the browser.
  if (__CRAZYGAMES__) return window.CrazyGames?.SDK ? new CrazyGamesPlatform(window.CrazyGames.SDK) : new BrowserPlatform();
  if (__PORTAL__) return new BridgePlatform((window as any).bridge);
  const yt = window.ytgame;
  if (yt && yt.IN_PLAYABLES_ENV) return new YouTubePlatform(yt);
  return new BrowserPlatform();
}
