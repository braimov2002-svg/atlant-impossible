import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeLink } from '../src/server/accounts';
import { sha256 } from '../src/server/crypto';
import { saveFile } from '../src/server/files';
import { addLetter } from '../src/server/letters';
import { profileStmt } from '../src/server/profiles';
import { DEFAULTS, getSettings, putSetting } from '../src/server/settings';
import { addDays, addWorkDays, tashkentToday } from '../src/shared/dates';
import type { Status } from '../src/shared/status';
import type { Connections, LogRow, Settings, TeamMember } from '../src/shared/types';
import { addUniversity, addUser, client, env, many, one, PASSWORD, person, startDb, stopDb, type Client } from './helpers';
import { intake, program, student as sampleStudent } from './sample';

const SECRETS = {
  RESEND_API_KEY: 'sirli-resend', GOOGLE_CLIENT_ID: 'sirli-google-id', GOOGLE_CLIENT_SECRET: 'sirli-google', VAPID_PUBLIC: 'sirli-vapid-ochiq', VAPID_PRIVATE: 'sirli-vapid',
};
const MAIL_FROM = 'ApplyFuture <xabar@example.org>';
beforeAll(() => startDb(), 60_000);
afterAll(() => stopDb());

const today = tashkentToday();
const sql = (q: string, ...p: (string | number | null)[]) => env.DB.prepare(q).bind(...p).run();
const logs = () => many<{ user_id: number; student_id: number | null; action: string; ref: string }>('SELECT user_id, student_id, action, ref FROM access_log ORDER BY id');
const tokenIn = (link: string) => /^http:\/\/test\/reset\/([\w-]{20,})$/.exec(link)![1];
const user = (id: number) => one<{ name: string; role: string; active: number; manager_id: number | null }>('SELECT name, role, active, manager_id FROM users WHERE id = ?', id);
let n = 0;

