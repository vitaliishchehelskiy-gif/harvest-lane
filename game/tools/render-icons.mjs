// Renders playgama/icons.webp from the game's 3D models: node tools/render-icons.mjs
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const server = await createServer({ mode: 'playgama', server: { port: 5199 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 1060 } });
page.on('pageerror', (e) => console.error(e));
await page.goto('http://localhost:5199/tools/icons.html');
const url = await page.waitForFunction(() => window.sheet, null, { timeout: 60000 }).then((h) => h.jsonValue());
writeFileSync('playgama/icons.webp', Buffer.from(url.split(',')[1], 'base64'));
if (process.argv[2]) await page.screenshot({ path: process.argv[2] });
await browser.close();
await server.close();
