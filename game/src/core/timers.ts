/** setTimeout that can be frozen: Playables' onPause must stop everything, pending timers included. */
interface Timer { cb: () => void; left: number; startedAt: number; handle: ReturnType<typeof setTimeout> | null }

export class Timers {
  private items = new Set<Timer>();
  private paused = false;

  /** Runs `cb` after `ms` of unpaused time. Returns a cancel function. */
  after(ms: number, cb: () => void): () => void {
    const it: Timer = { cb, left: ms, startedAt: 0, handle: null };
    this.items.add(it);
    if (!this.paused) this.start(it);
    return () => { if (it.handle !== null) clearTimeout(it.handle); this.items.delete(it); };
  }

  pause() {
    if (this.paused) return;
    this.paused = true;
    for (const it of this.items) {
      if (it.handle !== null) clearTimeout(it.handle);
      it.handle = null;
      it.left = Math.max(0, it.left - (performance.now() - it.startedAt));
    }
  }

  resume() {
    if (!this.paused) return;
    this.paused = false;
    for (const it of this.items) this.start(it);
  }

  private start(it: Timer) {
    it.startedAt = performance.now();
    it.handle = setTimeout(() => { this.items.delete(it); it.cb(); }, it.left);
  }
}

export const timers = new Timers();
