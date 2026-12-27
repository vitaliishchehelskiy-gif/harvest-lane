// Renders covers/*.png: node tools/render-covers.mjs
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const server = await createServer({ mode: 'playgama', server: { port: 5199 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
await Promise.all([['square', 800, 800], ['landscape', 1920, 1080], ['portrait', 1080, 1920], ['portrait', 800, 1200, 'portrait-2x3']].map(async ([name, width, height, file = name]) => {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (e) => console.error(name, e.message));
  await page.goto(`http://localhost:5199/tools/cover.html?name=${name}`);
  await page.waitForFunction(() => window.ready, null, { timeout: 80000 });
  await page.screenshot({ path: `covers/${file}.png`, timeout: 60000 });
}));
await browser.close();
await server.close();
