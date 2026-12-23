import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '../src/server/db';
import { noticeStmt } from '../src/server/notices';
import { pulseSql } from '../src/server/routes/notifications';
import { putSetting } from '../src/server/settings';
import type { Message, Notice, Pulse } from '../src/shared/types';
import { addUniversity, addUser, env, holding, many, one, person, startDb, stopDb } from './helpers';

type Someone = Awaited<ReturnType<typeof person>>;
let admin: Someone, keeper: Someone, manager: Someone, other: Someone;
/** Kept by `keeper`, managed by nobody. */
let student: Someone;
/** Managed by `manager`, no applications. */
let managed: Someone;
let app: number;
let mails: { to: string[]; subject: string }[];

const NOT_FOUND = { status: 404, body: { error: 'not_found' } };
const sql = (q: string, ...p: (string | number | null)[]) => env.DB.prepare(q).bind(...p).run();

beforeAll(async () => {
  await startDb({ RESEND_API_KEY: 'test', MAIL_FROM: 'ApplyFuture <xabar@example.org>' });
  admin = await person({ email: 'admin@example.com', role: 'admin' });
  keeper = await person({ email: 'keeper@example.com', name: 'Keeper', role: 'staff' });
  manager = await person({ email: 'manager@example.com', name: 'Manager', role: 'staff' });
  other = await person({ email: 'other@example.com', role: 'staff' });
  student = await person({ email: 's1@example.com', name: 'Malika Karimova' });
  managed = await person({ email: 's2@example.com', name: 'Aziz Aliyev', manager: manager.id });
  app = await addApp(student.id);
  await putSetting(env.DB, 'org', { name: 'Atlant' });
}, 60_000);
afterAll(() => stopDb());
beforeEach(async () => {
  for (const t of ['messages', 'notifications', 'attempts', 'push_subs']) await sql(`DELETE FROM ${t}`);
  mails = [];
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => (mails.push(JSON.parse(String(init.body))), Response.json({ id: '1' })));
});
afterEach(() => vi.unstubAllGlobals());

let n = 0;
async function addApp(user: number, o: { status?: string; staff?: number | null; submit?: string } = {}) {
  const uni = await addUniversity({ slug: `uni-${++n}` });
  const res = await sql(`INSERT INTO applications (user_id, university_id, program_code, status, staff_id, uni, program) VALUES (?, ?, 'x', ?, ?, ?, '{}')`, user, uni, o.status ?? 'sent', o.staff === undefined ? keeper.id : o.staff, JSON.stringify({ name: 'Sejong', submit: o.submit ?? 'cabinet' }));
  return res.meta.last_row_id;
}
const say = (who: Someone, body: string, more: object = {}) => who.c('POST', '/messages', { body, ...more });
const answer = (body: string, more: object = {}) => say(keeper, body, { student_id: student.id, ...more });
const notices = async (user: number) =>
  (await many('SELECT id, kind, params, link, read_at IS NOT NULL AS read FROM notifications WHERE user_id = ? ORDER BY id', user)).map((x) => ({ ...x, params: JSON.parse(x.params) }));

