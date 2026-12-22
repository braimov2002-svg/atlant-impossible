// Draws the app's icons from art/*.svg: node apps/applyfuture/scripts/icons.mjs
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const CHROME = process.env.CHROME_PATH ?? '/opt/pw-browsers/chromium';
const root = fileURLToPath(new URL('..', import.meta.url));
const out = [
  ['icon.svg', 'public/icon-192.png', 192],
  ['icon.svg', 'public/icon-512.png', 512],
  ['icon-maskable.svg', 'public/icon-maskable.png', 512],
  ['icon-maskable.svg', 'public/apple-touch-icon.png', 180],
  // The small white sign Android shows in its status line.
  ['badge.svg', 'public/badge.png', 96],
  // The Windows and macOS program, and the iPhone's (which rounds the corners itself). Android draws its own: drawable/ic_mark.xml.
  ['icon.svg', '../applyfuture-desktop/build/icon.png', 1024],
  ['icon-maskable.svg', '../applyfuture-mobile/ios/App/App/Assets.xcassets/AppIcon.appiconset/icon.png', 1024],
];
const browser = await chromium.launch(existsSync(CHROME) ? { executablePath: CHROME } : {});
const page = await browser.newPage();
for (const [src, dest, size] of out) {
  mkdirSync(dirname(`${root}${dest}`), { recursive: true });
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{width:${size}px;height:${size}px;display:block}</style>${readFileSync(`${root}art/${src}`, 'utf8')}`);
  await page.screenshot({ path: `${root}${dest}`, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
}
await browser.close();
