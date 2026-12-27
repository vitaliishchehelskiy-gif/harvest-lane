// Renders the CrazyGames preview videos from real gameplay, frame by frame under a controlled clock:
//   node tools/render-video.mjs            -> covers/preview-landscape.mp4, covers/preview-portrait.mp4
//   node tools/render-video.mjs --stills D -> a few frames of each scene as JPEGs in the folder D
// Run tools/render-covers.mjs first: each video opens on its static cover.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const stillsDir = process.argv[2] === '--stills' ? process.argv[3] : null;
const FPS = 30, COVER = 0.8, FADE = 0.3;
const BALANCE = JSON.parse(readFileSync('src/config/balance.json', 'utf8'));
const SIZES = { landscape: [960, 540], portrait: [540, 810] }; // rendered at 2x
/** zones: how much of the farm is built; season 0-3 from spring; path: points the farmer walks through, a number waits. */
const SCENES = [
  { len: 4.9, zones: 2, season: 0, money: 38, stack: [], path: [[-4, 3.6], 0.5, [-9.5, 3.6], 1.7, [-6.6, 3], [-3.6, 3.5]] },
  { len: 4.6, zones: 17, season: 1, money: 2400, speed: 4, stack: ['tomato', 'tomato', 'tomato', 'tomato', 'tomato', 'tomato'], pile: 860, path: [[-5, -5.8], [-12, -7.7], 1, [-7, -6], [-0.8, -5.6], 1] },
  { len: 4.8, zones: 40, season: 2, money: 48200, speed: 5, stack: [], path: [[-7.5, 4.8], [-4, 5.8], 0.5, [1.5, 9.3], [6.2, 8.4], 0.5, [9.6, 7.6]] },
  { len: 4.8, zones: 63, season: 3, money: 2.45e6, speed: 6, stack: ['cabbage', 'cabbage', 'cabbage', 'cabbage', 'cabbage', 'cabbage', 'cabbage'], snow: true, path: [[-23.8, 3.2], [-23.8, -5], [-25.5, -7.7], 1, [-14, -5.8]] },
];

const server = await createServer({ mode: 'crazygames', server: { port: Number(process.env.PORT ?? 5198) }, logLevel: 'error' });
await server.listen();
const tmp = mkdtempSync(join(tmpdir(), 'harvest-video-'));

async function openScene(browser, scene, [width, height]) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, locale: 'en-US' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error('page:', e.message));
  await page.route(/sdk\.crazygames\.com/, (r) => r.abort()); // saves stay in this browser
  await page.route(/src\/main\.ts/, async (r) => {
    const res = await r.fetch();
    await r.fulfill({ response: res, body: (await res.text()).replace('async boot() {', 'async boot() { window.game = this;') });
  });
  const ready = () => page.waitForFunction(() => window.game?.started, null, { timeout: 60000 });
  await page.goto(`http://localhost:${server.config.server.port}/`);
  await ready();
  const zones = BALANCE.zones.slice(0, scene.zones);
  await page.evaluate(({ scene, unlocks, helpers, seasonLen }) => {
    const g = window.game, s = g.s;
    Object.assign(s, { money: scene.money, totalEarned: scene.money * 3, zoneIndex: scene.zones, tutorial: 4, playTime: (scene.season + 0.25) * seasonLen, helpers });
    s.unlocked = [...new Set([...s.unlocked, ...unlocks])];
    if (scene.speed) s.upgrades = { 'player.speed': scene.speed, 'player.stack': 6 };
    s.settings.quality = 'high';
    g.save();
  }, { scene, unlocks: zones.flatMap((z) => z.unlocks ?? []), helpers: zones.map((z) => z.hire).filter(Boolean), seasonLen: BALANCE.seasons.length });
  await page.waitForTimeout(500);
  await page.reload();
  await ready();
  await page.addStyleTag({ content: '.hud-left,.hint,.toast,.tasks,.quest,.sky,.badges,.rate,.modal{display:none!important}' });
  await page.evaluate(({ scene, fps }) => {
    const g = window.game, w = g.world, p = w.player;
    g.ui.dailyDue = () => false; // its window would stop the farm
    // The clock moves only when the next frame is asked for.
    let now = performance.now(), raf = [], timers = [], id = 1e6;
    const base = Date.now() - now;
    performance.now = () => now;
    Date.now = () => base + now;
    window.requestAnimationFrame = (cb) => { raf.push(cb); return ++id; };
    cancelAnimationFrame(g.rafId);
    window.requestAnimationFrame(g.frame);
    window.setTimeout = (cb, ms = 0) => { timers.push({ id: ++id, cb, at: now + ms }); return id; };
    window.clearTimeout = (x) => { timers = timers.filter((t) => t.id !== x); };
    // Let the farm get busy first.
    p.x = p.px = scene.path[0][0]; p.z = p.pz = scene.path[0][1];
    w.weather = scene.snow ? 'rain' : 'sun'; w.weatherT = 1e4;
    w.input = { x: 0, z: 0 };
    const season = w.s.playTime;
    // Shelves are full, except the one the farmer is about to fill.
    const stock = () => { for (const st of w.stalls.values()) if (w.isUnlocked(st.id)) st.items = st.item === scene.stack[0] ? [] : Array(st.slots).fill(st.item); };
    if (scene.zones > 2) for (let i = 0; i < 1500; i++) { w.step(1 / 30); w.weatherT = 1e4; w.s.playTime = season; p.stack = []; for (const x of w.producers.values()) if (x.isAnimal) x.food = 4; if (i > 1300) stock(); }
    p.x = p.px = scene.path[0][0]; p.z = p.pz = scene.path[0][1];
    p.stack = [...scene.stack];
    w.s.money = scene.money;
    if (scene.pile) w.register.pile = scene.pile;
    w.events = [];
    const path = scene.path.slice(1);
    let wait = 0;
    g.input.read = () => {
      g.input.mouseTarget = null;
      if (wait > 0) { wait -= 1 / 30; return { x: 0, y: 0 }; }
      const next = path[0];
      if (next === undefined || g.warm) return { x: 0, y: 0 };
      if (typeof next === 'number') { wait = next; path.shift(); return { x: 0, y: 0 }; }
      if (Math.hypot(next[0] - p.x, next[1] - p.z) < 0.3) path.shift();
      else g.input.mouseTarget = { x: next[0], z: next[1] };
      return { x: 0, y: 0 };
    };
    g.renderer.snapCamera();
    const draw = g.renderer.post.render.bind(g.renderer.post);
    window.step = (visible = true) => {
      g.renderer.post.render = visible ? draw : () => {};
      now += 1000 / fps;
      for (const t of timers.filter((t) => t.at <= now)) { timers = timers.filter((x) => x !== t); t.cb(); }
      const due = raf; raf = [];
      for (const cb of due) cb(now);
      for (const a of document.getAnimations()) {
        a.pause();
        const end = a.effect.getComputedTiming().endTime, t = (a.currentTime ?? 0) + 1000 / fps;
        if (t >= end) a.finish(); else a.currentTime = t;
      }
    };
    g.warm = true;
    for (let i = 0; i < 12; i++) window.step(false);
    g.warm = false;
  }, { scene, fps: FPS });
  return page;
}

