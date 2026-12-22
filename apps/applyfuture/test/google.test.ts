import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONSENT_VERSION } from '../src/shared/types';
import { makeLink } from '../src/server/accounts';
import { toBase64Url } from '../src/server/crypto';
import { app } from '../src/server/index';
import { addUser, client, env, many, one, PASSWORD, person, startDb, stopDb, type Client } from './helpers';

const GOOGLE = { GOOGLE_CLIENT_ID: 'ilova.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'sirli-kalit' };
beforeAll(() => startDb(GOOGLE), 60_000);
afterAll(() => stopDb());

let asked: { url: string; form: Record<string, string> }[];
let errors: string[];
beforeEach(() => {
  asked = [];
  errors = [];
  vi.spyOn(console, 'error').mockImplementation((...a) => void errors.push(a.map(String).join(' ')));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const sql = (q: string, ...p: (string | number | null)[]) => env.DB.prepare(q).bind(...p).run();
const part = (o: unknown) => toBase64Url(new TextEncoder().encode(JSON.stringify(o)));
const s256 = async (s: string) => toBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))));
const user = async (c: Client) => (await c('GET', '/auth/state')).body.user;
const where = (res: Response) => ({ status: res.status, to: res.headers.get('location') });
const FAILED = { status: 302, to: '/login?error=google_failed' };

/** Google's side: whatever code comes, the answer is a token with these claims. */
function google(claims: Record<string, unknown>) {
  const token = [part({ alg: 'RS256' }), part({ iss: 'https://accounts.google.com', aud: GOOGLE.GOOGLE_CLIENT_ID, exp: Math.floor(Date.now() / 1000) + 3600, email_verified: true, name: 'Дилноза Алиева', ...claims }), 'imzo'].join('.');
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    asked.push({ url, form: Object.fromEntries(new URLSearchParams(String(init.body))) });
    return Response.json({ id_token: token, access_token: 'x' });
  });
}
/** Leaves for Google; answers what the address there says. */
async function leave(c: Client, query = '') {
  const url = new URL((await c.raw('GET', `/auth/google/start${query}`)).headers.get('location')!);
  return { url, q: Object.fromEntries(url.searchParams) };
}
/** The whole way there and back. */
async function through(c: Client, claims: Record<string, unknown>, query = '') {
  const { q } = await leave(c, query);
  google({ nonce: q.nonce, ...claims });
  return where(await c.raw('GET', `/auth/google/callback?code=kod&state=${q.state}`));
}

describe('on the way to Google', () => {
  it('does not exist while Google is off', async () => {
    const secret = env.GOOGLE_CLIENT_SECRET;
    delete env.GOOGLE_CLIENT_SECRET;
    expect(await client()('GET', '/auth/google/start')).toEqual({ status: 404, body: { error: 'not_found' } });
    expect(where(await client().raw('GET', '/auth/google/callback?code=x&state=y'))).toEqual(FAILED);
    env.GOOGLE_CLIENT_SECRET = secret;
  });

  it('asks for the name and the address only, with state, nonce and PKCE', async () => {
    const c = client();
    const res = await c.raw('GET', '/auth/google/start?next=/apps&lang=ru');
    expect(res.status).toBe(302);
    const url = new URL(res.headers.get('location')!);
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    const q = Object.fromEntries(url.searchParams);
    expect(q).toEqual({
      client_id: GOOGLE.GOOGLE_CLIENT_ID, redirect_uri: 'http://test/api/auth/google/callback', response_type: 'code', scope: 'openid email profile', prompt: 'select_account', hl: 'ru',
      state: expect.stringMatching(/^.{40,}$/), nonce: expect.stringMatching(/^.{40,}$/), code_challenge: expect.stringMatching(/^[\w-]{43}$/), code_challenge_method: 'S256',
    });
    const [cookie] = res.headers.getSetCookie();
    expect(cookie).toMatch(/^apply_g=/);
    expect(cookie).toMatch(/; Max-Age=600; Path=\/; HttpOnly; SameSite=Lax$/);

    // Every trip has codes of its own.
    const again = (await leave(client())).q;
    for (const k of ['state', 'nonce', 'code_challenge']) expect(again[k]).not.toBe(q[k]);
  });

  it('over https the trip has a name that no neighbouring site can plant', async () => {
    const send = (path: string, cookie = '') => app.request(`https://test/api/auth/google/${path}`, { redirect: 'manual', headers: { cookie } }, env);
    const out = await send('start');
    const [line] = out.headers.getSetCookie();
    expect(line).toMatch(/^__Host-apply_g=[^;]+; Max-Age=600; Path=\/; HttpOnly; Secure; SameSite=Lax$/);
    const trip = line.slice(line.indexOf('=') + 1, line.indexOf(';'));
    const q = Object.fromEntries(new URL(out.headers.get('location')!).searchParams);
    google({ nonce: q.nonce, sub: 'g-host', email: 'qoshni@example.com' });
    // The trip of a stranger, who has signed in at Google already: it would end in the stranger's account.
    expect(where(await send(`callback?code=kod&state=${q.state}`, `apply_g=${trip}`))).toEqual(FAILED);
    const back = await send(`callback?code=kod&state=${q.state}`, `__Host-apply_g=${trip}`);
    expect(where(back)).toEqual({ status: 302, to: '/welcome' });
    expect(back.headers.getSetCookie()).toContain('__Host-apply_g=; Max-Age=0; Path=/; Secure');
  });

  it('sends Google the verifier that belongs to the challenge', async () => {
    const c = client();
    const { q } = await leave(c);
    google({ nonce: q.nonce, sub: 'g-pkce', email: 'pkce@example.com' });
    await c.raw('GET', `/auth/google/callback?code=4%2Fkod&state=${q.state}`);
    expect(asked).toEqual([{
      url: 'https://oauth2.googleapis.com/token',
      form: { grant_type: 'authorization_code', code: '4/kod', client_id: GOOGLE.GOOGLE_CLIENT_ID, client_secret: GOOGLE.GOOGLE_CLIENT_SECRET, redirect_uri: q.redirect_uri, code_verifier: expect.any(String) },
    }]);
    expect(await s256(asked[0].form.code_verifier)).toBe(q.code_challenge);
    expect(c.jar.has('apply_g')).toBe(false);
  });
});

