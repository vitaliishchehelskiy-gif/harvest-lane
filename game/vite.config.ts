import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const BRIDGE = 'node_modules/@playgama/bridge/dist/playgama-bridge.js';

/** The page for a game portal: its SDK is the first script, nothing of YouTube is left. */
function portalPage(html: string, sdk: string): string {
  const out = html
    .replace(/\s*<!-- YouTube[^]*?<script src="https:\/\/www\.youtube\.com[^]*?<\/script>/, '')
    .replace(/\s*<meta name="claude:search"[^>]*>/, '')
    .replace('<head>', `<head>\n    <script src="${sdk}"></script>`);
  if (/youtube/i.test(out)) throw new Error('the YouTube SDK is still in the portal page');
  return out;
}

/** Swaps the YouTube SDK for Playgama Bridge, which must be the first script of the page and ships inside the archive. */
function playgamaBridge(): Plugin {
  return {
    name: 'harvest-lane-playgama',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => portalPage(html, './playgama-bridge.js'),
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'playgama-bridge.js', source: readFileSync(BRIDGE) });
    },
  };
}

/** The CrazyGames SDK, which CrazyGames requires to be loaded from its own address, then audio and icons as base64. */
function crazyGamesSdk(): Plugin {
  return {
    name: 'harvest-lane-crazygames',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => {
        const paths = ['icons.webp', ...readdirSync('playgama/audio').map((f) => `audio/${f}`)];
        const files = Object.fromEntries(paths.map((p) => [p, readFileSync(`playgama/${p}`, 'base64')]));
        return portalPage(html, 'https://sdk.crazygames.com/crazygames-sdk-v3.js')
          .replace('</head>', `  <script>window.gameFiles = ${JSON.stringify(files)}</script>\n  </head>`);
      },
    },
  };
}

// Default: the Playables bundle, one self-contained HTML file without external requests.
// `--mode playgama`: a folder with index.html, the bridge, its config, audio and icons, ready to be zipped.
// `--mode crazygames`: one HTML file again, because CrazyGames takes no archives; only its SDK is loaded from outside.
export default defineConfig(({ mode }) => {
  const playgama = mode === 'playgama', crazygames = mode === 'crazygames';
  const portal = playgama || crazygames;
  return {
    base: './',
    define: { __PORTAL__: JSON.stringify(portal), __CRAZYGAMES__: JSON.stringify(crazygames) },
    publicDir: playgama ? 'playgama' : false,
    plugins: [playgama ? playgamaBridge() : crazygames && crazyGamesSdk(), !playgama && viteSingleFile()],
    build: {
      outDir: portal ? `dist-${mode}` : 'dist',
      target: 'es2020',
      ...(playgama ? {} : { assetsInlineLimit: 100_000_000 }),
      chunkSizeWarningLimit: 3000,
      reportCompressedSize: true,
    },
    server: { host: true, port: 5173 },
  };
});
