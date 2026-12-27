import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const BRIDGE = 'node_modules/@playgama/bridge/dist/playgama-bridge.js';

/** Swaps the YouTube SDK for Playgama Bridge, which must be the first script of the page and ships inside the archive. */
function playgamaBridge(): Plugin {
  return {
    name: 'harvest-lane-playgama',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => {
        const out = html
          .replace(/\s*<!-- YouTube[^]*?<script src="https:\/\/www\.youtube\.com[^]*?<\/script>/, '')
          .replace(/\s*<meta name="claude:search"[^>]*>/, '')
          .replace('<head>', '<head>\n    <script src="./playgama-bridge.js"></script>');
        if (/youtube/i.test(out)) throw new Error('the YouTube SDK is still in the Playgama page');
        return out;
      },
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'playgama-bridge.js', source: readFileSync(BRIDGE) });
    },
  };
}

// Default: the Playables bundle, one self-contained HTML file without external requests.
// `--mode playgama`: a folder with index.html, the bridge, its config, audio and icons, ready to be zipped.
export default defineConfig(({ mode }) => {
  const playgama = mode === 'playgama';
  return {
    base: './',
    define: { __PLAYGAMA__: JSON.stringify(playgama) },
    publicDir: playgama ? 'playgama' : false,
    plugins: [playgama ? playgamaBridge() : viteSingleFile()],
    build: {
      outDir: playgama ? 'dist-playgama' : 'dist',
      target: 'es2020',
      ...(playgama ? {} : { assetsInlineLimit: 100_000_000 }),
      chunkSizeWarningLimit: 3000,
      reportCompressedSize: true,
    },
    server: { host: true, port: 5173 },
  };
});
