import type { Settings } from '../game/state';
import type { Sfx } from './audio';
import { loadAudio } from '../platform/files';

/** Loudness per effect, balanced against the music. */
const GAIN: Record<Sfx, number> = {
  pop: 0.6, coin: 0.6, tick: 0.3, place: 0.55, machine: 0.4, trash: 0.6, horn: 0.4, hungry: 0.45, feed: 0.5, step: 0.15,
  buy: 0.6, hire: 0.55, fanfare: 0.6, sad: 0.4, click: 0.35, craft: 0.3, sizzle: 0.3, bubble: 0.35, chop: 0.45, whir: 0.25, card: 0.7,
  golden: 0.6, scare: 0.6, caw: 0.45, bark: 0.45, order: 0.55, achievement: 0.65, rain: 0.25,
};
const NAMES = Object.keys(GAIN) as Sfx[];
/** Music stems of equal length, started together and faded in as the farm grows. */
const STEMS = ['base', 'warm', 'beat'];
const STEM_GAIN = [0.8, 0.8, 0.9];
/** Each music file is the loop plus this much of its own wrap-around on both sides (see tools/music.py). */
const PAD = 0.25;
const LOOP = 57.6;
const MAX_VOICES = 16;
const PENTA = [0, 2, 4, 7, 9];

/** The recorded soundtrack: compressed files from ./audio. Same interface as AudioService. */
export class SampleAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private files = new Map<string, ArrayBuffer>();
  private buffers = new Map<string, AudioBuffer>();
  private stems: GainNode[] = [];
  private voices = 0;
  private lastPlayed: Partial<Record<Sfx, number>> = {};
  private platformEnabled = true;
  private paused = false;
  private settings: Settings | null = null;
  private level = 1;

  get layers() { return this.level; }
  set layers(n: number) {
    this.level = n;
    this.stems.forEach((g, i) => g.gain.setTargetAtTime(i < n ? STEM_GAIN[i] : 0, this.ctx!.currentTime, 1.2));
  }

  /** Effects load with the game; the music follows in the background. A missing file only leaves its sound out. */
  async load(onProgress: (share: number) => void) {
    let done = 0;
    await Promise.all(NAMES.map(async (n) => { await this.fetchFile(n); onProgress(++done / NAMES.length); }));
    void Promise.all(STEMS.map((n) => this.fetchFile(`music-${n}`))).then(() => { if (this.ctx) void this.decodeMusic(); });
  }

  private async fetchFile(name: string) {
    try {
      const raw = await loadAudio(name);
      if (raw) this.files.set(name, raw);
    } catch { /* the game stays playable without this sound */ }
  }

  private async decode(name: string) {
    const raw = this.files.get(name);
    if (!raw || !this.ctx) return;
    this.files.delete(name);
    try { this.buffers.set(name, await this.ctx.decodeAudioData(raw)); } catch { /* unsupported file: stay silent */ }
  }

  private async decodeMusic() {
    if (this.stems.length || !STEMS.every((n) => this.files.has(`music-${n}`))) return;
    await Promise.all(STEMS.map((n) => this.decode(`music-${n}`)));
    if (this.stems.length || !STEMS.every((n) => this.buffers.has(`music-${n}`))) return;
    const ctx = this.ctx!, at = ctx.currentTime + 0.1;
    this.stems = STEMS.map((n, i) => {
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = this.buffers.get(`music-${n}`)!;
      src.loop = true;
      src.loopStart = PAD;
      src.loopEnd = PAD + LOOP;
      g.gain.value = i < this.level ? STEM_GAIN[i] : 0;
      src.connect(g).connect(this.musicBus);
      src.start(at, PAD);
      return g;
    });
  }

  /** The context starts only after the first touch or key press. */
  unlock() {
    if (this.ctx) { this.sync(); return; }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0;
    this.musicBus = this.ctx.createGain();
    this.sfxBus = this.ctx.createGain();
    this.musicBus.connect(this.master);
    this.sfxBus.connect(this.master);
    this.master.connect(this.ctx.destination);
    for (const n of NAMES) void this.decode(n);
    void this.decodeMusic();
    this.sync();
  }

  get started() { return this.ctx !== null; }
  get platformMuted() { return !this.platformEnabled; }

  setPlatformEnabled(on: boolean) { this.platformEnabled = on; this.sync(); }
  applySettings(s: Settings) { this.settings = s; this.applyVolumes(); }
  setPaused(on: boolean) { this.paused = on; this.sync(); }

  private applyVolumes() {
    if (!this.ctx || !this.settings) return;
    const s = this.settings, t = this.ctx.currentTime;
    this.master.gain.value = this.platformEnabled ? 0.9 : 0;
    this.musicBus.gain.setTargetAtTime(s.musicOn ? (s.music / 100) * 0.7 : 0, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(s.sfxOn ? s.sfx / 100 : 0, t, 0.03);
  }

  /** Runs the audio engine only while the game is neither paused nor muted by the platform. */
  private sync() {
    if (!this.ctx) return;
    this.applyVolumes();
    if (this.paused || !this.platformEnabled) void this.ctx.suspend(); else void this.ctx.resume();
  }

  /** `n` raises the pitch: each item in the stack sounds a step higher. */
  play(name: Sfx, n = 0) {
    if (!this.ctx || this.paused || !this.platformEnabled || this.voices >= MAX_VOICES) return;
    const buffer = this.buffers.get(name);
    const now = this.ctx.currentTime;
    // Merge repeats of the same sound within 35 ms.
    if (!buffer || (this.lastPlayed[name] ?? -1) > now - 0.035) return;
    this.lastPlayed[name] = now;
    const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
    src.buffer = buffer;
    if (name === 'pop' || name === 'place') src.playbackRate.value = Math.pow(2, (PENTA[n % 5] + Math.min(2, Math.floor(n / 5)) * 6) / 12);
    else if (name === 'tick') src.playbackRate.value = 1 + Math.min(n, 30) * 0.02;
    else if (name === 'step' || name === 'coin' || name === 'chop') src.playbackRate.value = 0.94 + Math.random() * 0.12;
    g.gain.value = GAIN[name];
    src.connect(g).connect(this.sfxBus);
    this.voices++;
    src.onended = () => { this.voices--; g.disconnect(); };
    src.start(now);
  }

  dispose() { void this.ctx?.close(); }
}