describe('back from Google', () => {
  it('a new student is made, without consent', async () => {
    const c = client();
    expect(await through(c, { sub: 'g-new', email: 'Yangi@Example.com' }, '?next=/u/sejong%3Ftab%3Ddocs&lang=ru')).toEqual({ status: 302, to: '/welcome?next=%2Fu%2Fsejong%3Ftab%3Ddocs' });
    expect(await user(c)).toMatchObject({ email: 'yangi@example.com', email_verified: true, name: 'Дилноза Алиева', role: 'student', lang: 'ru', consent: false, has_google: true, has_password: false });
    expect(await one('SELECT find, inbox, consent_at FROM users WHERE google_sub = ?', 'g-new')).toEqual({ find: 'dilnoza alieva yangi@example.com', inbox: null, consent_at: null });

    // The same person again: the same account, straight to the page they wanted.
    await sql('UPDATE users SET consent_version = ? WHERE google_sub = ?', CONSENT_VERSION, 'g-new');
    const again = client();
    expect(await through(again, { sub: 'g-new', email: 'yangi@example.com' }, '?next=/u/sejong')).toEqual({ status: 302, to: '/u/sejong' });
    expect((await user(again)).id).toBe((await user(c)).id);
  });

  it('without a name the address gives one', async () => {
    const c = client();
    await through(c, { sub: 'g-nameless', email: 'ismsiz@example.com', name: undefined });
    expect((await user(c)).name).toBe('ismsiz');
  });

  it('knows the person by Google’s number even when the address has changed', async () => {
    const mine = await addUser({ email: 'eski@example.com' });
    await sql(`UPDATE users SET google_sub = 'g-moved' WHERE id = ?`, mine);
    const other = await addUser({ email: 'band@example.com' });
    const c = client();
    expect(await through(c, { sub: 'g-moved', email: 'band@example.com' })).toEqual({ status: 302, to: '/' });
    expect(await user(c)).toMatchObject({ id: mine, email: 'eski@example.com' });
    expect(await one('SELECT google_sub FROM users WHERE id = ?', other)).toEqual({ google_sub: null });
  });

  it('joins the account with this address; what its owner proved stays', async () => {
    const { id, c: phone } = await person({ email: 'egasi@example.com' });
    const c = client();
    expect(await through(c, { sub: 'g-owner', email: 'egasi@example.com' })).toEqual({ status: 302, to: '/' });
    expect(await user(c)).toMatchObject({ id, has_google: true, has_password: true, name: 'egasi' });
    expect((await user(phone)).id).toBe(id);
    expect((await client()('POST', '/auth/login', { email: 'egasi@example.com', password: PASSWORD })).status).toBe(200);
  });

  it('Google sign-in takes over an unverified account', async () => {
    const { id, c: stranger } = await person({ email: 'jabrlanuvchi@example.com', verified: false });
    const link = await makeLink(env, id, 'reset', 60);
    await env.DB.prepare(`INSERT INTO push_subs (endpoint, user_id) VALUES ('https://fcm.googleapis.com/begona', ?)`).bind(id).run();

    const c = client();
    // Agreeing to the privacy text was the stranger's doing too: the owner is asked again.
    expect(await through(c, { sub: 'g-victim', email: 'jabrlanuvchi@example.com' }, '?next=/apps')).toEqual({ status: 302, to: '/welcome?next=%2Fapps' });
    expect(await user(c)).toMatchObject({ id, email_verified: true, has_google: true, has_password: false, consent: false });
    // Nothing the stranger had lets them in any more.
    expect(await user(stranger)).toBeNull();
    expect(await one('SELECT count(*) AS n FROM push_subs WHERE user_id = ?', id)).toEqual({ n: 0 });
    expect((await client()('POST', '/auth/login', { email: 'jabrlanuvchi@example.com', password: PASSWORD })).status).toBe(401);
    expect((await client()('POST', '/auth/reset', { token: link, password: 'begona-parol' })).body).toEqual({ error: 'link_expired' });
  });

  it('our staff go straight in, without the welcome page', async () => {
    await addUser({ email: 'xodim@example.com', role: 'staff', consent: false });
    const c = client();
    expect(await through(c, { sub: 'g-staff', email: 'xodim@example.com' }, '?next=/staff/queue')).toEqual({ status: 302, to: '/staff/queue' });
    expect((await user(c)).role).toBe('staff');
  });

  it('a new student agrees to the terms first and then gets the page they wanted', async () => {
    expect(await through(client(), { sub: 'g-wish', email: 'istak@example.com' }, '?next=/apps/12%3Ftab%3Ddocs')).toEqual({ status: 302, to: '/welcome?next=%2Fapps%2F12%3Ftab%3Ddocs' });
    expect(await through(client(), { sub: 'g-plain', email: 'oddiy@example.com' })).toEqual({ status: 302, to: '/welcome' });
  });

  it('leads only to pages of this site', async () => {
    await addUser({ email: 'keyin@example.com' });
    for (const [next, to] of [
      ['/apps/12?tab=docs#x', '/apps/12?tab=docs#x'], ['', '/'], ['apps', '/'], ['https://yomon.example', '/'], ['//yomon.example', '/'], ['/\\yomon.example', '/'], ['/\t/yomon.example', '/'],
      ['/\n/yomon.example', '/'], ['/.//yomon.example', '/'], ['javascript:alert(1)', '/'], [` /apps`, '/'], [`/${'a'.repeat(300)}`, '/'],
    ]) {
      expect((await through(client(), { sub: 'g-next', email: 'keyin@example.com' }, `?next=${encodeURIComponent(next)}`)).to, next).toBe(to);
    }
  });

  it('a switched-off account stays out', async () => {
    const id = await addUser({ email: 'yopiq@example.com' });
    await sql('UPDATE users SET active = 0 WHERE id = ?', id);
    const c = client();
    expect(await through(c, { sub: 'g-off', email: 'yopiq@example.com' })).toEqual({ status: 302, to: '/login?error=inactive' });
    expect(c.jar.size).toBe(0);
    expect(await one('SELECT google_sub FROM users WHERE id = ?', id)).toEqual({ google_sub: null });
  });

  it('whoever says no at Google is told so', async () => {
    const c = client();
    const { q } = await leave(c);
    expect(where(await c.raw('GET', `/auth/google/callback?error=access_denied&state=${q.state}`))).toEqual({ status: 302, to: '/login?error=google_denied' });
    expect(c.jar.size).toBe(0);
  });
});

