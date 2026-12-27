import type { PlatformService } from '../platform/PlatformService';
import { analytics } from './analytics';

/** Every rewarded offer goes through this one interface, so ads can be swapped or switched off. */
export interface RewardedAds {
  readonly enabled: boolean;
  isAvailable(placement: string): boolean;
  show(placement: string): Promise<{ rewarded: boolean }>;
}

async function tracked(placement: string, run: () => Promise<boolean>): Promise<{ rewarded: boolean }> {
  analytics.log('ad_start', { placement });
  try {
    const rewarded = await run();
    analytics.log(rewarded ? 'ad_complete' : 'ad_skipped', { placement });
    if (rewarded) analytics.log('ad_reward', { placement });
    return { rewarded };
  } catch (e) {
    analytics.log('ad_error', { placement, error: String(e) });
    return { rewarded: false };
  }
}

export class PlatformAds implements RewardedAds {
  readonly enabled = true;
  constructor(private platform: PlatformService) {}
  isAvailable() { return typeof this.platform.showRewardedAd === 'function'; }
  show(placement: string) { return tracked(placement, () => this.platform.showRewardedAd!(placement)); }
}

/** Development stand-in: a short countdown screen instead of a real ad. */
export class MockAds implements RewardedAds {
  readonly enabled = true;
  constructor(private seconds: number, private present: (seconds: number) => Promise<boolean>) {}
  isAvailable() { return true; }
  show(placement: string) { return tracked(placement, () => this.present(this.seconds)); }
}

/** No ads on this platform: bonus buttons are hidden and the game stays complete. */
export class NoAds implements RewardedAds {
  readonly enabled = false;
  isAvailable() { return false; }
  async show() { return { rewarded: false }; }
}

export function createAds(
  platform: PlatformService, mode: string, mockSeconds: number, present: (s: number) => Promise<boolean>,
): RewardedAds {
  if (mode === 'none') return new NoAds();
  if (__PLAYGAMA__ || platform.name === 'youtube') return platform.showRewardedAd ? new PlatformAds(platform) : new NoAds();
  return new MockAds(mockSeconds, present);
}
