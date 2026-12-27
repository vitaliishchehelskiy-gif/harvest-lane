/**
 * The only place that knows about the host platform.
 * Release: YouTube Playables SDK (global `ytgame`). Development: a browser stub with the same methods.
 * Verify method names against the current Playables docs before release.
 */
export interface PlatformService {
  readonly name: string;
  firstFrameReady(): void;
  gameReady(): void;
  loadData(): Promise<string>;
  saveData(data: string): Promise<void>;
  getLanguage(): Promise<string | null>;
  isAudioEnabled(): boolean;
  onAudioEnabledChange(cb: (enabled: boolean) => void): void;
  onPause(cb: () => void): void;
  onResume(cb: () => void): void;
  sendScore(value: number): void;
  logError(message: string): void;
  /** Optional rewarded-ad hook; undefined when the platform has none. */
  showRewardedAd?(placement: string): Promise<boolean>;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window { ytgame?: any }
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

export function createPlatform(): PlatformService {
  const yt = window.ytgame;
  if (yt && yt.IN_PLAYABLES_ENV) return new YouTubePlatform(yt);
  return new BrowserPlatform();
}
