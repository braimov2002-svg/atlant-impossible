import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONSENT_VERSION } from '../src/shared/types';
import { eraseStudent, makeLink } from '../src/server/accounts';
import { sealText } from '../src/server/crypto';
import type { Bindings } from '../src/server/db';
import { saveFile } from '../src/server/files';
import { app } from '../src/server/index';
import { addUniversity, addUser, client, env, holding, many, meanwhile as rightBefore, one, PASSWORD, pdf, person, signIn, startDb, stopDb } from './helpers';

let mails: any[];
beforeAll(() => startDb({ RESEND_API_KEY: 'test', MAIL_FROM: 'ApplyFuture <xabar@example.org>' }), 60_000);
afterAll(() => stopDb());
beforeEach(async () => {
  mails = [];
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => (mails.push(JSON.parse(String(init.body))), Response.json({ id: '1' })));
  await sql('DELETE FROM attempts');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const OK = { status: 200, body: { ok: true } };
const no = (status: number, error: string) => ({ status, body: { error } });
const sql = async (q: string, ...p: (string | number | null)[]) => (await env.DB.prepare(q).bind(...p).run()).meta.last_row_id;
/** The code in the link of a mail. */
const codeIn = (mail: any, page: 'reset' | 'verify') => (String(mail?.text).match(new RegExp(`http://test/${page}/([0-9a-f]{64})\\b`)) ?? [])[1];
const form = (over: Record<string, unknown> = {}) => ({ email: 'yangi@example.com', password: PASSWORD, name: 'Malika Karimova', lang: 'ru', consent: true, ...over });
const login = (email: string, password: unknown = PASSWORD, c = client()) => c('POST', '/auth/login', { email, password });
const state = async (c = client()) => (await c('GET', '/auth/state')).body;
/** What the owner of an account was told about a new password; mail 2: it went out. */
const passwordNews = (id: number) => many(`SELECT link, mail FROM notifications WHERE user_id = ? AND kind = 'password_set'`, id);

/** With other secrets for a moment. */
async function having(change: Partial<Bindings>, work: () => Promise<void>) {
  const before = { ...env };
  Object.assign(env, change);
  try {
    await work();
  } finally {
    for (const k of Object.keys(change) as (keyof Bindings)[]) delete env[k];
    Object.assign(env, before);
  }
}
const NO_MAIL = { RESEND_API_KEY: undefined };

/** While somebody else is at work in the database; `trigger` says when and what, in SQL. */
async function meanwhile(trigger: string, work: () => Promise<void>) {
  await sql(`CREATE TRIGGER meanwhile ${trigger}`);
  try {
    await work();
  } finally {
    await sql('DROP TRIGGER meanwhile');
  }
}
/** The database fails at the moment it should write this column of an account. */
const failing = (column: string, work: () => Promise<void>) => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  return meanwhile(`BEFORE UPDATE OF ${column} ON users BEGIN SELECT RAISE(ABORT, 'broken'); END`, work);
};

describe('registering', () => {
  it('registers only with consent', async () => {
    const c = client();
    for (const consent of [undefined, false, 1, 'true']) expect(await c('POST', '/auth/register', form({ consent }))).toEqual(no(400, 'consent'));
    expect(await one('SELECT 1 FROM users WHERE email = ?', 'yangi@example.com')).toBeNull();

    expect(await c('POST', '/auth/register', form({ email: ' Yangi@Example.com ' }))).toEqual(OK);
    expect((await state(c)).user).toEqual({
      id: expect.any(Number), email: 'yangi@example.com', email_verified: false, name: 'Malika Karimova', role: 'student', lang: 'ru',
      has_password: true, has_google: false, consent: true, mail_on: true,
    });
    expect(await one('SELECT find, inbox, consent_at, consent_version FROM users WHERE email = ?', 'yangi@example.com')).toEqual({
      find: 'malika karimova yangi@example.com', inbox: expect.stringMatching(/^malika-karimova-[0-9a-f]{5}$/), consent_at: expect.any(String), consent_version: CONSENT_VERSION,
    });
  });

  it('nobody can register as our staff', async () => {
    await client()('POST', '/auth/register', form({ email: 'ayyor@example.com', role: 'admin' }));
    expect(await one('SELECT role FROM users WHERE email = ?', 'ayyor@example.com')).toEqual({ role: 'student' });
  });

  it('says which field is wrong', async () => {
    const c = client();
    for (const [over, error] of [
      [{ name: ' ' }, 'required:name'], [{ email: '' }, 'required:email'], [{ email: 'a@b' }, 'invalid:email'], [{ password: '1234567' }, 'password_short'],
    ] as const) expect(await c('POST', '/auth/register', form(over))).toEqual(no(400, error));
    expect(await c('POST', '/auth/register', [])).toEqual(no(400, 'bad_json'));
  });

  it('one account for one address, however it is typed', async () => {
    const id = await addUser({ email: 'band@example.com', name: 'Birinchi' });
    const c = client();
    expect(await c('POST', '/auth/register', form({ email: 'BAND@example.com' }))).toEqual(no(409, 'email_taken'));
    expect(c.jar.size).toBe(0);
    expect(await many('SELECT id, name FROM users WHERE email = ?', 'band@example.com')).toEqual([{ id, name: 'Birinchi' }]);
    expect(mails).toHaveLength(0);
  });

  it('sends the address check in the language of the student, if mail is on', async () => {
    await client()('POST', '/auth/register', form({ email: 'tekshir@example.com', name: '<b>http://yomon.example</b>', lang: 'uz' }));
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: ['tekshir@example.com'], subject: 'Email manzilingizni tasdiqlang' });
    expect(codeIn(mails[0], 'verify')).toBeTruthy();
    // Whoever typed the address also typed the name: a stranger's words do not go out in our mail.
    expect(mails[0].html + mails[0].text).not.toContain('yomon');
    await having(NO_MAIL, async () => {
      expect(await client()('POST', '/auth/register', form({ email: 'pochtasiz@example.com' }))).toEqual(OK);
    });
    expect(mails).toHaveLength(1);
  });

  it('works even when the mail cannot be sent', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', async () => new Response('no', { status: 500 }));
    expect(await client()('POST', '/auth/register', form({ email: 'rad@example.com' }))).toEqual(OK);
  });

  it('sixty in an hour from one place', async () => {
    const from = (ip: string) => client()('POST', '/auth/register', form({ email: 'band@example.com' }), { 'cf-connecting-ip': ip });
    expect(await from('192.0.2.1')).toEqual(no(409, 'email_taken'));
    await sql('UPDATE attempts SET n = 59');
    expect((await from('192.0.2.1')).status).toBe(409);
    expect(await from('192.0.2.1')).toEqual(no(429, 'too_many'));
    expect((await from('192.0.2.2')).status).toBe(409);
    // Nobody's address can be read from the counters.
    expect(JSON.stringify(await many('SELECT key FROM attempts'))).not.toMatch(/192\.0|band/);
  });

  it('stops before the database is full, so that whoever has an account still gets in', async () => {
    await addUser({ email: 'oldin-kirgan@example.com' });
    await holding(461, async () => {
      expect(await client()('POST', '/auth/register', form({ email: 'sigmadi@example.com' }))).toEqual(no(503, 'full'));
      expect(await login('oldin-kirgan@example.com')).toEqual(OK);
    });
    expect(await many('SELECT 1 FROM users WHERE email = ?', 'sigmadi@example.com')).toEqual([]);
    expect(await holding(459, () => client()('POST', '/auth/register', form({ email: 'sigdi@example.com' })))).toEqual(OK);
  });
});

