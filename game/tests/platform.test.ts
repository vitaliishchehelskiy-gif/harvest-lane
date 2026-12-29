import { afterEach, describe, expect, it, vi } from 'vitest';
import { PerfSampler } from '../src/services/perf';
import { Timers } from '../src/core/timers';
import { bestScore, migrate, newState, prestigeState } from '../src/game/state';
import { BridgePlatform, CrazyGamesPlatform, createPlatform } from '../src/platform/PlatformService';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const sdk = (game: object, sendScore = vi.fn(async () => {})) => {
  vi.stubGlobal('window', { ytgame: { IN_PLAYABLES_ENV: true, game, system: {}, engagement: { sendScore } } });
  return createPlatform();
};

describe('Playables platform', () => {
  it('never saves before a successful load', async () => {
    const saveData = vi.fn(async () => {});
    const loadData = vi.fn().mockRejectedValueOnce(new Error('net')).mockResolvedValue('');
    const p = sdk({ loadData, saveData });
    await expect(p.loadData()).rejects.toThrow();
    await expect(p.saveData('x')).rejects.toThrow();
    expect(saveData).not.toHaveBeenCalled();
    await p.loadData();
    await p.saveData('x');
    expect(saveData).toHaveBeenCalledWith('x');
  });

  it('sends whole scores, and only when they grow', () => {
    const sendScore = vi.fn(async () => {});
    const p = sdk({}, sendScore);
    [10.7, 10, 5, 12].forEach((v) => p.sendScore(v));
    expect(sendScore.mock.calls).toEqual([[{ value: 10 }], [{ value: 12 }]]);
  });
});

describe('Playgama Bridge platform', () => {
  const bridge = (storage: object = {}) => {
    const listeners: Record<string, ((v: any) => void)[]> = {};
    const bus = {
      on: (e: string, f: (v: any) => void) => { (listeners[e] ??= []).push(f); },
      off: (e: string, f: (v: any) => void) => { listeners[e] = (listeners[e] ?? []).filter((x) => x !== f); },
    };
    const b = {
      EVENT_NAME: { REWARDED_STATE_CHANGED: 'rewarded', PAUSE_STATE_CHANGED: 'pause', AUDIO_STATE_CHANGED: 'audio' },
      storage, platform: { ...bus, isPaused: false },
      advertisement: { ...bus, isRewardedSupported: true, isInterstitialSupported: true, showRewarded: vi.fn(), showInterstitial: vi.fn() },
    };
    return { b, p: new BridgePlatform(b), emit: (e: string, v: unknown) => [...(listeners[e] ?? [])].forEach((f) => f(v)), listeners };
  };

  it('never saves before a successful load', async () => {
    const set = vi.fn(async () => {});
    const { p } = bridge({ get: vi.fn().mockRejectedValueOnce(new Error('net')).mockResolvedValue(null), set });
    await expect(p.loadData()).rejects.toThrow();
    await expect(p.saveData('x')).rejects.toThrow();
    expect(await p.loadData()).toBe('');
    await p.saveData('x');
    expect(set.mock.calls).toEqual([['save', 'x']]);
  });

  it('rewards only a video watched to the end, one at a time', async () => {
    const { b, p, emit, listeners } = bridge();
    const play = async (...states: string[]) => { const r = p.showRewardedAd!('x'); states.forEach((s) => emit('rewarded', s)); return r; };
    expect(await play('loading', 'opened', 'rewarded', 'closed')).toBe(true);
    expect(await play('opened', 'closed')).toBe(false);
    expect(await play('failed')).toBe(false);
    const open = p.showRewardedAd!('x');
    expect(await p.showRewardedAd!('y')).toBe(false);
    p.showInterstitialAd('menu_closed');
    expect(b.advertisement.showInterstitial).not.toHaveBeenCalled();
    emit('rewarded', 'failed');
    await open;
    expect(listeners.rewarded).toEqual([]);
  });

  it('sets the version before the bridge starts, and statistics never throw', async () => {
    const { b, p } = bridge();
    const seen: unknown[] = [];
    Object.assign(b, { initialize: async () => { seen.push((b as any).gameVersion); } });
    await p.init('9.9');
    expect(seen).toEqual(['9.9']);
    expect(() => p.track('x', { a: 1 })).not.toThrow();
  });

  it('reports a pause that began before the game listened', () => {
    const { b, p, emit } = bridge();
    b.platform.isPaused = true;
    const pause = vi.fn(), resume = vi.fn();
    p.onPause(pause); p.onResume(resume);
    expect(pause).toHaveBeenCalledTimes(1);
    emit('pause', false);
    expect(resume).toHaveBeenCalledTimes(1);
    expect(pause).toHaveBeenCalledTimes(1);
  });
});

