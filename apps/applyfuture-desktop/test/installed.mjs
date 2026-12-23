// The installed program, used on a real computer the way a student uses it:
//   node apps/applyfuture-desktop/test/installed.mjs <setup file> <site> [folder for pictures]
// Windows installs the setup file first and removes the program again at the end; elsewhere the
// first word is the built program itself. It has to be built for that site, which has to run with
// invented people (npm run demo): the program that students get opens the real address, and no
// test goes there.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, resolve } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const WINDOWS = process.platform === 'win32';
const [setup, SITE, folder] = process.argv.slice(2);
const SHOTS = folder && resolve(folder);
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const began = Date.now();
const step = (name) => console.log(`${String(Math.round((Date.now() - began) / 1000)).padStart(4)} s  ok  ${name}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, test, seconds = 30) {
  const end = Date.now() + seconds * 1000;
  for (;;) {
    const found = await test();
    if (found) return found;
    if (Date.now() > end) throw new Error(`never happened: ${what}`);
    await sleep(250);
  }
}

// ── Windows ────────────────────────────────────────────────────────────────
const { LOCALAPPDATA = '', APPDATA = '', USERPROFILE = '' } = process.env;
const LINKS = [join(APPDATA, 'Microsoft/Windows/Start Menu/Programs/ApplyFuture.lnk'), join(USERPROFILE, 'Desktop/ApplyFuture.lnk')];
const installed = () => {
  const programs = join(LOCALAPPDATA, 'Programs');
  const file = existsSync(programs) && readdirSync(programs, { recursive: true }).find((f) => basename(f) === 'ApplyFuture.exe');
  return file ? join(programs, file) : '';
};
/** What Windows starts for an applyfuture:// link, or nothing. */
const forLinks = () => {
  try {
    return execFileSync('reg', ['query', 'HKCU\\Software\\Classes\\applyfuture\\shell\\open\\command', '/ve'], { encoding: 'utf8', stdio: 'pipe' });
  } catch {
    return '';
  }
};
/** The whole desktop, with the frame of the window and the taskbar. */
const desktop = (name) => {
  if (!SHOTS || !WINDOWS) return;
  const file = join(SHOTS, `windows-${name}.png`);
  execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$p = New-Object System.Drawing.Bitmap $b.Width, $b.Height
[System.Drawing.Graphics]::FromImage($p).CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$p.Save('${file}')`]);
};

let program = setup;
if (WINDOWS) {
  execFileSync(resolve(setup), ['/S']);
  program = await until('a program in its place', installed);
  for (const link of LINKS) assert.ok(existsSync(link), `no ${link}`);
  step('it installs without a question, with a link on the desktop and one in the Start menu');
}

// ── The program ────────────────────────────────────────────────────────────
let running;
async function start() {
  const child = spawn(program, ['--remote-debugging-port=9333', ...(WINDOWS ? [] : ['--no-sandbox'])], { stdio: 'ignore' });
  const gone = new Promise((r) => child.once('exit', r));
  running = child;
  const browser = await until('the program answers', () => chromium.connectOverCDP('http://127.0.0.1:9333').catch(() => null), 60);
  const page = await until('a window with the site', () => browser.contexts()[0]?.pages().find((p) => p.url().startsWith(SITE)), 60);
  page.setDefaultTimeout(20_000);
  return { page, gone, browser };
}
/** Closes the window as its cross does; the program ends with its last window. */
async function close({ page, gone, browser }) {
  await page.close({ runBeforeUnload: true });
  assert.equal(await Promise.race([gone, sleep(20_000).then(() => 'still runs')]), 0);
  await browser.close().catch(() => {});
}

try {
  let app = await start();
  await app.page.getByRole('heading', { level: 1 }).first().waitFor();
  assert.equal(await app.page.evaluate(() => typeof window.applyFuture.version), 'string');
  desktop('1-opened');
  step('it opens the site in a window of its own');

  await app.page.goto(`${SITE}/login`);
  await app.page.locator('input[type=email]').fill('talaba@example.com');
  await app.page.locator('input[type=password]').fill('namuna-parol');
  await app.page.keyboard.press('Enter');
  await app.page.locator('nav a[href="/docs"]').first().waitFor();
  await app.page.goto(`${SITE}/docs`);
  await app.page.getByRole('heading', { level: 1 }).first().waitFor();
  await sleep(1500);
  desktop('2-documents');
  step('a student signs in and sees their papers');

  await close(app);
  step('its window is closed, and the program is gone');

  app = await start();
  await app.page.locator('nav a[href="/docs"]').first().waitFor();
  step('started again, one is still signed in');

  if (WINDOWS) {
    await until('Windows knows whose links these are', () => forLinks().includes('ApplyFuture.exe'));
    // Signing in with Google goes on in the browser and comes back with such a link.
    await app.page.evaluate(() => window.applyFuture.google('/docs'));
    await sleep(3000);
    execFileSync('cmd', ['/c', 'start', '', 'applyfuture://login?error=google_denied']);
    await app.page.waitForURL((u) => u.searchParams.get('error') === 'google_denied');
    desktop('3-came-back');
    step('a link of the browser comes back into the open window');

    execFileSync(resolve(setup), ['/S']);
    assert.ok(installed());
    app = await start();
    await app.page.locator('nav a[href="/docs"]').first().waitFor();
    step('installed once more over the open program, it starts and still knows who one is');

    await close(app);
    execFileSync(join(dirname(program), 'Uninstall ApplyFuture.exe'), ['/S']);
    await until('the program is gone', () => !installed(), 90);
    await until('its links are gone', () => !LINKS.some(existsSync));
    await until('nobody answers applyfuture:// any more', () => !forLinks());
    step('removed, it leaves no program, no link and no address behind');
  } else {
    await close(app);
  }
} catch (e) {
  desktop('failed');
  throw e;
} finally {
  running?.kill();
}
