"""Renders the Harvest Lane theme from recorded instrument samples (VSCO-2-CE and VCSL, CC0 1.0).

    python3 -I tools/music.py <folder with the unpacked sample packs> <output folder>

Three stems of equal length are written: base (piano, celli), warm (horn, violins) and beat
(woodblock, bass drum, tuba). The game starts them together and fades stems in as the farm grows.
Each file is the seamless loop with PAD seconds of its own wrap-around on both sides, so that the
padding mp3 encoders add never falls inside the loop.
"""
import glob, re, subprocess, sys
import numpy as np

SR, BPM, BARS, PAD = 44100, 100, 24, 0.25
BEAT = 60 / BPM
LOOP = int(round(BARS * 4 * BEAT * SR))
SRC, OUT = sys.argv[1], sys.argv[2]
rng = np.random.default_rng(7)
PC = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def midi(name):  # scientific pitch: C4 = 60
    m = re.fullmatch(r'([A-G])(#?)(\d)', name)
    return PC[m[1]] + (1 if m[2] else 0) + 12 * (int(m[3]) + 1)


def load(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-t', '8', '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)
    env = np.abs(x).max(1)
    first = int(np.argmax(env > env.max() * 0.04))
    return x[max(0, first - 60):] / env.max()


class Sampler:
    def __init__(self, pattern, key):
        self.files = {}
        for f in sorted(glob.glob(f'{SRC}/**/{pattern}', recursive=True)):
            self.files.setdefault(key(f.rsplit('/', 1)[1]), []).append(f)
        assert self.files, pattern
        self.cache, self.n = {}, 0

    def note(self, m, dur, vel, attack=0.002, release=0.12):
        root = min(self.files, key=lambda r: abs(r - m))
        takes = self.files[root]
        f = takes[self.n % len(takes)]
        self.n += 1
        if f not in self.cache:
            self.cache[f] = load(f)
        x = self.cache[f]
        step = 2 ** ((m - root) / 12)
        n = min(int((dur + release) * SR), int((len(x) - 2) / step))
        pos = np.arange(n) * step
        i = pos.astype(int)
        fr = (pos - i)[:, None]
        y = x[i] * (1 - fr) + x[i + 1] * fr
        t = np.arange(n) / SR
        e = np.minimum(1, t / attack) * np.clip((dur + release - t) / release, 0, 1) ** 1.5
        return y * e[:, None] * vel


vsco = lambda pre: (lambda f: midi(re.search(pre + r'([A-G]#?\d)', f)[1]) + 12)
piano = Sampler('Player_dyn2_rr1_*.wav', lambda f: 21 + 2 * int(f[-7:-4]))
spic = Sampler('spic_*_v1_RR*.wav', vsco('spic_'))
horn = Sampler('MOHorn_sus_*_v2_1.wav', vsco('sus_'))
violin = Sampler('VlnEns_susVib_*_v2.wav', vsco('susVib_'))
tuba = Sampler('Tuba3_sus_*_v2_*.wav', vsco('sus_'))
wood = Sampler('wood_click_f_*.wav', lambda f: 88)
bdrum = Sampler('bdrum_mp_*.wav', lambda f: 36)


class Stem:
    def __init__(self):
        self.buf = np.zeros((LOOP, 2))

    def add(self, y, beat, pan=0.0, human=0.006):
        at = int((beat * BEAT + rng.normal(0, human)) * SR)
        y = y * np.array([np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)]) * 1.414
        np.add.at(self.buf, (np.arange(len(y)) + at) % LOOP, y)  # tails wrap to the start


CHORDS = {'C': [60, 64, 67], 'Am': [57, 60, 64], 'F': [57, 60, 65], 'G': [59, 62, 67], 'Em': [59, 64, 67], 'Dm': [57, 62, 65]}
ROOT = {'C': 48, 'Am': 45, 'F': 41, 'G': 43, 'Em': 40, 'Dm': 50}
# One entry per bar; two chords split the bar.
SONG = ['C', 'Am', 'F', 'G', 'C', 'Em', 'F G', 'C',
        'C', 'Am', 'Dm', 'G', 'Em', 'Am', 'F G', 'C',
        'F', 'C', 'F', 'C', 'Am', 'Em', 'Dm', 'G']
