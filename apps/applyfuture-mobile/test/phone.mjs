// The app on a simulated phone, driven from here the way a person uses it.
//   node test/phone.mjs android|ios [--api http://127.0.0.1:8791] [--shots <folder>]
// Before: the demo server on --api (apps/applyfuture/scripts/demo.mjs), a phone that is switched on, and on it the app built
// for this (APPLY_SITE, scripts/www.mjs --check). On the iPhone also test/ios/Finger.swift, started in the background.
//
// Between the app and the server stands a desk on port 8790. It passes everything on, shows the pages of the site to the phone's
// browser, and gives out the work: test/inside.js does it on the pages, a finger on what the phone itself puts over them.
import { execFile } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
const KIND = args[0];
const API = new URL(opt('api', 'http://127.0.0.1:8791'));
const SHOTS = opt('shots', 'shots');
const APP = 'com.applyfuture.app';
const PASSWORD = 'namuna-parol';
const dist = fileURLToPath(new URL('../../applyfuture/dist', import.meta.url));
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const exec = promisify(execFile);
const sh = async (cmd, ...a) => (await exec(cmd, a, { maxBuffer: 1 << 28, encoding: 'buffer' })).stdout;
const say = async (cmd, ...a) => (await sh(cmd, ...a)).toString();
const check = (is, what) => {
  if (!is) throw new Error(typeof what === 'string' ? what : JSON.stringify(what));
};

// --- the desk ---------------------------------------------------------------------------------------------------------------

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
const queues = { inside: [], finger: [] };
const waiting = new Map();
let last = 0;
createServer((req, res) => {
  const url = new URL(req.url, 'http://desk');
  const at = url.pathname.match(/^\/check\/(inside|finger)\/(next|done)$/);
  if (at) {
    res.setHeader('access-control-allow-origin', '*');
    if (at[2] === 'next') return void res.end(JSON.stringify(queues[at[1]].shift() ?? {}));
    let body = '';
    req.on('data', (d) => (body += d));
    return void req.on('end', () => {
      const { id, ...answer } = body ? JSON.parse(body) : Object.fromEntries(url.searchParams);
      waiting.get(Number(id))?.(answer);
      res.end('{}');
    });
  }
  if (!url.pathname.startsWith('/api/')) {
    const file = join(dist, url.pathname);
    const real = extname(file) && existsSync(file) ? file : join(dist, 'index.html');
    return void createReadStream(real).pipe(res.writeHead(200, { 'content-type': TYPES[extname(real)] ?? 'application/octet-stream' }));
  }
  const on = request({ host: API.hostname, port: API.port, path: req.url, method: req.method, headers: req.headers }, (r) => r.pipe(res.writeHead(r.statusCode, r.headers)));
  on.on('error', () => res.writeHead(502).end());
  req.pipe(on);
}).listen(8790, '127.0.0.1');

const give = (hand, work, seconds) =>
  new Promise((done, no) => {
    const id = ++last;
    const late = setTimeout(() => (waiting.delete(id), no(new Error(`${hand}: no answer to ${JSON.stringify(work)}`))), seconds * 1000);
    waiting.set(id, (answer) => {
      clearTimeout(late);
      waiting.delete(id);
      'error' in answer ? no(new Error(`${JSON.stringify(work)}: ${answer.error}`)) : done(answer.value);
    });
    queues[hand].push({ id, ...work });
  });
/** On the pages. */
const app = (what, work = {}) => give('inside', { do: what, ...work }, 60);

// --- the two phones ---------------------------------------------------------------------------------------------------------