async function record(format, i) {
  // Software drawing takes one core per browser, so every scene gets its own.
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await openScene(browser, SCENES[i], SIZES[format]);
  const total = Math.round(SCENES[i].len * FPS), dir = stillsDir ?? join(tmp, `${format}${i}`);
  mkdirSync(dir, { recursive: true });
  for (let f = 0; f < total; f++) {
    const shown = !stillsDir || f % Math.floor(total / 8) === 5;
    await page.evaluate((v) => window.step(v), shown);
    if (!shown) continue;
    const name = stillsDir ? `${format}${i}-${String(f).padStart(3, '0')}` : String(f).padStart(4, '0');
    writeFileSync(join(dir, `${name}.jpg`), await page.screenshot({ type: 'jpeg', quality: 95, timeout: 60000 }));
  }
  await browser.close();
}

const formats = process.env.FORMAT ? [process.env.FORMAT] : Object.keys(SIZES);
const only = process.env.SCENE ? [Number(process.env.SCENE)] : SCENES.map((_, i) => i);
const jobs = formats.flatMap((format) => only.map((i) => [format, i]));
await Promise.all([1, 2, 3, 4].map(async () => { while (jobs.length) await record(...jobs.shift()); }));
await server.close();

if (!stillsDir) {
  for (const format of formats) {
    const size = SIZES[format].map((n) => n * 2).join(':');
    const cover = format === 'portrait' ? 'covers/portrait-2x3.png' : 'covers/landscape.png';
    const inputs = ['-loop', '1', '-framerate', String(FPS), '-t', String(COVER + FADE), '-i', cover];
    SCENES.forEach((_, i) => inputs.push('-framerate', String(FPS), '-i', join(tmp, `${format}${i}`, '%04d.jpg')));
    const norm = SCENES.map((_, i) => i + 1).concat(0).map((i) => `[${i}:v]scale=${size}:flags=lanczos,setsar=1,format=yuv420p,settb=1/${FPS}[v${i}]`);
    let at = COVER, last = 'v0';
    const fades = SCENES.map((s, i) => { const f = `[${last}][v${i + 1}]xfade=transition=fade:duration=${FADE}:offset=${at.toFixed(2)}[x${i}]`; at += s.len - FADE; last = `x${i}`; return f; });
    execFileSync('ffmpeg', ['-v', 'error', '-y', ...inputs, '-filter_complex', [...norm, ...fades].join(';'), '-map', `[${last}]`, '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '19', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `covers/preview-${format}.mp4`]);
  }
}
rmSync(tmp, { recursive: true, force: true });