# Melody: "note:beats", "-" is a rest.
TUNE = '''
G4:.5 E5:1 D5:.5 C5:1 G4:1 | A4:.5 C5:1 B4:.5 A4:1.5 -:.5 | A4:.5 C5:.5 F5:1 E5:.5 D5:.5 C5:1 | D5:2 B4:.5 C5:.5 D5:1
E5:1 G5:.5 E5:.5 D5:.5 C5:.5 G4:1 | G4:.5 B4:.5 E5:1 D5:.5 B4:.5 G4:1 | A4:.5 C5:.5 A4:.5 F4:.5 B4:.5 D5:.5 G4:.5 B4:.5 | C5:2 -:1 G4:.5 G4:.5
G4:.5 E5:1 D5:.5 C5:1 E5:1 | A5:1 G5:.5 E5:.5 C5:1.5 -:.5 | F5:.5 E5:.5 D5:1 A4:.5 D5:.5 F5:1 | E5:.5 D5:1.5 B4:1 G4:1
G5:1 E5:.5 B4:.5 E5:1 G5:1 | A5:.5 G5:.5 E5:1 C5:1 A4:1 | A4:.5 C5:.5 F5:.5 E5:.5 D5:.5 B4:.5 G4:.5 B4:.5 | C5:2.5 -:1.5
A5:1.5 G5:.5 F5:1 C5:1 | G5:1.5 F5:.5 E5:2 | F5:.5 G5:.5 A5:1 C6:1 A5:1 | G5:2 E5:1 C5:1
C6:1.5 B5:.5 A5:1 E5:1 | G5:1.5 F#5:.5 E5:1 B4:1 | D5:.5 E5:.5 F5:1 A5:.5 F5:.5 D5:1 | G5:1.5 D5:.5 B4:1 G4:1
'''
bars = [b.split() for line in TUNE.strip().splitlines() for b in line.split('|')]
assert len(bars) == len(SONG) == BARS, len(bars)

base, warm, beat = Stem(), Stem(), Stem()
vel = lambda v: v * rng.uniform(0.88, 1.06)

for b, (tune, harmony) in enumerate(zip(bars, SONG)):
    at, part = b * 4, b // 8
    t = 0.0
    for tok in tune:
        name, d = tok.split(':')
        d = float(d)
        if name != '-':
            m = midi(name)
            accent = 1.0 if t % 2 == 0 else 0.86
            base.add(piano.note(m, d * BEAT * 1.15, vel(0.50 * accent), release=0.3), at + t, 0.12)
            if part == 2:  # the bridge is carried by the violins, one octave below the piano
                warm.add(violin.note(m - 12, d * BEAT, vel(0.30), attack=0.07, release=0.3), at + t - 0.06, -0.35)
        t += d
    assert abs(t - 4) < 1e-6, (b, t)
    chords = harmony.split()
    span = 4 / len(chords)
    for k, name in enumerate(chords):
        c, r, s = CHORDS[name], ROOT[name], at + k * span
        base.add(spic.note(r, 0.7, vel(0.42)), s, -0.25)
        base.add(piano.note(r, BEAT * 1.4, vel(0.24), release=0.3), s, -0.1)
        if span == 4:
            base.add(spic.note(r + 7 if r < 45 else r - 5, 0.7, vel(0.34)), s + 2, -0.25)
        if part < 2:  # oom-pah: chords on the off beats
            for off in np.arange(1, span, 2):
                for m in c:
                    base.add(piano.note(m, BEAT * 0.55, vel(0.15), release=0.15), s + off, -0.05)
        else:  # rolling eighths under the bridge
            for i, m in enumerate([c[0], c[1], c[2], c[1]] * 2):
                base.add(piano.note(m, BEAT * 0.7, vel(0.17), release=0.25), s + i / 2, -0.05)
        for i, m in enumerate(c):
            warm.add(horn.note(m - 12, span * BEAT * 0.94, vel(0.12), attack=0.09, release=0.35), s - 0.05, 0.3)
            if part >= 1:
                warm.add(violin.note(m + (12 if i == 0 else 0), span * BEAT * 0.96, vel(0.075), attack=0.16, release=0.45), s - 0.08, -0.4 + 0.2 * i)
        beat.add(tuba.note(r - 12 if r > 43 else r, BEAT * 0.8, vel(0.24), attack=0.012), s, 0.0)
        if span == 4:
            beat.add(tuba.note((r + 7 if r < 45 else r - 5) - (12 if r > 43 else 0), BEAT * 0.8, vel(0.2), attack=0.012), s + 2, 0.0)
    for i in range(8):
        if i in (0, 4):
            beat.add(bdrum.note(36, 0.8, vel(0.34), release=0.3), at + i / 2)
        if i in (2, 6) or (i in (3, 7) and b % 2):
            beat.add(wood.note(88 if i % 4 == 2 else 83, 0.12, vel(0.13 if i % 4 == 2 else 0.07)), at + i / 2, 0.35)
    if b % 8 == 7:  # a small pick-up into the next part
        for i, m in enumerate((83, 83, 86, 88)):
            beat.add(wood.note(m, 0.1, vel(0.08 + 0.015 * i)), at + 3 + i / 4, 0.35)


