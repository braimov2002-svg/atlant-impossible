// Puts the built site into the app: node scripts/www.mjs [--check], after `npm run build -w @applyfuture/app`.
//   APPLY_SITE  another server; http://10.0.2.2:8790 is an emulator's way to this computer
//   --check     with test/inside.js, for test/phone.mjs
import { copyFileSync, cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const from = fileURLToPath(new URL('../../applyfuture/dist', import.meta.url));
const to = join(root, 'www');
const site = (process.env.APPLY_SITE || 'https://applyfuture.braimov2002.workers.dev').replace(/\/$/, '');
const check = process.argv.includes('--check');
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
if (!existsSync(join(from, 'index.html'))) throw new Error('The site is not built yet: npm run build -w @applyfuture/app');

rmSync(to, { recursive: true, force: true });
// Only for browsers: the worker, its manifest and what the server says about itself.
const LEFT = ['sw.js', 'manifest.webmanifest', '_headers', '.well-known', 'icon-192.png', 'icon-512.png', 'icon-maskable.png', 'apple-touch-icon.png', 'badge.png'];
cpSync(from, to, { recursive: true, filter: (path) => !LEFT.some((x) => path === join(from, x)) });

await build({
  root, configFile: false, logLevel: 'warn', publicDir: false,
  define: { SITE: JSON.stringify(site), VERSION: JSON.stringify(version) },
  build: {
    outDir: to, emptyOutDir: false, target: ['ios16', 'chrome105'], minify: true,
    lib: { entry: join(root, 'src/bridge.ts'), formats: ['iife'], name: 'applyFutureBridge', fileName: () => 'phone.js' },
  },
});

// The same rules as the server gives the site (public/_headers), with one more place to speak to.
const RULES = [
  "default-src 'self'", `connect-src 'self' blob: ${site}`, "img-src 'self' data: blob:", "media-src 'self' blob:", "frame-src 'self' blob:",
  "object-src 'none'", "base-uri 'none'", "form-action 'self'",
].join('; ');
copyFileSync(join(root, 'src/old.html'), join(to, 'old.html'));
if (check) copyFileSync(join(root, 'test/inside.js'), join(to, 'inside.js'));
const page = readFileSync(join(to, 'index.html'), 'utf8');
const theme = '<script src="/theme.js"></script>';
if (!page.includes(theme)) throw new Error('index.html has changed: where does phone.js go?');
writeFileSync(
  join(to, 'index.html'),
  page
    .replace(/\s*<link rel="(manifest|icon|apple-touch-icon)"[^>]*>/g, '')
    .replace(/(<meta charset="utf-8" \/>)/, `$1\n    <meta http-equiv="content-security-policy" content="${RULES}" />`)
    .replace(theme, `${theme}\n    <script src="/phone.js"></script>${check ? '\n    <script src="/inside.js" defer></script>' : ''}`),
);
console.log(`www: ApplyFuture ${version} for ${site}${check ? ', to be tried out' : ''}`);
