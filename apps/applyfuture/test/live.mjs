// Tries the app where people find it, as those do who come for the first time:
//   node apps/applyfuture/test/live.mjs https://applyfuture.braimov2002.workers.dev [--shots <folder>]
// A visitor opens the pages. Two invented people register; one brings papers, the other tries to open them.
// Both delete their accounts at the end, so that nothing of it stays.
import { mkdirSync } from 'node:fs';
import { chromium, request } from 'playwright';
import { pdf, profileOf } from '../scripts/people.mjs';

const site = process.argv[2]?.replace(/\/$/, '');
if (!/^https?:/.test(site ?? '')) throw new Error('Say which address: node test/live.mjs https://…');
const at = process.argv.indexOf('--shots');
const shots = at > 0 ? process.argv[at + 1] : '';
if (shots) mkdirSync(shots, { recursive: true });
// Where the network goes through a proxy, requests go the same way as the browser.
const proxy = process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {};
const PIECE = 512 * 1024;
const PASSWORD = `demo-${Math.random().toString(36).slice(2)}`;

let wrong = 0;
const says = (ok, what) => {
  console.log(`${ok ? '✓' : '✗'} ${what}`);
  if (!ok) wrong++;
};
/** One thing somebody does; what goes wrong in it does not stop the others. */
async function does(what, act) {
  const began = Date.now();
  try {
    const more = await act();
    says(true, `${what} (${Date.now() - began} ms)${more ? `: ${more}` : ''}`);
  } catch (err) {
    says(false, `${what}: ${String(err.message ?? err).split('\n')[0].slice(0, 300)}`);
  }
}
const is = (ok, what) => {
  if (!ok) throw new Error(what);
};

/** Somebody with cookies of their own. */
async function somebody(name) {
  const ctx = await request.newContext({ baseURL: site, extraHTTPHeaders: { origin: site }, ...proxy });
  const ask = (method, path, data, headers) => ctx.fetch(`/api${path}`, { method, headers, ...(data === undefined ? {} : { data }) });
  const answer = async (...a) => {
    const res = await ask(...a);
    is(res.ok(), `${a[0]} ${a[1]} answered ${res.status()} ${(await res.text()).slice(0, 160)}`);
    return res.json();
  };
  return { name, email: `demo-${Math.random().toString(36).slice(2, 10)}@example.com`, ask, answer };
}
/** The file goes in pieces, as the app sends it (src/client/files.ts). */
async function brings(who, bytes, name, fields) {
  const { id } = await who.answer('POST', '/files', bytes.subarray(0, PIECE), { 'x-name': name, 'x-size': String(bytes.length) });
  for (let n = 1; n * PIECE < bytes.length; n++) await who.answer('PUT', `/files/${id}/${n}`, bytes.subarray(n * PIECE, (n + 1) * PIECE));
  return (await who.answer('POST', '/documents', { ...fields, file: id })).id;
}

// --- the server ------------------------------------------------------------

const visitor = await somebody('visitor');
await does('the server answers', async () => {
  const s = await visitor.answer('GET', '/auth/state');
  return s.setup ? 'nobody has set the app up yet' : '';
});
await does('the list of universities', async () => {
  const { countries } = await visitor.answer('GET', '/catalog');
  return `${countries.length} countries, open: ${countries.filter((c) => c.state === 'open').map((c) => c.code).join(', ') || 'none'}`;
});
await does('what is not there is said in words', async () => {
  const res = await visitor.ask('GET', '/no-such-thing');
  is([401, 404].includes(res.status()) && (await res.json()).error, `answered ${res.status()}`);
});
await does('nobody gets papers, answers or the desk without signing in', async () => {
  for (const path of ['/profile', '/documents', '/applications', '/staff/students', '/data']) {
    const { status } = await visitor.ask('GET', path).then((r) => ({ status: r.status() }));
    is(status === 401, `${path} answered ${status}`);
  }
});
await does('every page comes with the rules of safety', async () => {
  const h = (await visitor.ask('GET', '/auth/state')).headers();
  const page = (await (await request.newContext(proxy)).get(site)).headers();
  for (const name of ['content-security-policy', ...(site.startsWith('https:') ? ['strict-transport-security'] : []), 'x-frame-options', 'x-content-type-options']) is(h[name] && page[name], `${name} is missing`);
});

