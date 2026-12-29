const WINDOW_MS = 30_000;
const at = (sorted: number[], q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Collects frame times of active play and returns one summary about every 30 seconds (Playgama's `performance_sample`). */
export class PerfSampler {
  private prev = 0;
  private start = 0;
  private active = 0;
  private times: number[] = [];
  private secTime = 0;
  private secFrames = 0;
  private fps: number[] = [];

  /** The next frame does not count: the game was paused or hidden before it. */
  skip() { this.prev = 0; }

  frame(ts: number, targetFps: number): Record<string, number> | null {
    if (!this.start) this.start = ts;
    const gap = ts - this.prev;
    const first = !this.prev;
    this.prev = ts;
    if (first || gap <= 0) return null;
    this.times.push(gap);
    this.active += gap;
    this.secTime += gap;
    this.secFrames++;
    if (this.secTime >= 1000) {
      this.fps.push(this.secFrames * 1000 / this.secTime);
      this.secTime = this.secFrames = 0;
    }
    if (this.active < WINDOW_MS) return null;
    const t = this.times.sort((a, b) => a - b), f = this.fps.sort((a, b) => a - b);
    const over = (ms: number) => t.filter((x) => x > ms).length;
    const sample = {
      target_fps: targetFps, window_ms: Math.round(ts - this.start), active_ms: Math.round(this.active), frame_count: t.length,
      fps_avg: r1(t.length * 1000 / this.active), fps_p10: r1(at(f, 0.1)),
      frame_time_p50_ms: r1(at(t, 0.5)), frame_time_p95_ms: r1(at(t, 0.95)), frame_time_p99_ms: r1(at(t, 0.99)), frame_time_max_ms: r1(t[t.length - 1]),
      frames_over_50ms: over(50), frames_over_100ms: over(100), frames_over_250ms: over(250), frames_over_500ms: over(500), frames_over_1000ms: over(1000),
    };
    this.start = ts;
    this.active = this.secTime = this.secFrames = 0;
    this.times = [];
    this.fps = [];
    return sample;
  }
}
