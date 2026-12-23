// The app for iPhone and Android: its screens are another site for the server, and a session has a key instead of a cookie.
import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PHONE_APP } from '../src/shared/limits';
import { CONSENT_VERSION } from '../src/shared/types';
import { makeLink } from '../src/server/accounts';
import { toBase64Url } from '../src/server/crypto';
import { app } from '../src/server/index';
import { addUser, client, env, one, PASSWORD, person, signIn, startDb, stopDb } from './helpers';

beforeAll(() => startDb({ GOOGLE_CLIENT_ID: 'ilova', GOOGLE_CLIENT_SECRET: 'sirli' }), 60_000);
afterAll(() => stopDb());
beforeEach(() => sql('DELETE FROM attempts'));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const sql = (q: string, ...p: (string | number | null)[]) => env.DB.prepare(q).bind(...p).run();
const IOS = 'capacitor://localhost';
const ANDROID = 'https://localhost';
const SITE = 'https://apply.example';

interface Ask {
  key?: string;
  mark?: string;
  origin?: string;
  headers?: Record<string, string>;
  site?: string;
}
/** A call as the phone app makes it. */
async function call(method: string, path: string, body?: unknown, { key, mark, origin = ANDROID, headers, site = SITE }: Ask = {}) {
  const res = await app.request(
    `${site}/api${path}`,
    {
      method,
      headers: {
        origin,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(key ? { authorization: `Bearer ${key}` } : {}),
        ...(mark ? { 'x-applyfuture-mark': mark } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'manual',
    },
    env,
  );
  const text = await res.text();
  return { status: res.status, headers: res.headers, body: text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text };
}
const login = (email: string, more: Ask = {}, password = PASSWORD) => call('POST', '/auth/login', { email, password }, more);
const who = async (key?: string, more: Ask = {}) => (await call('GET', '/auth/state', undefined, { key, ...more })).body.user?.email ?? null;
const NO = { status: 401, body: { error: 'unauthorized' } };

describe('the screens inside the phone app', () => {
  it('may read the answers, those of any other site may not', async () => {
    for (const origin of [IOS, ANDROID]) {
      const { headers } = await call('GET', '/auth/state', undefined, { origin });
      expect(headers.get('access-control-allow-origin')).toBe(origin);
      expect(headers.get('vary')).toMatch(/origin/i);
      // With cookies nobody is let in from outside.
      expect(headers.get('access-control-allow-credentials')).toBeNull();
    }
    for (const origin of ['https://evil.example', 'http://localhost', 'https://localhost:8443', 'capacitor://evil', 'null', SITE]) {
      const { headers } = await call('GET', '/auth/state', undefined, { origin });
      expect(headers.get('access-control-allow-origin'), origin).toBeNull();
    }
  });

  it('are told before a call what it may carry; other sites are told nothing', async () => {
    const ask = (origin: string) => call('OPTIONS', '/documents/7/file', undefined, { origin, headers: { 'access-control-request-method': 'GET', 'access-control-request-headers': 'authorization,range' } });
    const ok = await ask(IOS);
    expect(ok.status).toBe(204);
    expect(ok.headers.get('access-control-allow-origin')).toBe(IOS);
    expect(ok.headers.get('access-control-allow-headers')).toMatch(/authorization.*range/);
    expect((await ask('https://evil.example')).headers.get('access-control-allow-origin')).toBeNull();
  });

  it('hear of a mistake as well: without these headers it would look like no connection', async () => {
    const lost = await call('GET', '/profile', undefined, { origin: IOS });
    expect(lost).toMatchObject(NO);
    expect(lost.headers.get('access-control-allow-origin')).toBe(IOS);
    expect((await call('GET', '/nothing')).headers.get('access-control-allow-origin')).toBe(ANDROID);
  });

  it('see where a piece of a file ends, and what time it is', async () => {
    expect((await call('GET', '/auth/state')).headers.get('access-control-expose-headers')).toBe('content-range, content-disposition, date');
  });

  it('on our own computers come from http://localhost', async () => {
    const { headers } = await call('GET', '/auth/state', undefined, { origin: 'http://localhost', site: 'http://10.0.2.2:8795' });
    expect(headers.get('access-control-allow-origin')).toBe('http://localhost');
    // The pages of the site opened there are no phone app.
    expect((await call('GET', '/auth/state', undefined, { origin: 'http://localhost:5179', site: 'http://localhost:5179' })).headers.get('access-control-allow-origin')).toBeNull();
  });
});

describe('a session of the phone app', () => {
  it('has a key, and no cookie', async () => {
    await addUser({ email: 'telefon@example.com', role: 'student' });
    const { status, body, headers } = await login('telefon@example.com');
    expect(status).toBe(200);
    expect(body).toEqual({ ok: true, key: expect.stringMatching(/^[0-9a-f]{64}$/), mark: expect.any(String) });
    expect(headers.getSetCookie()).toEqual([]);
    expect(await who(body.key)).toBe('telefon@example.com');
    expect(await who(body.key, { origin: IOS })).toBe('telefon@example.com');
    expect(await who()).toBeNull();
    expect(await who('0'.repeat(64))).toBeNull();
    // It can do what the session of a browser can.
    expect((await call('GET', '/profile', undefined, { key: body.key })).status).toBe(200);
    expect((await call('POST', '/auth/me', { lang: 'ru' }, { key: body.key })).status).toBe(200);
  });

  it('starts with an account made there, too', async () => {
    const { body } = await call('POST', '/auth/register', { email: 'yangi.telefon@example.com', password: PASSWORD, name: 'Malika Karimova', lang: 'uz', consent: true });
    expect(await who(body.key)).toBe('yangi.telefon@example.com');
  });

  it('starts with a new password from the link in the mail', async () => {
    const id = await addUser({ email: 'unutgan@example.com', role: 'student' });
    const { body } = await call('POST', '/auth/reset', { token: await makeLink(env, id, 'reset', 60, 'mail'), password: 'yangi-parol-7' });
    expect(await who(body.key)).toBe('unutgan@example.com');
  });

  it('is not opened by a cookie, nor that of a browser by a key', async () => {
    const { c } = await person({ email: 'brauzer@example.com', role: 'student' });
    const cookie = [...c.jar].map(([k, v]) => `${k}=${v}`).join('; ');
    const token = [...c.jar].find(([k]) => k.endsWith('apply_s'))![1];
    const http = { site: 'http://test' };
    expect((await call('GET', '/profile', undefined, { ...http, headers: { cookie } })).status).toBe(401);
    // A page of another site that somehow has a key gets nowhere with it, and may not write.
    expect((await call('GET', '/profile', undefined, { ...http, key: token, origin: 'https://evil.example' })).status).toBe(401);
    expect(await call('POST', '/auth/me', { lang: 'ru' }, { ...http, key: token, origin: 'https://evil.example' })).toMatchObject({ status: 403, body: { error: 'forbidden' } });
    expect(await call('POST', '/auth/me', { lang: 'ru' }, { ...http, headers: { cookie }, origin: 'https://evil.example' })).toMatchObject({ status: 403 });
  });

  it('ends with signing out, and with a new password set elsewhere', async () => {
    const id = await addUser({ email: 'chiqdi@example.com', role: 'student' });
    const first = (await login('chiqdi@example.com')).body.key;
    const second = (await login('chiqdi@example.com')).body.key;
    const out = await call('POST', '/auth/logout', undefined, { key: first });
    expect(out.status).toBe(200);
    expect(out.headers.getSetCookie()).toEqual([]);
    expect(await who(first)).toBeNull();
    expect(await who(second)).toBe('chiqdi@example.com');

    const browser = await signIn(id);
    expect((await browser('POST', '/auth/me', { password: 'boshqa-parol-9', current: PASSWORD })).status).toBe(200);
    expect(await who(second)).toBeNull();
  });

  it('lasts longer each day it is used', async () => {
    const id = await addUser({ email: 'uzoq@example.com', role: 'student' });
    const { key } = (await login('uzoq@example.com')).body;
    await sql(`UPDATE sessions SET renewed_at = datetime('now', '-2 days'), expires_at = datetime('now', '+1 day') WHERE user_id = ?`, id);
    const { headers } = await call('GET', '/profile', undefined, { key });
    expect(headers.getSetCookie()).toEqual([]);
    expect(await one(`SELECT expires_at > datetime('now', '+80 days') AS later FROM sessions WHERE user_id = ?`, id)).toEqual({ later: 1 });
  });

  it('is found again by its owner while somebody else is guessing the password', async () => {
    const email = 'egasi@example.com';
    await addUser({ email, role: 'student' });
    const { mark } = (await login(email)).body;
    for (let i = 0; i < 5; i++) expect((await login(email, {}, 'notogri-parol')).body.error).toBe('bad_login');
    expect((await login(email)).body.error).toBe('locked');
    expect((await login(email, { mark: 'x'.repeat(40) })).body.error).toBe('locked');
    expect((await login(email, { mark })).status).toBe(200);
    // The mark belongs to one account.
    await addUser({ email: 'boshqa@example.com', role: 'student' });
    for (let i = 0; i < 5; i++) await login('boshqa@example.com', { mark }, 'notogri-parol');
    expect((await login('boshqa@example.com', { mark })).body.error).toBe('locked');
  });
});

describe('Google in the phone app', () => {
  const s256 = async (s: string) => toBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))));
  const VERIFIER = 'v'.repeat(43);
  /** The code the phone's browser hands over after Google. */
  const codeFor = async (id: number, minutes = 2) => makeLink(env, id, 'desktop', minutes, await s256(VERIFIER));

  it('ends with a key for whoever has the verifier, once', async () => {
    const id = await addUser({ email: 'google@example.com', role: 'student' });
    const code = await codeFor(id);
    expect((await call('POST', '/auth/phone', { code, verifier: 'w'.repeat(43) })).body).toEqual({ error: 'google_failed' });
    const { status, body } = await call('POST', '/auth/phone', { code, verifier: VERIFIER, next: '/apps' }, { origin: IOS });
    expect(status).toBe(200);
    expect(body).toEqual({ ok: true, next: '/apps', key: expect.any(String), mark: expect.any(String) });
    expect(await who(body.key)).toBe('google@example.com');
    expect((await call('POST', '/auth/phone', { code, verifier: VERIFIER })).body).toEqual({ error: 'google_failed' });
  });

  it('asks somebody new for their consent first, and leads nowhere outside', async () => {
    const id = await addUser({ email: 'rozilik@example.com', role: 'student' });
    await sql('UPDATE users SET consent_version = NULL WHERE id = ?', id);
    const next = async (to: unknown) => (await call('POST', '/auth/phone', { code: await codeFor(id), verifier: VERIFIER, next: to })).body.next;
    expect(await next('/apps')).toBe('/welcome?next=%2Fapps');
    await sql('UPDATE users SET consent_version = ? WHERE id = ?', CONSENT_VERSION, id);
    for (const to of ['https://evil.example', '//evil.example', '/\\evil.example', 7, undefined]) expect(await next(to)).toBe('/');
  });

  it('is of no use to a page, and not for an account that is closed', async () => {
    const id = await addUser({ email: 'yopiq@example.com', role: 'student' });
    const code = await codeFor(id);
    // Its visitor would end in the account of whoever made the code.
    expect((await client()('POST', '/auth/phone', { code, verifier: VERIFIER })).status).toBe(403);
    expect((await call('POST', '/auth/phone', { code, verifier: VERIFIER }, { origin: SITE })).status).toBe(403);
    await sql('UPDATE users SET active = 0 WHERE id = ?', id);
    expect((await call('POST', '/auth/phone', { code, verifier: VERIFIER })).body).toEqual({ error: 'google_failed' });
    for (const body of [{}, { code: 7, verifier: null }, { code: 'x', verifier: 'x'.repeat(5000) }]) expect((await call('POST', '/auth/phone', body)).body).toEqual({ error: 'google_failed' });
  });
});

describe('the version of the phone app', () => {
  it('is told to the app only, and is the one that is built', async () => {
    expect((await call('GET', '/auth/state')).body.phone).toEqual(PHONE_APP);
    expect((await client()('GET', '/auth/state')).body).not.toHaveProperty('phone');
    const file = (path: string) => readFileSync(new URL(`../../applyfuture-mobile/${path}`, import.meta.url), 'utf8');
    // Android's build takes it from this file, Xcode has its own.
    expect(PHONE_APP.newest).toBe(JSON.parse(file('package.json')).version);
    expect(new Set(file('ios/App/App.xcodeproj/project.pbxproj').match(/MARKETING_VERSION = [^;]+/g))).toEqual(new Set([`MARKETING_VERSION = ${PHONE_APP.newest}`]));
    expect(PHONE_APP.oldest.localeCompare(PHONE_APP.newest, 'en', { numeric: true })).toBeLessThanOrEqual(0);
  });
});
