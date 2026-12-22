import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // Only for tests started in this folder (the same stands in vitest.config.mts): the pages never ask for it.
  resolve: { alias: { 'cloudflare:sockets': fileURLToPath(new URL('./test/sockets.ts', import.meta.url)) } },
  // Phones that get no new system any more are still around: an iPhone 7 stays at iOS 15.8, Android 7 at Chrome 119.
  build: { outDir: 'dist', emptyOutDir: true, assetsInlineLimit: 0, target: ['ios15.4', 'safari15.4', 'chrome105', 'edge105', 'firefox121'] },
  // `node scripts/demo.mjs` says which address the local server has. The Host header stays the
  // browser's own: the server compares it with where a request comes from.
  server: { proxy: { '/api': { target: process.env.API ?? 'http://127.0.0.1:8787', changeOrigin: false } }, hmr: process.env.STILL ? false : { overlay: false } },
});
