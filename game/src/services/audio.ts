import type { Settings } from '../game/state';

export type Sfx = 'pop' | 'coin' | 'tick' | 'place' | 'machine' | 'trash' | 'horn' | 'hungry' | 'feed' | 'step' | 'buy' | 'hire' | 'fanfare' | 'sad' | 'click' | 'craft' | 'sizzle' | 'bubble' | 'chop' | 'whir' | 'card'
  | 'golden' | 'scare' | 'caw' | 'bark' | 'order' | 'achievement' | 'rain';

const MAX_VOICES = 16;
const PENTA = [0, 2, 4, 7, 9];
const BPM = 90;

/** Procedural WebAudio: no sound files. The context starts only after the first touch. */
export class AudioService {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private voices = 0;
  private lastPlayed: Partial<Record<Sfx, number>> = {};
  private platformEnabled = true;
  private paused = false;
  private settings: Settings | null = null;
  private musicTimer = 0;
  private nextNoteTime = 0;
  private step = 0;
  /** 0..3: bass, +arpeggio, +percussion as the farm grows. */
  layers = 1;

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
    this.applyVolumes();
    this.sync();
  }

  get started() { return this.ctx !== null; }
  get platformMuted() { return !this.platformEnabled; }

  setPlatformEnabled(on: boolean) { this.platformEnabled = on; this.sync(); }

  applySettings(s: Settings) { this.settings = s; this.applyVolumes(); }

  private applyVolumes() {
    if (!this.ctx || !this.settings) return;
    const s = this.settings;
    const t = this.ctx.currentTime;
    this.master.gain.value = this.platformEnabled ? 0.9 : 0;
    this.musicBus.gain.setTargetAtTime(s.musicOn ? (s.music / 100) * 0.35 : 0, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(s.sfxOn ? s.sfx / 100 : 0, t, 0.03);
  }

  setPaused(on: boolean) { this.paused = on; this.sync(); }

  /** Runs the audio engine only while the game is neither paused nor muted by the platform. */
  private sync() {
    if (!this.ctx) return;
    this.applyVolumes();
    if (this.paused || !this.platformEnabled) {
      clearInterval(this.musicTimer);
      this.musicTimer = 0;
      void this.ctx.suspend();
      return;
    }
    void this.ctx.resume();
    if (this.musicTimer) return;
    this.nextNoteTime = this.ctx.currentTime + 0.1;
    this.musicTimer = window.setInterval(() => this.scheduleMusic(), 100);
  }

  private tone(freq: number, start: number, dur: number, type: OscillatorType, vol: number, bus: GainNode, slideTo?: number) {
    const ctx = this.ctx!;
    if (this.voices >= MAX_VOICES) return;
    this.voices++;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, start);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, start + dur);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(vol, start + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g).connect(bus);
    o.start(start);
    o.stop(start + dur + 0.02);
    o.onended = () => { this.voices--; g.disconnect(); };
  }

  private noise(start: number, dur: number, vol: number, bus: GainNode, hp = 6000, lp = 0) {
    const ctx = this.ctx!;
    if (this.voices >= MAX_VOICES) return;
    this.voices++;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = hp;
    const g = ctx.createGain();
    g.gain.value = vol;
    if (lp > 0) {
      const l = ctx.createBiquadFilter();
      l.type = 'lowpass';
      l.frequency.value = lp;
      src.connect(f).connect(l).connect(g).connect(bus);
    } else {
      src.connect(f).connect(g).connect(bus);
    }
    src.start(start);
    src.onended = () => { this.voices--; g.disconnect(); };
  }

  /** `n` raises the pitch: each item in the stack sounds a step higher. */
  play(name: Sfx, n = 0) {
    if (!this.ctx || this.paused || !this.platformEnabled) return;
    const now = this.ctx.currentTime;
    // Merge repeats of the same sound within 35 ms.
    if ((this.lastPlayed[name] ?? -1) > now - 0.035) return;
    this.lastPlayed[name] = now;
    const b = this.sfxBus;
    switch (name) {
      case 'pop': {
        const f = 420 * Math.pow(2, PENTA[n % 5] / 12 + Math.floor(n / 5) * 0.5);
        this.tone(f, now, 0.09, 'triangle', 0.35, b, f * 1.5);
        break;
      }
      case 'coin':
        this.tone(1318, now, 0.08, 'square', 0.08, b);
        this.tone(1760, now + 0.06, 0.18, 'square', 0.08, b);
        break;
      case 'tick': {
        // Soft paper flick; pitch climbs as the payment progresses.
        const f = 900 + Math.min(n, 30) * 28;
        this.tone(f, now, 0.05, 'triangle', 0.07, b, f * 1.3);
        break;
      }
      case 'place': {
        // Wooden knock on the shelf; climbs a little as the shelf fills.
        const f = 260 * Math.pow(2, PENTA[n % 5] / 12);
        this.tone(f, now, 0.07, 'triangle', 0.3, b, f * 0.7);
        this.noise(now, 0.03, 0.12, b, 1500, 5000);
        break;
      }
      case 'machine':
        this.tone(520, now, 0.06, 'square', 0.06, b, 380);
        this.tone(190, now + 0.02, 0.1, 'sine', 0.25, b, 140);
        break;
      case 'feed':
        // Crunchy munch.
        this.noise(now, 0.05, 0.18, b, 800, 3500);
        this.noise(now + 0.08, 0.05, 0.14, b, 800, 3500);
        this.tone(300, now, 0.08, 'triangle', 0.12, b, 240);
        break;
      case 'trash':
        this.noise(now, 0.12, 0.22, b, 300, 2000);
        this.tone(220, now, 0.18, 'sine', 0.25, b, 90);
        break;
      case 'horn':
        [0, 0.28].forEach((d) => { this.tone(392, now + d, 0.22, 'square', 0.07, b); this.tone(494, now + d, 0.22, 'square', 0.05, b); });
        break;
      case 'hungry':
        // A low, sad animal call.
        this.tone(220, now, 0.45, 'sawtooth', 0.05, b, 160);
        this.tone(110, now, 0.45, 'sine', 0.2, b, 85);
        break;
      case 'step':
        this.noise(now, 0.025, 0.05, b, 400, 1800);
        break;
      case 'buy':
        [523, 659, 784, 1046].forEach((f, i) => this.tone(f, now + i * 0.06, 0.3, 'triangle', 0.25, b));
        break;
      case 'hire':
        this.tone(660, now, 0.25, 'sine', 0.3, b);
        this.tone(880, now + 0.14, 0.45, 'sine', 0.3, b);
        break;
      case 'fanfare':
        [523, 659, 784, 1046, 784, 1046].forEach((f, i) => this.tone(f, now + i * 0.08, i > 3 ? 0.4 : 0.14, 'square', 0.1, b));
        break;
      case 'sad':
        this.tone(330, now, 0.25, 'sine', 0.12, b, 220);
        break;
      case 'click':
        this.tone(900, now, 0.04, 'sine', 0.15, b);
        break;
      case 'craft':
        this.tone(740, now, 0.1, 'triangle', 0.15, b, 990);
        break;
      case 'sizzle':
        // Frying: a hiss with a little crackle.
        this.noise(now, 0.35, 0.09, b, 3000, 9000);
        this.noise(now + 0.05, 0.04, 0.12, b, 1500, 6000);
        this.noise(now + 0.16, 0.03, 0.1, b, 1500, 6000);
        break;
      case 'bubble':
        [0, 0.07, 0.15].forEach((d, i) => this.tone(300 + i * 90, now + d, 0.07, 'sine', 0.18, b, 600 + i * 120));
        break;
      case 'chop':
        [0, 0.09, 0.18].forEach((d) => { this.noise(now + d, 0.03, 0.18, b, 1200, 5000); this.tone(520, now + d, 0.04, 'triangle', 0.1, b, 300); });
        break;
      case 'whir':
        this.tone(180, now, 0.3, 'sawtooth', 0.05, b, 260);
        this.noise(now, 0.25, 0.05, b, 600, 2400);
        break;
      case 'card':
        [988, 1318, 1760].forEach((f, i) => this.tone(f, now + i * 0.06, 0.25, 'sine', 0.15, b));
        break;
      case 'golden':
        // Shimmering ascending chime.
        [784, 988, 1175, 1568, 1976].forEach((f, i) => this.tone(f, now + i * 0.05, 0.35, 'sine', 0.18, b));
        this.tone(2637, now + 0.25, 0.5, 'triangle', 0.06, b);
        break;
      case 'scare':
        // Clap and a whoosh.
        this.noise(now, 0.05, 0.3, b, 1200, 6000);
        this.noise(now + 0.08, 0.25, 0.12, b, 400, 2500);
        break;
      case 'caw':
        this.tone(620, now, 0.16, 'sawtooth', 0.06, b, 420);
        this.tone(600, now + 0.22, 0.16, 'sawtooth', 0.06, b, 400);
        break;
      case 'bark':
        this.tone(420, now, 0.08, 'square', 0.08, b, 260);
        this.noise(now, 0.06, 0.1, b, 500, 2500);
        break;
      case 'order':
        [659, 880, 1046].forEach((f, i) => this.tone(f, now + i * 0.07, 0.25, 'triangle', 0.2, b));
        break;
      case 'achievement':
        [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, now + i * 0.09, i === 4 ? 0.7 : 0.2, 'triangle', 0.2, b));
        this.tone(1568, now + 0.45, 0.8, 'sine', 0.1, b);
        break;
      case 'rain':
        this.noise(now, 0.6, 0.05, b, 2500, 8000);
        break;
    }
  }

  private scheduleMusic() {
    if (!this.ctx || this.paused || !this.settings?.musicOn) return;
    const sixteenth = 60 / BPM / 4;
    const chords = [0, 9, 5, 7]; // C, A, F, G roots in semitones
    while (this.nextNoteTime < this.ctx.currentTime + 0.25) {
      const t = this.nextNoteTime;
      const bar = Math.floor(this.step / 16) % chords.length;
      const root = 130.81 * Math.pow(2, chords[bar] / 12);
      const s = this.step % 16;
      if (s === 0 || s === 8) this.tone(root / 2, t, sixteenth * 6, 'triangle', 0.35, this.musicBus);
      if (this.layers >= 2 && s % 2 === 0) {
        const deg = PENTA[(this.step * 7 + bar * 3) % 5];
        const oct = (this.step >> 3) % 2 ? 2 : 4;
        this.tone(261.63 * oct / 2 * Math.pow(2, deg / 12), t, sixteenth * 1.6, 'sine', 0.12, this.musicBus);
      }
      if (this.layers >= 3) {
        if (s % 4 === 2) this.noise(t, 0.04, 0.12, this.musicBus);
        if (s === 0 || s === 8) this.tone(120, t, 0.12, 'sine', 0.4, this.musicBus, 45);
      }
      this.step++;
      this.nextNoteTime += sixteenth;
    }
  }

  dispose() { clearInterval(this.musicTimer); void this.ctx?.close(); }
}