describe('what is not from Google', () => {
  it('rejects a wrong state, nonce or audience', async () => {
    const claims = { sub: 'g-bad', email: 'yolgon@example.com' };
    const c = client();
    const { q } = await leave(c);
    google({ nonce: q.nonce, ...claims });
    expect(where(await c.raw('GET', '/auth/google/callback?code=kod&state=boshqa'))).toEqual(FAILED);
    // The trip is over: the right state does not help any more.
    expect(where(await c.raw('GET', `/auth/google/callback?code=kod&state=${q.state}`))).toEqual(FAILED);
    for (const query of ['', '?code=kod', '?code=kod&state=', '?code=kod&state=undefined']) expect(where(await client().raw('GET', `/auth/google/callback${query}`)), query).toEqual(FAILED);
    const odd = client();
    odd.jar.set('apply_g', encodeURIComponent('{}'));
    expect(where(await odd.raw('GET', '/auth/google/callback?code=kod'))).toEqual(FAILED);
    expect(asked).toEqual([]);

    for (const wrong of [
      { nonce: 'boshqa' }, { nonce: undefined }, { aud: 'boshqa.apps.googleusercontent.com' }, { aud: undefined }, { iss: 'https://accounts.google.com.yomon.example' }, { iss: undefined },
      { exp: Math.floor(Date.now() / 1000) - 1 }, { exp: undefined }, { email_verified: false }, { email_verified: undefined }, { sub: '' }, { email: 'manzil-emas' },
    ]) {
      const one = client();
      expect(await through(one, { ...claims, ...wrong }), JSON.stringify(wrong)).toEqual(FAILED);
      expect(one.jar.size).toBe(0);
    }
    expect(await many('SELECT 1 FROM users WHERE google_sub = ? OR email = ?', 'g-bad', 'yolgon@example.com')).toEqual([]);
  });

  it('a refusal, silence or nonsense from Google ends on the sign-in page', async () => {
    for (const answer of [
      async () => Response.json({ error: 'invalid_grant' }, { status: 400 }), async () => Promise.reject(new Error('network')), async () => Response.json({}), async () => Response.json({ id_token: 'a.b' }), async () => new Response('<html>'),
    ]) {
      const c = client();
      const { q } = await leave(c);
      vi.stubGlobal('fetch', answer);
      expect(where(await c.raw('GET', `/auth/google/callback?code=kod&state=${q.state}`))).toEqual(FAILED);
      expect(c.jar.size).toBe(0);
    }
    // The owner can find the reason in the Worker's log, but no secret.
    expect(errors[0]).toMatch(/google.*400.*invalid_grant/);
    expect(errors.join()).not.toContain(GOOGLE.GOOGLE_CLIENT_SECRET);
  });

  it('nobody waits for ever for a Google that does not answer', async () => {
    const c = client();
    const { q } = await leave(c);
    const wait = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
      const stop = new AbortController();
      setTimeout(() => stop.abort(new Error('too slow')), 20);
      return stop.signal;
    });
    vi.stubGlobal('fetch', (_url: string, { signal }: RequestInit) => new Promise((_, refuse) => signal?.addEventListener('abort', () => refuse(signal.reason))));
    expect(where(await c.raw('GET', `/auth/google/callback?code=kod&state=${q.state}`))).toEqual(FAILED);
    expect(wait.mock.calls[0][0]).toBeLessThanOrEqual(15_000);
  });
});

