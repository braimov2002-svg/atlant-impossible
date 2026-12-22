import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true, assetsInlineLimit: 0 },
  // `node scripts/demo.mjs` says which address the local server has. The Host header stays the
  // browser's own: the server compares it with where a request comes from.
  server: { proxy: { '/api': { target: process.env.API ?? 'http://127.0.0.1:8787', changeOrigin: false } }, hmr: { overlay: false } },
});