describe('the conversation', () => {
  it('goes back and forth between the student and our staff', async () => {
    const asked = await say(student, '  Salom!\r\n\r\n\r\n\r\nQachon   javob keladi? ', { application_id: app });
    expect(asked).toEqual({ status: 200, body: { id: expect.any(Number) } });
    const replied = await answer('Javob mart oyida keladi.');
    const { body } = await student.c('GET', '/messages');
    expect(body).toEqual({
      student: { id: student.id, name: 'Malika Karimova' },
      messages: [
        { id: asked.body.id, staff: false, author: 'Malika Karimova', body: 'Salom!\n\nQachon javob keladi?', application_id: app, created_at: expect.any(String), read: false },
        { id: replied.body.id, staff: true, author: 'Keeper', body: 'Javob mart oyida keladi.', application_id: null, created_at: expect.any(String), read: false },
      ],
    });
    expect((await keeper.c('GET', `/messages?student=${student.id}`)).body.messages.map((m: Message) => m.id)).toEqual([asked.body.id, replied.body.id]);
  });

  it('reading marks the messages of the other side as read, not one\'s own', async () => {
    await say(student, 'Savol');
    await answer('Javob');
    const reads = async (who: Someone, q = '') => (await who.c('GET', `/messages${q}`)).body.messages.map((m: Message) => m.read);
    // The first look still shows what is new.
    expect(await reads(student)).toEqual([false, false]);
    expect(await reads(student)).toEqual([false, true]);
    expect(await reads(keeper, `?student=${student.id}`)).toEqual([false, true]);
    expect(await reads(student)).toEqual([true, true]);
    // And only once: a look at a long conversation must not write all of it anew.
    await sql(`UPDATE messages SET read_at = '2026-01-01 00:00:00'`);
    await reads(student);
    await reads(keeper, `?student=${student.id}`);
    expect(await many('SELECT DISTINCT read_at FROM messages')).toEqual([{ read_at: '2026-01-01 00:00:00' }]);
  });

  it('gives the last 200, oldest first, with `after` only what is newer, with `before` what came earlier', async () => {
    await env.DB.batch(Array.from({ length: 205 }, (_, i) => env.DB.prepare('INSERT INTO messages (student_id, author_id, staff, body) VALUES (?, ?, 1, ?)').bind(student.id, keeper.id, `m${i + 1}`)));
    const get = async (q = '') => (await student.c('GET', `/messages${q}`)).body.messages as Message[];
    const list = await get();
    expect([list.length, list[0].body, list[199].body]).toEqual([200, 'm6', 'm205']);
    expect((await get(`?after=${list[197].id}`)).map((m) => m.body)).toEqual(['m204', 'm205']);
    expect(await get(`?after=${list[199].id}`)).toEqual([]);
    expect(await get('?after=x')).toHaveLength(200);
    expect((await get(`?before=${list[0].id}`)).map((m) => m.body)).toEqual(['m1', 'm2', 'm3', 'm4', 'm5']);
  });

  it('what is sent once more because no answer came stands there once', async () => {
    const { body: { id } } = await say(student, 'Salom!  Pasportim tayyor.', { application_id: app });
    expect(await say(student, 'Salom! Pasportim tayyor.', { application_id: app, tried: 4.2 })).toEqual({ status: 200, body: { id } });
    // Another text, another place and another author are something new, and so is the same word of last week.
    expect((await say(student, 'Salom! Pasportim tayyor', { application_id: app, tried: 4 })).body.id).toBeGreaterThan(id);
    expect((await say(student, 'Salom! Pasportim tayyor.', { tried: 4 })).body.id).toBeGreaterThan(id);
    expect((await answer('Salom! Pasportim tayyor.', { application_id: app, tried: 4 })).body.id).toBeGreaterThan(id);
    await sql(`UPDATE messages SET created_at = datetime('now', '-3 minutes')`);
    expect((await say(student, 'Salom! Pasportim tayyor.', { application_id: app, tried: 4 })).body.id).toBeGreaterThan(id + 3);
    expect(await many('SELECT 1 FROM messages')).toHaveLength(5);
  });

  it('a note that is kept once more because no answer came is there once, and the student hears of it once', async () => {
    const note = (more: object) => keeper.c('POST', `/applications/${app}/notes`, { note: 'Diplom keldi.', ...more });
    const kept = () => many(`SELECT public FROM events WHERE application_id = ? AND kind = 'note' AND note = 'Diplom keldi.' ORDER BY id`, app);
    for (const more of [{ public: true }, { public: true, tried: 9 }]) expect((await note(more)).status).toBe(200);
    expect(await kept()).toEqual([{ public: 1 }]);
    expect(await notices(student.id)).toMatchObject([{ kind: 'note' }]);
    expect((await note({ tried: 9 })).status).toBe(200);
    expect(await kept()).toEqual([{ public: 1 }, { public: 0 }]);
  });

  it('needs words, and from our staff also a student', async () => {
    expect(await say(student, ' \n ')).toEqual({ status: 400, body: { error: 'required:body' } });
    expect(await student.c('POST', '/messages', { body: { a: 1 } })).toEqual({ status: 400, body: { error: 'required:body' } });
    expect(await say(keeper, 'Salom')).toEqual({ status: 400, body: { error: 'required:student_id' } });
    expect(await keeper.c('GET', '/messages')).toEqual({ status: 400, body: { error: 'required:student' } });
    await say(student, 'a'.repeat(5000));
    expect(await many('SELECT length(body) AS n FROM messages')).toEqual([{ n: 4000 }]);
  });

  it('a student writes at most 60 messages an hour, our staff as many as they need', async () => {
    await say(student, 'the first');
    expect(await many(`SELECT n, round((julianday(until) - julianday('now')) * 24 * 60) AS minutes FROM attempts WHERE key LIKE 'message:%'`)).toEqual([{ n: 1, minutes: 60 }]);
    await sql(`UPDATE attempts SET n = 59 WHERE key LIKE 'message:%'`);
    expect((await say(student, 'the 60th')).status).toBe(200);
    expect(await say(student, 'the 61st')).toEqual({ status: 429, body: { error: 'too_many' } });
    expect((await say(managed, 'somebody else')).status).toBe(200);
    await sql(`INSERT INTO attempts (key, n, until) VALUES (?, 1000, datetime('now', '+30 minutes'))`, `message:${keeper.id}`);
    expect((await answer('ok')).status).toBe(200);
  });

  it('strangers with many accounts cannot fill the database: 5 MB a day over one connection, not counting whoever our staff look after', async () => {
    const [a, b] = [await person({ email: 'stranger1@example.com' }), await person({ email: 'stranger2@example.com' })];
    // Three bytes a letter.
    const long = (who: Someone, ip = '192.0.2.10') => who.c('POST', '/messages', { body: '한'.repeat(4000) }, { 'cf-connecting-ip': ip });
    expect((await long(a)).status).toBe(200);
    expect(await many(`SELECT n FROM attempts WHERE key LIKE 'words:%'`)).toEqual([{ n: 12 }]);
    await sql(`UPDATE attempts SET n = 4990 WHERE key LIKE 'words:%'`);
    expect(await long(b)).toEqual({ status: 429, body: { error: 'day_full' } });
    expect(await one('SELECT count(*) AS n FROM messages')).toEqual({ n: 1 });
    // Many people have the same address at a mobile operator.
    for (const who of [student, managed]) expect((await long(who)).status).toBe(200);
    expect((await long(b, '192.0.2.11')).status).toBe(200);
  });

  it('the last part of the database is for our staff and whoever they look after', async () => {
    const stranger = await person({ email: 'stranger3@example.com' });
    expect((await holding(459, () => say(stranger, 'Salom'))).status).toBe(200);
    await holding(461, async () => {
      for (const [method, path, body] of [['POST', '/messages', { body: 'x' }], ['PATCH', '/profile', { person: { surname: 'KARIMOV' } }], ['POST', '/requests', { name: 'Riga Stradins' }]] as const) {
        expect(await stranger.c(method, path, body), path).toEqual({ status: 503, body: { error: 'full' } });
      }
      // Reading goes on, and so does deleting, which makes room.
      expect((await stranger.c('GET', '/messages')).status).toBe(200);
      expect((await stranger.c('DELETE', '/requests/1')).status).toBe(404);
      for (const who of [student, managed]) expect((await say(who, 'Savol')).status).toBe(200);
      expect((await answer('Javob')).status).toBe(200);
    });
  });

  it('the conversation or an application of another student is not found', async () => {
    const theirs = await addApp(managed.id);
    try {
      await say(managed, 'Maxfiy savol');
      expect(await student.c('GET', `/messages?student=${managed.id}`)).toEqual(NOT_FOUND);
      expect(await say(student, 'x', { student_id: managed.id })).toEqual(NOT_FOUND);
      expect(await say(student, 'x', { application_id: theirs })).toEqual(NOT_FOUND);
      for (const id of [student.id, managed.id, keeper.id, 99999]) {
        expect(await other.c('GET', `/messages?student=${id}`)).toEqual(NOT_FOUND);
        expect(await say(other, 'x', { student_id: id })).toEqual(NOT_FOUND);
      }
      // The keeper sees both students; an application still belongs to one of them.
      expect(await answer('x', { application_id: theirs })).toEqual(NOT_FOUND);
      expect(await many('SELECT body FROM messages')).toEqual([{ body: 'Maxfiy savol' }]);
      expect(await many('SELECT 1 FROM messages WHERE read_at IS NOT NULL')).toEqual([]);
    } finally {
      await sql('DELETE FROM applications WHERE id = ?', theirs);
    }
  });
});

