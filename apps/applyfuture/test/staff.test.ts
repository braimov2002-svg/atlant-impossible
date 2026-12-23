import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eraseStudent } from '../src/server/accounts';
import { renew } from '../src/server/catalog';
import { saveFile } from '../src/server/files';
import { addLetter } from '../src/server/letters';
import { findText } from '../src/server/people';
import { profileStmt } from '../src/server/profiles';
import { addDays, tashkentToday } from '../src/shared/dates';
import type { DocType } from '../src/shared/names';
import { STATUSES, type Status } from '../src/shared/status';
import type { AppRow, Dashboard, Person, ProfileInfo, StudentDetail, StudentRow, Thread } from '../src/shared/types';
import { addUniversity, env, many, one, person, startDb, stopDb, type Client } from './helpers';
import { program, student as sampleStudent } from './sample';

beforeAll(() => startDb({ INBOX_DOMAIN: 'xat.example.org' }), 60_000);
afterAll(() => stopDb());

const today = tashkentToday();
const sql = (q: string, ...p: (string | number | null)[]) => env.DB.prepare(q).bind(...p).run();
const ids = (list: { id: number }[]) => list.map((x) => x.id);
let n = 0;

type Who = { id: number; c: Client };
let admin: Who;
let staff: Who;
/** A colleague who has nothing to do with anybody here. */
let other: Who;
beforeEach(async () => {
  await env.DB.batch(['access_log', 'applications', 'users', 'institutions'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
  admin = await person({ email: 'admin@example.com', role: 'admin', name: 'Admin' });
  staff = await person({ email: 'staff@example.com', role: 'staff', name: 'Xodim' });
  other = await person({ email: 'other@example.com', role: 'staff', name: 'Begona' });
});

async function learner(name = 'Malika Karimova', o: { manager?: number; phone?: string; email?: string } = {}) {
  const email = o.email ?? `s${++n}@example.com`;
  const s = await person({ email, name, manager: o.manager });
  await sql('UPDATE users SET find = ? WHERE id = ?', findText(name, email, o.phone), s.id);
  return { ...s, email };
}
const uni = async (name = `University ${++n}`, over = {}) => ({ id: await addUniversity({ slug: `u${++n}`, name, ...over }), name });

/** An application in any state, written straight into the database: to a partner, or on the student's own way. */
async function put(student: number, status: Status, set: Record<string, string | number | null> = {}, at?: { id: number; name: string }, submit = 'cabinet') {
  const u = at ?? (await uni());
  const row = {
    user_id: student, university_id: u.id, program_code: 'bachelor-en', term: '2027-09', status, needs: '[]', program: JSON.stringify(program()),
    uni: JSON.stringify({ id: u.id, slug: `u${u.id}`, name: u.name, name_local: '', country: 'KR', city: 'Seoul', submit }), ...set,
  };
  const keys = Object.keys(row);
  return (await sql(`INSERT INTO applications (${keys.join()}) VALUES (${keys.map(() => '?').join()})`, ...Object.values(row))).meta.last_row_id;
}
async function doc(student: number, type: DocType, set: Record<string, string | number | null> = {}) {
  const file = await saveFile(env, { studentId: student, by: student, name: `${type}.pdf`, bytes: new TextEncoder().encode('%PDF-1.4 sinov') });
  const row = { user_id: student, type, file_id: file, ...set };
  return (await sql(`INSERT INTO documents (${Object.keys(row).join()}) VALUES (${Object.keys(row).map(() => '?').join()})`, ...Object.values(row))).meta.last_row_id;
}
const own = (student: number, status: Status, set: Record<string, string | number | null> = {}) => put(student, status, set, undefined, 'portal');
const say = (student: number, body: string, o: { staff?: number; read?: boolean } = {}) =>
  sql(`INSERT INTO messages (student_id, author_id, staff, body, read_at) VALUES (?, ?, ?, ?, ${o.read ? `datetime('now')` : 'NULL'})`, student, o.staff ?? student, o.staff ? 1 : 0, body);
const letter = (student: number, application: number | null = null) =>
  addLetter(env, { studentId: student, applicationId: application, source: 'mail', from: 'admission@uni.example', subject: 'Admission', body: 'Dear applicant', files: [] });
const logs = () => many<{ user_id: number; student_id: number; action: string; ref: string }>('SELECT user_id, student_id, action, ref FROM access_log ORDER BY id');

/** Lets `faster` finish right before the change that `call` makes: somebody else was that much quicker. */
async function between<T>(faster: () => Promise<unknown>, call: () => Promise<T>): Promise<T> {
  const db = env.DB;
  env.DB = new Proxy(db, {
    get(t, k) {
      const v = Reflect.get(t, k);
      if (k !== 'batch') return typeof v === 'function' ? v.bind(t) : v;
      return async (list: D1PreparedStatement[]) => {
        env.DB = db;
        await faster();
        return db.batch(list);
      };
    },
  });
  try {
    return await call();
  } finally {
    env.DB = db;
  }
}

const queue = async (c: Client, query = '') => (await c('GET', `/staff/queue${query}`)).body as { applications: AppRow[]; counts: Record<string, number> };
const students = async (c: Client, query = '') => (await c('GET', `/staff/students${query}`)).body as { students: StudentRow[]; total: number; page_size: number };
const board = async (c: Client) => (await c('GET', '/staff/dashboard')).body as Dashboard;
const NONE = { work: 0, mine: 0, student: 0, university: 0, done: 0, all: 0 };

it('only our staff may enter', async () => {
  const s = await learner();
  for (const path of ['/staff/queue', '/staff/dashboard', '/staff/students', `/staff/students/${s.id}`, '/staff/people', '/staff/threads']) {
    expect(await s.c('GET', path), path).toEqual({ status: 403, body: { error: 'forbidden' } });
  }
  expect((await s.c('PATCH', `/staff/students/${s.id}`, { manager_id: s.id })).status).toBe(403);
  expect((await s.c('PATCH', `/staff/students/${s.id}/profile`, { school: { grade: 5 } })).status).toBe(403);
});

describe('the queue', () => {
  it('the queue sorts by the nearest closing day and marks overdue', async () => {
    const s = await learner('Malika Karimova', { manager: staff.id });
    const open = await put(s.id, 'preparing', { send_due: addDays(today, 2) });
    const later = await put(s.id, 'submitted', { check_due: addDays(today, 2), send_by: addDays(today, 20) });
    const closer = await put(s.id, 'preparing', { send_due: addDays(today, 2), send_by: addDays(today, 10) });
    const now = await put(s.id, 'submitted', { check_due: today, send_by: addDays(today, 30) });
    // The day for the check has passed, but it is past that station.
    const late = await put(s.id, 'preparing', { check_due: addDays(today, -4), send_due: addDays(today, -1), send_by: addDays(today, 40) });
    const { applications } = await queue(staff.c);
    expect(ids(applications)).toEqual([late, now, closer, later, open]);
    expect(applications[0]).toMatchObject({ due: { what: 'send', on: addDays(today, -1), late: true }, student: { id: s.id, name: 'Malika Karimova' } });
    expect(applications.slice(1).map((a) => a.due?.late)).toEqual([false, false, false, false]);
    // Whoever's turn it is now, our own two days are over: such an application is not late and comes after those that wait for us.
    const away = await put(s.id, 'mailed', { check_due: addDays(today, -9), send_due: addDays(today, -8) });
    const back = await put(s.id, 'fix', { check_due: addDays(today, -9), send_by: addDays(today, 1) });
    expect(ids((await queue(staff.c, '?filter=all')).applications)).toEqual([late, now, closer, later, open, back, away]);
    expect((await board(staff.c)).counts.late).toBe(1);
  });

  it('brings a hundred at once and counts them all', async () => {
    const s = await learner();
    await put(s.id, 'submitted', { staff_id: staff.id, check_due: today });
    await sql(
      `INSERT INTO applications (user_id, university_id, program_code, term, status, needs, uni, program, staff_id)
       SELECT user_id, university_id, program_code || i.value, term, status, needs, uni, program, staff_id FROM applications, json_each(?) i`,
      JSON.stringify(Array.from({ length: 100 }, (_, i) => i)),
    );
    const { applications, counts } = await queue(staff.c);
    expect([applications.length, counts.work]).toEqual([100, 101]);
    const { urgent, counts: numbers } = await board(staff.c);
    expect([urgent.length, numbers.waiting]).toEqual([10, 101]);
    expect(urgent[0].id).toBe(applications[0].id);
  });

  it('every status stands under its own filter, and drafts never appear', async () => {
    const s = await learner('Malika Karimova', { manager: staff.id });
    const kept: Status[] = ['preparing', 'review', 'enrolled'];
    for (const status of Object.keys(STATUSES) as Status[]) await put(s.id, status, { staff_id: kept.includes(status) ? staff.id : null });
    const want: Record<string, Status[]> = {
      work: ['submitted', 'preparing'],
      mine: ['preparing', 'review'],
      student: ['fix', 'accepted'],
      university: ['sent', 'mailed', 'review', 'interview', 'waitlist'],
      done: ['enrolled', 'declined', 'rejected', 'withdrawn'],
      all: (Object.keys(STATUSES) as Status[]).filter((x) => x !== 'draft'),
    };
    for (const [filter, statuses] of Object.entries(want)) {
      const { applications, counts } = await queue(staff.c, `?filter=${filter}`);
      expect(applications.map((a) => a.status).sort(), filter).toEqual([...statuses].sort());
      expect(counts, filter).toEqual({ work: 2, mine: 2, student: 2, university: 5, done: 4, all: 13 });
    }
    for (const filter of ['', '?filter=nope', '?filter=constructor']) expect((await queue(staff.c, filter)).applications).toHaveLength(2);
  });

  it('what the student submits themselves is work of ours only until it is checked', async () => {
    const s = await learner('Malika Karimova', { manager: staff.id });
    const check = await own(s.id, 'submitted', { check_due: addDays(today, 1) });
    const ready = await own(s.id, 'preparing', { check_due: addDays(today, -4), close_on: today, staff_id: staff.id });
    // From before it was written down who submits it.
    const old = await put(s.id, 'preparing', { uni: JSON.stringify({ name: 'Eski' }), close_on: today });
    const ours = await put(s.id, 'preparing', { send_due: addDays(today, 2) });
    const sent = await own(s.id, 'review', { sent_at: `${today} 01:00:00` });
    const { applications, counts } = await queue(staff.c);
    expect(ids(applications)).toEqual([check, ours]);
    expect(counts).toEqual({ work: 2, mine: 1, student: 2, university: 1, done: 0, all: 5 });
    expect(ids((await queue(staff.c, '?filter=mine')).applications)).toEqual([ready]);
    expect(ids((await queue(staff.c, '?filter=student')).applications)).toEqual([ready, old]);
    const all = (await queue(staff.c, '?filter=all')).applications;
    // However near the student's day is, what waits for us comes before it.
    expect(ids(all)).toEqual([check, ours, ready, old, sent]);
    expect(Object.fromEntries(all.map((a) => [a.id, [a.turn, a.due?.what, a.university.submit]]))).toEqual({
      [check]: ['staff', 'check', 'portal'], [ready]: ['student', undefined, 'portal'], [old]: ['student', undefined, 'portal'], [ours]: ['staff', 'send', 'cabinet'], [sent]: ['university', undefined, 'portal'],
    });
    const d = await board(staff.c);
    expect([ids(d.urgent), d.counts.waiting, d.counts.late]).toEqual([[check, ours], 2, 0]);
    // Its closing day is still worth a look: they may need help.
    expect(d.closing.map((x) => [x.id, x.ours])).toEqual([[ready, false], [old, false]]);
    // The mark in the menu says the same as the list.
    const mark = async () => (await staff.c('GET', '/pulse')).body.queue;
    expect(await mark()).toBeTruthy();
    await sql('DELETE FROM applications WHERE id IN (?, ?)', check, ours);
    expect(await mark()).toBeFalsy();
  });

  it('finished ones come last, the newest of them first', async () => {
    const s = await learner('Malika Karimova', { manager: staff.id });
    const old = await put(s.id, 'rejected', { updated_at: '2026-01-01 10:00:00', send_by: '2025-12-01' });
    const fresh = await put(s.id, 'enrolled', { updated_at: '2026-06-01 10:00:00', send_by: '2026-02-01' });
    const open = await put(s.id, 'review', { send_by: addDays(today, 5) });
    expect(ids((await queue(staff.c, '?filter=done')).applications)).toEqual([fresh, old]);
    expect(ids((await queue(staff.c, '?filter=all')).applications)[0]).toBe(open);
  });

  it('taking an application makes me its keeper', async () => {
    const s = await learner();
    const id = await put(s.id, 'submitted', { check_due: today });
    // Nobody has taken it: everyone sees it.
    for (const who of [staff, other]) expect(ids((await queue(who.c)).applications)).toEqual([id]);
    expect((await staff.c('PATCH', `/applications/${id}/work`, { staff_id: staff.id })).status).toBe(200);
    expect((await queue(staff.c, '?filter=mine')).applications).toMatchObject([{ id, staff: { id: staff.id, name: 'Xodim' } }]);
    expect(await queue(other.c, '?filter=all')).toEqual({ applications: [], counts: NONE });
    expect((await queue(admin.c, '?filter=all')).counts).toMatchObject({ work: 1, mine: 0, all: 1 });
  });

  it('an erased student is gone from the lists, the results stay in the numbers', async () => {
    const s = await learner('Malika Karimova', { manager: staff.id });
    const app = await put(s.id, 'rejected', { staff_id: staff.id, sent_at: `${today} 01:00:00`, decided_at: `${today} 01:00:00` });
    await eraseStudent(env, s.id);
    for (const who of [staff, admin]) {
      expect(await queue(who.c, '?filter=all')).toEqual({ applications: [], counts: NONE });
      expect(await students(who.c)).toMatchObject({ students: [], total: 0 });
    }
    expect((await board(admin.c)).results.at(-1)).toMatchObject({ sent: 1, rejected: 1 });
    // Nor does the number lead to them, though the finished application is still in the staff member's name.
    for (const who of [staff, admin]) {
      const gone = { status: 404, body: { error: 'not_found' } };
      expect(await who.c('GET', `/staff/students/${s.id}`)).toEqual(gone);
      expect(await who.c('PATCH', `/staff/students/${s.id}`, { manager_id: who.id })).toEqual(gone);
      expect(await who.c('PATCH', `/staff/students/${s.id}/profile`, { person: { surname: 'Karimova', given: 'Malika' } })).toEqual(gone);
    }
    // Whoever had it open writes nothing about them any more: nobody would ever erase that.
    for (const who of [staff, admin]) {
      for (const [method, path, body] of [['GET', ''], ['POST', '/notes', { note: 'Malika Karimova' }], ['PATCH', '/work', { interview_place: 'Malika' }], ['POST', '/status', { status: 'review', note: 'Malika' }]] as const) {
        expect(await who.c(method, `/applications/${app}${path}`, body), `${method} ${path}`).toEqual({ status: 404, body: { error: 'not_found' } });
      }
    }
    expect(await one('SELECT name, manager_id FROM users WHERE id = ?', s.id)).toEqual({ name: '', manager_id: null });
    expect(await many('SELECT 1 FROM profiles')).toEqual([]);
    expect(await logs()).toEqual([]);
  });

  it('shows only what the same person may also open', async () => {
    const s = await learner();
    const mine = await put(s.id, 'review', { staff_id: staff.id });
    // The same student's other application is a colleague's, a draft is the student's own, and one was withdrawn before anyone took it.
    const theirs = await put(s.id, 'preparing', { staff_id: other.id });
    await put(s.id, 'draft');
    await put(s.id, 'withdrawn');
    expect(ids((await queue(staff.c, '?filter=all')).applications)).toEqual([mine]);
    expect((await queue(staff.c)).counts).toEqual({ ...NONE, mine: 1, university: 1, all: 1 });
    expect((await staff.c('GET', `/applications/${theirs}`)).status).toBe(404);
    // Whoever manages the student sees all of it.
    await sql('UPDATE users SET manager_id = ? WHERE id = ?', staff.id, s.id);
    expect((await queue(staff.c)).counts).toEqual({ work: 1, mine: 1, student: 0, university: 1, done: 1, all: 3 });
  });

  it('finds a student in any spelling, by address and by phone, a university by its other names, and an application by its number', async () => {
    const a = await learner('Malika Karimova', { manager: staff.id, phone: '+998901234567', email: 'cyndi.fox@example.com' });
    const b = await learner("Shuhrat G'aniyev", { manager: staff.id, phone: '+998935550011' });
    const hidden = await learner('Malika Karimova', { manager: other.id, phone: '+998901234567' });
    const yonsei = await uni('Yonsei University', { aliases: ['Sinchon', 'Ёнсе'] });
    const inha = await uni('Inha University', { name_local: '인하대학교', aliases: [] });
    const [x, y] = [await put(a.id, 'submitted', { app_number: 'KR-2027 08412' }, yonsei), await put(b.id, 'fix', {}, inha)];
    await put(hidden.id, 'submitted', { staff_id: other.id }, yonsei);
    const found = async (q: string) => ids((await queue(staff.c, `?filter=all&q=${encodeURIComponent(q)}`)).applications);
    for (const q of ['karimova', 'Каримова Малика', 'cyndi.fox@example.com', '90 123-45-67', '+998 90 123']) expect(await found(q), q).toEqual([x]);
    for (const q of ['yonsey', 'ЙОНСЕЙ', 'yonsei malika', 'sinchon', 'ёнсе']) expect(await found(q), q).toEqual([x]);
    for (const q of ['2027-08412', '08412', 'kr-2027']) expect(await found(q), q).toEqual([x]);
    for (const q of ['ғаниев', 'ganiev', 'G‘aniyev Shuxrat', 'inxa', '인하', '5550011', "G'aniyev 93-555-00-11"]) expect(await found(q), q).toEqual([y]);
    for (const q of ['yonsei shuhrat', 'nobody', '%', '_', '000000']) expect(await found(q), q).toEqual([]);
    // The numbers on the filters are about what was searched for.
    expect((await queue(staff.c, '?q=karimova')).counts).toEqual({ ...NONE, work: 1, all: 1 });
    // Longer than the database allows for a pattern.
    expect((await staff.c('GET', `/staff/queue?q=${'karimova'.repeat(40)}`)).status).toBe(200);
  });
});

describe('the dashboard', () => {
  it('counts what waits, and only what I may see', async () => {
    const s = await learner('Malika Karimova', { manager: staff.id });
    const urgent = await put(s.id, 'submitted', { check_due: addDays(today, -1) });
    const next = await put(s.id, 'preparing', { send_due: addDays(today, 1), staff_id: staff.id });
    for (const status of ['fix', 'sent', 'waitlist', 'accepted', 'enrolled', 'draft'] as Status[]) await put(s.id, status);
    await sql(`INSERT INTO requests (user_id, name) VALUES (?, 'Boshqa universitet')`, s.id);
    await sql(`INSERT INTO requests (user_id, name, status) VALUES (?, 'Eski', 'done')`, s.id);
    await say(s.id, 'Salom');
    await say(s.id, 'Javob bormi?');
    await letter(s.id);
    await sql(`UPDATE letters SET handled_at = datetime('now') WHERE id = ?`, await letter(s.id));
    const d = await board(staff.c);
    expect(ids(d.urgent)).toEqual([urgent, next]);
    expect(d.counts).toEqual({ waiting: 2, late: 1, student: 2, at_university: 2, requests: 1, threads: 1, letters: 1 });
    // How many students there are is only told to an admin, who sets everything up.
    expect(d.students).toBeUndefined();
    expect(await board(admin.c)).toMatchObject({ counts: d.counts, students: 1 });

    await sql('UPDATE applications SET staff_id = ? WHERE user_id = ?', staff.id, s.id);
    const nothing = await board(other.c);
    // Only the requests are for all of us: they say nothing about a student but the name.
    expect(nothing.counts).toEqual({ waiting: 0, late: 0, student: 0, at_university: 0, requests: 1, threads: 0, letters: 0 });
    expect([nothing.urgent, nothing.closing]).toEqual([[], []]);
    expect(nothing.results.every((r) => !r.sent && !r.accepted && !r.rejected)).toBe(true);
  });

  it('its numbers are those of the lists behind them', async () => {
    const [s, t] = [await learner('Aziz', { manager: staff.id }), await learner('Bahor')];
    const [mine, theirs] = [await put(t.id, 'review', { staff_id: staff.id }), await put(t.id, 'review', { staff_id: other.id })];
    for (const application of [mine, theirs, null]) await letter(t.id, application);
    // The university answers those who apply there themselves, and not us.
    const answer = await letter(s.id, await own(s.id, 'review', { staff_id: staff.id, sent_at: `${today} 01:00:00` }));
    expect((await s.c('GET', '/letters')).body.letters.map((x: { id: number }) => x.id)).toEqual([answer]);
    await letter(s.id);
    // One that is still being stored.
    await sql(`INSERT INTO letters (user_id, source) VALUES (?, 'mail')`, s.id);
    for (const x of [s, t]) await sql(`INSERT INTO requests (user_id, name) VALUES (?, 'Boshqa universitet')`, x.id);
    await say(s.id, 'Salom');
    await say(t.id, 'Salom', { read: true });
    await say(t.id, 'Marhamat', { staff: staff.id });
    // The owner tried the app as a student before the set-up made them the admin.
    await say(admin.id, 'Sinov');
    for (const status of ['submitted', 'fix', 'mailed', 'accepted', 'declined'] as Status[]) await put(s.id, status, { staff_id: staff.id });
    await own(s.id, 'preparing', { staff_id: staff.id });
    await put(s.id, 'draft');
    for (const [who, letters] of [[staff, 3], [other, 2], [admin, 4]] as const) {
      const { counts, students: all } = await board(who.c);
      const filters = (await queue(who.c)).counts;
      expect([counts.waiting, counts.student, counts.at_university]).toEqual([filters.work, filters.student, filters.university]);
      expect(filters.work + filters.student + filters.university + filters.done).toBe(filters.all);
      const get = async (path: string) => (await who.c('GET', path)).body;
      expect(counts).toMatchObject({
        letters: (await get('/letters')).letters.length,
        requests: (await get('/staff/requests')).requests.length,
        threads: ((await get('/staff/threads')).threads as Thread[]).filter((x) => x.unread).length,
      });
      if (who === admin) expect(all).toBe((await students(who.c)).total);
      expect(filters.mine).toBe((await queue(who.c, '?filter=mine')).applications.length);
      expect(counts.letters).toBe(letters);
    }
  });

  it('counts what waits at the data desk: drafts, what has to be looked at again, and reports', async () => {
    const { id } = await uni();
    const desk = async () => (await board(staff.c)).data;
    expect(await desk()).toEqual({ drafts: 0, old: 0, reports: 0 });
    // A month before nobody can rely on it any more it is time to compare it with its page again.
    await sql(
      `INSERT INTO accreditations (institution_id, body, state, checked_at) VALUES (?1, 'New', 'draft', NULL), (?1, 'Right', 'confirmed', date('now', '+5 hours', '-5 months')),
         (?1, 'Soon old', 'confirmed', date('now', '+5 hours', '-5 months', '-1 day')), (?1, 'Not said', 'unknown', date('now', '+5 hours', '-5 months', '-1 day')), (?1, 'Old', 'outdated', date('now', '+5 hours'))`,
      id,
    );
    await sql(`INSERT INTO programs (institution_id, code) VALUES (?, 'draft')`, id);
    await sql(`INSERT INTO reports (institution_id, text, state) VALUES (?1, 'Narx eski', 'open'), (?1, 'Narx eski', 'fixed'), (?1, 'Narx eski', 'right')`, id);
    // As after every change at the desk.
    await renew(env.DB, id);
    expect(await desk()).toEqual({ drafts: 2, old: 3, reports: 1 });
    // The rules for a visa belong to nobody's page but the country's.
    await sql(`INSERT INTO country_visa_rules (country, kind, state, checked_at) VALUES ('KR', 'funds', 'draft', NULL), ('KR', 'fee', 'outdated', date('now', '+5 hours')), ('KR', 'other', 'confirmed', date('now', '+5 hours'))`);
    expect(await desk()).toEqual({ drafts: 3, old: 4, reports: 1 });
    await sql('DELETE FROM country_visa_rules');
  });

  it('tells an administrator, who alone can do it, that a university is ready to be published', async () => {
    const { id } = await uni();
    const ready = async (who: Who) => (await board(who.c)).ready;
    expect(await ready(admin)).toBeUndefined();
    await sql(`UPDATE institutions SET state = 'draft' WHERE id = ?`, id);
    await renew(env.DB, id);
    expect(await ready(admin)).toEqual({ country: 'KR', n: 1 });
    expect(await ready(staff)).toBeUndefined();
    await sql(`UPDATE programs SET state = 'draft' WHERE institution_id = ?`, id);
    await renew(env.DB, id);
    expect(await ready(admin)).toBeUndefined();
  });

  it('names the closing days of the next 30 days', async () => {
    const place = await uni('Sejong University');
    const s = await learner('Malika Karimova', { manager: staff.id });
    const soon = await put(s.id, 'draft', { close_on: addDays(today, 30), send_by: addDays(today, 23) }, place);
    const last = await put(s.id, 'preparing', { close_on: today });
    const back = await put(s.id, 'fix', { close_on: addDays(today, 3) });
    await put(s.id, 'draft', { close_on: addDays(today, 31) });
    await put(s.id, 'draft', { close_on: addDays(today, -1) });
    await put(s.id, 'sent', { close_on: addDays(today, 3), sent_at: '2026-12-01 10:00:00' });
    // The university itself asked for a paper: this one has been there already.
    await put(s.id, 'fix', { close_on: addDays(today, 3), sent_at: '2026-12-01 10:00:00' });
    const d = await board(staff.c);
    expect(d.closing.map((x) => [x.id, x.ours])).toEqual([[last, true], [back, false], [soon, false]]);
    expect(d.closing[2]).toEqual({ id: soon, university: 'Sejong University', slug: `u${place.id}`, student: 'Malika Karimova', status: 'draft', ours: false, send_by: addDays(today, 23), close_on: addDays(today, 30), close_sure: false });
    // What nobody has taken is everyone's; a draft is only the student's and the manager's.
    expect(ids((await board(other.c)).closing)).toEqual([last, back]);
  });

  it('gives the results of twelve months, in Tashkent time', async () => {
    const s = await learner('Malika Karimova', { manager: staff.id });
    const month = today.slice(0, 7);
    const first = `${month}-01`;
    // 20:00 UTC on the last day of a month is already the next month in Tashkent.
    const eve = `${addDays(first, -1)} 20:00:00`;
    const [{ month: oldest }] = (await board(staff.c)).results;
    const decide = (status: Status, sent_at: string, decided_at: string | null = null) => put(s.id, status, { staff_id: staff.id, sent_at, decided_at });
    await decide('review', eve);
    await decide('review', `${addDays(`${oldest}-01`, -1)} 20:00:00`);
    await decide('enrolled', `${addDays(first, -1)} 10:00:00`, eve);
    // An admission stays one whatever the student decides about it.
    for (const status of ['accepted', 'declined', 'rejected', 'waitlist'] as Status[]) await decide(status, '2020-01-01 10:00:00', eve);
    const { results } = await board(staff.c);
    expect(results).toHaveLength(12);
    expect(results.at(-1)).toEqual({ month, sent: 1, accepted: 3, rejected: 1 });
    expect(results.at(-2)).toEqual({ month: addDays(first, -1).slice(0, 7), sent: 1, accepted: 0, rejected: 0 });
    expect(results[0]).toEqual({ month: oldest, sent: 1, accepted: 0, rejected: 0 });
    const none = (list: Dashboard['results']) => list.every((r) => !r.sent && !r.accepted && !r.rejected);
    expect(none(results.slice(1, 10))).toBe(true);
    expect(results.map((r) => r.month)).toEqual([...results.map((r) => r.month)].sort());
    expect((await board(admin.c)).results).toEqual(results);
    expect(none((await board(other.c)).results)).toBe(true);
  });
});

describe('students', () => {
  it('are listed with the phone, who manages them and what needs attention soonest', async () => {
    const s = await learner('Malika Karimova', { manager: staff.id, phone: '+998901234567' });
    await (await profileStmt(env, s.id, sampleStudent())).run();
    await put(s.id, 'draft');
    await put(s.id, 'review', { expected_on: today });
    await put(s.id, 'preparing', { send_due: addDays(today, 3) });
    const plain = await learner('Aziz Aliyev', { manager: staff.id });
    const { students: list, total, page_size } = await students(staff.c);
    expect([total, page_size]).toEqual([2, 50]);
    // The newest first.
    expect(ids(list)).toEqual([plain.id, s.id]);
    expect(list[1]).toEqual({
      id: s.id, name: 'Malika Karimova', email: s.email, phone: '+998901234567', percent: 100, manager: { id: staff.id, name: 'Xodim' }, staff: [],
      applications: 3, status: 'preparing', created_at: expect.any(String), seen_at: null,
    });
    expect(list[0]).toMatchObject({ phone: '', percent: 0, applications: 0, status: null });
  });

  it('name who keeps the applications, as long as those are not over', async () => {
    const s = await learner();
    await put(s.id, 'preparing', { staff_id: staff.id });
    await put(s.id, 'fix', { staff_id: staff.id });
    await put(s.id, 'rejected', { staff_id: other.id });
    expect((await students(admin.c)).students).toMatchObject([{ manager: null, staff: [{ id: staff.id, name: 'Xodim' }] }]);
    // A colleague's work is not told to somebody who cannot open it.
    await put(s.id, 'submitted');
    expect((await students(other.c)).students).toMatchObject([{ staff: [] }]);
  });

  it('show our own work before the student\'s step, and that before what the university is thinking about', async () => {
    const s = await learner('Malika Karimova', { manager: staff.id });
    // Each one comes before all those above it, however near their days are.
    const steps: [Status, Record<string, string>][] = [
      ['rejected', { send_by: today }], ['draft', { send_by: today }], ['review', { expected_on: today }],
      ['accepted', { offer_until: addDays(today, 9) }], ['interview', { interview_at: `${addDays(today, 8)} 10:00` }], ['fix', { send_by: addDays(today, 7) }],
      ['preparing', { send_due: addDays(today, 40) }], ['submitted', { check_due: addDays(today, 30) }],
    ];
    for (const [status, set] of steps) {
      await put(s.id, status, set);
      expect((await students(staff.c)).students[0].status).toBe(status);
    }
  });

  it('what is checked and theirs to submit is the student\'s step, by the day the university closes', async () => {
    const s = await learner('Malika Karimova', { manager: staff.id });
    const top = async () => (await students(staff.c)).students[0].status;
    await put(s.id, 'review', { expected_on: today });
    await own(s.id, 'preparing', { close_on: addDays(today, 5) });
    expect(await top()).toBe('preparing');
    await put(s.id, 'fix', { send_by: addDays(today, 6) });
    expect(await top()).toBe('preparing');
    await put(s.id, 'accepted', { offer_until: addDays(today, 4) });
    expect(await top()).toBe('accepted');
    await put(s.id, 'submitted', { check_due: addDays(today, 30) });
    expect(await top()).toBe('submitted');
  });

  it('come fifty a page', async () => {
    const add = env.DB.prepare('INSERT INTO users (email, name, find, manager_id) VALUES (?, ?, ?, ?)');
    await env.DB.batch(Array.from({ length: 52 }, (_, i) => add.bind(`p${i}@example.com`, `Talaba ${i}`, `talaba ${i} p${i}@example.com`, staff.id)));
    const [a, b, c] = [await students(staff.c), await students(staff.c, '?page=2'), await students(staff.c, '?page=9')];
    expect([a.students.length, b.students.length, c.students.length]).toEqual([50, 2, 0]);
    expect([a.total, b.total, c.total]).toEqual([52, 52, 52]);
    expect(new Set([...ids(a.students), ...ids(b.students)]).size).toBe(52);
    for (const page of ['0', '-1', 'x', '1e999', '1.5']) expect((await staff.c('GET', `/staff/students?page=${page}`)).status, page).toBe(200);
  });

  it('are found by name in any spelling, by address and by phone', async () => {
    const a = await learner('Malika Karimova', { manager: staff.id, phone: '+998901234567', email: 'cyndi.fox@example.com' });
    await learner('Aziz Aliyev', { manager: staff.id, phone: '+998935550011' });
    for (const q of ['Каримова', 'karimova malika', 'cyndi.fox', '90 123 45 67', '1234567', 'Malika +998901234567', 'karimova - (90) 123-45-67']) {
      const r = await students(staff.c, `?q=${encodeURIComponent(q)}`);
      expect([ids(r.students), r.total], q).toEqual([[a.id], 1]);
    }
    expect((await students(staff.c, '?q=%25')).total).toBe(0);
  });

  it('of a colleague are in no list and no count', async () => {
    const theirs = await learner('Malika Karimova', { manager: other.id, phone: '+998901234567' });
    await put(theirs.id, 'preparing', { staff_id: other.id });
    // Without a manager and without a sent application a student is only the admin's business.
    const free = await learner('Aziz Aliyev');
    await put(free.id, 'draft');
    expect(await students(staff.c)).toEqual({ students: [], total: 0, page_size: 50 });
    expect((await students(staff.c, '?q=karimova')).total).toBe(0);
    expect((await students(admin.c)).total).toBe(2);
    // Sent, and nobody has taken it yet: now they are everyone's, but only with that application.
    await put(free.id, 'submitted');
    expect((await students(staff.c)).students).toMatchObject([{ id: free.id, applications: 1, status: 'submitted' }]);
    expect((await students(admin.c, '?q=aziz')).students).toMatchObject([{ id: free.id, applications: 2, status: 'submitted' }]);
  });

  it('who had their data removed are not listed any more', async () => {
    const s = await learner('Malika Karimova', { manager: staff.id });
    await sql(`UPDATE users SET erased_at = datetime('now') WHERE id = ?`, s.id);
    expect((await students(admin.c)).total).toBe(0);
    expect((await board(admin.c)).students).toBe(0);
  });
});

describe('one student', () => {
  it('is shown whole, and the look is logged', async () => {
    const s = await learner('Malika Karimova', { manager: staff.id, phone: '+998901234567' });
    await (await profileStmt(env, s.id, sampleStudent({ goals: { level: 'bachelor', countries: [] } }))).run();
    await sql('UPDATE users SET inbox = ? WHERE id = ?', 'malika-karimova-abcde', s.id);
    const [id, draft] = [await put(s.id, 'review'), await put(s.id, 'draft')];
    const photo = await doc(s.id, 'photo', { title: 'Rasm' });
    const now = await doc(s.id, 'passport', { status: 'verified', reviewed_at: '2026-12-01 10:00:00', expires_on: '2034-01-31' });
    await doc(s.id, 'passport', { replaced_by: now });
    await sql(`INSERT INTO application_docs (application_id, key, document_id) VALUES (?, 'passport:main', ?), (?, 'photo:main', ?)`, id, now, draft, photo);

    const { status, body } = await staff.c('GET', `/staff/students/${s.id}`);
    expect(status).toBe(200);
    const d = body as StudentDetail;
    expect(d).toMatchObject({
      id: s.id, name: 'Malika Karimova', email: s.email, phone: '+998901234567', lang: 'uz', email_verified: true, manager: { id: staff.id, name: 'Xodim' },
      applications: 2, status: 'review', missing: ['goals.countries'], problems: {}, inbox: 'malika-karimova-abcde@xat.example.org',
    });
    expect(d.percent).toBeLessThan(100);
    expect(d.profile.person.passport_no).toBe('FA1234567');
    expect(ids(d.apps).sort()).toEqual([id, draft].sort());
    expect(ids(d.documents)).toEqual([now, photo]);
    expect(d.documents.find((x) => x.id === now)).toEqual({
      id: now, type: 'passport', part: 'main', lang: '', about: '', status: 'verified', reason: '', expires_on: '2034-01-31', title: '', name: 'passport.pdf',
      mime: 'application/pdf', size: 14, created_at: expect.any(String), reviewed_at: '2026-12-01 10:00:00', used: 1, by_staff: false,
    });
    expect(d.documents.find((x) => x.id === photo)).toMatchObject({ title: 'Rasm', used: 0 });
    expect(d.documents).toEqual((await staff.c('GET', `/documents?student=${s.id}`)).body.documents);
    // An open page reads itself anew: one look, one line.
    await staff.c('GET', `/staff/students/${s.id}`);
    expect(await logs()).toEqual([{ user_id: staff.id, student_id: s.id, action: 'profile', ref: '' }]);
    // Their application says as much about them; the student leaves no line.
    await admin.c('GET', `/applications/${id}`);
    await s.c('GET', `/applications/${id}`);
    expect((await logs()).map((l) => [l.user_id, l.action])).toEqual([[staff.id, 'profile'], [admin.id, 'profile']]);
  });

  it('of somebody else does not exist: nothing is shown, changed or logged', async () => {
    const s = await learner('Malika Karimova', { manager: staff.id });
    await put(s.id, 'preparing', { staff_id: staff.id });
    const free = await learner('Aziz Aliyev');
    for (const id of [s.id, free.id, staff.id, 999_999, 'x', '0', '1.5']) {
      const gone = { status: 404, body: { error: 'not_found' } };
      expect(await other.c('GET', `/staff/students/${id}`)).toEqual(gone);
      expect(await other.c('PATCH', `/staff/students/${id}`, { manager_id: other.id })).toEqual(gone);
      expect(await other.c('PATCH', `/staff/students/${id}/profile`, { school: { name: 'Boshqa' } })).toEqual(gone);
    }
    expect(await logs()).toEqual([]);
    expect(await one('SELECT manager_id FROM users WHERE id = ?', s.id)).toEqual({ manager_id: staff.id });
    expect(await many('SELECT 1 FROM profiles')).toEqual([]);
  });

  it('shows only the applications the same person may open', async () => {
    const s = await learner();
    const mine = await put(s.id, 'review', { staff_id: staff.id });
    await put(s.id, 'fix', { staff_id: other.id });
    await put(s.id, 'draft');
    const d = (await staff.c('GET', `/staff/students/${s.id}`)).body as StudentDetail;
    expect([ids(d.apps), d.applications, d.status]).toEqual([[mine], 1, 'review']);
    expect(((await admin.c('GET', `/staff/students/${s.id}`)).body as StudentDetail).apps).toHaveLength(3);
  });

  it('is taken by staff while nobody manages them, and given up again', async () => {
    const s = await learner();
    await put(s.id, 'submitted');
    const give = (who: Who, manager_id: unknown) => who.c('PATCH', `/staff/students/${s.id}`, { manager_id });
    const keeper = () => one('SELECT manager_id FROM users WHERE id = ?', s.id);
    // Only for oneself.
    expect(await give(staff, other.id)).toEqual({ status: 409, body: { error: 'has_manager' } });
    expect((await give(staff, staff.id)).status).toBe(200);
    expect(await keeper()).toEqual({ manager_id: staff.id });
    // The application nobody has taken still shows the student to a colleague, who cannot take them away.
    expect(await give(other, other.id)).toEqual({ status: 409, body: { error: 'has_manager' } });
    expect(await give(other, null)).toEqual({ status: 409, body: { error: 'has_manager' } });
    expect(await keeper()).toEqual({ manager_id: staff.id });
    expect((await give(staff, staff.id)).status).toBe(200);
    expect((await give(staff, null)).status).toBe(200);
    expect(await keeper()).toEqual({ manager_id: null });
    expect((await staff.c('PATCH', `/staff/students/${s.id}`, {})).body).toEqual({ error: 'required:manager_id' });
    // Asking for what is already so changes nothing and leaves no line.
    expect((await logs()).map((l) => [l.action, l.student_id, l.ref])).toEqual([['take', s.id, 'Xodim'], ['take', s.id, '']]);
  });

  it('is taken by only one of two who try at the same moment', async () => {
    const s = await learner();
    await put(s.id, 'submitted');
    const both = await Promise.all([staff, other].map((who) => who.c('PATCH', `/staff/students/${s.id}`, { manager_id: who.id })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(both.find((r) => r.status === 409)!.body).toEqual({ error: 'has_manager' });
    const winner = [staff, other][both.findIndex((r) => r.status === 200)].id;
    expect(await one('SELECT manager_id FROM users WHERE id = ?', s.id)).toEqual({ manager_id: winner });
    expect(await logs()).toMatchObject([{ user_id: winner, action: 'take' }]);
  });

  it('is not left with somebody who is switched off at that very moment', async () => {
    const [s, t] = [await learner(), await learner()];
    await put(t.id, 'submitted');
    const off = (who: Who) => () => admin.c('PATCH', `/admin/team/${who.id}`, { active: false });
    const given = await between(off(other), () => admin.c('PATCH', `/staff/students/${s.id}`, { manager_id: other.id }));
    expect(given).toEqual({ status: 409, body: { error: 'changed' } });
    const taken = await between(off(staff), () => staff.c('PATCH', `/staff/students/${t.id}`, { manager_id: staff.id }));
    expect(taken.status).toBe(409);
    expect(await many('SELECT manager_id FROM users WHERE id IN (?, ?)', s.id, t.id)).toEqual([{ manager_id: null }, { manager_id: null }]);
    expect((await logs()).map((l) => l.action)).toEqual(['role', 'role']);
  });

  it('is given by the admin to any active member of staff', async () => {
    const s = await learner('Malika Karimova', { manager: staff.id });
    const gone = await person({ email: 'gone@example.com', role: 'staff', name: 'Ketgan' });
    await sql('UPDATE users SET active = 0 WHERE id = ?', gone.id);
    const give = (manager_id: unknown) => admin.c('PATCH', `/staff/students/${s.id}`, { manager_id });
    for (const bad of [gone.id, s.id, 999_999, 'x', 0, 1.5, true]) expect(await give(bad), String(bad)).toEqual({ status: 400, body: { error: 'invalid:manager_id' } });
    expect(await one('SELECT manager_id FROM users WHERE id = ?', s.id)).toEqual({ manager_id: staff.id });
    for (const to of [other.id, admin.id, null]) {
      expect((await give(to)).status).toBe(200);
      expect(await one('SELECT manager_id FROM users WHERE id = ?', s.id)).toEqual({ manager_id: to });
    }
    expect((await logs()).map((l) => [l.user_id, l.ref])).toEqual([[admin.id, 'Begona'], [admin.id, 'Admin'], [admin.id, '']]);
  });

  it('has their profile corrected by staff: name and search follow, the log names the sections', async () => {
    const s = await learner('malika', { manager: staff.id });
    await (await profileStmt(env, s.id, sampleStudent())).run();
    const res = await staff.c('PATCH', `/staff/students/${s.id}/profile`, { person: { surname: 'Karimova', given: 'Malika', phone: '90 765 43 21' }, school: { grade: 4.8 } });
    expect(res.status).toBe(200);
    const info = res.body as ProfileInfo;
    expect(info).toMatchObject({ percent: 100, missing: [], problems: {}, updated_at: expect.any(String) });
    // Only what was sent changes.
    expect(info.profile.person).toMatchObject({ phone: '+998907654321', passport_no: 'FA1234567' });
    expect(info.profile.school).toMatchObject({ grade: 4.8, name: 'School No. 17' });
    expect(await one('SELECT name, find FROM users WHERE id = ?', s.id)).toEqual({ name: 'Malika Karimova', find: findText('Malika Karimova', s.email, '+998907654321') });
    expect((await students(staff.c, '?q=7654321')).students).toMatchObject([{ id: s.id, name: 'Malika Karimova', phone: '+998907654321' }]);
    expect(await logs()).toEqual([{ user_id: staff.id, student_id: s.id, action: 'profile', ref: 'person,school' }]);
    // What is wrong is told, not refused; the sealed part stays sealed.
    expect((await staff.c('PATCH', `/staff/students/${s.id}/profile`, { person: { passport_no: 'zz12345' } })).body.problems).toEqual({ 'person.passport_no': 'passport' });
    // Long enough not to turn up in the sealed text by accident.
    expect(JSON.stringify(await many('SELECT * FROM profiles'))).not.toMatch(/ZZ12345|KARIMOVA/);
  });

  it('a correction that changes nothing writes nothing, but whoever saw the profile is on record', async () => {
    const s = await learner('Malika Karimova', { manager: staff.id });
    await (await profileStmt(env, s.id, sampleStudent())).run();
    await sql(`UPDATE profiles SET updated_at = '2026-01-01 10:00:00'`);
    const res = await staff.c('PATCH', `/staff/students/${s.id}/profile`, { person: { given: 'malika' } });
    expect(res.body).toMatchObject({ updated_at: '2026-01-01 10:00:00', profile: { person: { passport_no: 'FA1234567' } } });
    expect(await logs()).toMatchObject([{ action: 'profile', ref: '' }]);
    expect((await staff.c('PATCH', `/staff/students/${s.id}/profile`, [])).body).toEqual({ error: 'bad_json' });
  });

  it('a correction does not undo what the student is typing meanwhile', async () => {
    const s = await learner('Malika Karimova', { manager: staff.id });
    await (await profileStmt(env, s.id, sampleStudent())).run();
    for (let round = 0; round < 3; round++) {
      const address = `Samarqand, ${round}-uy`;
      const both = await Promise.all([s.c('PATCH', '/profile', { person: { address } }), staff.c('PATCH', `/staff/students/${s.id}/profile`, { school: { name: `${round}-maktab` } })]);
      expect(both.map((r) => r.status)).toEqual([200, 200]);
      expect((await s.c('GET', '/profile')).body.profile).toMatchObject({ person: { address }, school: { name: `${round}-maktab` } });
    }
  });
});

it('people to choose a keeper from are active staff', async () => {
  await learner();
  const gone = await person({ email: 'gone@example.com', role: 'staff', name: 'Ketgan' });
  await sql('UPDATE users SET active = 0 WHERE id = ?', gone.id);
  expect((await staff.c('GET', '/staff/people')).body as { people: Person[] }).toEqual({
    people: [{ id: admin.id, name: 'Admin' }, { id: other.id, name: 'Begona' }, { id: staff.id, name: 'Xodim' }],
  });
});

it('conversations: unread first, then the newest, and only of students I may see', async () => {
  const [a, b, c] = [await learner('Aziz', { manager: staff.id }), await learner('Bahor', { manager: staff.id }), await learner('Charos', { manager: staff.id })];
  await learner('Jim', { manager: staff.id });
  const theirs = await learner('Dilshod', { manager: other.id });
  await say(a.id, 'Birinchi savol');
  await say(a.id, 'Ikkinchi savol');
  await say(b.id, "O'qilgan savol", { read: true });
  await say(theirs.id, 'Maxfiy savol');
  await say(c.id, 'Rahmat', { read: true });
  await say(c.id, 'Marhamat', { staff: staff.id });
  const { threads } = (await staff.c('GET', '/staff/threads')).body as { threads: Thread[] };
  expect(threads.map((t) => [t.student.id, t.last.body, t.last.staff, t.unread])).toEqual([
    [a.id, 'Ikkinchi savol', false, 2],
    [c.id, 'Marhamat', true, 0],
    [b.id, "O'qilgan savol", false, 0],
  ]);
  expect(threads[0]).toEqual({ student: { id: a.id, name: 'Aziz' }, last: { body: 'Ikkinchi savol', at: expect.any(String), staff: false }, unread: 2 });
  expect(((await other.c('GET', '/staff/threads')).body as { threads: Thread[] }).threads.map((t) => t.student.id)).toEqual([theirs.id]);
  expect((await admin.c('GET', '/staff/threads')).body.threads).toHaveLength(4);
  // The list needs only the beginning of a long one.
  await say(b.id, 'x'.repeat(3000));
  expect((await staff.c('GET', '/staff/threads')).body.threads[0]).toMatchObject({ student: { id: b.id }, last: { body: 'x'.repeat(200) } });
});

it('a crowd of strangers does not push whoever we look after out of the list of conversations', async () => {
  const [managed, stranger] = [await learner('Aziz', { manager: staff.id }), await learner('Begona')];
  const kept = await learner('Bahor');
  await put(kept.id, 'sent', { staff_id: staff.id });
  for (const s of [managed, kept, stranger]) await say(s.id, 'Pasportimni topolmayapman');
  // Made-up accounts cost nothing.
  await sql(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 200) INSERT INTO users (email, name) SELECT 'crowd' || i || '@example.com', 'x' FROM n`);
  await sql(`INSERT INTO messages (student_id, author_id, staff, body) SELECT id, id, 0, 'x' FROM users WHERE email LIKE 'crowd%'`);
  const list = async (query = '') => (await admin.c('GET', `/staff/threads${query}`)).body as { threads: Thread[]; more: boolean };
  const [first, second] = [await list(), await list('?page=2')];
  expect([first.threads.length, first.more]).toEqual([200, true]);
  expect(first.threads.slice(0, 2).map((t) => t.student.id)).toEqual([kept.id, managed.id]);
  // The others are on the next page.
  expect([second.threads.length, second.more, second.threads.at(-1)!.student.id]).toEqual([3, false, stranger.id]);
  expect((await staff.c('GET', '/staff/threads')).body).toMatchObject({ threads: [{ student: { id: kept.id } }, { student: { id: managed.id } }], more: false });
});
