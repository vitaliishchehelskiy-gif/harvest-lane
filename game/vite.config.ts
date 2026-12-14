import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Playables bundle: one self-contained HTML file, no external requests.
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  build: {
    target: 'es2020',
    assetsInlineLimit: 100_000_000,
    chunkSizeWarningLimit: 3000,
    reportCompressedSize: true,
  },
  server: { host: true, port: 5173 },
});
