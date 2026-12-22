import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true, assetsInlineLimit: 0 },
  // `node scripts/demo.mjs` says which address the local server has.
  server: { proxy: { '/api': process.env.API ?? 'http://127.0.0.1:8787' }, hmr: { overlay: false } },
});
