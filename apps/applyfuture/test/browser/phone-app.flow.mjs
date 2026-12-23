// What is different inside the app for iPhone and Android: only with --app (run.mjs).
import { pdf } from '../../scripts/people.mjs';

const app = (run) => Object.assign(run, { app: true });
/** Android's «back»: whether there was anywhere to go. */
const back = (p) => p.page.evaluate(() => window.phoneBack());
/** A link has brought the app back to the front. */
const link = (p, url) => p.page.evaluate((x) => window.phoneLink(x), url);
const has = async (t, what, is) => {
  for (let i = 0; i < 50 && !(await is()); i++) await new Promise((r) => setTimeout(r, 100));
  t.check(await is(), what);
};
/** A server with Google switched on, which the one of the demo has not. */
const withGoogle = (p) =>
  p.page.route('**/api/auth/state', async (route) => {
    const res = await route.fetch();
    const state = await res.json();
    await route.fulfill({ response: res, json: { ...state, features: { ...state.features, google: true } } });
  });

export default {
  'one signs in once, closes the app, is still there, and signs out': app(async (t) => {
    const s = await t.student();
    const g = await t.guest();
    await g.open('/login');
    await g.type('Email', s.email);
    await g.type('Parol', t.PASSWORD);
    await g.press('Kirish');
    await g.at('/');
    const { safe } = g.around;
    t.check(safe.key?.length > 20 && safe.mark, `kept in the safe: ${Object.keys(safe)}`);
    t.check(!(await g.ctx.cookies()).length, 'the server has left cookies');
    const held = await g.page.evaluate((key) => JSON.stringify({ ...localStorage, ...sessionStorage }).includes(key), safe.key);
    t.check(!held, 'the key lies outside of the safe');
    await g.open('/settings');
    await g.sees(s.email);
    await g.sees('Ilova versiyasi');
    const key = safe.key;
    await g.press('Chiqish');
    await g.at(/^\/(login)?$/);
    await has(t, 'the key is still in the safe', () => !safe.key);
    t.check(safe.mark, 'the phone forgot that this account was here');
    const res = await g.ctx.request.get(`${g.around.site}/api/auth/state`, { headers: { origin: new URL(g.page.url()).origin, authorization: `Bearer ${key}` } });
    t.check((await res.json()).user === null, 'the old key still opens the account');
  }),

  'a paper opens in the phone\'s own reader, and a copy is handed over whole': app(async (t) => {
    const s = await t.student({ profile: true });
    // Of more than one piece: two million letters nobody can shrink.
    const f = pdf('Passport', 'MALIKA KARIMOVA');
    const noise = Array.from({ length: 1_200_000 }, () => String.fromCharCode(33 + Math.floor(Math.random() * 90))).join('');
    const bytes = Buffer.concat([Buffer.from(await f.arrayBuffer()), Buffer.from(`\n%${noise}\n%%EOF\n`)]);
    await s.open('/docs');
    await s.press('Yuklashni boshlash');
    const [list] = await Promise.all([s.page.waitForEvent('filechooser'), s.press('Fayl tanlash')]);
    await list.setFiles({ name: 'Pasport nusxasi.pdf', mimeType: 'application/pdf', buffer: bytes });
    await s.press('Yuklash');
    await s.sees('Hujjat yuklandi');
    const { id } = (await s.api('GET', '/documents')).documents[0];
    await s.open(`/docs?doc=${id}`);
    const shown = await s.file(() => s.press('Ochish'));
    t.check(!shown.keep && shown.name === 'Pasport nusxasi.pdf' && shown.bytes.equals(bytes), `opened ${shown.name}, ${shown.bytes.length} of ${bytes.length} bytes, keep ${shown.keep}`);
    const kept = await s.file(() => s.press('Yuklab olish'));
    t.check(kept.keep && kept.name === 'Pasport nusxasi.pdf' && kept.bytes.equals(bytes), `saved ${kept.name}, ${kept.bytes.length} of ${bytes.length} bytes, keep ${kept.keep}`);
  }),

  '«back» closes what lies over the page, then goes back, then leaves': app(async (t) => {
    const s = await t.student({ profile: true });
    await s.open('/');
    await s.page.getByRole('navigation').getByRole('link', { name: /^Hujjatlar/ }).first().click();
    await s.at('/docs');
    await s.press('Yuklashni boshlash');
    const sheet = s.page.getByRole('dialog');
    await sheet.waitFor();
    t.check(await back(s), 'the sheet should have closed');
    await sheet.waitFor({ state: 'detached' });
    await s.at('/docs');
    t.check(await back(s), 'there was a page before');
    await s.at('/');
    t.check(!(await back(s)), 'nothing is before the first page');
    // Opened by a link: the first page of this visit, but not the home page.
    await s.open('/docs');
    await s.page.evaluate(() => history.replaceState({ n: 0 }, ''));
    await s.page.reload();
    await s.ready();
    t.check(await back(s), 'from a page inside one gets home first');
    await s.at('/');
  }),

  'the terms are read beside the form, which keeps what was typed': app(async (t) => {
    const g = await t.guest();
    await g.open('/register');
    await g.type('Ism va familiya', 'Malika Karimova');
    await g.page.getByRole('link', { name: /^Shartlar \(/ }).click();
    await has(t, 'nothing was opened', () => g.around.browsed.length === 1);
    t.check(g.around.browsed[0] === `${g.around.site}/terms?lang=uz`, `opened ${g.around.browsed}`);
    await g.at('/register');
    t.check((await g.page.getByLabel('Ism va familiya').inputValue()) === 'Malika Karimova', 'the name is gone');
  }),

  'through Google one goes out to the browser and comes back signed in, or hears why not': app(async (t) => {
    const s = await t.student();
    const g = await t.guest();
    await withGoogle(g);
    await g.open('/login?next=%2Fdocs');
    await g.press(/Google/);
    await has(t, 'the browser was not opened', () => g.around.browsed.length === 1);
    const url = new URL(g.around.browsed[0]);
    const { verifier, next } = JSON.parse(g.around.safe.trip);
    const { createHash } = await import('node:crypto');
    t.check(url.origin + url.pathname === `${g.around.site}/api/auth/google/start` && url.searchParams.get('lang') === 'uz', `opened ${url}`);
    t.check(url.searchParams.get('desktop') === createHash('sha256').update(verifier).digest('base64url') && next === '/docs', 'the question to Google is not bound to the secret');
    await link(g, 'applyfuture://login?error=google_denied');
    await g.at(/^\/login\?error=google_denied/);
    await g.sees('Google orqali kirish bekor qilindi.');
    // Once more, this time agreed: the server answers with a session.
    await g.press(/Google/);
    await has(t, 'the browser was not opened again', () => g.around.browsed.length === 2);
    let asked;
    await g.page.route('**/api/auth/phone', async (route) => {
      asked = route.request().postDataJSON();
      await route.fulfill({ json: { ok: true, next: asked.next, key: s.around.safe.key, mark: 'm' }, headers: { 'access-control-allow-origin': new URL(g.page.url()).origin } });
    });
    const trip = JSON.parse(g.around.safe.trip);
    await link(g, 'applyfuture://login?code=abc');
    await g.at('/docs');
    t.check(asked.code === 'abc' && asked.verifier === trip.verifier, `sent ${JSON.stringify(asked)}`);
    t.check(g.around.safe.key === s.around.safe.key && !g.around.safe.trip, 'the safe holds the wrong things');
    // The phone opens the old link once more: nothing happens.
    await link(g, 'applyfuture://login?code=abc');
    await g.page.waitForTimeout(300);
    await g.at('/docs');
  }),

  'a picture shared from another app waits among the documents': app(async (t) => {
    const s = await t.student({ profile: true });
    await s.open('/');
    await s.page.evaluate(async () => {
      const png = await (await fetch('/icon.svg')).blob();
      window.phoneShared([new File([png], 'Skaner 1.png', { type: 'image/png' })]);
    });
    await s.at('/docs');
    await s.page.getByRole('dialog').getByText('Skaner 1.png').waitFor();
  }),

  'a link of the site opens its page in the app': app(async (t) => {
    const s = await t.student();
    await s.open('/');
    await link(s, `${s.around.site}/docs?from=mail`);
    await s.at('/docs?from=mail'.split('?')[0]);
    await link(s, 'https://example.com/apps');
    await s.page.waitForTimeout(200);
    await s.at('/docs');
  }),

  'a version that no longer fits says so and nothing else': app(async (t) => {
    const g = await t.guest();
    await g.open('/login');
    await g.page.evaluate(() => localStorage.setItem('test_version', '0.9.0'));
    await g.page.reload();
    await g.sees('Ilovani yangilang');
    t.check((await g.page.getByRole('link', { name: 'Yangisini olish' }).getAttribute('href')) === `${g.around.site}/install`, 'the way to the new version is missing');
  }),
};
