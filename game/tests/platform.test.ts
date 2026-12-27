import { afterEach, describe, expect, it, vi } from 'vitest';
import { Timers } from '../src/core/timers';
import { bestScore, migrate, newState, prestigeState } from '../src/game/state';
import { createPlatform } from '../src/platform/PlatformService';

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