describe('who hears of a message', () => {
  it('the student hears from our office, our staff from the student', async () => {
    await answer(`Birinchi qator.\nIkkinchi 🙂${'x'.repeat(200)}`);
    const text = `Birinchi qator. Ikkinchi 🙂${'x'.repeat(114)}`;
    expect([...text]).toHaveLength(140);
    expect(await notices(student.id)).toMatchObject([{ kind: 'message', params: { name: 'Atlant', text }, link: '/messages', read: 0 }]);
    await say(student, 'Rahmat', { application_id: app });
    expect(await notices(keeper.id)).toMatchObject([{ kind: 'message', params: { name: 'Malika Karimova', text: 'Rahmat' }, link: `/staff/messages?student=${student.id}` }]);
    expect(await many('SELECT DISTINCT user_id FROM notifications ORDER BY user_id')).toEqual([{ user_id: keeper.id }, { user_id: student.id }]);
  });

  it('without an application it is the manager, else the keeper of the latest one, else the admins', async () => {
    const heard = async (who: Someone, more: object = {}) => {
      await sql('DELETE FROM notifications');
      expect((await say(who, 'Savol', more)).status).toBe(200);
      return (await many('SELECT user_id FROM notifications ORDER BY user_id')).map((x) => x.user_id);
    };
    expect(await heard(managed)).toEqual([manager.id]);
    const kept = await addApp(managed.id);
    expect(await heard(managed)).toEqual([manager.id]);
    expect(await heard(managed, { application_id: kept })).toEqual([keeper.id]);
    await sql('DELETE FROM applications WHERE id = ?', kept);
    expect(await heard(student)).toEqual([keeper.id]);
    const old = await addApp(student.id, { staff: other.id });
    await sql(`UPDATE applications SET updated_at = '2026-01-01 00:00:00' WHERE id = ?`, old);
    expect(await heard(student)).toEqual([keeper.id]);
    await sql(`UPDATE applications SET updated_at = '2036-01-01 00:00:00' WHERE id = ?`, old);
    expect(await heard(student)).toEqual([other.id]);
    await sql('DELETE FROM applications WHERE id = ?', old);
    // Nobody has taken this one yet.
    const free = await addApp(student.id, { status: 'submitted', staff: null });
    expect(await heard(student, { application_id: free })).toEqual([admin.id]);
    await sql('DELETE FROM applications WHERE id = ?', free);
    const newcomer = await person({ email: 'new@example.com' });
    expect(await heard(newcomer)).toEqual([admin.id]);
  });

  it('an unread notification is renewed instead of adding another, and no second mail goes out', async () => {
    await answer('Birinchi');
    const [first] = await notices(student.id);
    await sql(`UPDATE notifications SET created_at = '2026-01-01 00:00:00'`);
    await answer('Ikkinchi');
    expect(await notices(student.id)).toEqual([{ ...first, params: { name: 'Atlant', text: 'Ikkinchi' } }]);
    expect((await one('SELECT created_at FROM notifications')).created_at > '2026-12').toBe(true);
    expect(mails.map((m) => m.to[0])).toEqual(['s1@example.com']);

    // Once the conversation has been opened, the next message is news again.
    await student.c('GET', '/messages');
    expect(await notices(student.id)).toMatchObject([{ read: 1 }]);
    await answer('Uchinchi');
    expect(await notices(student.id)).toMatchObject([{ read: 1 }, { read: 0, params: { text: 'Uchinchi' } }]);
    expect(mails).toHaveLength(2);
  });

  it('messages written at the same moment also make one notification and one mail', async () => {
    const texts = ['1', '2', '3', '4', '5'];
    expect((await Promise.all(texts.map((x) => answer(x)))).map((r) => r.status)).toEqual(texts.map(() => 200));
    expect(await one('SELECT count(*) AS n FROM messages')).toEqual({ n: 5 });
    expect(await notices(student.id)).toHaveLength(1);
    expect(mails).toHaveLength(1);
  });

  it('whoever wants no mails or has not proven the address gets only the notification, a closed account nothing', async () => {
    const quiet = await person({ email: 'quiet@example.com', manager: keeper.id });
    const unproven = await person({ email: 'unproven@example.com', manager: keeper.id, verified: false });
    const closed = await person({ email: 'closed@example.com', manager: keeper.id });
    await sql('UPDATE users SET mail_on = 0 WHERE id = ?', quiet.id);
    await sql('UPDATE users SET active = 0 WHERE id = ?', closed.id);
    const { RESEND_API_KEY } = env;
    // Without a mail service the rows show who is meant to get a mail.
    env.RESEND_API_KEY = undefined;
    try {
      for (const s of [student, quiet, unproven, closed]) expect((await say(keeper, 'Salom', { student_id: s.id })).status).toBe(200);
    } finally {
      env.RESEND_API_KEY = RESEND_API_KEY;
    }
    expect(await many('SELECT user_id, mail FROM notifications ORDER BY id')).toEqual([{ user_id: student.id, mail: 1 }, { user_id: quiet.id, mail: 0 }, { user_id: unproven.id, mail: 0 }]);
    expect(await notices(quiet.id)).toMatchObject([{ params: { name: 'Atlant', text: 'Salom' }, link: '/messages' }]);
  });

  it('each conversation and each colleague has a notification of its own', async () => {
    const boss = await person({ email: 'boss@example.com', role: 'admin' });
    const [a, b] = [await person({ email: 'a@example.com' }), await person({ email: 'b@example.com' })];
    try {
      await say(a, 'A1');
      await say(b, 'B1');
      await boss.c('GET', `/messages?student=${a.id}`);
      await say(a, 'A2');
      const seen = async (id: number) => (await notices(id)).map((x) => [x.params.text, x.read]);
      expect(await seen(admin.id)).toEqual([['A2', 0], ['B1', 0]]);
      expect(await seen(boss.id)).toEqual([['A1', 1], ['B1', 0], ['A2', 0]]);
    } finally {
      await sql('DELETE FROM users WHERE id = ?', boss.id);
    }
  });
});