type Who = { id: number; c: Client };
let admin: Who;
let staff: Who;
beforeEach(async () => {
  await env.DB.batch(['access_log', 'applications', 'users', 'institutions', 'settings', 'attempts'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
  admin = await person({ email: 'admin@example.com', role: 'admin', name: 'Admin' });
  staff = await person({ email: 'staff@example.com', role: 'staff', name: 'Xodim' });
});
afterEach(() => {
  vi.unstubAllGlobals();
  for (const k of [...Object.keys(SECRETS), 'MAIL_FROM', 'INBOX_DOMAIN']) delete (env as unknown as Record<string, unknown>)[k];
});

async function put(student: number, status: Status, staff_id: number | null = null) {
  const uni = await addUniversity({ slug: `u${++n}` });
  const res = await sql(
    `INSERT INTO applications (user_id, university_id, program_code, term, status, needs, uni, program, staff_id) VALUES (?, ?, 'bachelor-en', '2027-09', ?, '[]', '{"name":"Sample"}', ?, ?)`,
    student, uni, status, JSON.stringify(program()), staff_id,
  );
  return res.meta.last_row_id;
}

it('only the admin may enter', async () => {
  const s = await person({ email: 'student@example.com' });
  const calls = [
    ['GET', '/admin/log'], ['GET', '/admin/team'], ['POST', '/admin/team'], ['PATCH', `/admin/team/${staff.id}`], ['POST', `/admin/reset-link/${s.id}`],
    ['GET', '/admin/settings'], ['PUT', '/admin/settings'], ['GET', '/admin/connections'], ['POST', '/admin/mail-test'],
    ['PUT', '/admin/connections/mail'], ['DELETE', '/admin/connections/mail'], ['PUT', '/admin/connections/google'], ['DELETE', '/admin/connections/google'], ['POST', `/admin/students/${s.id}/erase`],
  ];
  for (const who of [staff, s]) {
    for (const [method, path] of calls) {
      expect(await who.c(method, path, method === 'GET' ? undefined : { role: 'admin', confirm: 'student@example.com' }), `${method} ${path}`).toEqual({ status: 403, body: { error: 'forbidden' } });
    }
  }
  expect(await user(staff.id)).toMatchObject({ role: 'staff' });
  expect(await logs()).toEqual([]);
});

describe('the team', () => {
  const change = (id: number | string, body: unknown, who = admin) => who.c('PATCH', `/admin/team/${id}`, body);

  it('only admin changes roles, and the last admin cannot step down', async () => {
    const last = { status: 409, body: { error: 'last_admin' } };
    expect((await change(staff.id, { role: 'admin' }, staff)).status).toBe(403);
    expect(await change(admin.id, { role: 'staff' })).toEqual(last);
    expect(await change(admin.id, { active: false })).toEqual(last);
    // Someone who has not chosen a password yet cannot take over.
    const fresh = await addUser({ email: 'fresh@example.com', role: 'admin', name: 'Yangi' });
    await sql('UPDATE users SET pass_hash = NULL WHERE id = ?', fresh);
    expect(await change(admin.id, { role: 'staff' })).toEqual(last);
    expect(await user(admin.id)).toMatchObject({ role: 'admin', active: 1 });
    expect(await logs()).toEqual([]);
    // Their name they may change.
    expect((await change(admin.id, { name: ' Bosh  admin ' })).status).toBe(200);
    expect(await one('SELECT name, find FROM users WHERE id = ?', admin.id)).toEqual({ name: 'Bosh admin', find: 'bosh admin admin@example.com' });

    expect((await change(staff.id, { role: 'admin' })).status).toBe(200);
    expect((await change(admin.id, { role: 'staff' })).status).toBe(200);
    expect(await change(staff.id, { active: false }, staff)).toEqual(last);
    expect((await change(staff.id, { role: 'staff' })).status).toBe(403);
    expect((await logs()).map((l) => [l.action, l.ref])).toEqual([['role', 'Admin: name > Bosh admin'], ['role', 'Xodim: staff > admin'], ['role', 'Bosh admin: admin > staff']]);
  });

  it('an admin who signs in with Google can take over too', async () => {
    const google = await addUser({ email: 'google@example.com', role: 'admin', name: 'Yangi' });
    await sql(`UPDATE users SET pass_hash = NULL, google_sub = 'g-1', active = 0 WHERE id = ?`, google);
    expect((await change(admin.id, { active: false })).status).toBe(409);
    await sql('UPDATE users SET active = 1 WHERE id = ?', google);
    expect((await change(admin.id, { active: false })).status).toBe(200);
  });

  it('two admins cannot leave at the same moment', async () => {
    await change(staff.id, { role: 'admin' });
    const both = await Promise.all([change(admin.id, { active: false }), change(staff.id, { active: false }, staff)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await many(`SELECT 1 FROM users WHERE role = 'admin' AND active = 1`)).toHaveLength(1);
  });

  it('a new name does not bring back somebody who is switched off at the same moment', async () => {
    const both = await Promise.all([change(staff.id, { active: false }), change(staff.id, { name: 'Boshqa ism' })]);
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    expect(await user(staff.id)).toMatchObject({ name: 'Boshqa ism', active: 0 });
  });

  it('switching off ends the sessions, gives the work back and frees the students', async () => {
    const other = await person({ email: 'other@example.com', role: 'staff', name: 'Boshqa' });
    const [s, t] = [await addUser({ email: 's@example.com', manager: staff.id }), await addUser({ email: 't@example.com', manager: other.id })];
    const [open, done, theirs] = [await put(s, 'preparing', staff.id), await put(s, 'rejected', staff.id), await put(t, 'review', other.id)];
    expect((await staff.c('GET', '/staff/people')).status).toBe(200);
    expect((await change(staff.id, { active: false })).status).toBe(200);
    expect((await staff.c('GET', '/staff/people')).status).toBe(401);
    expect(await many('SELECT 1 FROM sessions WHERE user_id = ?', staff.id)).toEqual([]);
    const keeper = async (id: number) => (await one('SELECT staff_id FROM applications WHERE id = ?', id)).staff_id;
    // What is finished stays on record as theirs.
    expect([await keeper(open), await keeper(done), await keeper(theirs)]).toEqual([null, staff.id, other.id]);
    expect([(await user(s))!.manager_id, (await user(t))!.manager_id]).toEqual([null, other.id]);
    expect((await change(staff.id, { active: true })).status).toBe(200);
    expect((await logs()).map((l) => l.ref)).toEqual(['Xodim: off', 'Xodim: on']);
  });

  it('a student account becomes staff only while it is empty', async () => {
    const [free, busy, papers] = [await person({ email: 'free@example.com', name: 'Aziza', verified: true }), await addUser({ email: 'busy@example.com' }), await addUser({ email: 'papers@example.com' })];
    await put(busy, 'draft');
    const file = await saveFile(env, { studentId: papers, by: papers, name: 'a.pdf', bytes: new TextEncoder().encode('%PDF-1.4 sinov') });
    await sql(`INSERT INTO documents (user_id, type, file_id) VALUES (?, 'photo', ?)`, papers, file);
    for (const id of [busy, papers]) {
      expect(await change(id, { role: 'staff' })).toEqual({ status: 409, body: { error: 'has_data' } });
      expect(await user(id)).toMatchObject({ role: 'student' });
    }
    // Without a role a student is not one of the team.
    for (const body of [{}, { active: false }, { name: 'X' }]) expect((await change(free.id, body)).status).toBe(404);
    await sql('UPDATE users SET manager_id = ? WHERE id = ?', staff.id, free.id);
    expect(await change(free.id, { role: 'staff' })).toEqual({ status: 200, body: { ok: true } });
    expect(await user(free.id)).toMatchObject({ role: 'staff', manager_id: null });
    // A student's session lasts three months; people who see others' papers sign in again.
    expect((await free.c('GET', '/staff/people')).status).toBe(401);
    expect((await client()('POST', '/auth/login', { email: 'free@example.com', password: PASSWORD })).status).toBe(200);
    expect((await logs()).map((l) => l.ref)).toEqual(['Aziza: student > staff']);
  });

  it('what somebody wrote and got as a student does not wait for ever once they are staff', async () => {
    const s = await person({ email: 'free@example.com', name: 'Aziza' });
    await sql(`INSERT INTO messages (student_id, author_id, staff, body) VALUES (?, ?, 0, 'Salom')`, s.id, s.id);
    await addLetter(env, { studentId: s.id, applicationId: null, source: 'mail', from: 'info@uni.example', subject: 'Hello', body: 'Hello', files: [] });
    const waiting = async () => {
      const { threads, letters } = (await admin.c('GET', '/staff/dashboard')).body.counts;
      return { threads, letters, badge: (await admin.c('GET', '/pulse')).body.messages, list: (await admin.c('GET', '/letters')).body.letters.length };
    };
    expect(await waiting()).toEqual({ threads: 1, letters: 1, badge: 1, list: 1 });
    expect((await change(s.id, { role: 'staff' })).status).toBe(200);
    // From here on nobody could open them: they belong to no student.
    expect(await waiting()).toEqual({ threads: 0, letters: 0, badge: 0, list: 0 });
  });

  it('whoever signed up with the address of a colleague does not get in with that password', async () => {
    const stranger = await person({ email: 'nodira@example.com', name: 'Nodira', verified: false });
    await sql(`INSERT INTO push_subs (endpoint, user_id) VALUES ('https://fcm.googleapis.com/x', ?)`, stranger.id);
    // A code that would open the app on another computer.
    await makeLink(env, stranger.id, 'desktop', 10);
    const { status, body } = await change(stranger.id, { role: 'staff' });
    expect(status).toBe(200);
    expect(await many('SELECT kind FROM one_time')).toEqual([{ kind: 'reset' }]);
    expect((await stranger.c('GET', '/staff/people')).status).toBe(401);
    const login = (password: string) => client()('POST', '/auth/login', { email: 'nodira@example.com', password });
    expect((await login(PASSWORD)).status).toBe(401);
    expect(await many('SELECT 1 FROM push_subs')).toEqual([]);
    // The admin hands the link to the person they mean.
    expect((await client()('POST', '/auth/reset', { token: tokenIn(body.link), password: 'yangi-parol-4' })).status).toBe(200);
    expect((await login('yangi-parol-4')).status).toBe(200);
  });

  it('refuses what makes no sense, and writes nothing when nothing changes', async () => {
    for (const id of [999_999, 'x', 0]) expect((await change(id, { role: 'staff' })).status).toBe(404);
    for (const role of ['student', 'boss', null, 1]) expect((await change(staff.id, { role })).body, String(role)).toEqual({ error: 'invalid:role' });
    expect((await change(staff.id, { active: 'no' })).body).toEqual({ error: 'invalid:active' });
    expect((await change(staff.id, { name: '  ' })).body).toEqual({ error: 'required:name' });
    expect((await change(staff.id, { role: 'staff', active: true, name: 'Xodim' })).status).toBe(200);
    await sql(`UPDATE users SET erased_at = datetime('now') WHERE id = ?`, staff.id);
    expect((await change(staff.id, { name: 'Y' })).status).toBe(404);
    expect(await logs()).toEqual([]);
  });

  it('is listed with the work everyone has open', async () => {
    const s = await addUser({ email: 's@example.com' });
    for (const status of ['submitted', 'review', 'rejected'] as Status[]) await put(s, status, staff.id);
    await change(await addUser({ email: 'off@example.com', role: 'staff', name: 'Aaron' }), { active: false });
    expect((await admin.c('GET', '/admin/team')).body as { team: TeamMember[] }).toEqual({
      team: [
        { id: admin.id, name: 'Admin', email: 'admin@example.com', role: 'admin', active: true, applications: 0, seen_at: null },
        { id: staff.id, name: 'Xodim', email: 'staff@example.com', role: 'staff', active: true, applications: 2, seen_at: null },
        { id: expect.any(Number), name: 'Aaron', email: 'off@example.com', role: 'staff', active: false, applications: 0, seen_at: null },
      ],
    });
  });

  it('a new member chooses a password through the link', async () => {
    const { status, body } = await admin.c('POST', '/admin/team', { name: ' Nodira  Aliyeva ', email: ' Nodira@Example.com ', role: 'staff' });
    expect(status).toBe(200);
    expect(await one('SELECT name, email, role, active, pass_hash, find FROM users WHERE id = ?', body.id)).toEqual({
      name: 'Nodira Aliyeva', email: 'nodira@example.com', role: 'staff', active: 1, pass_hash: null, find: 'nodira alieva nodira@example.com',
    });
    const token = tokenIn(body.link);
    const kept = await one(`SELECT kind, user_id, round(julianday(expires_at) - julianday('now'), 2) AS days FROM one_time WHERE token_hash = ?`, await sha256(token));
    expect(kept).toEqual({ kind: 'reset', user_id: body.id, days: 7 });
    expect(await logs()).toEqual([{ user_id: admin.id, student_id: null, action: 'role', ref: 'Nodira Aliyeva: staff' }]);

    const c = client();
    expect((await c('POST', '/auth/reset', { token, password: 'yangi-parol-1' })).status).toBe(200);
    expect((await client()('POST', '/auth/login', { email: 'nodira@example.com', password: 'yangi-parol-1' })).status).toBe(200);
    // Nobody could sign in before: "your password was changed" would only frighten.
    expect(await many('SELECT kind FROM notifications WHERE user_id = ?', body.id)).toEqual([]);
  });

  it('a taken address, a wrong role or an empty name is refused', async () => {
    const add = (body: unknown) => admin.c('POST', '/admin/team', body);
    await addUser({ email: 'student@example.com' });
    for (const email of ['STAFF@example.com', 'student@example.com']) expect(await add({ name: 'A', email, role: 'staff' })).toEqual({ status: 409, body: { error: 'email_taken' } });
    expect((await add({ name: 'A', email: 'a@example.com', role: 'student' })).body).toEqual({ error: 'invalid:role' });
    expect((await add({ name: '', email: 'a@example.com', role: 'staff' })).body).toEqual({ error: 'required:name' });
    expect((await add({ name: 'A', email: 'a@', role: 'staff' })).body).toEqual({ error: 'invalid:email' });
    expect(await many('SELECT 1 FROM users')).toHaveLength(3);
    expect(await logs()).toEqual([]);
  });
});

describe('a link for a new password', () => {
  it('a reset link made by the admin works', async () => {
    const s = await person({ email: 'forgot@example.com', name: 'Malika' });
    const { status, body } = await admin.c('POST', `/admin/reset-link/${s.id}`);
    expect(status).toBe(200);
    const token = tokenIn(body.link);
    expect(await one(`SELECT user_id, round((julianday(expires_at) - julianday('now')) * 24, 1) AS hours FROM one_time WHERE token_hash = ?`, await sha256(token))).toEqual({ user_id: s.id, hours: 24 });
    expect((await client()('POST', '/auth/reset', { token, password: 'yangi-parol-2' })).status).toBe(200);
    // It works once, and whoever was signed in with the old password is out.
    expect((await client()('POST', '/auth/reset', { token, password: 'yangi-parol-3' })).status).toBeGreaterThanOrEqual(400);
    expect((await s.c('GET', '/applications')).status).toBe(401);
    expect((await client()('POST', '/auth/login', { email: 'forgot@example.com', password: 'yangi-parol-2' })).status).toBe(200);
  });

  it('is on record, and is for anyone but yourself', async () => {
    const s = await addUser({ email: 's@example.com' });
    expect(await admin.c('POST', `/admin/reset-link/${admin.id}`)).toEqual({ status: 403, body: { error: 'forbidden' } });
    // No link works for somebody who is switched off.
    const gone = await addUser({ email: 'gone@example.com', role: 'staff' });
    await sql('UPDATE users SET active = 0 WHERE id = ?', gone);
    for (const id of [gone, 999_999, 'x']) expect((await admin.c('POST', `/admin/reset-link/${id}`)).status).toBe(404);
    expect(await many('SELECT 1 FROM one_time')).toEqual([]);
    for (const id of [s, staff.id]) expect((await admin.c('POST', `/admin/reset-link/${id}`)).status).toBe(200);
    expect(await logs()).toEqual([
      { user_id: admin.id, student_id: s, action: 'reset_link', ref: '' },
      { user_id: admin.id, student_id: null, action: 'reset_link', ref: 'Xodim' },
    ]);
  });
});

describe('settings', () => {
  const save = (body: unknown) => admin.c('PUT', '/admin/settings', body);

  it('are cleaned, kept apart and logged by name', async () => {
    expect((await admin.c('GET', '/admin/settings')).body as Settings).toEqual(DEFAULTS);
    const res = await save({ org: { name: ' Atlant   Consulting ', telegram: 'https://t.me/@applyfuture_uz', phone: 'x'.repeat(500), nonsense: 'y' }, rules: { prep_days: 7 } });
    expect(res.status).toBe(200);
    expect(res.body.org).toEqual({ ...DEFAULTS.org, name: 'Atlant Consulting', telegram: 'applyfuture_uz', phone: expect.stringMatching(/^x{1,60}$/) });
    expect(res.body.rules).toEqual({ ...DEFAULTS.rules, prep_days: 7 });
    expect((await admin.c('GET', '/admin/settings')).body).toEqual(res.body);
    // Only what is sent changes.
    const hours = { days: [1, 2, 3], from: '09:00', to: '18:00' };
    await save({ org: { hours: { ...hours, days: [3, 1, 2, 1] } } });
    expect((await getSettings(env.DB)).org).toMatchObject({ name: 'Atlant Consulting', hours });
    // Saving the same again is not a change.
    await save({ org: { hours }, rules: { prep_days: 7 } });
    expect((await logs()).map((l) => [l.action, l.ref])).toEqual([['settings', 'org,rules'], ['settings', 'org']]);
  });

  it('working hours are days and a time on the clock, or nothing', async () => {
    const good = { days: [6], from: '10:00', to: '14:30' };
    for (const v of ['9–18', {}, { ...good, days: [] }, { ...good, days: [0] }, { ...good, days: [8] }, { ...good, days: '1' }, { ...good, to: '10:00' }, { ...good, to: '24:00' }, { ...good, from: '9:00' }]) {
      expect(await save({ org: { hours: v } }), JSON.stringify(v)).toEqual({ status: 400, body: { error: 'invalid:hours' } });
    }
    await save({ org: { hours: good, phone: '1' } });
    await save({ org: { hours: { days: [1], from: '09:00', to: '18:00' } } });
    expect((await getSettings(env.DB)).org.hours).toEqual({ days: [1], from: '09:00', to: '18:00' });
    expect((await save({ org: { hours: null } })).body.org).toEqual({ ...DEFAULTS.org, phone: '1' });
  });

  it('what was not sent is neither changed nor on record', async () => {
    await sql(`INSERT INTO settings (key, value) VALUES ('org', '{"telegram":"@applyfuture_uz","phone":"+998 90 123 45 67"}')`);
    expect((await save({ rules: { prep_days: 7 } })).body.org).toEqual({ ...DEFAULTS.org, telegram: '@applyfuture_uz', phone: '+998 90 123 45 67' });
    expect(await logs()).toMatchObject([{ action: 'settings', ref: 'rules' }]);
  });

  it('the office always has a name: it is the title of our messages', async () => {
    for (const name of ['', '  ', null, { uz: 'Atlant' }]) expect(await save({ org: { name, phone: '1' } })).toEqual({ status: 400, body: { error: 'required:name' } });
    expect(await getSettings(env.DB)).toEqual(DEFAULTS);
  });

  it('saved at the same moment are all kept', async () => {
    for (const round of [1, 2]) {
      const all = await Promise.all([
        save({ org: { phone: `+998 90 123 45 6${round}` }, rules: { prep_days: 10 + round } }), save({ org: { address: `Toshkent ${round}` }, rules: { post_days: 10 + round } }),
        save({ rates: { KRW: 1400 + round } }), save({ rates: { EUR: 0.8 + round / 100 } }),
      ]);
      expect(all.map((r) => r.status)).toEqual([200, 200, 200, 200]);
      const now = await getSettings(env.DB);
      expect(now.org).toEqual({ ...DEFAULTS.org, phone: `+998 90 123 45 6${round}`, address: `Toshkent ${round}` });
      expect(now.rules).toEqual({ ...DEFAULTS.rules, prep_days: 10 + round, post_days: 10 + round });
      expect(now).toMatchObject({ rates: { ...DEFAULTS.rates, KRW: 1400 + round, EUR: 0.8 + round / 100 }, rates_auto: false, rates_on: today });
    }
  });

  it('take only whole numbers in sensible ranges as rules', async () => {
    const wrong: [string, unknown[]][] = [
      ['prep_days', [-1, 61, 2.5, '', null, 'x']], ['check_days', [-1, 21]], ['portal_days', [-1, 21, true]], ['post_days', [-1, 31]],
    ];
    for (const [k, list] of wrong) for (const v of list) expect(await save({ org: { name: 'Yangi' }, rules: { [k]: v } }), `${k} ${v}`).toEqual({ status: 400, body: { error: `invalid:${k}` } });
    expect((await getSettings(env.DB))).toEqual(DEFAULTS);
    const edge = { check_days: 0, portal_days: 20, post_days: 30, prep_days: 60 };
    expect((await save({ rules: edge })).body.rules).toEqual(edge);
    expect((await save({ rates_auto: 'yes' })).body).toEqual({ error: 'invalid:rates_auto' });
  });

  it('rates set by hand stay until the daily renewal is switched on again', async () => {
    await sql(`INSERT INTO settings (key, value) VALUES ('rates_on', '"2026-01-01"')`);
    // The same numbers sent along with something else are not a change by hand.
    expect((await save({ rates: DEFAULTS.rates, org: { address: '9' } })).body).toMatchObject({ rates_auto: true, rates_on: '2026-01-01' });
    const { body } = await save({ rates: { KRW: 1400, EUR: 0, GBP: 'x', XXX: 5, USD: 7, CZK: true, PLN: 1e308, HUF: [330] } });
    expect(body).toMatchObject({ rates_auto: false, rates_on: today });
    expect(body.rates).toEqual({ ...DEFAULTS.rates, KRW: 1400 });
    const list = [['USD', '1', '12500'], ['KRW', '10', '95']].map(([Ccy, Nominal, Rate]) => ({ Ccy, Nominal, Rate, Date: '19.01.2027' }));
    const answer = vi.fn(async () => new Response('', { status: 503 }));
    vi.stubGlobal('fetch', answer);
    expect((await save({ rates_auto: true })).body).toMatchObject({ rates_auto: true, rates: { KRW: 1400 } });
    expect((await save({ rates: { KRW: 1410 }, rates_auto: true })).body).toMatchObject({ rates_auto: true, rates_on: today, rates: { KRW: 1410 } });
    expect(answer).toHaveBeenCalledTimes(1);
    // The bank answers: its rates are there at once, however wrong the ones typed by hand were.
    answer.mockImplementation(async () => Response.json(list));
    await save({ rates: { KRW: 14, UZS: 125, EUR: 0.9 } });
    expect((await save({ rates_auto: true })).body).toMatchObject({ rates_auto: true, rates_on: '2027-01-19', rates: { USD: 1, UZS: 12500, KRW: 1315.79, EUR: 0.9 } });
  });

  it('a new number of our working days moves the last day of drafts', async () => {
    const s = await person({ email: 's@example.com' });
    const close = addDays(today, 60);
    const uni = await addUniversity({ slug: `u${++n}`, programs: [program({ intakes: [intake({ term: '2031-09', close })] })] });
    const { body } = await s.c('POST', '/applications', { university_id: uni, program_code: 'bachelor-en' });
    const day = async () => (await one('SELECT send_by FROM applications WHERE id = ?', body.id)).send_by;
    expect(await day()).toBe(addWorkDays(close, -5));
    await save({ rules: { check_days: 4 } });
    expect(await day()).toBe(addWorkDays(close, -7));
    // The same for the days on the way, where the papers themselves are wanted.
    await sql(`UPDATE institutions SET data = json_set(data, '$.programs[0].method', 'post') WHERE id = ?`, uni);
    await save({ rules: { post_days: 10 } });
    expect(await day()).toBe(addWorkDays(addDays(close, -10), -7));
  });

  it('a draft that goes on to the next start on that occasion is announced at once', async () => {
    const s = await person({ email: 's@example.com' });
    const intakes = [intake({ term: '2031-03', close: addDays(today, -1) }), intake({ term: '2031-09', close: addDays(today, 60) })];
    const uni = await addUniversity({ slug: `u${++n}`, programs: [program({ intakes })] });
    const id = await put(s.id, 'draft');
    await sql(`UPDATE applications SET university_id = ?, term = '2031-03' WHERE id = ?`, uni, id);
    Object.assign(env, SECRETS, { MAIL_FROM });
    const mails: any[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => (mails.push(JSON.parse(String(init.body))), Response.json({ id: '1' })));
    await save({ rules: { portal_days: 4 } });
    expect(await one('SELECT term FROM applications WHERE id = ?', id)).toEqual({ term: '2031-09' });
    expect(mails).toMatchObject([{ to: ['s@example.com'] }]);
  });
});

describe('connections', () => {
  const read = async () => (await admin.c('GET', '/admin/connections')).body as Connections;

  it('connections say what is on without showing any secret', async () => {
    const off = await read();
    expect(off).toEqual({
      files: { on: true, store: 'd1', used_mb: expect.any(Number), limit_mb: 500 },
      google: { on: false, own: false, callback: 'http://test/api/auth/google/callback' },
      mail: { on: false, own: false, via: '', from: '', queued: 0, failed: 0, full: false },
      inbox: { on: false, domain: '' },
      push: { on: false, devices: 0 },
      job_at: null,
    });
    expect(off.files.used_mb).toBeGreaterThan(0);

    Object.assign(env, SECRETS, { MAIL_FROM, INBOX_DOMAIN: 'xat.example.org' });
    await sql(`INSERT INTO notifications (user_id, kind, mail) SELECT ?, 'message', value FROM json_each('[0,1,1,2,3]')`, staff.id);
    await sql(`INSERT INTO push_subs (endpoint, user_id) VALUES ('https://fcm.googleapis.com/x', ?)`, staff.id);
    await putSetting(env.DB, 'job_at', '2026-12-22 05:00:00');
    const on = await read();
    expect(on).toMatchObject({
      job_at: '2026-12-22 05:00:00',
      google: { on: true }, mail: { on: true, via: 'resend', from: MAIL_FROM, queued: 2, failed: 1 }, inbox: { on: true, domain: 'xat.example.org' }, push: { on: true, devices: 1 },
    });
    const text = JSON.stringify(on);
    for (const secret of [...Object.values(SECRETS), env.FILE_KEY!, env.SETUP_CODE!]) expect(text).not.toContain(secret);
  });

  it("say when the day's mails for new accounts or for lost passwords are used up", async () => {
    const used = (key: string, n: number, until = '+1 hour') =>
      sql(`INSERT OR REPLACE INTO attempts (key, n, until) VALUES (?, ?, datetime('now', ?))`, key, n, until);
    await used('mails', 39);
    await used('mails:proven', 19);
    expect((await read()).mail.full).toBe(false);
    await used('mails:proven', 20);
    expect((await read()).mail.full).toBe(true);
    // Yesterday's count is over.
    await used('mails:proven', 20, '-1 minute');
    expect((await read()).mail.full).toBe(false);
    await used('mails', 41);
    expect((await read()).mail.full).toBe(true);
  });

  it('say so when documents cannot be stored, and measure R2 by its files', async () => {
    const key = env.FILE_KEY;
    env.FILE_KEY = undefined;
    expect((await read()).files.on).toBe(false);
    env.FILE_KEY = key;
    env.FILES = {} as R2Bucket;
    await sql(`INSERT INTO files (user_id, name, mime, size, parts, store) VALUES (?, 'a.pdf', 'application/pdf', ?, 5, 'r2'), (?, 'b.pdf', 'application/pdf', 900000000, 5, 'd1')`, staff.id, 3 * 1024 * 1024, staff.id);
    expect((await read()).files).toEqual({ on: true, store: 'r2', used_mb: 3, limit_mb: 10240 });
    delete env.FILES;
  });

  it('a test mail goes to the admin, or says what the service answered', async () => {
    expect(await admin.c('POST', '/admin/mail-test')).toEqual({ status: 409, body: { error: 'mail_off' } });
    Object.assign(env, SECRETS, { MAIL_FROM });
    const sent: any[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => (sent.push(JSON.parse(String(init.body))), Response.json({ id: '1' })));
    await sql(`UPDATE users SET lang = 'ru' WHERE id = ?`, admin.id);
    expect((await admin.c('POST', '/admin/mail-test')).status).toBe(200);
    expect(sent).toMatchObject([{ to: ['admin@example.com'], from: MAIL_FROM, subject: 'Проверочное письмо' }]);
    vi.stubGlobal('fetch', async () => new Response('{"message":"The domain is not verified"}', { status: 403 }));
    const { status, body } = await admin.c('POST', '/admin/mail-test');
    expect([status, body.error]).toEqual([400, 'mail_refused']);
    expect(body.detail).toMatch(/403.*not verified/);
    vi.stubGlobal('fetch', async () => new Response('busy', { status: 500 }));
    expect((await admin.c('POST', '/admin/mail-test')).body).toEqual({ error: 'mail_failed', detail: 'resend 500: busy' });
    expect(JSON.stringify(body)).not.toContain(SECRETS.RESEND_API_KEY);
  });
});

describe('erasing a student', () => {
  it('needs the address, removes everything and leaves a line without names', async () => {
    const s = await person({ email: 'erase@example.com', name: 'Malika Karimova' });
    await (await profileStmt(env, s.id, sampleStudent())).run();
    const file = await saveFile(env, { studentId: s.id, by: s.id, name: 'pasport.pdf', bytes: new TextEncoder().encode('%PDF-1.4 sinov') });
    await sql(`INSERT INTO documents (user_id, type, file_id) VALUES (?, 'passport', ?)`, s.id, file);
    await sql(`INSERT INTO messages (student_id, author_id, staff, body) VALUES (?, ?, 0, 'Maxfiy gap')`, s.id, s.id);
    const erase = (body: unknown, id: number | string = s.id) => admin.c('POST', `/admin/students/${id}/erase`, body);
    for (const confirm of ['', 'boshqa@example.com', 'Malika Karimova', undefined]) expect(await erase({ confirm }), String(confirm)).toEqual({ status: 400, body: { error: 'bad_confirm' } });
    // Only students: our own people are switched off instead.
    for (const id of [staff.id, 999_999, 'x']) expect((await erase({ confirm: 'staff@example.com' }, id)).status).toBe(404);
    expect(await many('SELECT 1 FROM documents')).toHaveLength(1);
    expect(await logs()).toEqual([]);

    expect((await erase({ confirm: ' Erase@example.com ' })).status).toBe(200);
    for (const t of ['profiles', 'documents', 'files', 'file_parts', 'messages']) expect(await many(`SELECT 1 FROM ${t}`), t).toEqual([]);
    expect(JSON.stringify(await many('SELECT * FROM users'))).not.toMatch(/malika|karimova|erase@/i);
    expect((await s.c('GET', '/applications')).status).toBe(401);
    const left = await logs();
    expect(left).toMatchObject([{ user_id: admin.id, action: 'erase' }]);
    expect(JSON.stringify(left)).not.toMatch(/malika|erase@/i);
    // What is left is nobody any more: not even its new address erases it again.
    expect((await erase({ confirm: `erased-${s.id}@invalid` })).status).toBe(404);
    expect(await logs()).toHaveLength(1);
  });
});

describe('the log', () => {
  const read = async (query = '') => (await admin.c('GET', `/admin/log${query}`)).body as { rows: LogRow[]; more: boolean };

  it('tells who did what about whom, the newest first', async () => {
    const [a, b] = [await addUser({ email: 'a@example.com', name: 'Aziza' }), await addUser({ email: 'b@example.com', name: 'Bahor' })];
    await sql(`INSERT INTO access_log (user_id, student_id, action, ref, created_at) VALUES (?, ?, 'file', 'passport', '2026-12-01 10:00:00'), (NULL, NULL, 'login_failed', '', '2026-12-01 11:00:00'), (?, ?, 'status', '7: sent > review', '2026-12-01 12:00:00')`, staff.id, a, admin.id, b);
    const all = await read();
    expect(all).toEqual({
      more: false,
      rows: [
        { id: expect.any(Number), at: '2026-12-01 12:00:00', by: 'Admin', student: { id: b, name: 'Bahor' }, action: 'status', ref: '7: sent > review' },
        { id: expect.any(Number), at: '2026-12-01 11:00:00', by: '', student: null, action: 'login_failed', ref: '' },
        { id: expect.any(Number), at: '2026-12-01 10:00:00', by: 'Xodim', student: { id: a, name: 'Aziza' }, action: 'file', ref: 'passport' },
      ],
    });
    expect((await read(`?student=${a}`)).rows).toEqual([all.rows[2]]);
    expect((await admin.c('GET', '/admin/log?student=x')).status).toBe(404);
  });

  it('comes a hundred a page', async () => {
    await sql(`INSERT INTO access_log (user_id, action, ref) WITH RECURSIVE k(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM k WHERE i < 201) SELECT ?, 'file', i FROM k`, staff.id);
    const [a, b, c, d] = [await read(), await read('?page=2'), await read('?page=3'), await read('?page=4')];
    expect([a, b, c, d].map((p) => [p.rows.length, p.rows[0]?.ref, p.more])).toEqual([[100, '201', true], [100, '101', true], [1, '1', false], [0, undefined, false]]);
  });
});
