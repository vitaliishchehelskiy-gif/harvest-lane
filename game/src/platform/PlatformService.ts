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
  async loadData() { return (await this.yt.game.loadData?.()) ?? ''; }
  async saveData(data: string) { await this.yt.game.saveData?.(data); }
  async getLanguage() {
    try { return (await this.yt.system.getLanguage?.()) ?? null; } catch { return null; }
  }
  isAudioEnabled() { return this.yt.system.isAudioEnabled?.() ?? true; }
  onAudioEnabledChange(cb: (e: boolean) => void) { this.yt.system.onAudioEnabledChange?.(cb); }
  onPause(cb: () => void) { this.yt.system.onPause?.(cb); }
  onResume(cb: () => void) { this.yt.system.onResume?.(cb); }
  sendScore(value: number) { this.yt.engagement?.sendScore?.({ value: Math.floor(value) }); }
  logError(message: string) { this.yt.health?.logError?.(message); }
  get showRewardedAd() {
    const fn = this.yt.ads?.requestRewardedAd;
    if (typeof fn !== 'function') return undefined;
    return async (placement: string) => {
      try { const r = await fn.call(this.yt.ads, placement); return r !== false; } catch { return false; }
    };
  }
}

const SAVE_KEY = 'harvest-lane-save';

/** Dev stub: localStorage saves, document visibility as pause, browser language. */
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
  async getLanguage() { return null; }
  isAudioEnabled() { return true; }
  onAudioEnabledChange() { /* browser has no platform mute */ }
  onPause() { /* handled via visibilitychange in main */ }
  onResume() { /* handled via visibilitychange in main */ }
  sendScore() { /* no-op */ }
  logError(message: string) { console.error('[platform]', message); }
}

export function createPlatform(): PlatformService {
  const yt = window.ytgame;
  if (yt && yt.IN_PLAYABLES_ENV) return new YouTubePlatform(yt);
  return new BrowserPlatform();
}