describe('notifications', () => {
  const give = async (to: number, count: number, from = 1) =>
    env.DB.batch(Array.from({ length: count }, (_, i) => noticeStmt(env.DB, { to, kind: 'note', params: { uni: 'Sejong', note: `n${from + i}` }, link: '/apps/1', mail: false })));
  const list = async (who: Someone, q = '') => (await who.c('GET', `/notifications${q}`)).body as { notifications: Notice[]; unread: number };
  const words = (x: { notifications: Notice[] }) => x.notifications.map((y) => y.params.note);

  it('come 50 at a time, the newest first, with the number of unread ones', async () => {
    await give(student.id, 55);
    await give(managed.id, 2, 100);
    const page = await list(student);
    expect(page.unread).toBe(55);
    expect(page.notifications).toHaveLength(50);
    expect(page.notifications[0]).toEqual({ id: expect.any(Number), kind: 'note', params: { uni: 'Sejong', note: 'n55' }, link: '/apps/1', created_at: expect.any(String), read: false });
    expect(words(await list(student, `?before=${page.notifications[49].id}`))).toEqual(['n5', 'n4', 'n3', 'n2', 'n1']);
    const theirs = await list(managed);
    expect(words(theirs)).toEqual(['n101', 'n100']);
    // Somebody else's number is no place to continue from.
    expect(words(await list(student, `?before=${theirs.notifications[0].id}`))).toEqual([]);
  });

  it('a renewed one is on top again', async () => {
    await answer('Birinchi');
    await sql(`UPDATE notifications SET created_at = datetime('now', '-1 hour')`);
    await give(student.id, 1);
    await sql(`UPDATE notifications SET created_at = datetime('now', '-1 minute') WHERE kind = 'note'`);
    expect((await list(student)).notifications.map((x) => x.kind)).toEqual(['note', 'message']);
    await answer('Ikkinchi');
    const { notifications } = await list(student);
    expect(notifications.map((x) => x.kind)).toEqual(['message', 'note']);
    expect((await list(student, `?before=${notifications[0].id}`)).notifications.map((x) => x.kind)).toEqual(['note']);
  });

  it('are marked as read one by one or all at once, only one\'s own', async () => {
    await give(student.id, 3);
    await give(managed.id, 1);
    const ids = (await list(student)).notifications.map((x) => x.id);
    const theirs = (await list(managed)).notifications[0].id;
    const read = (body?: unknown) => student.c('POST', '/notifications/read', body);
    const unread = async () => (await list(student)).unread;
    expect(await read({ ids: [ids[0], theirs, 'x', null] })).toEqual({ status: 200, body: { ok: true } });
    expect(await unread()).toBe(2);
    expect((await list(managed)).unread).toBe(1);
    await read({ ids: [] });
    expect(await unread()).toBe(2);
    expect(await read({ ids: ids[1] })).toEqual({ status: 400, body: { error: 'invalid:ids' } });
    // When it was read first is not changed by later ones.
    await sql(`UPDATE notifications SET read_at = '2026-01-01 00:00:00' WHERE id = ?`, ids[0]);
    await read();
    expect(await unread()).toBe(0);
    expect(await one('SELECT read_at FROM notifications WHERE id = ?', ids[0])).toEqual({ read_at: '2026-01-01 00:00:00' });
    expect((await list(managed)).unread).toBe(1);
  });

  it('the newest unread one is told in the person\'s own language', async () => {
    const latest = async (who: Someone) => (await who.c('GET', '/notifications/latest')).body;
    expect(await latest(student)).toEqual({ id: 0 });
    const ru = await person({ email: 'ru@example.com', lang: 'ru' });
    await env.DB.batch([
      noticeStmt(env.DB, { to: ru.id, kind: 'letter', params: { uni: 'Sejong', subject: 'Admission' }, link: '/apps/7' }),
      noticeStmt(env.DB, { to: ru.id, kind: 'deadline', params: { uni: 'Inha', days: 3, date: '2027-05-21' }, link: '/apps/8' }),
    ]);
    const newest = await latest(ru);
    expect(newest).toEqual({ id: expect.any(Number), title: 'Inha: на отправку 3 дня', body: expect.stringContaining('21 мая 2027'), link: '/apps/8' });
    await ru.c('POST', '/notifications/read', { ids: [newest.id] });
    expect(await latest(ru)).toMatchObject({ title: 'Sejong: пришло письмо', body: 'Admission', link: '/apps/7' });
    expect(await latest(student)).toEqual({ id: 0 });
    // A renewed one keeps its number and is the newest all the same.
    await answer('Birinchi');
    await give(student.id, 1);
    await sql(`UPDATE notifications SET created_at = datetime('now', '-1 minute')`);
    expect(await latest(student)).toMatchObject({ body: 'n1' });
    await answer('Ikkinchi');
    expect(await latest(student)).toMatchObject({ title: 'Atlant', body: 'Ikkinchi', link: '/messages' });
  });
});