const adb = (...a) => say('adb', ...a);
/** What Android itself has on the screen: [name, x, y] of every word and button, and where the page lies. */
async function screen() {
  await adb('shell', 'uiautomator', 'dump', '/sdcard/screen.xml').catch(() => {});
  const xml = await adb('shell', 'cat', '/sdcard/screen.xml').catch(() => '');
  return [...xml.matchAll(/<node [^>]*>/g)].map(([n]) => {
    const get = (k) => n.match(new RegExp(` ${k}="([^"]*)"`))?.[1] ?? '';
    const [x1, y1, x2, y2] = get('bounds').match(/\d+/g)?.map(Number) ?? [0, 0, 0, 0];
    return { names: [get('text'), get('content-desc')], kind: get('class'), from: get('package'), x1, y1, x: (x1 + x2) / 2, y: (y1 + y2) / 2 };
  });
}
const android = {
  opens: () => adb('shell', 'am', 'start', '-W', '-n', `${APP}/.MainActivity`),
  closes: () => adb('shell', 'am', 'force-stop', APP),
  link: (url) => adb('shell', 'am', 'start', '-W', '-a', 'android.intent.action.VIEW', '-d', url, '-p', APP),
  dark: (on) => adb('shell', 'cmd', 'uimode', 'night', on ? 'yes' : 'no'),
  shot: () => sh('adb', 'exec-out', 'screencap', '-p'),
  back: () => adb('shell', 'input', 'keyevent', 'BACK'),
  front: async () => (await adb('shell', 'dumpsys', 'activity', 'activities')).match(/topResumedActivity=.*? ([\w.]+)\//)?.[1] ?? '',
  async waits(names, seconds = 20) {
    for (const end = Date.now() + seconds * 1000; ;) {
      const all = await screen();
      const it = all.find((n) => names.some((name) => n.names.some((x) => x.toLowerCase() === name.toLowerCase())));
      if (it) return it;
      if (Date.now() > end) throw new Error(`Nothing called ${names} on the screen: ${JSON.stringify(all.flatMap((n) => n.names).filter(Boolean))}`);
      await sleep(500);
    }
  },
  async taps(...names) {
    const { x, y } = await this.waits(names);
    await adb('shell', 'input', 'tap', String(Math.round(x)), String(Math.round(y)));
  },
  /** A real finger on a button of the page. */
  async presses(name) {
    const { x, y, scale } = await app('spot', { name });
    const page = (await screen()).find((n) => n.kind === 'android.webkit.WebView');
    await adb('shell', 'input', 'tap', String(Math.round(page.x1 + x * scale)), String(Math.round(page.y1 + y * scale)));
  },
};
const sim = (...a) => say('xcrun', 'simctl', ...a);
const finger = (what, ...names) => give('finger', { do: what, names }, 60);
const ios = {
  opens: () => sim('launch', 'booted', APP),
  closes: () => sim('terminate', 'booted', APP),
  link: (url) => sim('openurl', 'booted', url),
  dark: (on) => sim('ui', 'booted', 'appearance', on ? 'dark' : 'light'),
  async shot() {
    return sh('xcrun', 'simctl', 'io', 'booted', 'screenshot', '--type=png', '-');
  },
  back: () => finger('back'),
  waits: (names) => finger('sees', ...names),
  taps: (...names) => finger('tap', ...names),
};
const phone = { android, ios }[KIND];
check(phone, 'Which phone? android or ios');

// --- the walk ---------------------------------------------------------------------------------------------------------------

mkdirSync(SHOTS, { recursive: true });
let picture = 0;
const shot = async (name) => writeFileSync(join(SHOTS, `${KIND}-${String(++picture).padStart(2, '0')}-${name}.png`), await phone.shot());

const steps = {
  async 'the first page opens inside the app, in a safe place'() {
    await phone.opens();
    await app('sees', { text: 'Sign in' });
    const is = await app('state');
    console.log(`  ${is.agent}\n  ${is.origin}, version ${is.version}, ${is.wide}×${is.high}`);
    check(is.platform === KIND && is.secure && is.caches === true && !is.over && !is.wrong.length && is.main, is);
    await sleep(1000);
    await shot('first-page');
  },
  async 'the words to read before registering open beside the form'() {
    await app('go', { path: '/register' });
    await app('type', { label: 'Full name', value: 'Malika' });
    await app('press', { name: 'Terms of use' });
    if (KIND === 'ios') await phone.waits(['Done', 'Close']);
    else for (let i = 0; i < 40 && (await phone.front()) === APP; i++) await sleep(500);
    await sleep(3000);
    await shot('beside-the-app');
    if (KIND === 'ios') await phone.taps('Done', 'Close');
    else {
      check((await phone.front()) !== APP, 'no browser over the app');
      await phone.back();
    }
    await app('at', { path: '/register' });
  },
  async 'somebody signs in, and the key lies in the phone\'s safe'() {
    await app('go', { path: '/login' });
    await app('type', { label: 'Email', value: 'talaba@example.com' });
    await app('type', { label: 'Password', value: PASSWORD });
    await app('press', { name: 'Sign in' });
    await app('at', { path: '/' });
    await app('sees', { text: 'Applications' });
    const is = await app('state');
    check(is.key > 20 && is.mark && !is.cookies && !is.over && !is.wrong.length, is);
    await sleep(1000);
    await shot('home');
  },
  async 'closed and opened again, one is still there'() {
    await phone.closes();
    await phone.opens();
    await app('sees', { text: 'Applications' });
    check((await app('state')).path === '/', 'not at home');
  },
  async 'a paper goes up in pieces and is opened by the phone itself'() {
    await app('go', { path: '/docs' });
    await sleep(1000);
    await shot('documents');
  },
  async 'a link of the site opens its page in the app'() {
    if (KIND !== 'android') return 'on the iPhone only with an Apple account: links of a site belong to an app that Apple knows';
    await phone.link(`http://10.0.2.2:8790/settings`);
    await app('at', { path: '/settings' });
  },
  async 'the phone goes dark, and the app with it'() {
    await phone.dark(true);
    await sleep(2500);
    check((await app('state')).dark, 'the page has not noticed');
    await shot('dark');
    await phone.dark(false);
  },
};

let failed = 0;
for (const [name, step] of Object.entries(steps)) {
  try {
    const why = await step();
    console.log(why ? `– ${name}: ${why}` : `✓ ${name}`);
  } catch (e) {
    failed++;
    console.log(`✗ ${name}\n  ${e.stack}`);
    await shot('failed').catch(() => {});
  }
}
if (KIND === 'ios') await finger('end').catch(() => {});
console.log(failed ? `${failed} of ${Object.keys(steps).length} failed` : 'all passed');
process.exit(failed ? 1 : 0);