describe('performance sample', () => {
  it('sums up 30 seconds of play and leaves pauses out', () => {
    const perf = new PerfSampler();
    let ts = 1000, out: Record<string, number> | null = null;
    for (let i = 0; i < 900; i++) { out = perf.frame(ts += 20, 60); expect(out).toBeNull(); }
    perf.skip();
    ts += 60_000;
    while (!out) out = perf.frame(ts += 20, 60);
    expect(out).toMatchObject({ target_fps: 60, fps_avg: 50, fps_p10: 50, frame_time_max_ms: 20, frames_over_50ms: 0, active_ms: 30_000 });
    expect(out.window_ms).toBeGreaterThan(90_000);
    expect(perf.frame(ts + 20, 60)).toBeNull();
  });
});

describe('best score', () => {
  it('survives a move and is derived for saves that predate it', () => {
    const s = newState();
    s.totalEarned = 500.5;
    expect(bestScore(s)).toBe(500);
    s.bestScore = 900;
    expect(prestigeState(s).bestScore).toBe(900);
    const { bestScore: _, ...old } = newState();
    expect(bestScore(migrate({ ...old, totalEarned: 70 })!)).toBe(70);
  });
});

describe('timers', () => {
  it('stop while paused and finish the remaining time after resume', () => {
    vi.useFakeTimers();
    const t = new Timers();
    const cb = vi.fn();
    t.after(1000, cb);
    vi.advanceTimersByTime(600);
    t.pause();
    vi.advanceTimersByTime(5000);
    expect(cb).not.toHaveBeenCalled();
    t.resume();
    vi.advanceTimersByTime(399);
    expect(cb).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(cb).toHaveBeenCalledTimes(1);
  });
});

describe('CrazyGames platform', () => {
  const make = () => {
    const store = new Map<string, string>();
    const game = {
      settings: { muteAudio: false }, addSettingsChangeListener: vi.fn(),
      loadingStart: vi.fn(), loadingStop: vi.fn(), gameplayStart: vi.fn(), gameplayStop: vi.fn(),
    };
    const data = { getItem: vi.fn((k: string) => store.get(k) ?? null), setItem: vi.fn((k: string, v: string) => { store.set(k, v); }) };
    const sdk = { init: vi.fn(async () => {}), game, data, user: { systemInfo: { locale: 'ru-RU', device: { type: 'tablet' } } } };
    return { sdk, game, data, p: new CrazyGamesPlatform(sdk) as import('../src/platform/PlatformService').PlatformService };
  };

  it('never saves before a successful load', async () => {
    const { p, data } = make();
    data.getItem.mockImplementationOnce(() => { throw new Error('net'); });
    await expect(p.loadData()).rejects.toThrow();
    await expect(p.saveData('x')).rejects.toThrow();
    expect(await p.loadData()).toBe('');
    await p.saveData('x');
    expect(await p.loadData()).toBe('x');
  });

  it('reports each start and stop of the gameplay once', () => {
    const { p, game } = make();
    [true, true, false, false, true].forEach((on) => p.gameplay!(on));
    expect(game.gameplayStart).toHaveBeenCalledTimes(2);
    expect(game.gameplayStop).toHaveBeenCalledTimes(1);
  });

  it('follows the mute setting, locale and device of the site, and offers no ads', async () => {
    const { p, game } = make();
    const on = vi.fn();
    p.onAudioEnabledChange(on);
    game.addSettingsChangeListener.mock.calls[0][0]({ muteAudio: true });
    expect(on).toHaveBeenCalledWith(false);
    game.settings.muteAudio = true;
    expect(p.isAudioEnabled()).toBe(false);
    expect([await p.getLanguage(), p.deviceType, p.showRewardedAd]).toEqual(['ru-RU', 'tablet', undefined]);
  });
});
