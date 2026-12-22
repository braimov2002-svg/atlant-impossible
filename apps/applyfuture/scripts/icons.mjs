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
  // The Windows and macOS program (apps/applyfuture-desktop) and the Android app (apps/apply-android).
  ['icon.svg', '../applyfuture-desktop/build/icon.png', 1024],
  ...[['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192]].flatMap(([dpi, px]) => [
    ['icon.svg', `../apply-android/app/src/main/res/mipmap-${dpi}/ic_launcher.png`, px],
    ['icon-maskable.svg', `../apply-android/app/src/main/res/mipmap-${dpi}/ic_maskable.png`, px * 2.25],
    ['badge.svg', `../apply-android/app/src/main/res/drawable-${dpi}/ic_notification.png`, px / 2],
    ['badge.svg', `../apply-android/app/src/main/res/drawable-${dpi}/ic_mono.png`, px],
    ['icon.svg', `../apply-android/app/src/main/res/drawable-${dpi}/splash.png`, px * 2.5],
  ]),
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