describe('phones and browsers to wake', () => {
  const fcm = (x: string | number) => `https://fcm.googleapis.com/fcm/send/${x}`;
  const devices = async (id: number) => (await many('SELECT endpoint FROM push_subs WHERE user_id = ? ORDER BY rowid', id)).map((x) => x.endpoint);

  it('only real push services are taken', async () => {
    for (const endpoint of ['https://example.com/x', 'http://fcm.googleapis.com/x', '', undefined]) {
      expect(await student.c('POST', '/push', { endpoint })).toEqual({ status: 400, body: { error: 'invalid:endpoint' } });
    }
    expect(await student.c('POST', '/push', { endpoint: fcm(1) })).toEqual({ status: 200, body: { ok: true } });
    expect(await devices(student.id)).toEqual([fcm(1)]);
  });

  it('a device belongs to whoever signed in on it last', async () => {
    await student.c('POST', '/push', { endpoint: fcm(1) });
    await managed.c('POST', '/push', { endpoint: fcm(1) });
    expect([await devices(student.id), await devices(managed.id)]).toEqual([[], [fcm(1)]]);
    // Whoever had it before cannot take it away.
    expect(await student.c('DELETE', '/push', { endpoint: fcm(1) })).toEqual({ status: 200, body: { ok: true } });
    expect(await devices(managed.id)).toEqual([fcm(1)]);
    await managed.c('DELETE', '/push', { endpoint: fcm(1) });
    expect(await devices(managed.id)).toEqual([]);
  });

  it('keeps ten, the oldest goes', async () => {
    for (let i = 1; i <= 10; i++) await sql(`INSERT INTO push_subs (endpoint, user_id, created_at) VALUES (?, ?, datetime('now', ?))`, fcm(i), student.id, `-${20 - i} days`);
    await student.c('POST', '/push', { endpoint: fcm(2) }); // seen again: now the newest
    expect(await devices(student.id)).toHaveLength(10);
    await student.c('POST', '/push', { endpoint: fcm(11) });
    expect(await devices(student.id)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(fcm));
  });
});