describe('a password', () => {
  it('that everybody guesses first is refused', async () => {
    for (const password of ['12345678', '20082008', 'aaaaaaaa', 'salomsalom', 'Password1', 'qwertyui', 'PAROL123']) {
      expect(await client()('POST', '/auth/register', form({ email: 'oson@example.com', password })), password).toEqual(no(400, 'password_common'));
    }
    for (const password of ['salom', 'x'.repeat(201), 12345678, null]) expect(await client()('POST', '/auth/register', form({ email: 'oson@example.com', password }))).toEqual(no(400, 'password_short'));
    expect(await many('SELECT 1 FROM attempts')).toEqual([]);
    expect(await client()('POST', '/auth/register', form({ email: 'oson@example.com', password: 'malika2008' }))).toEqual(OK);
  });
});

describe('signing in', () => {
  it('the same answer whatever is wrong', async () => {
    const google = await addUser({ email: 'faqat-google@example.com' });
    await sql(`UPDATE users SET pass_hash = NULL, pass_salt = NULL, google_sub = 'g' WHERE id = ?`, google);
    const off = await addUser({ email: 'ochiq-emas@example.com' });
    await sql('UPDATE users SET active = 0 WHERE id = ?', off);
    await addUser({ email: 'bor@example.com' });
    for (const [email, password] of [
      ['bor@example.com', 'boshqa-parol'], ['bor@example.com', null], ['bor@example.com', { length: 9 }],
      ['yoq@example.com', PASSWORD], ['faqat-google@example.com', PASSWORD], ['faqat-google@example.com', ''], ['ochiq-emas@example.com', 'boshqa-parol'],
    ] as const) {
      const c = client();
      expect(await login(email, password, c), email).toEqual(no(401, 'bad_login'));
      expect(c.jar.size).toBe(0);
    }
    const c = client();
    expect(await login('BOR@example.com', PASSWORD, c)).toEqual(OK);
    expect((await state(c)).user.email).toBe('bor@example.com');
  });

  it('a switched-off account is told so, but only to whoever knows its password', async () => {
    const id = await addUser({ email: 'uzilgan@example.com' });
    await sql('UPDATE users SET active = 0 WHERE id = ?', id);
    const c = client();
    expect(await login('uzilgan@example.com', 'xato-parol', c)).toEqual(no(401, 'bad_login'));
    expect(await login('uzilgan@example.com', PASSWORD, c)).toEqual(no(403, 'inactive'));
    expect(c.jar.size).toBe(0);
    expect(await many('SELECT 1 FROM sessions WHERE user_id = ?', id)).toEqual([]);
  });

  it('five wrong passwords close the door for five minutes, but only in that place', async () => {
    await addUser({ email: 'qulf@example.com' });
    // Nobody can find out who is here: an address without an account is treated the same.
    for (const email of ['qulf@example.com', 'hech-kim@example.com']) {
      const from = (ip: string, password = PASSWORD) => client()('POST', '/auth/login', { email, password }, { 'cf-connecting-ip': ip });
      for (let i = 0; i < 5; i++) expect(await from('192.0.2.1', `xato-${i}-parol`)).toEqual(no(401, 'bad_login'));
      expect(await from('192.0.2.1')).toEqual(no(429, 'locked'));
      // The owner is somewhere else.
      const right = email.startsWith('qulf') ? OK : no(401, 'bad_login');
      expect(await from('192.0.2.2')).toEqual(right);
      expect(await many(`SELECT 1 FROM attempts WHERE key LIKE 'try:%' AND until > datetime('now', '+5 minutes')`)).toEqual([]);
      await sql(`UPDATE attempts SET until = datetime('now', '-1 second')`);
      expect(await from('192.0.2.1')).toEqual(right);
    }
    expect(JSON.stringify(await many('SELECT key FROM attempts'))).not.toMatch(/192\.0|example/);
  });

  it('the right password in time starts the count again', async () => {
    await addUser({ email: 'esladi@example.com' });
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < 4; i++) expect(await login('esladi@example.com', `xato-${i}-parol`)).toEqual(no(401, 'bad_login'));
      expect(await login('esladi@example.com')).toEqual(OK);
    }
  });

  it('a password that is changed during the sign-in lets nobody in any more', async () => {
    const id = await addUser({ email: 'oraliq@example.com' });
    const c = client();
    // The old password has been read; now the owner sets another one, to keep somebody out.
    const change = () => sql(`UPDATE users SET pass_hash = 'yangi' WHERE id = ?`, id);
    expect(await rightBefore(change, () => login('oraliq@example.com', PASSWORD, c))).toEqual(no(401, 'bad_login'));
    expect(c.jar.size).toBe(0);
    expect(await many('SELECT 1 FROM sessions WHERE user_id = ?', id)).toEqual([]);
  });

  it('guessing from many places at once comes to an end as well', async () => {
    await addUser({ email: 'poyga@example.com' });
    const from = (n: number) => client()('POST', '/auth/login', { email: 'poyga@example.com', password: `xato-${n}-parol` }, { 'cf-connecting-ip': `192.0.2.${n}` });
    expect((await from(1)).status).toBe(401);
    await sql(`UPDATE attempts SET n = 95 WHERE key LIKE 'tries:%'`);
    const got = await Promise.all(Array.from({ length: 12 }, (_, i) => from(i + 2)));
    expect(got.filter((r) => r.status === 401)).toHaveLength(5);
    expect(got.filter((r) => r.body.error === 'too_many')).toHaveLength(7);
  });

  it('whoever guesses a password does not keep its owner out of a browser that has been in the account', async () => {
    const [email, other] = ['egasi-shu@example.com', 'boshqa-hisob@example.com'];
    for (const e of [email, other]) await addUser({ email: e });
    const mine = client();
    expect(await login(email, PASSWORD, mine)).toEqual(OK);
    await login(other);
    await mine('POST', '/auth/logout');
    // Others have used up all tries of this place, and those that everybody has together.
    await sql(`UPDATE attempts SET n = 100`);
    for (const e of [email, other]) expect(await login(e)).toEqual(no(429, 'too_many'));
    expect(await login(email, PASSWORD, mine)).toEqual(OK);
    await sql(`DELETE FROM attempts WHERE key LIKE 'login:%'`);
    for (const e of [email, other]) expect(await login(e)).toEqual(no(429, 'too_many'));
    expect(await login(email, PASSWORD, mine)).toEqual(OK);

    // Only into that account, and nobody guesses there for ever either.
    expect(await login(other, PASSWORD, mine)).toEqual(no(429, 'too_many'));
    for (let i = 0; i < 5; i++) expect(await login(email, `xato-${i}-parol`, mine)).toEqual(no(401, 'bad_login'));
    expect(await login(email, PASSWORD, mine)).toEqual(no(429, 'locked'));
    await sql(`UPDATE attempts SET n = CASE WHEN key LIKE 'tries:%' THEN 100 ELSE 0 END`);
    expect(await login(email, PASSWORD, mine)).toEqual(no(429, 'too_many'));
  });

  it('60 tries in 15 minutes from one place, whoever the account belongs to', async () => {
    await addUser({ email: 'uchta@example.com' });
    await login('yoq@example.com');
    await sql(`UPDATE attempts SET n = 59 WHERE key LIKE 'login:%'`);
    expect((await login('yoq2@example.com')).status).toBe(401);
    expect(await login('uchta@example.com')).toEqual(no(429, 'too_many'));
    expect(await one(`SELECT until <= datetime('now', '+15 minutes') AS soon FROM attempts WHERE key LIKE 'login:%'`)).toEqual({ soon: 1 });
  });

  it('over https the cookie has a name that no neighbouring site can plant', async () => {
    await addUser({ email: 'qoshni@example.com' });
    const send = (url: string, init: RequestInit = {}) => app.request(url, init, env);
    const res = await send('https://apply.example/api/auth/login', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'qoshni@example.com', password: PASSWORD }),
    });
    const [line] = res.headers.getSetCookie();
    expect(line).toMatch(/^__Host-apply_s=[0-9a-f]{64}; Max-Age=7776000; Path=\/; HttpOnly; Secure; SameSite=Lax$/);
    const token = line.split(/[=;]/)[1];
    const seen = async (cookie: string) => ((await (await send('https://apply.example/api/auth/state', { headers: { cookie } })).json()) as any).user;
    expect(await seen(`__Host-apply_s=${token}`)).toMatchObject({ email: 'qoshni@example.com' });
    expect(await seen(`apply_s=${token}`)).toBeNull();
    const out = await send('https://apply.example/api/auth/logout', { method: 'POST', headers: { cookie: `__Host-apply_s=${token}` } });
    expect(out.headers.getSetCookie()[0]).toMatch(/^__Host-apply_s=; Max-Age=0; Path=\/; Secure$/);
    expect(await seen(`__Host-apply_s=${token}`)).toBeNull();
  });

  it('a wrong password for one of our staff is noted in the log, a student’s is not', async () => {
    const staff = await addUser({ email: 'xodim@example.com', role: 'staff' });
    const student = await addUser({ email: 'adashgan@example.com' });
    for (const email of ['xodim@example.com', 'adashgan@example.com']) await login(email, 'boshqa-parol');
    expect(await many('SELECT user_id, action FROM access_log WHERE user_id IN (?, ?)', staff, student)).toEqual([{ user_id: staff, action: 'login_failed' }]);
  });

  it('signing out ends this session and no other', async () => {
    const { id, c } = await person({ email: 'chiqish@example.com' });
    const phone = await signIn(id);
    const cookie = `apply_s=${c.jar.get('apply_s')}`;
    expect(await c('POST', '/auth/logout')).toEqual(OK);
    expect(c.jar.size).toBe(0);
    expect((await client()('POST', '/auth/me', {}, { cookie })).status).toBe(401);
    expect((await state(phone)).user.id).toBe(id);
  });
});