const people = [await somebody('MALIKA'), await somebody('JASUR')];
const [one, other] = people;
for (const p of people)
  await does('somebody registers', () => p.answer('POST', '/auth/register', { email: p.email, password: PASSWORD, name: `DEMO ${p.name}`, lang: 'en', consent: true }).then(() => ''));
await does('leaves and signs in again', async () => {
  await one.answer('POST', '/auth/logout');
  is((await one.ask('GET', '/profile')).status() === 401, 'still inside after leaving');
  await one.answer('POST', '/auth/login', { email: one.email, password: PASSWORD });
});
await does('fills the profile in', async () => {
  await one.answer('PATCH', '/profile', profileOf('DEMO', one.name));
  const { profile } = await one.answer('GET', '/profile');
  is(JSON.stringify(profile).includes('TASHKENT'), 'the answers did not come back');
});
const small = Buffer.from(await pdf('Passport', 'DEMO MALIKA').arrayBuffer());
const large = Buffer.concat([small.subarray(0, 9), Buffer.from(`%${'-'.repeat(1_200_000)}\n`), small.subarray(9)]);
let paper;
for (const [what, bytes, type] of [['a small paper', small, 'passport'], ['a paper of 1.2 MB in three pieces', large, 'school_diploma']])
  await does(`brings ${what} and gets it back unchanged`, async () => {
    paper = await brings(one, bytes, `${type}.pdf`, { type, part: 'main' });
    const res = await one.ask('GET', `/documents/${paper}/file`);
    is(res.ok(), `answered ${res.status()}`);
    is(Buffer.compare(await res.body(), bytes) === 0, 'the file is not the same');
  });
await does('somebody else cannot open it', async () => {
  for (const who of [other, visitor]) {
    const status = (await who.ask('GET', `/documents/${paper}/file`)).status();
    is([401, 403, 404].includes(status), `${who.name} was answered ${status}`);
  }
});
for (const p of people)
  await does('deletes the account', async () => {
    await p.answer('POST', '/auth/delete', { password: PASSWORD });
    is((await p.ask('POST', '/auth/login', { email: p.email, password: PASSWORD })).status() === 401, 'the account is still there');
  });

// --- the pages -------------------------------------------------------------

const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
for (const [size, width, height] of [['phone', 390, 844], ['desktop', 1440, 900]]) {
  const phone = size === 'phone';
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, deviceScaleFactor: 2 });
  await ctx.addInitScript(() => localStorage.setItem('apply_lang', 'en'));
  const page = await ctx.newPage();
  const trouble = [];
  page.on('pageerror', (e) => trouble.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && trouble.push(m.text()));
  page.on('response', (r) => r.status() >= 400 && trouble.push(`${r.status()} ${r.url()}`));
  for (const path of ['/', '/study', '/study/answers', '/register', '/login', '/install', '/privacy', '/terms'])
    await does(`${size} ${path}`, async () => {
      trouble.length = 0;
      await page.goto(site + path, { waitUntil: 'load' });
      await page.waitForFunction(() => document.querySelector('h1') && document.fonts.status === 'loaded' && !document.querySelector('.splash:not(.still), .skeleton'), null, { timeout: 20_000 });
      if (shots) await page.screenshot({ path: `${shots}/live-${size}${path === '/' ? '-first' : path.replaceAll('/', '-')}.png` });
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      is(wide <= 0, `${wide}px wider than the screen`);
      is(!trouble.length, trouble.join('; '));
      return page.locator('h1').first().innerText();
    });
  await ctx.close();
}
await browser.close();
console.log(wrong ? `${wrong} failed` : 'all passed');
process.exit(wrong ? 1 : 0);
