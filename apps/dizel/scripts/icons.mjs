// Draws the app icons from art/*.svg: node apps/dizel/scripts/icons.mjs
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

// A browser already on the machine, when there is one (the cloud sessions have it here).
const CHROME = process.env.CHROME_PATH ?? '/opt/pw-browsers/chromium';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = [
  ['icon.svg', 'public/icon-192.png', 192],
  ['icon.svg', 'public/icon-512.png', 512],
  ['icon-maskable.svg', 'public/icon-maskable.png', 512],
  ['icon-maskable.svg', 'public/apple-touch-icon.png', 180],
  // The Windows and macOS program (apps/dizel-desktop).
  ['icon.svg', '../dizel-desktop/build/icon.png', 1024],
];
const browser = await chromium.launch(existsSync(CHROME) ? { executablePath: CHROME } : {});
const page = await browser.newPage();
for (const [src, dest, size] of out) {
  const svg = readFileSync(`${root}art/${src}`, 'utf8');
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{width:${size}px;height:${size}px;display:block}</style>${svg}`);
  await page.screenshot({ path: `${root}${dest}`, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
}
await browser.close();
