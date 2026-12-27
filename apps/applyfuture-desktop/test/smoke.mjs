// Drives the real program against a small stand-in for the site:
//   xvfb-run -a node apps/applyfuture-desktop/test/smoke.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pdf } from '../../applyfuture/scripts/people.mjs';
import { SECURITY } from '../../applyfuture/src/server/headers.ts';

const require = createRequire(import.meta.url);
const { _electron } = require('playwright');
// Without a stroke at its end: on Windows "…\" would swallow the quotation mark.
const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const home = mkdtempSync(join(tmpdir(), 'apply-desktop-'));

// The site's real rules for its pages, and a paper to look at.
const { 'strict-transport-security': _, ...RULES } = SECURITY;
const PAPER = Buffer.from(await pdf('Passport', 'NAMUNA').arrayBuffer());

const asked = [];
const site = createServer((req, res) => {
  asked.push(req.url);
  // Like the real server: without the program's own header nobody is signed in.
  if (req.url.startsWith('/api/auth/desktop')) return res.writeHead(302, { location: req.headers['x-applyfuture-desktop'] ? '/signed-in' : '/login?error=google_failed' }).end();
  if (req.url === '/paper.pdf') return res.writeHead(200, { ...RULES, 'content-type': 'application/pdf' }).end(PAPER);
  if (req.url === '/paper') return res.writeHead(200, { ...RULES, 'content-type': 'text/html' }).end('<!doctype html><title>Paper</title><body>');
  res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><title>Page ${req.url}</title><a id="out" href="https://example.com/x">out</a><a id="mail" href="mailto:a@example.com">mail</a><a id="in" href="/two">in</a><input>`);
});
const listen = (port) => new Promise((r) => site.listen(port, '127.0.0.1', () => r(site.address().port)));
const port = await listen(0);
const SITE = `http://127.0.0.1:${port}`;

const start = async () => {
  const app = await _electron.launch({
    executablePath: require('electron'),
    args: [...(process.platform === 'linux' ? ['--no-sandbox'] : []), `--user-data-dir=${home}`, root],
    env: { ...process.env, APPLY_SITE: SITE },
  });
  // Nothing of this test may open a real browser.
  await app.evaluate(({ shell }) => {
    globalThis.opened = [];
    shell.openExternal = async (url) => void globalThis.opened.push(url);
  });
  const page = await app.firstWindow();
  page.setDefaultTimeout(8000);
  await page.waitForLoadState();
  return { app, page };
};
const opened = (app) => app.evaluate(() => globalThis.opened);
// Windows takes its time to say that nobody answers at an address.
const until = async (what, test) => {
  for (let i = 0; i < 250; i++) {
    if (await test()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.fail(`never happened: ${what}`);
};
const step = (name) => console.log(`ok  ${name}`);
/** A window opened from the page, as a click on "open in a new window" does it. */
const another = async (path) => {
  const opens = app.waitForEvent('window');
  await page.evaluate((p) => void window.open(p), path);
  const second = await opens;
  second.setDefaultTimeout(8000);
  second.on('dialog', () => {}); // the program answers it, not the test
  return second;
};

let { app, page } = await start();
try {
  assert.equal(await page.title(), 'Page /');
  assert.equal(await page.evaluate(() => window.applyFuture.version), JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version);
  assert.equal(await page.evaluate(() => typeof window.require + typeof window.process), 'undefinedundefined');
  step('opens the site; the page gets the program’s few functions and nothing of the computer');

  // page.click() would wait for ever for a navigation that the program stops.
  const press = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
  await press('#out');
  await press('#mail');
  await until('two links outside', async () => (await opened(app)).length === 2);
  assert.deepEqual(await opened(app), ['https://example.com/x', 'mailto:a@example.com']);
  assert.equal(page.url(), `${SITE}/`);
  await page.evaluate(() => void window.open('file:///etc/passwd'));
  await page.evaluate(() => void (location.href = 'javascript:void 0'));
  assert.equal((await opened(app)).length, 2);
  await press('#in');
  await page.waitForURL(`${SITE}/two`);
  step('other sites open in the browser, our pages in the window');

  const link = (l) => app.evaluate(({ app: a }, x) => a.emit('second-instance', {}, ['x', x]), l);
  for (const l of ['applyfuture://login?code=stranger', 'applyfuture://login?error=google_failed']) await link(l);
  await page.waitForTimeout(300);
  assert.equal(page.url(), `${SITE}/two`);
  await page.evaluate(() => window.applyFuture.google('/apps'));
  await until('the browser for Google', async () => (await opened(app)).length === 3);
  const google = new URL((await opened(app))[2]);
  assert.equal(google.origin + google.pathname, `${SITE}/api/auth/google/start`);
  assert.deepEqual([...google.searchParams.keys()], ['desktop', 'lang']);
  await link('applyfuture://login?error=google_denied');
  await page.waitForURL(`${SITE}/login?error=google_denied&next=%2Fapps`);
  await link('applyfuture://login?code=c0de');
  await page.waitForURL(`${SITE}/signed-in`);
  const back = new URL(asked.find((u) => u.startsWith('/api/auth/desktop')), SITE).searchParams;
  assert.equal(back.get('code'), 'c0de');
  assert.equal(back.get('next'), '/apps');
  assert.equal(createHash('sha256').update(back.get('verifier')).digest('base64url'), google.searchParams.get('desktop'));
  step('Google sign-in: the secret stays here, a refusal is told, a stranger’s link does nothing');

  const menu = () => app.evaluate(({ Menu, nativeTheme }) => [nativeTheme.themeSource, ...Menu.getApplicationMenu().items.map((i) => i.label)]);
  await page.evaluate(() => window.applyFuture.look({ lang: 'ru', theme: 'dark' }));
  await until('a Russian menu', async () => (await menu()).includes('Вид'));
  assert.equal((await menu())[0], 'dark');
  await page.evaluate(() => window.applyFuture.look({ lang: '__proto__', theme: 'x' }));
  await page.waitForTimeout(200);
  assert.equal((await menu())[0], 'dark');
  step('menu and title bar follow the app’s language and theme');

  await page.evaluate(() => {
    window.applyFuture.badge(3);
    window.applyFuture.badge('x');
    window.applyFuture.notify({ title: 'T', body: 'B', link: '/apps/1' });
    window.applyFuture.notify(null);
    window.links = [];
    window.applyFuture.onOpen((l) => window.links.push(l));
  });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.send('open', '/apps/1'));
  await until('the notification’s link', () => page.evaluate(() => window.links.length === 1));
  step('notifications bring their link back to the page');

  await page.goto(`${SITE}/paper`);
  await page.evaluate(async () => {
    const frame = document.createElement('iframe');
    frame.src = URL.createObjectURL(await (await fetch('/paper.pdf')).blob());
    document.body.append(frame);
  });
  await until('the PDF viewer', async () => page.frames().some((f) => f.url().startsWith('chrome-extension://')));
  step('shows a PDF inside the page, with the site’s own security rules');

  // The site is unreachable: our own page says so, and goes back by itself.
  site.closeAllConnections();
  await new Promise((r) => site.close(r));
  await app.evaluate(({ BrowserWindow }, url) => BrowserWindow.getAllWindows()[0].loadURL(url).catch(() => {}), `${SITE}/later`);
  await until('the offline page', async () => page.url().startsWith('file:'));
  await until('its words in Russian', async () => (await page.textContent('h1').catch(() => '')) === 'Нет связи с интернетом');
  const second = await another(`${SITE}/paper`);
  await until('the offline page in a second window', async () => second.url().startsWith('file:'));
  await second.close();
  await listen(port);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.waitForURL(`${SITE}/later`);
  step('without internet it says so and goes on when it is back');

  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setBounds({ x: 60, y: 50, width: 900, height: 700 }));
  await page.waitForTimeout(300);
  await app.close();
  ({ app, page } = await start());
  const place = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds());
  assert.deepEqual([place.width, place.height], [900, 700]);
  assert.ok((await menu()).includes('Вид'));
  step('remembers its place and language');

  // Something typed and not saved: the program asks instead of refusing silently.
  page.on('dialog', () => {}); // the program answers it, not the test
  await page.fill('input', 'x');
  await page.evaluate(() => window.addEventListener('beforeunload', (e) => e.preventDefault()));
  await app.evaluate(({ dialog }) => {
    globalThis.questions = [];
    dialog.showMessageBoxSync = (_w, o) => (globalThis.questions.push(o.message), 0);
  });
  const windows = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => new URL(w.webContents.getURL()).pathname).sort());
  const close = (path) => app.evaluate(({ BrowserWindow }, p) => BrowserWindow.getAllWindows().find((w) => new URL(w.webContents.getURL()).pathname === p).close(), path);
  const questions = () => app.evaluate(() => globalThis.questions.length);
  await close('/');
  await until('the question', async () => (await questions()) === 1);
  assert.deepEqual(await windows(), ['/']);
  step('asks before unsaved words are lost');

  const two = await another('/two');
  await two.waitForURL(`${SITE}/two`);
  asked.length = 0;
  await app.evaluate(({ BrowserWindow, Menu }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().endsWith('/two'));
    Menu.getApplicationMenu().items.flatMap((i) => i.submenu.items).find((i) => i.accelerator === 'CmdOrCtrl+R').click({}, w, w.webContents);
  });
  await until('that window loads again', async () => asked.length > 0);
  assert.deepEqual(asked, ['/two']);
  await two.waitForLoadState();
  await two.fill('input', 'x');
  await two.evaluate(() => window.addEventListener('beforeunload', (e) => e.preventDefault()));
  await close('/two');
  await until('the question of the second window', async () => (await questions()) === 2);
  assert.deepEqual(await windows(), ['/', '/two']);
  await app.evaluate(({ dialog }) => void (dialog.showMessageBoxSync = () => 1));
  await close('/');
  await until('only the first window is gone', async () => (await windows()).join() === '/two');
  const gone = app.waitForEvent('close');
  await close('/two');
  await gone;
  step('a second window has its own words, its own question and its own menu');
} finally {
  await app.close().catch(() => {});
  site.closeAllConnections();
  site.close();
  rmSync(home, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); // Windows holds the files a little longer
}