describe('the pulse', () => {
  const pulse = async (who: Someone) => (await who.c('GET', '/pulse')).body as Pulse;
  /** Whether the stamp of `who` changes with `what`. */
  const moves = async (who: Someone, what: () => Promise<unknown>) => {
    const { stamp } = await pulse(who);
    expect((await pulse(who)).stamp).toBe(stamp);
    await what();
    return (await pulse(who)).stamp !== stamp;
  };

  it('counts for a student what is unread', async () => {
    expect(await pulse(student)).toEqual({ notices: 0, newest: 0, messages: 0, stamp: expect.any(String), me: student.id });
    await answer('1');
    await answer('2');
    await say(student, 'mine');
    await say(managed, 'theirs');
    expect(await pulse(student)).toMatchObject({ notices: 1, messages: 2 });
    await student.c('GET', '/messages');
    expect(await pulse(student)).toMatchObject({ notices: 0, messages: 0 });
  });

  it('counts for our staff the threads they may see, applications that wait for them and open requests', async () => {
    const free = await addApp(managed.id, { status: 'submitted', staff: null });
    await addApp(managed.id, { status: 'submitted' });
    await addApp(managed.id, { status: 'preparing' });
    // Checked, and theirs to submit.
    await addApp(managed.id, { status: 'preparing', submit: 'portal' });
    for (const status of ['draft', 'review'] as const) await addApp(managed.id, { status });
    await sql(`INSERT INTO requests (user_id, name) VALUES (?, 'Yonsei')`, student.id);
    await sql(`INSERT INTO requests (user_id, name, status) VALUES (?, 'Korea', 'done')`, student.id);
    for (const [who, body] of [[student, '1'], [student, '2'], [managed, '3']] as const) await say(who, body);
    await answer('not an unread one of the student');
    const loner = await person({ email: 'loner@example.com' });
    await say(loner, 'only the admin sees this');
    expect(await pulse(admin)).toMatchObject({ messages: 3, queue: 3, requests: 1 });
    expect(await pulse(keeper)).toMatchObject({ notices: 1, messages: 2, queue: 3, requests: 1 });
    // The same number stands on the list it leads to.
    for (const who of [admin, keeper, other]) expect((await who.c('GET', '/staff/queue')).body.counts.work).toBe((await pulse(who)).queue);
    // The untaken application opens its student to every colleague.
    expect(await pulse(other)).toMatchObject({ notices: 0, messages: 1, queue: 1 });
    await sql('DELETE FROM applications WHERE id = ?', free);
    expect(await pulse(other)).toMatchObject({ messages: 0, queue: 0 });
  });

  it('a student\'s stamp changes with everything of theirs and with nothing of others', async () => {
    const doc = async (user: number) => {
      const f = await sql(`INSERT INTO files (user_id, name, mime, size, parts) VALUES (?, 'a.pdf', 'application/pdf', 1, 1)`, user);
      return (await sql(`INSERT INTO documents (user_id, type, file_id) VALUES (?, 'passport', ?)`, user, f.meta.last_row_id)).meta.last_row_id;
    };
    const mine = await doc(student.id);
    const old = await doc(student.id);
    await sql(`UPDATE documents SET created_at = '2026-01-01 00:00:00' WHERE id = ?`, old);
    const draft = await addApp(student.id, { status: 'draft', staff: null });
    await sql(`UPDATE applications SET updated_at = '2026-01-01 00:00:00' WHERE id = ?`, draft);
    await say(student, 'savol');
    const changes: Record<string, () => Promise<unknown>> = {
      message: () => answer('yangi'),
      // Between two looks as many may go as come.
      'message read and another written': async () => {
        await keeper.c('GET', `/messages?student=${student.id}`);
        await say(student, 'yana savol');
      },
      'message read by our staff': () => keeper.c('GET', `/messages?student=${student.id}`),
      'notification read and another come': async () => {
        await student.c('POST', '/notifications/read');
        await noticeStmt(env.DB, { to: student.id, kind: 'note', params: {}, link: '/' }).run();
      },
      'notification read': () => student.c('POST', '/notifications/read'),
      application: () => sql(`UPDATE applications SET updated_at = datetime('now', '+1 hour') WHERE id = ?`, app),
      'application deleted': () => sql('DELETE FROM applications WHERE id = ?', draft),
      letter: () => sql(`INSERT INTO letters (user_id, source) VALUES (?, 'mail')`, student.id),
      'document uploaded': () => doc(student.id),
      'document checked': () => sql(`UPDATE documents SET status = 'verified', reviewed_at = datetime('now') WHERE id = ?`, mine),
      'document deleted': () => sql('DELETE FROM documents WHERE id = ?', old),
      profile: () => sql(`INSERT INTO profiles (user_id, study) VALUES (?, '{}')`, student.id),
    };
    for (const [what, change] of Object.entries(changes)) expect(await moves(student, change), what).toBe(true);
    const theirs: Record<string, () => Promise<unknown>> = {
      message: () => say(manager, 'x', { student_id: managed.id }),
      letter: () => sql(`INSERT INTO letters (user_id, source) VALUES (?, 'mail')`, managed.id),
      document: () => doc(managed.id),
      application: () => addApp(managed.id),
    };
    for (const [what, change] of Object.entries(theirs)) expect(await moves(student, change), what).toBe(false);
  });

  it('a colleague\'s stamp changes when work comes in or is done, and says nothing about how much there is', async () => {
    const changes: Record<string, () => Promise<unknown>> = {
      message: () => say(student, 'savol'),
      'message read and another written': async () => {
        await admin.c('GET', `/messages?student=${student.id}`);
        await say(student, 'yana savol');
      },
      'message read by a colleague': () => admin.c('GET', `/messages?student=${student.id}`),
      'message of a colleague': () => say(admin, 'javob', { student_id: student.id }),
      'message read by the student': () => student.c('GET', '/messages'),
      'step of an application': () => sql(`INSERT INTO events (application_id, kind, status) VALUES (?, 'status', 'review')`, app),
      request: () => sql(`INSERT INTO requests (user_id, name) VALUES (?, 'Pusan')`, student.id),
      'request answered and another come': async () => {
        await sql(`UPDATE requests SET status = 'done' WHERE name = 'Pusan'`);
        await sql(`INSERT INTO requests (user_id, name) VALUES (?, 'Ulsan')`, student.id);
      },
      'request answered': () => sql(`UPDATE requests SET status = 'done' WHERE name = 'Ulsan'`),
      letter: () => sql(`INSERT INTO letters (user_id, source) VALUES (?, 'mail')`, student.id),
      'letter handled by a colleague': () => sql(`UPDATE letters SET handled_at = datetime('now') WHERE id = (SELECT max(id) FROM letters)`),
      document: async () => {
        const f = await sql(`INSERT INTO files (user_id, name, mime, size, parts) VALUES (?, 'b.pdf', 'application/pdf', 1, 1)`, student.id);
        await sql(`INSERT INTO documents (user_id, type, file_id) VALUES (?, 'photo', ?)`, student.id, f.meta.last_row_id);
      },
      'document checked by a colleague': () => sql(`UPDATE documents SET status = 'verified', reviewed_at = datetime('now') WHERE id = (SELECT max(id) FROM documents)`),
    };
    for (const [what, change] of Object.entries(changes)) expect(await moves(keeper, change), what).toBe(true);
    expect((await pulse(keeper)).stamp).toMatch(/^[0-9a-f]{16}$/);
  });

  it('stays cheap however much is unread: every open window asks twice a minute', async () => {
    const fill = (table: string, columns: string, values: string) =>
      sql(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 3000) INSERT INTO ${table} (${columns}) SELECT ${values} FROM n`);
    // Accounts that a stranger has made, with one word each.
    await fill('users', 'email, name', `'crowd' || i || '@example.com', 'x'`);
    try {
      await sql(`INSERT INTO messages (student_id, author_id, staff, body) SELECT id, id, 0, 'x' FROM users WHERE email LIKE 'crowd%'`);
      await fill('messages', 'student_id, author_id, staff, body', `${student.id}, ${student.id}, 0, 'x'`);
      // Students do not read everything either.
      for (const s of [student, managed]) await fill('messages', 'student_id, author_id, staff, body', `${s.id}, ${keeper.id}, 1, 'x'`);
      await fill('requests', 'user_id, name', `${student.id}, 'x'`);
      for (const who of [admin, keeper, student]) await fill('notifications', 'user_id, kind, params, link', `${who.id}, 'note', '{}', '/'`);
      for (const [who, role] of [[admin, 'admin'], [keeper, 'staff'], [student, 'student']] as const) {
        const { sql: q, params } = pulseSql({ id: who.id, role } as User);
        expect((await env.DB.prepare(q).bind(...params).all()).meta.rows_read, role).toBeLessThan(1000);
      }
      // Beyond 99 the app shows 99+.
      expect(await pulse(admin)).toMatchObject({ notices: 100, messages: 100, requests: 100 });
      // The crowd does not hide whoever was there before it.
      expect(await pulse(keeper)).toMatchObject({ messages: 1 });
      // And the next notification is still seen: the desktop program tells of it.
      const { notices, newest } = await pulse(student);
      await noticeStmt(env.DB, { to: student.id, kind: 'note', params: {}, link: '/' }).run();
      const next = await pulse(student);
      expect([notices, next.notices, next.newest > newest]).toEqual([100, 100, true]);
    } finally {
      for (const q of ['requests', 'messages', `users WHERE email LIKE 'crowd%'`]) await sql(`DELETE FROM ${q}`);
    }
  });

  it('never reads a whole table', async () => {
    for (const role of ['student', 'staff', 'admin'] as const) {
      const { sql: q, params } = pulseSql({ id: 1, role } as User);
      const plan = (await env.DB.prepare(`EXPLAIN QUERY PLAN ${q}`).bind(...params).all<{ detail: string }>()).results.map((x) => x.detail);
      expect(plan.length).toBeGreaterThan(5);
      expect(plan.filter((x) => /^SCAN (?!CONSTANT|\(subquery|w$)/.test(x) && !/USING (COVERING )?INDEX/.test(x)), role).toEqual([]);
    }
  });
});