def reverb(x, wet, seconds=1.3):
    """A small room, applied in circular fashion so that the loop stays seamless."""
    n = int(seconds * SR)
    t = np.arange(n) / SR
    ir = rng.normal(0, 1, (n, 2)) * np.exp(-t * 5.2)[:, None]
    k = np.exp(-np.arange(64) / 9.0); k /= k.sum()  # darker than white noise
    ir = np.stack([np.convolve(ir[:, c], k)[:n] for c in (0, 1)], 1)
    ir[:int(0.012 * SR)] = 0
    ir /= np.sqrt((ir ** 2).sum(0))
    out = np.stack([np.fft.irfft(np.fft.rfft(x[:, c]) * np.fft.rfft(ir[:, c], LOOP), LOOP) for c in (0, 1)], 1)
    return x + wet * out


stems = {'base': reverb(base.buf, 0.22), 'warm': reverb(warm.buf, 0.35), 'beat': reverb(beat.buf, 0.12)}
total = sum(stems.values())
gain = 0.89 / np.abs(total).max()
pad = int(PAD * SR)
print('loop', LOOP / SR, 's; rms', {k: round(float(np.sqrt((v * gain) ** 2).mean()), 4) for k, v in stems.items()}, 'gain', round(gain, 3))
for name, x in {**stems, 'preview': total}.items():
    x = x * gain
    assert np.abs(x).max() < 1, name
    x = np.concatenate([x[-pad:], x, x[:pad]]).astype(np.float32)
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame',
                    '-b:a', '96k', f'{OUT}/music-{name}.mp3'], input=x.tobytes(), check=True)


# ---------- short jingles, played on the same instruments and in the same key ----------
def jingle(name, notes, length):
    """notes: (sampler, pitch, start s, duration s, velocity, pan)"""
    buf = np.zeros((int(length * SR), 2))
    for smp, pitch, at, dur, v, pan in notes:
        y = smp.note(midi(pitch), dur, v, attack=0.03 if smp in (horn, violin) else 0.002, release=0.35)
        y = y * np.array([np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)]) * 1.414
        i = int(at * SR)
        y = y[:len(buf) - i]
        buf[i:i + len(y)] += y
    n = len(buf)
    fade = np.clip((n - np.arange(n)) / (0.25 * SR), 0, 1)[:, None]
    buf = buf * fade
    buf *= 0.7 / np.abs(buf).max()
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-ac', '1', '-c:a', 'libmp3lame',
                    '-b:a', '64k', f'{OUT}/{name}.mp3'], input=buf.astype(np.float32).tobytes(), check=True)


run = lambda smp, pitches, gap, dur, v, start=0.0, pan=0.0: [(smp, p, start + i * gap, dur, v, pan) for i, p in enumerate(pitches.split())]
hold = lambda smp, pitches, start, dur, v: [(smp, p, start, dur, v, -0.3 + 0.3 * i) for i, p in enumerate(pitches.split())]
jingle('buy', run(piano, 'C5 E5 G5 C6', 0.07, 0.35, 0.6), 0.9)
jingle('hire', run(piano, 'G4 C5 E5', 0.12, 0.4, 0.6) + hold(horn, 'C4 E4', 0.24, 0.4, 0.3), 1.0)
jingle('fanfare', run(piano, 'C5 E5 G5 C6 G5 C6', 0.09, 0.3, 0.6) + hold(horn, 'E4 G4 C5', 0.36, 0.6, 0.35), 1.5)
jingle('achievement', run(piano, 'G4 C5 E5 G5 C6', 0.1, 0.5, 0.6) + hold(violin, 'C5 E5 G5', 0.4, 0.8, 0.25) + hold(horn, 'C4 G4', 0.4, 0.8, 0.3), 2.0)
jingle('order', run(piano, 'E5 A5 C6', 0.08, 0.3, 0.6), 0.8)
jingle('golden', run(piano, 'G5 B5 D6 G6 B6', 0.06, 0.5, 0.6) + hold(violin, 'G5 D6', 0.24, 0.5, 0.15), 1.3)
jingle('sad', run(piano, 'E4 C4', 0.16, 0.3, 0.5) + run(spic, 'E3 C3', 0.16, 0.3, 0.4), 0.8)
