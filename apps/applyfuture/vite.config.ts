import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { SECURITY } from './src/server/headers.ts';

/**
 * The two workers that read papers (src/client/read) run compiled code (WebAssembly), which the rules of the site
 * forbid. A worker goes by the rules sent with its own file: only what lies in this folder may, the pages still may not.
 * scripts/embed.mjs does the same for the site inside the Worker.
 */
const READ = 'assets/read';
const readRules = (): Plugin => ({
  name: 'read-rules',
  apply: 'build',
  writeBundle({ dir }) {
    const rule = 'content-security-policy';
    appendFileSync(`${dir}/_headers`, `/${READ}/*\n  ! ${rule}\n  ${rule}: ${SECURITY[rule]}; script-src 'self' 'wasm-unsafe-eval'\n`);
  },
});

export default defineConfig({
  plugins: [react(), readRules()],
  worker: { rollupOptions: { output: { entryFileNames: `${READ}/[name]-[hash].js` } } },
  // Only for tests started in this folder (the same stands in vitest.config.mts): the pages never ask for it.
  resolve: { alias: { 'cloudflare:sockets': fileURLToPath(new URL('./test/sockets.ts', import.meta.url)) } },
  // Phones that get no new system any more are still around: an iPhone 7 stays at iOS 15.8, Android 7 at Chrome 119.
  build: { outDir: 'dist', emptyOutDir: true, assetsInlineLimit: 0, target: ['ios15.4', 'safari15.4', 'chrome105', 'edge105', 'firefox121'],
    rollupOptions: { output: { assetFileNames: ({ names }) => `${/\.(wasm|traineddata)$/.test(names[0] ?? '') ? READ : 'assets'}/[name]-[hash][extname]` } } },
  // Found only when a page asks for them, they would make the local server build React anew in the middle of a visit: two copies of it, and an error.
  optimizeDeps: { include: ['fflate', 'qrcode-generator', 'pdfjs-dist/legacy/build/pdf.mjs', 'pdfjs-dist/legacy/build/pdf.worker.min.mjs', 'tesseract.js-core/tesseract-core-lstm.js'] },
  // `node scripts/demo.mjs` says which address the local server has. The Host header stays the
  // browser's own: the server compares it with where a request comes from.
  server: { proxy: { '/api': { target: process.env.API ?? 'http://127.0.0.1:8787', changeOrigin: false } }, hmr: process.env.STILL ? false : { overlay: false } },
});