describe('the first screen', () => {
  it('says what works here', async () => {
    const s = await state();
    expect(s.user).toBeNull();
    expect(s.features).toEqual({ google: false, mail: true, push: null, files: true, setup: true });
    expect(s.org.name).toBe('ApplyFuture');
    await having(
      { ...NO_MAIL, FILE_KEY: 'x', SETUP_CODE: undefined, VAPID_PUBLIC: 'ochiq', VAPID_PRIVATE: 'yopiq', GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'sir' },
      async () => expect((await state()).features).toEqual({ google: true, mail: false, push: 'ochiq', files: false, setup: false }),
    );
    await having({ GOOGLE_CLIENT_ID: 'id' }, async () => expect((await state()).features.google).toBe(false));
  });

  it('remembers the address our admin uses, for the mails of the hourly job', async () => {
    const student = await person({ email: 'manzil@example.com' });
    const admin = await person({ email: 'manzil-admin@example.com', role: 'admin' });
    const at = async (origin: string, c = admin.c) => {
      await app.request(`${origin}/api/auth/state`, { headers: { cookie: `__Host-apply_s=${c.jar.get('apply_s')}` } }, env);
      return (await one(`SELECT value FROM settings WHERE key = 'origin'`))?.value;
    };
    expect(await at('https://apply.example', student.c)).toBeUndefined();
    expect(await at('https://apply.example')).toBe('"https://apply.example"');
    expect(await at('https://yangi.example')).toBe('"https://yangi.example"');
    expect(await at('https://boshqa.example', student.c)).toBe('"https://yangi.example"');
  });
});