describe('the desktop program', () => {
  const VERIFIER = 'faqat-dastur-biladigan-uzun-tasodifiy-satr-0123456789';
  /** The way the program's own window asks (apps/applyfuture-desktop/main.cjs). */
  const PROGRAM = { 'x-applyfuture-desktop': '1' };
  const open = async (code: string | null, verifier: string, c = client(), headers: Record<string, string> = PROGRAM, more: Record<string, string> = {}) =>
    where(await c.raw('GET', `/auth/desktop?${new URLSearchParams({ code: code ?? '', verifier, ...more })}`, undefined, headers));
  /** Google opens in the usual browser; answers the code it hands to the program. */
  async function codeFor(claims: Record<string, unknown>, browser = client()) {
    const { to } = await through(browser, claims, `?desktop=${await s256(VERIFIER)}`);
    expect(to).toMatch(/^\/desktop-login\?code=/);
    return new URL(to!, 'http://test').searchParams.get('code');
  }

  it('the desktop code works once and only with its verifier', async () => {
    const id = await addUser({ email: 'dastur@example.com' });
    const browser = client();
    const code = await codeFor({ sub: 'g-pc', email: 'dastur@example.com' }, browser);
    // The browser itself is signed in to nothing.
    expect(browser.jar.size).toBe(0);
    expect(await many('SELECT 1 FROM sessions WHERE user_id = ?', id)).toEqual([]);
    expect(await many('SELECT 1 FROM one_time WHERE token_hash = ?', code!)).toEqual([]);

    const c = client();
    for (const verifier of ['', 'boshqa', await s256(VERIFIER)]) expect(await open(code, verifier, c)).toEqual(FAILED);
    expect(c.jar.size).toBe(0);
    expect(await open(code, VERIFIER, c)).toEqual({ status: 302, to: '/' });
    expect((await user(c)).id).toBe(id);
    expect(await open(code, VERIFIER)).toEqual(FAILED);
  });

  it('lives two minutes', async () => {
    const id = await addUser({ email: 'sekin@example.com' });
    const code = await codeFor({ sub: 'g-slow', email: 'sekin@example.com' });
    expect(await one(`SELECT expires_at BETWEEN datetime('now', '+110 seconds') AND datetime('now', '+120 seconds') AS two FROM one_time WHERE user_id = ?`, id)).toEqual({ two: 1 });
    await sql(`UPDATE one_time SET expires_at = datetime('now', '-1 second') WHERE user_id = ?`, id);
    expect(await open(code, VERIFIER)).toEqual(FAILED);
  });

  it('a new student agrees first', async () => {
    const c = client();
    const claims = { sub: 'g-pc-new', email: 'dastur-yangi@example.com' };
    expect(await open(await codeFor(claims), VERIFIER, c)).toEqual({ status: 302, to: '/welcome' });
    expect((await user(c)).consent).toBe(false);
    expect(await open(await codeFor(claims), VERIFIER, c, PROGRAM, { next: '/apps/12' })).toEqual({ status: 302, to: '/welcome?next=%2Fapps%2F12' });
  });

  it('opens the page that was asked for in the program, if it is one of ours', async () => {
    await addUser({ email: 'dastur-sahifa@example.com' });
    for (const [next, to] of [['/apps/12?tab=docs', '/apps/12?tab=docs'], ['//yomon.example', '/'], ['https://yomon.example', '/'], ['', '/']]) {
      expect(await open(await codeFor({ sub: 'g-pc-next', email: 'dastur-sahifa@example.com' }), VERIFIER, client(), PROGRAM, { next }), next).toEqual({ status: 302, to });
    }
  });

  it('the program hears it as well when it did not work out in the browser', async () => {
    const start = `?desktop=${await s256(VERIFIER)}`;
    const back = async (query: (q: Record<string, string>) => string) => {
      const c = client();
      const { q } = await leave(c, start);
      return where(await c.raw('GET', `/auth/google/callback?${query(q)}`));
    };
    expect(await back((q) => `error=access_denied&state=${q.state}`)).toEqual({ status: 302, to: '/desktop-login?error=google_denied' });
    expect(await back(() => 'code=kod&state=boshqa')).toEqual({ status: 302, to: '/desktop-login?error=google_failed' });
    vi.stubGlobal('fetch', async () => Response.json({ error: 'invalid_grant' }, { status: 400 }));
    expect(await back((q) => `code=kod&state=${q.state}`)).toEqual({ status: 302, to: '/desktop-login?error=google_failed' });
    const id = await addUser({ email: 'dastur-uzilgan@example.com' });
    await sql('UPDATE users SET active = 0 WHERE id = ?', id);
    expect(await through(client(), { sub: 'g-pc-gone', email: 'dastur-uzilgan@example.com' }, start)).toEqual({ status: 302, to: '/desktop-login?error=inactive' });
  });

  it('a link that somebody sends signs nobody in', async () => {
    const id = await addUser({ email: 'yuborilgan@example.com' });
    const code = await codeFor({ sub: 'g-sent', email: 'yuborilgan@example.com' });
    // The sender knows the verifier: it is their own account they want others to put their papers into.
    // Out of a chat or a mail the browser calls it 'none', like an address that was typed.
    for (const site of ['none', 'cross-site', 'same-origin']) {
      const c = client();
      expect(await open(code, VERIFIER, c, { 'sec-fetch-site': site }), site).toEqual(FAILED);
      expect(c.jar.size).toBe(0);
    }
    const c = client();
    expect(await open(code, VERIFIER, c)).toEqual({ status: 302, to: '/' });
    expect((await user(c)).id).toBe(id);
  });

  it('takes no other links and no switched-off accounts', async () => {
    const id = await addUser({ email: 'dastur-yopiq@example.com' });
    expect(await open(await makeLink(env, id, 'reset', 60, await s256(VERIFIER)), VERIFIER)).toEqual(FAILED);
    expect(await open(null, VERIFIER)).toEqual(FAILED);

    const code = await codeFor({ sub: 'g-pc-off', email: 'dastur-yopiq@example.com' });
    await sql('UPDATE users SET active = 0 WHERE id = ?', id);
    const c = client();
    expect(await open(code, VERIFIER, c)).toEqual(FAILED);
    expect(c.jar.size).toBe(0);
  });

  it('a challenge that is none does not even start', async () => {
    for (const desktop of ['x', `${'a'.repeat(42)}%20`, 'a'.repeat(44)]) {
      const c = client();
      expect(where(await c.raw('GET', `/auth/google/start?desktop=${desktop}`))).toEqual(FAILED);
      expect(c.jar.size).toBe(0);
    }
  });
});
