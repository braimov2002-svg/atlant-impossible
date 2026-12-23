// The app on a simulated phone, driven from here the way a person uses it.
//   node test/phone.mjs android|ios [--api http://127.0.0.1:8791] [--shots <folder>]
// Before: the demo server on --api (apps/applyfuture/scripts/demo.mjs), a phone that is switched on, and on it the app built
// for this (APPLY_SITE, scripts/www.mjs --check). On the iPhone also the program `axe` (github.com/cameroncooke/AXe), which
// touches a simulated phone and reads what is on it.
//
// Between the app and the server stands a desk on port 8790. It passes everything on, shows the pages of the site to the phone's
// browser, and gives out the work that test/inside.js does on the pages. What the phone itself puts over them is touched from here.
import { execFile } from 'node:child_process';
import { appendFileSync, createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
const KIND = args[0];
const API = new URL(opt('api', 'http://127.0.0.1:8791'));
const SHOTS = opt('shots', 'shots');
const APP = 'com.applyfuture.app';
const PERSON = { name: 'Malika Karimova', email: `phone-${Date.now()}@example.com`, password: 'namuna-parol' };
/** Two million letters and a bit: a file of several pieces. */
const PAPER = { name: 'Passport.pdf', type: 'application/pdf', size: 2_100_000 };
const dist = fileURLToPath(new URL('../../applyfuture/dist', import.meta.url));
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const exec = promisify(execFile);
/** A phone that no longer answers must not stop the whole walk. */
const sh = async (cmd, ...a) => (await exec(cmd, a, { maxBuffer: 1 << 28, encoding: 'buffer', timeout: 180_000, killSignal: 'SIGKILL' })).stdout;
const say = async (cmd, ...a) => (await sh(cmd, ...a)).toString();
const check = (is, what) => {
  if (!is) throw new Error(typeof what === 'string' ? what : JSON.stringify(what));
};

// --- the desk ---------------------------------------------------------------------------------------------------------------

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
let queue = [];
/** The pages of the site the phone's browser has asked for: those of the app lie in the app. */
const browsed = [];
const waiting = new Map();
let last = 0;
/** The app's pages have asked for work already. */
let there = false;
createServer((req, res) => {
  const url = new URL(req.url, 'http://desk');
  const at = url.pathname.match(/^\/check\/inside\/(next|done)$/);
  if (at) {
    res.setHeader('access-control-allow-origin', '*');
    there = true;
    if (at[1] === 'next') return void res.end(JSON.stringify(queue.shift() ?? {}));
    let body = '';
    req.on('data', (d) => (body += d));
    return void req.on('end', () => {
      const { id, ...answer } = JSON.parse(body);
      waiting.get(id)?.(answer);
      res.end('{}');
    });
  }
  if (!url.pathname.startsWith('/api/')) {
    const file = join(dist, url.pathname);
    const real = extname(file) && existsSync(file) ? file : join(dist, 'index.html');
    if (!extname(file)) browsed.push(url.pathname);
    return void createReadStream(real).pipe(res.writeHead(200, { 'content-type': TYPES[extname(real)] ?? 'application/octet-stream' }));
  }
  const on = request({ host: API.hostname, port: API.port, path: req.url, method: req.method, headers: req.headers }, (r) => r.pipe(res.writeHead(r.statusCode, r.headers)));
  on.on('error', () => res.writeHead(502).end());
  req.pipe(on);
}).listen(8790, '127.0.0.1');

/** On the pages. */
const app = (what, details = {}) =>
  new Promise((done, no) => {
    const work = { do: what, ...details };
    const id = ++last;
    const late = setTimeout(() => {
      waiting.delete(id);
      // Nobody has fetched it: it must not be done in the middle of a later step.
      queue = queue.filter((x) => x.id !== id);
      no(new Error(`no answer to ${JSON.stringify(work)}`));
    }, 90_000);
    waiting.set(id, (answer) => {
      clearTimeout(late);
      waiting.delete(id);
      'error' in answer ? no(new Error(`${JSON.stringify(work)}: ${answer.error}`)) : done(answer.value);
    });
    queue.push({ id, ...work });
  });
const until = async (what, is, seconds = 20) => {
  for (const end = Date.now() + seconds * 1000; ;) {
    const it = await is();
    if (it) return it;
    if (Date.now() > end) throw new Error(`${what}: waited ${seconds} seconds`);
    await sleep(500);
  }
};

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
  shares: (uri, type) => adb('shell', 'am', 'start', '-W', '-a', 'android.intent.action.SEND', '-d', uri, '-t', type, '--eu', 'android.intent.extra.STREAM', uri, '--grant-read-uri-permission', '-p', APP),
  dark: (on) => adb('shell', 'cmd', 'uimode', 'night', on ? 'yes' : 'no'),
  shot: () => sh('adb', 'exec-out', 'screencap', '-p'),
  back: () => adb('shell', 'input', 'keyevent', 'BACK'),
  /** Out of another program, back to the app. On a new phone such programs have hints of their own that take the first press. */
  async returns() {
    for (let i = 0; i < 3; i++) {
      await this.back();
      if (await until('the app again', async () => (await this.front()) === APP, 5).catch(() => false)) return;
    }
    throw new Error(`${await this.front()} does not go away`);
  },
  front: async () => (await adb('shell', 'dumpsys', 'activity', 'activities')).match(/topResumedActivity=.*? ([\w.]+)\//)?.[1] ?? '',
  async waits(names, seconds = 20) {
    let all = [];
    const seen = async () => (all = await screen()).find((n) => names.some((name) => n.names.some((x) => x.toLowerCase() === name.toLowerCase())));
    return until(`${names}`, seen, seconds).catch((e) => Promise.reject(new Error(`${e.message}. On the screen: ${JSON.stringify(all.flatMap((n) => n.names).filter(Boolean))}`)));
  },
  async taps(...names) {
    const { x, y } = await this.waits(names);
    await adb('shell', 'input', 'tap', String(Math.round(x)), String(Math.round(y)));
  },
  /** A real finger on a button of the page. */
  async presses(name) {
    const { x, y, scale } = await app('spot', { name });
    const page = await until('the page', async () => (await screen()).find((n) => n.kind === 'android.webkit.WebView'));
    await adb('shell', 'input', 'tap', String(Math.round(page.x1 + x * scale)), String(Math.round(page.y1 + y * scale)));
  },
};
const sim = (...a) => say('xcrun', 'simctl', ...a);
const screenFile = join(tmpdir(), 'apply-screen.png');
const axe = (...a) => say('axe', ...a, '--udid', process.env.PHONE);
const ios = {
  opens: () => sim('launch', 'booted', APP),
  closes: () => sim('terminate', 'booted', APP),
  link: (url) => sim('openurl', 'booted', url),
  dark: (on) => sim('ui', 'booted', 'appearance', on ? 'dark' : 'light'),
  async shot() {
    await sim('io', 'booted', 'screenshot', '--type=png', screenFile);
    return readFileSync(screenFile);
  },
  back: () => phone.swipes[0](),
  /** A made-up finger is not taken for one from the edge every time: from the very edge or a little inside, quick or slow. */
  swipes: [
    () => axe('gesture', 'swipe-from-left-edge'),
    ...[['0', '0.3'], ['1', '0.8'], ['4', '0.5']].map(([from, time]) => () => axe('swipe', '--start-x', from, '--start-y', '420', '--end-x', '360', '--end-y', '420', '--duration', time)),
  ],
  /** A real finger on a button of the page, which lies on the whole of the screen. */
  async presses(name) {
    const { x, y } = await app('spot', { name });
    await axe('tap', '-x', String(Math.round(x)), '-y', String(Math.round(y)));
  },
  /** All that has a name on the screen, whichever program shows it, in points. */
  async screen() {
    const all = [];
    const read = (n) => {
      if (Array.isArray(n)) return n.forEach(read);
      if (!n || typeof n !== 'object') return;
      const { x, y, width, height } = n.frame ?? {};
      if (width) all.push({ names: [n.AXLabel, n.label, n.title, n.AXValue, n.value].filter((s) => typeof s === 'string' && s), x: x + width / 2, y: y + height / 2, width, height });
      Object.values(n).forEach(read);
    };
    read(JSON.parse(await axe('describe-ui')));
    return all;
  },
  async waits(names, seconds = 30) {
    let all = [];
    const seen = async () => (all = await this.screen().catch((e) => told(`  ${e.message.slice(0, 300)}`) ?? [])).findLast((n) => names.some((name) => n.names.some((x) => x.toLowerCase() === name.toLowerCase())));
    return until(`${names}`, seen, seconds).catch((e) => Promise.reject(new Error(`${e.message}. On the screen: ${JSON.stringify(all.flatMap((n) => n.names)).slice(0, 1500)}`)));
  },
  /** What the phone has put over the app is gone. The words of the app's own pages are not among those that can be read here. */
  uncovered: () => until('the app again', async () => {
    const all = await ios.screen().catch(() => []);
    return all.length && !all.some((n) => n.names.some((x) => ['Done', 'Close', 'Save'].includes(x)));
  }, 60),
  /** Should the button have no name that can be read, it stands in this corner. */
  async tapsOr([right, down], ...names) {
    const place = await this.waits(names, 8).catch(async (e) => {
      told(`  ${e.message}`);
      const { width = 402, height = 874 } = (await this.screen().catch(() => []))[0] ?? {};
      return { names: ['the sign in the corner'], x: width * right, y: height * down };
    });
    told(`  touches «${place.names[0]}» at ${Math.round(place.x)}, ${Math.round(place.y)}`);
    await axe('tap', '-x', String(Math.round(place.x)), '-y', String(Math.round(place.y)));
  },
};
const phone = { android, ios }[KIND];
check(phone, 'Which phone? android or ios');

// --- the walk ---------------------------------------------------------------------------------------------------------------

mkdirSync(SHOTS, { recursive: true });
// The log of a machine that is given up is lost; what was seen until then is written down at once.
const told = (text) => {
  const line = `${new Date().toISOString().slice(11, 19)} ${text}`;
  console.log(line);
  appendFileSync(join(SHOTS, 'steps.txt'), `${line}\n`);
};
let picture = 0;
const shot = async (name) => writeFileSync(join(SHOTS, `${KIND}-${String(++picture).padStart(2, '0')}-${name}.png`), await phone.shot());

const steps = {
  async 'the first page opens inside the app, in a safe place'() {
    await phone.opens();
    // The first time after it has been switched on, a phone is busy with itself.
    await until('the page in the app', () => there, 300);
    await app('sees', { text: 'Sign in' });
    const is = await app('state');
    console.log(`  ${is.agent}\n  ${is.origin}, version ${is.version}, ${is.wide}×${is.high}`);
    check(is.platform === KIND && is.secure && is.caches === true && !is.over && !is.wrong.length && is.main, is);
    await sleep(1000);
    await shot('first-page');
  },
  async 'the words to read before registering open beside the form'() {
    await app('go', { path: '/register' });
    await app('type', { label: 'First name and surname', value: PERSON.name });
    // One after the other: the second opens only when the first has gone.
    for (const [name, path] of [['Terms of use', '/terms'], ['Personal data', '/privacy']]) {
      await app('press', { name });
      // A new phone's browser first wants to know who uses it.
      const asked = async () => {
        if (browsed.includes(path)) return true;
        if (KIND === 'android') for (const n of await screen()) if (n.names.some((x) => ['Use without an account', 'No thanks', 'Got it'].includes(x))) await adb('shell', 'input', 'tap', `${Math.round(n.x)}`, `${Math.round(n.y)}`);
      };
      await until(`the browser of the phone with ${path}`, asked, 60);
      if (KIND === 'android') await until('a browser over the app', async () => (await phone.front()) !== APP);
      await sleep(4000);
      await shot(`beside-the-app${path.replace('/', '-')}`);
      if (KIND === 'android') {
        await phone.returns();
        continue;
      }
      await phone.tapsOr([0.1, 0.125], 'Close', 'Done');
      await phone.uncovered();
    }
    await shot('beside-the-app-closed');
    await app('at', { path: '/register' });
    check((await app('state')).typed.includes(PERSON.name), 'the name typed before is gone');
  },
  async 'somebody registers, and the key lies in the phone\'s safe'() {
    await app('go', { path: '/register' });
    await app('type', { label: 'First name and surname', value: PERSON.name });
    await app('type', { label: 'Email', value: PERSON.email });
    await app('type', { label: 'Password', value: PERSON.password });
    await app('press', { name: 'I accept the terms and agree' });
    await app('press', { name: 'Create an account' });
    await app('left', { path: '/register' });
    const is = await app('state');
    check(is.key > 20 && is.mark && !is.cookies && !is.over && !is.wrong.length, is);
    await sleep(1500);
    await shot('registered');
  },
  async 'closed and opened again, one is still there'() {
    await phone.closes();
    await phone.opens();
    await app('go', { path: '/settings' });
    await app('sees', { text: PERSON.email });
    await shot('settings');
  },
  async 'signed out, the safe is empty; signed in again, it is not'() {
    await app('go', { path: '/settings' });
    await app('press', { name: 'Sign out' });
    await app('left', { path: '/settings' });
    check(!(await app('state')).key, 'the key is still there');
    await app('go', { path: '/login' });
    await app('type', { label: 'Email', value: PERSON.email });
    await app('type', { label: 'Password', value: PERSON.password });
    await app('press', { name: 'Sign in' });
    await app('at', { path: '/' });
    await app('sees', { text: 'Applications' });
    check((await app('state')).key > 20, 'no key');
    await sleep(1000);
    await shot('home');
  },
  async 'a paper of several pieces goes up'() {
    await app('go', { path: '/docs' });
    await app('press', { name: 'Start uploading' });
    await app('pick', PAPER);
    await sleep(1500);
    await shot('picked');
    await app('press', { name: 'Upload' });
    await app('sees', { text: 'Document uploaded', ms: 80_000 });
    await shot('uploaded');
    await app('press', { name: 'Uploaded 1' });
    await app('press', { name: 'Passport' });
    await app('sees', { text: PAPER.name });
    await shot('paper');
  },
  async 'the phone opens it in its own reader'() {
    await app('press', { name: 'Open' });
    if (KIND === 'ios') {
      const reader = await phone.waits(['Done', 'Close'], 40).catch((e) => told(`  ${e.message}`));
      await sleep(2500);
      await shot('reader');
      if (!reader) await phone.tapsOr([0.1, 0.09], 'Done', 'Close');
      else await axe('tap', '-x', String(Math.round(reader.x)), '-y', String(Math.round(reader.y)));
      return void (await phone.uncovered());
    }
    // A phone without a program for such files is told so.
    const what = await Promise.any([
      until('a reader', async () => [await phone.front()].find((x) => x && x !== APP)),
      app('sees', { text: 'There is no app on this phone', ms: 20_000 }).then(() => ''),
    ]);
    await sleep(2500);
    await shot('reader');
    if (!what) return 'this phone has no reader, and the app says so';
    told(`  opened by ${what}`);
    await phone.returns();
  },
  async 'a copy is saved whole in a folder one chooses'() {
    await app('press', { name: 'Download' });
    await sleep(2500);
    await shot('saving');
    if (KIND === 'ios') await phone.tapsOr([0.91, 0.09], 'Save', 'Move', 'Copy', 'Add');
    else await phone.taps('Save', 'Move', 'Copy', 'Add', 'Open');
    await app('sees', { text: 'Saved' });
    const [sizes, where] = KIND === 'ios'
      ? [await say('find', `${process.env.HOME}/Library/Developer/CoreSimulator/Devices`, '-path', '*File Provider Storage*', '-name', 'Passport*.pdf', '-exec', 'stat', '-f', '%z', '{}', ';'), 'on the iPhone']
      : [await adb('shell', 'find', '/sdcard/', '-name', "'Passport*.pdf'", '-exec', 'stat', '-c', '%s', '{}', '\\;'), 'on the phone'];
    check(sizes.trim() === `${PAPER.size}`, `${where}: ${sizes.trim() || 'nothing'} instead of ${PAPER.size} bytes`);
  },
  async 'a picture shared by another app asks which paper it is'() {
    if (KIND !== 'android') return 'the app does not stand in the iPhone\'s list of «Share» yet';
    writeFileSync(join(SHOTS, 'shared.png'), await phone.shot());
    await adb('push', join(SHOTS, 'shared.png'), '/sdcard/Pictures/diploma #1.png');
    const uri = await until('the picture in the gallery', async () => {
      const id = (await adb('shell', 'content', 'query', '--uri', 'content://media/external/images/media', '--projection', '_id:_display_name')).match(/_id=(\d+), _display_name=diploma #1\.png/)?.[1];
      return id && `content://media/external/images/media/${id}`;
    });
    await phone.shares(uri, 'image/png');
    await app('sees', { text: 'Which document is this?' });
    await app('sees', { text: 'diploma #1.png' });
    await sleep(1000);
    await shot('shared');
  },
  async '«back» closes what lies over the page, then goes a page back, then leaves the app'() {
    if (KIND === 'android') {
      await phone.back();
      await app('gone', { text: 'Which document is this?' });
    }
    if (KIND === 'android') {
      await app('go', { path: '/' });
      await app('go', { path: '/docs' });
    } else {
      // On its way back an iPhone passes over every page that opened without somebody's finger.
      await app('go', { path: '/settings' });
      for (const [name, path] of [['Home', '/'], ['Documents', '/docs']]) {
        await phone.presses(name);
        await app('at', { path });
        await sleep(800);
      }
    }
    await sleep(500);
    if (KIND !== 'android') {
      for (const [n, swipe] of phone.swipes.entries()) {
        await swipe().catch((e) => console.log(`swipe ${n + 1}: ${e.message.slice(0, 160)}`));
        await sleep(1500);
        if ((await app('state')).path === '/') return void console.log(`swipe ${n + 1} went back`);
      }
      throw new Error('no swipe from the edge went back');
    }
    await phone.back();
    await app('at', { path: '/' });
    // Everything visited before lies behind the first page of this visit.
    for (let i = 0; i < 12 && (await phone.front()) === APP; i++) {
      await phone.back();
      await sleep(1200);
    }
    check((await phone.front()) !== APP, 'one cannot get out of the app');
    await phone.opens();
    check((await app('state')).key > 20, 'the app has begun anew');
  },
  async 'the camera takes a paper'() {
    if (KIND !== 'android') return 'a simulated iPhone has no camera: to be tried on a real one';
    await app('go', { path: '/docs' });
    await app('press', { name: 'Upload the next one' });
    await phone.presses('Take a photo');
    await until('the camera', async () => (await phone.front()) !== APP);
    await sleep(4000);
    await shot('camera');
    // The first time it asks about places and shows how it works.
    for (const words of [['While using the app', 'Only this time', "Don\u2019t allow", "Don't allow"], ['Next', 'Got it', 'OK']]) await phone.waits(words, 3).then(({ x, y }) => adb('shell', 'input', 'tap', `${x}`, `${y}`), () => {});
    await phone.taps('Shutter', 'Take photo', 'Shutter button');
    await sleep(3000);
    await phone.taps('Done', 'OK', 'Save');
    await until('the app again', async () => (await phone.front()) === APP);
    await sleep(2500);
    await shot('photographed');
    await app('press', { name: 'Upload' });
    await app('sees', { text: 'Document uploaded', ms: 60_000 });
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
const names = Object.keys(steps);
const end = Date.now() + 25 * 60_000;
for (const [name, step] of Object.entries(steps)) {
  // A machine for this is waited for by others too: where the app does not even open, or everything takes for ever, there is nothing more to learn.
  if ((failed && name === names[1]) || Date.now() > end) {
    failed = names.length - names.indexOf(name) + failed;
    told(`✗ given up before «${name}»`);
    break;
  }
  try {
    const why = await step();
    told(why ? `– ${name}: ${why}` : `✓ ${name}`);
  } catch (e) {
    failed++;
    told(`✗ ${name}\n  ${e.stack}`);
    await shot('failed').catch((why) => told(`  no picture of it: ${why.message}`));
    // The next step is not to stumble over what this one has left behind.
    await phone.closes().catch(() => {});
    await phone.opens().catch((why) => told(`  the app does not open again: ${why.message}`));
  }
}
told(failed ? `${failed} of ${names.length} failed` : 'all passed');
process.exit(failed ? 1 : 0);