describe('the first admin', () => {
  const setup = (over: Record<string, unknown> = {}, c = client()) =>
    c('POST', '/auth/setup', { code: 'birinchi-admin', name: 'Ega', email: 'ega@example.com', password: 'egasining-paroli', lang: 'uz', ...over });
  const admins = () => many(`SELECT email FROM users WHERE role = 'admin' AND active = 1`);
  beforeEach(() => sql(`UPDATE users SET active = 0 WHERE role = 'admin'`));

  it('setup needs the code and works once', async () => {
    const c = client();
    expect((await state()).features.setup).toBe(true);
    for (const code of ['boshqa', '', undefined]) expect(await setup({ code }, c)).toEqual(no(403, 'bad_code'));
    expect(await admins()).toEqual([]);

    expect(await setup({ code: ' birinchi-admin ' }, c)).toEqual(OK);
    const s = await state(c);
    expect(s.user).toMatchObject({ email: 'ega@example.com', name: 'Ega', role: 'admin', email_verified: true, consent: true, has_password: true });
    expect(s.features.setup).toBe(false);
    expect(await one(`SELECT value FROM settings WHERE key = 'origin'`)).toEqual({ value: '"http://test"' });

    expect(await setup({ email: 'ikkinchi@example.com' })).toEqual(no(409, 'already_setup'));
    expect(await admins()).toEqual([{ email: 'ega@example.com' }]);
  });

  it('is off without the secret', async () => {
    await having({ SETUP_CODE: undefined }, async () => {
      expect(await setup({ code: undefined })).toEqual(no(403, 'setup_off'));
      expect(await setup({ code: 'undefined' })).toEqual(no(403, 'setup_off'));
    });
    // Nothing but spaces is no secret either.
    await having({ SETUP_CODE: ' \n' }, async () => {
      expect((await state()).features.setup).toBe(false);
      expect(await setup({ code: '' })).toEqual(no(403, 'setup_off'));
    });
    await having({ SETUP_CODE: 'birinchi-admin\n' }, async () => expect(await setup()).toEqual(OK));
  });

  it('five guesses an hour', async () => {
    for (let i = 0; i < 5; i++) expect(await setup({ code: `x${i}` })).toEqual(no(403, 'bad_code'));
    expect(await setup()).toEqual(no(429, 'too_many'));
    expect(await admins()).toEqual([]);
  });

  it('an account with this address becomes the admin with the new password, and its old sessions end', async () => {
    const { id, c: old } = await person({ email: 'avvalgi@example.com', name: 'Eski ism', consent: false, verified: false });
    await sql('UPDATE users SET active = 0 WHERE id = ?', id);
    const link = await makeLink(env, id, 'reset', 60);
    const c = client();
    expect(await setup({ email: 'avvalgi@example.com' }, c)).toEqual(OK);
    expect((await state(c)).user).toMatchObject({ id, role: 'admin', name: 'Ega', email_verified: true, consent: true });
    expect((await state(old)).user).toBeNull();
    expect((await login('avvalgi@example.com')).status).toBe(401);
    expect(await login('avvalgi@example.com', 'egasining-paroli')).toEqual(OK);
    expect(await client()('POST', '/auth/reset', { token: link, password: 'begona-parol' })).toEqual(no(400, 'link_expired'));
  });

  it('an address with papers of its own stays with its student; a talk begun as a student does not wait for ever', async () => {
    const { id, c } = await person({ email: 'sinab-korgan@example.com' });
    await c('POST', '/messages', { body: 'Salom' });
    await sql(`INSERT INTO push_subs (endpoint, user_id) VALUES ('https://fcm.googleapis.com/ega', ?)`, id);
    const app = await sql(`INSERT INTO applications (user_id, university_id, program_code, uni, program) VALUES (?, ?, 'x', '{}', '{}')`, id, await addUniversity({ slug: 'ega-sinovi' }));
    expect(await setup({ email: 'sinab-korgan@example.com' })).toEqual(no(409, 'has_data'));
    expect((await state(c)).user).toMatchObject({ id, role: 'student' });

    await sql('DELETE FROM applications WHERE id = ?', app);
    const now = client();
    expect(await setup({ email: 'sinab-korgan@example.com' }, now)).toEqual(OK);
    expect((await now('GET', '/pulse')).body.messages).toBe(0);
    expect(await many('SELECT 1 FROM push_subs WHERE user_id = ?', id)).toEqual([]);
  });

  it('two at the same moment make one admin', async () => {
    const got = await Promise.all(['poyga-a@example.com', 'poyga-b@example.com', 'poyga-c@example.com'].map((email) => setup({ email })));
    expect(got.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    expect(await admins()).toHaveLength(1);
  });

  it('whoever comes second keeps their account as it was', async () => {
    const { id, c } = await person({ email: 'ikkinchi-ega@example.com' });
    const link = await makeLink(env, id, 'reset', 60);
    // There was no admin when we looked; the try has just been counted, and now there is one.
    await meanwhile(`AFTER INSERT ON attempts BEGIN INSERT INTO users (email, name, role) VALUES ('tezroq@example.com', 'Tezroq', 'admin'); END`, async () => {
      expect(await setup({ email: 'ikkinchi-ega@example.com' })).toEqual(no(409, 'already_setup'));
    });
    expect(await admins()).toEqual([{ email: 'tezroq@example.com' }]);
    expect((await state(c)).user).toMatchObject({ role: 'student', name: 'ikkinchi-ega' });
    expect(await login('ikkinchi-ega@example.com')).toEqual(OK);
    expect(await client()('POST', '/auth/reset', { token: link, password: 'yangi-parol-1' })).toEqual(OK);
  });
});

describe('my own account', () => {
  it('needs a session', async () => {
    for (const path of ['/auth/me', '/auth/consent', '/auth/delete', '/auth/verify/send']) expect(await client()('POST', path, {})).toEqual(no(401, 'unauthorized'));
  });

  it('agrees to the privacy text and confirms the name', async () => {
    const { id, c } = await person({ email: 'rozilik@example.com', name: 'cool_gamer', consent: false });
    expect((await state(c)).user.consent).toBe(false);
    expect((await c('GET', '/notifications')).status).toBe(403);
    expect(await c('POST', '/auth/consent', { name: '' })).toEqual(no(400, 'required:name'));
    expect((await state(c)).user.consent).toBe(false);
    expect(await c('POST', '/auth/consent', { name: 'Dilnoza Aliyeva' })).toEqual(OK);
    expect((await state(c)).user).toMatchObject({ consent: true, name: 'Dilnoza Aliyeva' });
    const { inbox, ...row } = (await one('SELECT inbox, find, consent_version FROM users WHERE id = ?', id))!;
    expect(row).toEqual({ find: 'dilnoza alieva rozilik@example.com', consent_version: CONSENT_VERSION });
    expect(inbox).toMatch(/^dilnoza-alieva-[0-9a-f]{5}$/);

    // Again, for a new text and without a name: the mail address of the student stays.
    await sql(`UPDATE users SET consent_version = '2020-01-01' WHERE id = ?`, id);
    expect(await c('POST', '/auth/consent')).toEqual(OK);
    expect(await one('SELECT name, inbox, consent_version FROM users WHERE id = ?', id)).toEqual({ name: 'Dilnoza Aliyeva', inbox, consent_version: CONSENT_VERSION });
  });

  it('a new name changes the search text and keeps the phone in it', async () => {
    const { id, c } = await person({ email: 'ism@example.com', name: 'Eski' });
    await sql(`UPDATE users SET find = 'eski ism@example.com 998901112233' WHERE id = ?`, id);
    expect(await c('POST', '/auth/me', { name: '  Yangi   Ismoilova ' })).toEqual(OK);
    expect(await one('SELECT name, find, lang, mail_on FROM users WHERE id = ?', id)).toEqual({ name: 'Yangi Ismoilova', find: 'iangi ismoilova ism@example.com 998901112233', lang: 'uz', mail_on: 1 });
    expect(await c('POST', '/auth/me', { name: ' ' })).toEqual(no(400, 'required:name'));
  });

  it('language and mails, each on its own; unknown values change nothing', async () => {
    const { id, c } = await person({ email: 'til@example.com' });
    const now = () => one('SELECT lang, mail_on, name FROM users WHERE id = ?', id);
    await c('POST', '/auth/me', { lang: 'ru' });
    expect(await now()).toEqual({ lang: 'ru', mail_on: 1, name: 'til' });
    const link = await makeLink(env, id, 'reset', 60);
    await c('POST', '/auth/me', { mail_on: false });
    expect(await now()).toEqual({ lang: 'ru', mail_on: 0, name: 'til' });
    expect((await client()('POST', '/auth/reset', { token: link, password: 'yangi-parol-1' })).status).toBe(200);
    await c('POST', '/auth/login', { email: 'til@example.com', password: 'yangi-parol-1' });
    expect(await c('POST', '/auth/me', { lang: 'de', mail_on: 'yes', role: 'admin', email: 'x@example.com' })).toEqual(OK);
    expect(await now()).toEqual({ lang: 'ru', mail_on: 0, name: 'til' });
    expect((await state(c)).user).toMatchObject({ role: 'student', email: 'til@example.com' });
  });

  it('a new password needs the old one and signs out everywhere else', async () => {
    const { id, c } = await person({ email: 'parol@example.com' });
    const other = await signIn(id);
    const link = await makeLink(env, id, 'reset', 60);
    for (const current of [undefined, 'notogri-parol']) expect(await c('POST', '/auth/me', { password: 'yangi-parol-1', current })).toEqual(no(400, 'bad_current'));
    expect(await c('POST', '/auth/me', { password: 'qisqa', current: PASSWORD })).toEqual(no(400, 'password_short'));
    expect((await state(other)).user).not.toBeNull();

    expect(await c('POST', '/auth/me', { password: 'yangi-parol-1', current: PASSWORD })).toEqual(OK);
    expect((await state(c)).user.id).toBe(id);
    expect((await state(other)).user).toBeNull();
    expect((await login('parol@example.com')).status).toBe(401);
    expect(await login('parol@example.com', 'yangi-parol-1')).toEqual(OK);
    // A link asked for before that is of no use any more.
    expect(await client()('POST', '/auth/reset', { token: link, password: 'begona-parol' })).toEqual(no(400, 'link_expired'));
    // Whoever did it, the owner of the account hears of it; and only of a new password, not of a new name.
    await c('POST', '/auth/me', { name: 'Nodira' });
    expect(await passwordNews(id)).toEqual([{ link: '/settings', mail: 2 }]);
  });

  it('a new password that cannot be saved signs nobody out', async () => {
    const { id, c } = await person({ email: 'yarim@example.com' });
    const other = await signIn(id);
    await failing('pass_hash', async () => expect((await c('POST', '/auth/me', { password: 'yangi-parol-1', current: PASSWORD })).status).toBe(500));
    expect((await state(other)).user?.id).toBe(id);
    expect(await login('yarim@example.com')).toEqual(OK);
  });

  it('who knew only the old password cannot undo the one that was set meanwhile', async () => {
    const { id, c: stranger } = await person({ email: 'ikkalasi@example.com' });
    const owner = await signIn(id);
    // The old password has been read and the try counted; now the owner's new one arrives.
    await meanwhile(`AFTER INSERT ON attempts BEGIN UPDATE users SET pass_hash = 'egasiniki' WHERE id = ${id}; END`, async () => {
      expect(await stranger('POST', '/auth/me', { password: 'begona-parol', current: PASSWORD, name: 'Begona' })).toEqual(no(400, 'bad_current'));
    });
    expect(await one('SELECT pass_hash, name FROM users WHERE id = ?', id)).toEqual({ pass_hash: 'egasiniki', name: 'ikkalasi' });
    expect((await state(owner)).user?.id).toBe(id);
  });

  it('a name typed while the account is being removed is not written back', async () => {
    for (const path of ['/auth/me', '/auth/consent']) {
      const { id, c } = await person({ email: `kech${path.replace(/\W/g, '-')}@example.com` });
      // A session from yesterday is renewed first: right after that the account goes.
      await sql(`UPDATE sessions SET renewed_at = datetime('now', '-2 days') WHERE user_id = ?`, id);
      await meanwhile(`AFTER UPDATE OF seen_at ON users BEGIN UPDATE users SET name = '', find = '', active = 0, inbox = NULL WHERE id = NEW.id; END`, async () => {
        await c('POST', path, { name: 'Nodira Saidova' });
      });
      expect(await one('SELECT name, find, inbox, active FROM users WHERE id = ?', id), path).toEqual({ name: '', find: '', inbox: null, active: 0 });
    }
  });

  it('whoever signs in with Google may set a first password', async () => {
    const { id, c } = await person({ email: 'birinchi-parol@example.com' });
    await sql('UPDATE users SET pass_hash = NULL, pass_salt = NULL WHERE id = ?', id);
    expect((await state(c)).user.has_password).toBe(false);
    expect(await c('POST', '/auth/me', { password: 'yangi-parol-1' })).toEqual(OK);
    expect((await state(c)).user.has_password).toBe(true);
    expect(await login('birinchi-parol@example.com', 'yangi-parol-1')).toEqual(OK);
  });

  it('without a password only somebody who has just signed in sets one or removes the account', async () => {
    const { id, c } = await person({ email: 'topilgan-telefon@example.com' });
    await sql(`UPDATE users SET pass_hash = NULL, pass_salt = NULL, google_sub = 'topilgan' WHERE id = ?`, id);
    await sql(`UPDATE sessions SET created_at = datetime('now', '-16 minutes') WHERE user_id = ?`, id);
    expect(await c('POST', '/auth/me', { password: 'yangi-parol-1' })).toEqual(no(403, 'sign_in_again'));
    expect(await c('POST', '/auth/delete', { confirm: 'topilgan-telefon@example.com' })).toEqual(no(403, 'sign_in_again'));
    expect((await state(c)).user).toMatchObject({ id, has_password: false });
    expect(await c('POST', '/auth/me', { name: 'Malika' })).toEqual(OK);
  });

  it('an open session is no place to guess the password', async () => {
    const { id, c } = await person({ email: 'taxmin@example.com' });
    await c('POST', '/auth/me', { password: 'yangi-parol-1', current: 'xato' });
    await sql('UPDATE attempts SET n = 10 WHERE key = ?', `pass:${id}`);
    expect(await c('POST', '/auth/me', { password: 'yangi-parol-1', current: PASSWORD })).toEqual(no(429, 'too_many'));
    expect(await c('POST', '/auth/delete', { password: PASSWORD })).toEqual(no(429, 'too_many'));
  });
});

describe('deleting the account', () => {
  const bytes = async () => new Uint8Array(await pdf().arrayBuffer());

  /** A student with something personal in every place that can hold it. */
  async function fill(o: { email: string; name: string; secret: string }, staff: number, uni: number) {
    const words = `${o.name}, ${o.email}, ${o.secret}`;
    const sealed = await sealText(env, words, 'sinov');
    const c = client();
    await c('POST', '/auth/register', form({ email: o.email, name: o.name }));
    const id: number = (await one('SELECT id FROM users WHERE email = ?', o.email)).id;
    await sql(`UPDATE users SET find = find || ' 998901234567', google_sub = ?, manager_id = ? WHERE id = ?`, `google-${o.email}`, staff, id);
    await sql('INSERT INTO profiles (user_id, study, private) VALUES (?, ?, ?)', id, JSON.stringify({ school: { name: words } }), sealed);
    const file = await saveFile(env, { studentId: id, by: id, name: `${o.name} ${o.secret}.pdf`, bytes: await bytes() });
    const doc = await sql(`INSERT INTO documents (user_id, type, title, file_id, status, reason, reviewed_by) VALUES (?, 'passport', ?, ?, 'rejected', ?, ?)`, id, words, file, words, staff);
    await sql('INSERT INTO favorites (user_id, university_id) VALUES (?, ?)', id, uni);
    // Asked and written as in life, so that our staff is told the way the routes do it.
    await c('POST', '/requests', { name: `Universitet, ${words}`, note: words });
    await sql('UPDATE requests SET answer = ? WHERE user_id = ?', words, id);
    await c('POST', '/catalog/reports', { university: (await one('SELECT slug FROM institutions WHERE id = ?', uni)).slug, part: 'other', text: words });
    await c('PUT', '/catalog/notify/JP');
    await c('POST', '/messages', { body: words });
    await sql('INSERT INTO messages (student_id, author_id, staff, body) VALUES (?, ?, 1, ?)', id, staff, words);
    await sql('INSERT INTO push_subs (endpoint, user_id) VALUES (?, ?)', `https://fcm.googleapis.com/${id}`, id);
    const apps: number[] = [];
    for (const [i, status] of ['draft', 'sent', 'accepted', 'enrolled', 'rejected'].entries()) {
      apps.push(
        await sql(
          `INSERT INTO applications (user_id, university_id, program_code, term, status, staff_id, uni, program, needs, snapshot, major, portal_url, portal_login, portal_secret, app_number, courier, tracking, student_note, interview_place)
           VALUES (?1, ?2, 'bachelor-en', ?3, ?4, ?5, '{"name":"Sample"}', '{}', ?6, ?7, ?6, ?6, ?6, ?7, ?6, ?6, ?6, ?6, ?6)`,
          id, uni, `2027-0${i + 1}`, status, staff, words, sealed,
        ),
      );
      await sql(`INSERT INTO events (application_id, user_id, kind, status, note) VALUES (?, ?, 'status', ?, ?)`, apps[i], i ? staff : id, status, words);
      await sql('INSERT INTO application_docs (application_id, key, document_id) VALUES (?, ?, ?)', apps[i], 'passport:main', doc);
    }
    const letter = await sql(`INSERT INTO letters (user_id, application_id, source, sender, subject, body) VALUES (?, ?, 'mail', ?, ?, ?)`, id, apps[1], words, words, sealed);
    await sql('INSERT INTO letter_files (letter_id, file_id) VALUES (?, ?)', letter, file);
    const notice = (to: number, kind: string, params: object, link: string) => sql('INSERT INTO notifications (user_id, kind, params, link) VALUES (?, ?, ?, ?)', to, kind, JSON.stringify(params), link);
    await notice(id, 'note', { uni: 'Sample', note: words }, `/apps/${apps[1]}`);
    await notice(staff, 'new_application', { uni: 'Sample', student: o.name }, `/staff/queue/${apps[1]}`);
    for (const link of [`/staff/queue/${apps[1]}`, `/staff/students/${id}`]) await notice(staff, 'new_letter', { student: o.name, subject: words }, link);
    await sql(`INSERT INTO access_log (user_id, student_id, action, ref) VALUES (?, ?, 'file', ?)`, staff, id, words);
    return { id, c, apps, file };
  }

  /** The whole database, table by table. */
  async function dump(): Promise<Record<string, any[]>> {
    const out: Record<string, any[]> = {};
    for (const { name } of await many(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite%'`)) out[name] = await many(`SELECT * FROM ${name}`);
    return out;
  }
  /** Every column where one of the words can be read. */
  const readable = (db: Record<string, any[]>, words: string[]) =>
    [...new Set(
      Object.entries(db).flatMap(([table, rows]) =>
        rows.flatMap((row) => Object.entries(row).filter(([, v]) => words.some((w) => typeof v === 'string' && v.toLowerCase().includes(w))).map(([column]) => `${table}.${column}`)),
      ),
    )].sort();

  it('deleting the account removes files, profile and messages', async () => {
    const staff = await addUser({ email: 'del-xodim@example.com', role: 'staff' });
    const { id, c, apps, file } = await fill({ email: 'ochir@example.com', name: 'Ochir Meni', secret: 'AB0000001' }, staff, await addUniversity({ slug: 'del' }));
    expect(await c('POST', '/auth/delete', { password: 'notogri-parol' })).toEqual(no(400, 'bad_current'));
    expect(await c('POST', '/auth/delete', { confirm: 'ochir@example.com' })).toEqual(no(400, 'bad_current'));
    expect(await one('SELECT count(*) AS n FROM files WHERE user_id = ?', id)).toEqual({ n: 1 });

    await login('ochir@example.com', PASSWORD, c);
    expect(await c('POST', '/auth/delete', { password: PASSWORD })).toEqual(OK);
    expect(c.jar.size).toBe(0);
    for (const table of ['files', 'documents', 'profiles', 'notifications', 'push_subs', 'favorites', 'requests', 'reports', 'country_watch', 'letters', 'sessions', 'one_time']) {
      expect(await many(`SELECT 1 FROM ${table} WHERE user_id = ?`, id), table).toEqual([]);
    }
    expect(await many('SELECT 1 FROM messages WHERE student_id = ?', id)).toEqual([]);
    expect(await many('SELECT 1 FROM file_parts WHERE file_id = ?', file)).toEqual([]);
    expect(await one('SELECT * FROM users WHERE id = ?', id)).toMatchObject({
      email: `erased-${id}@invalid`, email_verified: 0, google_sub: null, name: '', find: '', pass_hash: null, pass_salt: null, inbox: null, manager_id: null, active: 0, erased_at: expect.any(String),
    });

    // Our numbers stay true: what was open is withdrawn, an admission stays an admission.
    const status = 'SELECT status FROM applications WHERE user_id = ? ORDER BY id';
    expect((await many(status, id)).map((a) => a.status)).toEqual(['withdrawn', 'withdrawn', 'declined', 'enrolled', 'rejected']);
    expect(await many('SELECT user_id, kind, status, note FROM events WHERE application_id = ? ORDER BY id', apps[1])).toEqual([
      { user_id: staff, kind: 'status', status: 'sent', note: '' }, { user_id: null, kind: 'status', status: 'withdrawn', note: '' },
    ]);
    expect(await many('SELECT kind FROM events WHERE application_id = ?', apps[3])).toHaveLength(1);
    expect(await many('SELECT student_id, action FROM access_log WHERE user_id = ?', staff)).toEqual([{ student_id: null, action: 'file' }]);

    // The address is free again and leads to a new, empty account.
    expect((await login('ochir@example.com')).status).toBe(401);
    expect(await c('POST', '/auth/register', form({ email: 'ochir@example.com' }))).toEqual(OK);
    expect((await state(c)).user.id).not.toBe(id);
  });

  it('nothing readable is left in any table, and nothing of anybody else is touched', async () => {
    const staff = await addUser({ email: 'qidiruv-xodim@example.com', role: 'staff' });
    const uni = await addUniversity({ slug: 'qidiruv' });
    await fill({ email: 'qoladi@example.com', name: 'Sardor Umarov', secret: 'CD7654321' }, staff, uni);
    await sql('DELETE FROM attempts');
    const before = await dump();

    const { id, c } = await fill({ email: 'nargiza@example.com', name: 'Nargiza Toshmatova', secret: 'FA1234567, Chilonzor 5' }, staff, uni);
    // Asked for by mistake and taken back: our staff had already been told.
    await c('DELETE', `/requests/${(await c('POST', '/requests', { name: 'Hanyang' })).body.id}`);
    const words = ['nargiza', 'toshmatova', 'fa1234567', 'chilonzor'];
    expect(readable(await dump(), words)).toEqual(expect.arrayContaining([
      'access_log.ref', 'applications.app_number', 'applications.interview_place', 'applications.major', 'applications.needs', 'applications.portal_login', 'applications.student_note',
      'applications.tracking', 'documents.title', 'events.note', 'files.name', 'letters.subject', 'messages.body', 'notifications.params', 'one_time.data', 'profiles.study', 'reports.text', 'requests.note',
      'users.email', 'users.find', 'users.google_sub', 'users.inbox', 'users.name',
    ]));

    // Renamed since, from what was typed at first to the name in the passport.
    await sql(`UPDATE users SET name = 'TOSHMATOVA NARGIZA' WHERE id = ?`, id);

    await eraseStudent(env, id);
    const after = await dump();
    expect(readable(after, words)).toEqual([]);
    expect(after.applications.filter((a) => a.user_id === id).every((a) => a.snapshot === null && a.portal_secret === null)).toBe(true);
    for (const [table, rows] of Object.entries(before)) expect(after[table], table).toEqual(expect.arrayContaining(rows));

    // Once more does no harm: a deletion that stopped halfway is simply repeated.
    await eraseStudent(env, id);
    expect(await one('SELECT email, active FROM users WHERE id = ?', id)).toEqual({ email: `erased-${id}@invalid`, active: 0 });
  });

  it('what our staff were told about others stays, also about somebody of the same name', async () => {
    const staff = await addUser({ email: 'nomdosh-xodim@example.com', role: 'staff' });
    const uni = await addUniversity({ slug: 'nomdosh' });
    const { id, c } = await fill({ email: 'nomdosh-1@example.com', name: 'Aziza Karimova', secret: 'EF1111111' }, staff, uni);
    const other = await fill({ email: 'nomdosh-2@example.com', name: 'Aziza Karimova', secret: 'EF2222222' }, staff, uni);
    // Somebody else asked for the same university, on another day.
    const third = await person({ email: 'nomdosh-3@example.com', name: 'Jasur Rahimov', manager: staff });
    await third.c('POST', '/requests', { name: 'Kyungdong' });
    await sql(`UPDATE requests SET created_at = datetime('now', '-1 day') WHERE user_id = ?`, third.id);
    await sql(`UPDATE notifications SET created_at = datetime('now', '-1 day') WHERE json_extract(params, '$.student') = 'Jasur Rahimov'`);
    await c('POST', '/requests', { name: 'Kyungdong' });
    // The clock may go on between a request and the word about it.
    await sql(`UPDATE notifications SET created_at = datetime(created_at, '+1 second') WHERE json_extract(params, '$.name') LIKE '%nomdosh-2%'`);

    await eraseStudent(env, id);
    const left = (await many('SELECT kind, params, link FROM notifications WHERE user_id = ?', staff)).map((n) => `${n.kind} ${n.link} ${JSON.parse(n.params).student ?? ''}`.trim());
    expect(left.sort()).toEqual([
      `message /staff/messages?student=${other.id}`, `new_application /staff/queue/${other.apps[1]} Aziza Karimova`, `new_letter /staff/queue/${other.apps[1]} Aziza Karimova`,
      `new_letter /staff/students/${other.id} Aziza Karimova`, 'new_report /staff/data/reports', 'new_request /staff/requests Aziza Karimova', 'new_request /staff/requests Jasur Rahimov',
    ]);
    expect(await many('SELECT user_id FROM requests WHERE user_id IN (?, ?)', other.id, third.id)).toHaveLength(2);
  });

  it('without a password the address is typed instead', async () => {
    // Through Google for the first time, and does not agree to the terms: they can leave all the same.
    const { id, c } = await person({ email: 'googledan@example.com', consent: false });
    await sql('UPDATE users SET pass_hash = NULL, pass_salt = NULL WHERE id = ?', id);
    for (const b of [{}, { confirm: 'boshqa@example.com' }, { password: PASSWORD }]) expect(await c('POST', '/auth/delete', b)).toEqual(no(400, 'bad_confirm'));
    expect(await c('POST', '/auth/delete', { confirm: ' Googledan@example.com' })).toEqual(OK);
    expect(await one('SELECT active FROM users WHERE id = ?', id)).toEqual({ active: 0 });
  });

  it('our staff cannot delete themselves', async () => {
    for (const role of ['staff', 'admin'] as const) {
      const { id, c } = await person({ email: `del-${role}@example.com`, role });
      expect(await c('POST', '/auth/delete', { password: PASSWORD })).toEqual(no(403, 'forbidden'));
      expect(await one('SELECT active FROM users WHERE id = ?', id)).toEqual({ active: 1 });
    }
  });
});

describe('a forgotten password', () => {
  const forgot = (email: string, c = client()) => c('POST', '/auth/forgot', { email });
  const reset = (token: unknown, password = 'yangi-parol-2', c = client()) => c('POST', '/auth/reset', { token, password });

  it('forgot never says whether the address exists', async () => {
    await addUser({ email: 'unutgan@example.com', lang: 'ru' });
    const off = await addUser({ email: 'unutgan-yopiq@example.com' });
    await sql('UPDATE users SET active = 0 WHERE id = ?', off);
    for (const email of ['unutgan@example.com', 'hech-kim@example.com', 'unutgan-yopiq@example.com']) expect(await forgot(email)).toEqual(OK);
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: ['unutgan@example.com'], subject: 'Новый пароль' });
    expect(codeIn(mails[0], 'reset')).toBeTruthy();
  });

  it('answers before it looks the address up, so the time says nothing either', async () => {
    await addUser({ email: 'vaqt@example.com' });
    let sending = false;
    vi.stubGlobal('fetch', () => ((sending = true), new Promise(() => {}))); // a mail service that never answers
    const after: Promise<unknown>[] = [];
    const ctx = { waitUntil: (work: Promise<unknown>) => void after.push(work) } as unknown as ExecutionContext;
    const res = await app.request('http://test/api/auth/forgot', { method: 'POST', body: JSON.stringify({ email: 'vaqt@example.com' }) }, env, ctx);
    expect(await res.json()).toEqual({ ok: true });
    expect(after).toHaveLength(1);
    await vi.waitFor(() => expect(sending).toBe(true));
  });

  it('says honestly when mail is off', async () => {
    await having(NO_MAIL, async () => {
      expect(await forgot('unutgan@example.com')).toEqual(no(409, 'mail_off'));
      const { c } = await person({ email: 'pochta-yoq@example.com', verified: false });
      expect(await c('POST', '/auth/verify/send')).toEqual(no(409, 'mail_off'));
    });
  });

  it('5 an hour from one place, 3 mails an hour to one address', async () => {
    await addUser({ email: 'kop@example.com' });
    for (let i = 0; i < 5; i++) expect(await forgot('kop@example.com')).toEqual(OK);
    expect(mails).toHaveLength(3);
    expect(await forgot('kop@example.com')).toEqual(no(429, 'too_many'));
    expect(await client()('POST', '/auth/forgot', { email: 'kop@example.com' }, { 'cf-connecting-ip': '192.0.2.9' })).toEqual(OK);
    expect(mails).toHaveLength(3);
    expect(JSON.stringify(await many('SELECT key FROM attempts'))).not.toContain('kop@');
    // The mail that did arrive last still works.
    expect(await reset(codeIn(mails[2], 'reset'))).toEqual(OK);
  });

  it('strangers cannot use up the links of our staff and of whoever they look after', async () => {
    const staff = await addUser({ email: 'havola-xodim@example.com', role: 'staff' });
    const kept = await addUser({ email: 'havola-arizali@example.com' });
    await sql(
      `INSERT INTO applications (user_id, university_id, program_code, uni, program, status, staff_id) VALUES (?, ?, 'x', '{}', '{}', 'sent', ?)`, kept, await addUniversity({ slug: 'havola' }), staff,
    );
    await addUser({ email: 'havola-menejerli@example.com', manager: staff, verified: false });
    await addUser({ email: 'havola-begona@example.com' });
    const full = () => sql(`INSERT INTO attempts (key, n, until) VALUES ('mails', 60, datetime('now', '+1 day')), ('mails:proven', 60, datetime('now', '+1 day'))`);
    await full();
    for (const who of ['xodim', 'arizali', 'menejerli', 'begona']) expect(await forgot(`havola-${who}@example.com`)).toEqual(OK);
    expect(mails.map((m) => m.to[0])).toEqual(['havola-xodim@example.com', 'havola-arizali@example.com', 'havola-menejerli@example.com']);
    // Five a day for each of them, whoever asks.
    for (let i = 0; i < 6; i++) {
      await sql(`DELETE FROM attempts WHERE key NOT LIKE 'reset-mails:%'`);
      await full();
      await forgot('havola-xodim@example.com');
    }
    expect(mails.filter((m) => m.to[0] === 'havola-xodim@example.com')).toHaveLength(5);
  });

  it('a reset link works once and ends other sessions', async () => {
    const { id, c: old } = await person({ email: 'tikla@example.com', verified: false });
    await sql(`INSERT INTO push_subs (endpoint, user_id) VALUES ('https://fcm.googleapis.com/tikla', ?)`, id);
    await forgot('tikla@example.com');
    const token = codeIn(mails[0], 'reset');
    expect(await many('SELECT 1 FROM one_time WHERE token_hash = ?', token!)).toEqual([]);

    const c = client();
    expect(await reset(token, 'yangi-parol-2', c)).toEqual(OK);
    // Only the owner of the mailbox could open the link. Whoever signed up may have been somebody
    // else, so the owner is asked for their own consent.
    expect((await state(c)).user).toMatchObject({ id, email_verified: true, consent: false });
    expect((await state(old)).user).toBeNull();
    expect(await many('SELECT 1 FROM push_subs WHERE user_id = ?', id)).toEqual([]);
    expect((await login('tikla@example.com')).status).toBe(401);
    expect(await login('tikla@example.com', 'yangi-parol-2')).toEqual(OK);
    expect(await reset(token)).toEqual(no(400, 'link_expired'));
    expect((await state(c)).user.id).toBe(id);

    // The next time the address is proven already.
    await c('POST', '/auth/consent', {});
    await forgot('tikla@example.com');
    expect(await reset(codeIn(mails[1], 'reset'), 'yangi-parol-3', c)).toEqual(OK);
    expect((await state(c)).user).toMatchObject({ id, email_verified: true, consent: true });
    // Whoever has just opened the mailbox needs no mail about it.
    expect(await passwordNews(id)).toEqual([]);
  });

  it('says before a password is typed whose it is, or that the link is too old', async () => {
    const id = await addUser({ email: 'kimniki@example.com' });
    const check = (token: unknown) => client()('POST', '/auth/reset/check', { token });
    const token = await makeLink(env, id, 'reset', 60);
    // Looking does not use it up.
    for (let i = 0; i < 2; i++) expect(await check(token)).toEqual({ status: 200, body: { email: 'kimniki@example.com' } });
    for (const wrong of [await makeLink(env, id, 'verify', 60, 'kimniki@example.com'), 'yoq', '', undefined, null, {}]) expect(await check(wrong)).toEqual(no(400, 'link_expired'));
    expect(await reset(token)).toEqual(OK);
    expect(await check(token)).toEqual(no(400, 'link_expired'));
    const off = await makeLink(env, id, 'reset', 60);
    await sql('UPDATE users SET active = 0 WHERE id = ?', id);
    expect(await check(off)).toEqual(no(400, 'link_expired'));
  });

  it('a link from the admin does not prove the address', async () => {
    const id = await addUser({ email: 'qolda@example.com', verified: false });
    const c = client();
    expect(await reset(await makeLink(env, id, 'reset', 60), 'yangi-parol-2', c)).toEqual(OK);
    expect((await state(c)).user).toMatchObject({ id, email_verified: false });
    // Somebody else may have got hold of it.
    expect(await passwordNews(id)).toHaveLength(1);
  });

  it('a new password that cannot be saved does not use the link up', async () => {
    const { id, c: old } = await person({ email: 'yarim-havola@example.com' });
    const token = await makeLink(env, id, 'reset', 60);
    await failing('pass_hash', async () => expect((await reset(token)).status).toBe(500));
    expect((await state(old)).user?.id).toBe(id);
    expect(await reset(token)).toEqual(OK);
    expect((await state(old)).user).toBeNull();
  });

  it('a link opened in two places at once sets one password', async () => {
    const id = await addUser({ email: 'ikki-joyda@example.com' });
    const token = await makeLink(env, id, 'reset', 60);
    const passwords = ['birinchi-parol', 'ikkinchi-parol', 'uchinchi-parol'];
    const got = await Promise.all(passwords.map((p) => reset(token, p)));
    expect(got.map((r) => r.status).sort()).toEqual([200, 400, 400]);
    for (const [i, p] of passwords.entries()) expect((await login('ikki-joyda@example.com', p)).status).toBe(got[i].status === 200 ? 200 : 401);
  });

  it('whoever opens the link a moment too late changes nothing', async () => {
    const { id, c } = await person({ email: 'kechikdi@example.com' });
    const token = await makeLink(env, id, 'reset', 60);
    // Found when looked up, but somebody else has used it by the time it is to be used.
    await meanwhile('BEFORE DELETE ON one_time BEGIN SELECT RAISE(IGNORE); END', async () => expect(await reset(token)).toEqual(no(400, 'link_expired')));
    expect((await state(c)).user?.id).toBe(id);
    expect(await login('kechikdi@example.com')).toEqual(OK);
  });

  it('only the newest link, only in time, only for what it is meant', async () => {
    const id = await addUser({ email: 'havola@example.com' });
    const other = await addUser({ email: 'havola-2@example.com' });
    const [first, second, others] = [await makeLink(env, id, 'reset', 60), await makeLink(env, id, 'reset', 60), await makeLink(env, other, 'reset', 60)];
    for (const token of [first, await makeLink(env, id, 'verify', 60, 'havola@example.com'), await makeLink(env, other, 'verify', 60), 'yoq', '', undefined, null, {}]) {
      expect(await reset(token)).toEqual(no(400, 'link_expired'));
    }
    // A password that is too short does not use the link up.
    expect(await reset(second, 'qisqa')).toEqual(no(400, 'password_short'));
    expect(await reset(second)).toEqual(OK);
    expect(await reset(others)).toEqual(OK);

    const late = await makeLink(env, id, 'reset', 60);
    await sql(`UPDATE one_time SET expires_at = datetime('now', '-1 second') WHERE user_id = ?`, id);
    expect(await reset(late)).toEqual(no(400, 'link_expired'));
    const off = await makeLink(env, id, 'reset', 60);
    await sql('UPDATE users SET active = 0 WHERE id = ?', id);
    expect(await reset(off)).toEqual(no(400, 'link_expired'));
  });
});

describe('proving the address', () => {
  const verify = (c: any, token: unknown) => c('POST', '/auth/verify', { token });

  it('the link in the mail proves it, once', async () => {
    const { id, c } = await person({ email: 'isbot@example.com', verified: false, lang: 'en' });
    expect(await c('POST', '/auth/verify/send')).toEqual(OK);
    expect(mails[0]).toMatchObject({ to: ['isbot@example.com'], subject: 'Confirm your e-mail address' });
    expect(await one(`SELECT expires_at BETWEEN datetime('now', '+1439 minutes') AND datetime('now', '+1440 minutes') AS day FROM one_time WHERE user_id = ?`, id)).toEqual({ day: 1 });
    const token = codeIn(mails[0], 'verify');
    expect(await verify(c, '0'.repeat(64))).toEqual(no(400, 'link_expired'));
    expect((await state(c)).user.email_verified).toBe(false);
    expect(await verify(c, token)).toEqual(OK);
    expect((await state(c)).user.email_verified).toBe(true);
    expect(await verify(c, token)).toEqual(no(400, 'link_expired'));

    // Nothing left to prove: no more mails.
    expect(await c('POST', '/auth/verify/send')).toEqual(OK);
    expect(mails).toHaveLength(1);
  });

  it('an address that cannot be marked as proven does not use the link up', async () => {
    const { c } = await person({ email: 'isbot-yarim@example.com', verified: false });
    await c('POST', '/auth/verify/send');
    const token = codeIn(mails[0], 'verify');
    await failing('email_verified', async () => expect((await verify(c, token)).status).toBe(500));
    expect(await verify(c, token)).toEqual(OK);
    expect((await state(c)).user.email_verified).toBe(true);
  });

  it('only the address it was sent to', async () => {
    const { id, c } = await person({ email: 'eski-manzil@example.com', verified: false });
    await c('POST', '/auth/verify/send');
    await sql('UPDATE users SET email = ? WHERE id = ?', 'yangi-manzil@example.com', id);
    expect(await verify(c, codeIn(mails[0], 'verify'))).toEqual(no(400, 'link_expired'));
    expect(await one('SELECT email_verified FROM users WHERE id = ?', id)).toEqual({ email_verified: 0 });
  });

  it('only for whoever is signed in to that very account', async () => {
    const { id, c } = await person({ email: 'birovniki@example.com', verified: false });
    const other = await person({ email: 'boshqa@example.com', verified: false });
    await c('POST', '/auth/verify/send');
    const token = codeIn(mails[0], 'verify');
    expect(await verify(client(), token)).toEqual(no(401, 'unauthorized'));
    expect(await verify(other.c, token)).toEqual(no(403, 'other_account'));
    expect(await many('SELECT email_verified FROM users WHERE id IN (?, ?)', id, other.id)).toEqual([{ email_verified: 0 }, { email_verified: 0 }]);
    expect(await verify(c, token)).toEqual(OK);
  });

  it('all these mails together leave room for the news about applications', async () => {
    const { c } = await person({ email: 'kop-xat@example.com', verified: false });
    await addUser({ email: 'kop-xat-2@example.com' });
    // Made-up accounts have used up their share: whoever has proven the address still gets a link.
    await sql(`INSERT INTO attempts (key, n, until) VALUES ('mails', 60, datetime('now', '+1 day'))`);
    expect(await client()('POST', '/auth/forgot', { email: 'kop-xat-2@example.com' })).toEqual(OK);
    expect(mails.map((m) => m.to[0])).toEqual(['kop-xat-2@example.com']);
    await sql('DELETE FROM attempts');
    for (const key of ['mails%', 'mails:%']) {
      expect(await c('POST', '/auth/verify/send')).toEqual(OK);
      const sent = mails.length;
      await sql('UPDATE attempts SET n = 60 WHERE key LIKE ?', key);
      expect(await c('POST', '/auth/verify/send')).toEqual(no(429, 'too_many'));
      // Whoever asks for a new password is not told, and signing up works without the mail.
      expect(await client()('POST', '/auth/forgot', { email: 'kop-xat-2@example.com' })).toEqual(OK);
      const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
      expect(await client()('POST', '/auth/register', form({ email: `kop-xat-${key.length}@example.org` }))).toEqual(OK);
      quiet.mockRestore();
      expect(mails).toHaveLength(sent);
      await sql('DELETE FROM attempts');
    }
  });

  it('5 mails an hour, and a mail that cannot be sent is said', async () => {
    const { c } = await person({ email: 'isbot-kop@example.com', verified: false });
    for (let i = 0; i < 5; i++) expect(await c('POST', '/auth/verify/send')).toEqual(OK);
    expect(await c('POST', '/auth/verify/send')).toEqual(no(429, 'too_many'));
    expect(mails).toHaveLength(5);

    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', async () => new Response('daily quota exceeded', { status: 429 }));
    const another = await person({ email: 'isbot-rad@example.com', verified: false });
    expect(await another.c('POST', '/auth/verify/send')).toEqual(no(503, 'mail_failed'));
  });
});
