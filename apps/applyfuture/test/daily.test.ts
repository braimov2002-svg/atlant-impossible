import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eraseStudent } from '../src/server/accounts';
import { refreshDrafts } from '../src/server/apps';
import { toBase64Url } from '../src/server/crypto';
import { dailyJobs, hourly, ratesFrom } from '../src/server/daily';
import type { Bindings } from '../src/server/db';
import { getSettings, putSetting } from '../src/server/settings';
import type { Program } from '../src/shared/catalog';
import { addDays } from '../src/shared/dates';
import { noticeText } from '../src/shared/notify';
import type { Rates } from '../src/shared/rounds';
import { addUniversity, addUser, env, many, one, startDb, stopDb } from './helpers';
import { intake, program } from './sample';

// Tested with the applications; here it only matters that it is asked, and what happens when it fails.
vi.mock('../src/server/apps', async (original) => ({ ...(await original<typeof import('../src/server/apps')>()), refreshDrafts: vi.fn(async () => []) }));

let uni: number, admin: number, keeper: number, other: number, student: number;
const sql = (q: string, ...p: (string | number | null)[]) => env.DB.prepare(q).bind(...p).run();

beforeAll(async () => {
  await startDb();
  // One programme for each addApp below; this job asks for nothing but their codes.
  uni = await addUniversity({ submit: 'cabinet', programs: [program(), ...Array.from({ length: 300 }, (_, i) => ({ code: `p${i + 1}` }) as Program)] });
  admin = await addUser({ email: 'admin@example.com', role: 'admin' });
  keeper = await addUser({ email: 'keeper@example.com', role: 'staff' });
  other = await addUser({ email: 'other@example.com', role: 'staff' });
  student = await addUser({ email: 's1@example.com' });
}, 60_000);
afterAll(() => stopDb());
beforeEach(async () => {
  for (const t of ['applications', 'letters', 'files', 'notifications', 'settings', 'push_subs']) await sql(`DELETE FROM ${t}`);
  await putSetting(env.DB, 'rates_auto', false);
  vi.mocked(refreshDrafts).mockClear().mockResolvedValue([]);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const DAY = '2027-01-20';
/** 08:07 in Tashkent, unless another UTC time is given. */
const at = (day: string, time = '03:07') => new Date(`${day}T${time}:00Z`);
const run = (day = DAY, time?: string) => dailyJobs(env, day, at(day, time));

async function insert(table: string, row: Record<string, string | number | null>) {
  const res = await sql(`INSERT INTO ${table} (${Object.keys(row).join()}) VALUES (${Object.keys(row).map(() => '?').join()})`, ...Object.values(row));
  return res.meta.last_row_id;
}
let n = 0;
/** To a partner, unless it is told otherwise: we hand it in. */
const insertApp = (row: Record<string, string | number | null>) =>
  insert('applications', { user_id: student, university_id: uni, uni: '{"name":"Sejong University","submit":"cabinet"}', program: '{}', close_sure: 1, ...row });
/** On the university's own site, by the student. */
const OWN = { uni: '{"name":"Sejong University","submit":"portal"}', program: '{"method":"portal"}' };
/** Each for another programme of the university. */
const addApp = (row: Record<string, string | number | null>) => insertApp({ program_code: `p${++n}`, ...row });
async function addDoc(row: Record<string, string | number | null>) {
  const file_id = await insert('files', { user_id: row.user_id ?? student, name: 'a.pdf', mime: 'application/pdf', size: 1, parts: 1 });
  return insert('documents', { user_id: student, type: 'passport', file_id, ...row });
}
const given = async (kind: string) =>
  (await many('SELECT user_id, params, link, mail FROM notifications WHERE kind = ? ORDER BY id', kind)).map((x) => ({ ...x, params: JSON.parse(x.params) }));
const days = async (kind: string) => (await given(kind)).map((x) => x.params.days);
/** Notices the errors that would only fill the log, and lets the test look at them. */
const quiet = () => vi.spyOn(console, 'error').mockImplementation(() => {});

const refuse = (): unknown => { throw new Error('too many queries'); };
/** The database with every call to it counted, and refused after `max`; a batch is one, as Cloudflare counts. */
function counted(db: D1Database, max = Infinity, after = refuse) {
  const calls = { n: 0 };
  const ask = async (work: () => unknown) => (++calls.n > max ? after() : work());
  const inside = new Map<D1PreparedStatement, D1PreparedStatement>();
  const wrap = (s: D1PreparedStatement): D1PreparedStatement => {
    const w = new Proxy(s, { get: (x, k) => (...a: unknown[]) => (k === 'bind' ? wrap(x.bind(...a)) : ask(() => (x[k as 'all'] as Function).apply(x, a))) });
    inside.set(w, s);
    return w;
  };
  const DB = new Proxy(db, {
    get: (x, k) => (k === 'prepare' ? (q: string) => wrap(x.prepare(q)) : (list: D1PreparedStatement[]) => ask(() => x.batch(list.map((s) => inside.get(s)!)))),
  });
  return { DB, calls };
}

/** What the server has when pushes and mails are switched on. */
const MAILS = { RESEND_API_KEY: 'test', MAIL_FROM: 'ApplyFuture <xabar@example.org>' };
async function pushKeys() {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  return { VAPID_PUBLIC: toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))), VAPID_PRIVATE: (await crypto.subtle.exportKey('jwk', pair.privateKey)).d! };
}
const waitingMails = async (count: number) => {
  for (let i = 0; i < count; i++) await insert('notifications', { user_id: student, kind: 'note', params: '{"uni":"Inha University","note":"x"}', link: '/apps/1', mail: 1, mail_next: '2026-01-01 00:00:00' });
};
const sentMails = async () => (await one('SELECT count(*) AS n FROM notifications WHERE mail = 2')).n;

describe('reminders', () => {
  it('reminders at 14, 7, 3 and 1 days, once each', async () => {
    const id = await addApp({ send_by: '2027-02-10' });
    for (let left = 16; left >= -1; left--) {
      await run(addDays('2027-02-10', -left));
      await run(addDays('2027-02-10', -left), '09:07');
    }
    expect(await given('deadline')).toEqual([14, 7, 3, 1].map((left) => ({ user_id: student, params: { uni: 'Sejong University', days: left, date: '2027-02-10' }, link: `/apps/${id}`, mail: 1 })));
    expect(noticeText('deadline', (await given('deadline'))[1].params, 'en')).toEqual({ title: 'Sejong University: 7 days left to send', body: 'Send us the application by 10 February 2027 so that we can hand it over in time.' });
  });

  it('a missed day does not lose the reminder, and only the nearest one is given', async () => {
    await addApp({ send_by: addDays(DAY, -1) }); // over
    await addApp({ send_by: addDays(DAY, 5) });
    await run();
    expect(await days('deadline')).toEqual([5]);
    await run(addDays(DAY, 1));
    expect(await days('deadline')).toEqual([5]);
    await run(addDays(DAY, 3));
    expect(await days('deadline')).toEqual([5, 2]);
    await run(addDays(DAY, 5));
    expect(await days('deadline')).toEqual([5, 2, 0]);
  });

  it('after our own last day the one of the university counts, and nothing is promised any more', async () => {
    await addApp({ send_by: DAY, close_on: addDays(DAY, 7), status: 'fix' });
    for (let i = 0; i <= 8; i++) await run(addDays(DAY, i));
    expect((await given('deadline')).map((x) => [x.params.days, x.params.date, x.params.late])).toEqual([
      [0, DAY, undefined], [6, addDays(DAY, 7), 1], [3, addDays(DAY, 7), 1], [1, addDays(DAY, 7), 1],
    ]);
    expect(noticeText('deadline', (await given('deadline'))[1].params, 'en')).toEqual({
      title: 'Sejong University: send it today',
      body: 'It was due to us already, but the university takes applications until 27 January 2027. We will try to make it, but we may not.',
    });
  });

  it('a day the university has not announced yet is no promise', async () => {
    const id = await addApp({ send_by: addDays(DAY, 3), close_on: addDays(DAY, 10), close_sure: 0 });
    await run();
    const [{ params }] = await given('deadline');
    expect(params).toEqual({ uni: 'Sejong University', days: 3, date: addDays(DAY, 3), about: 1 });
    expect(noticeText('deadline', params, 'en')).toEqual({
      title: 'Sejong University: about 3 days left to send',
      body: 'Send us the application by about 23 January 2027 so that we can hand it over in time. The university has not announced the exact day yet.',
    });
    expect(noticeText('deadline', params, 'uz')).toEqual({
      title: 'Sejong University: yuborishga taxminan 3 kun qoldi',
      body: 'Arizani bizga taxminan 2027-yil 23-yanvar kunigacha yuboring, shunda universitetga vaqtida topshiramiz. Aniq muddatni universitet hali e’lon qilmagan.',
    });
    await sql('UPDATE applications SET close_on = ? WHERE id = ?', addDays(DAY, -1), id);
    await run();
    expect(noticeText('closed', (await given('closed'))[0].params, 'en').title).toBe('Sejong University: the expected closing day has passed');
  });

  it('another last day is told of again', async () => {
    const id = await addApp({ send_by: addDays(DAY, 7) });
    await run();
    await sql('UPDATE applications SET send_by = ? WHERE id = ?', addDays(DAY, 8), id);
    await run(addDays(DAY, 1));
    expect((await given('deadline')).map((x) => [x.params.days, x.params.date])).toEqual([[7, addDays(DAY, 7)], [7, addDays(DAY, 8)]]);
  });

  it('count the days to the dates the catalog gives today', async () => {
    const id = await addApp({ send_by: null });
    vi.mocked(refreshDrafts).mockImplementation(async () => (await sql('UPDATE applications SET send_by = ? WHERE id = ?', addDays(DAY, 3), id), []));
    await run();
    expect(await days('deadline')).toEqual([3]);
  });

  it('only what still has to be sent to us: drafts, and what came back before it was at the university', async () => {
    const send_by = addDays(DAY, 3);
    const mine = [await addApp({ send_by }), await addApp({ send_by, status: 'fix' })];
    await addApp({ send_by, status: 'fix', sent_at: '2027-01-02 08:00:00' });
    await addApp({ send_by: null });
    for (const status of ['submitted', 'preparing', 'sent', 'accepted', 'withdrawn']) await addApp({ send_by, status });
    const gone = await addUser({ email: 'gone@example.com' });
    await sql('UPDATE users SET active = 0 WHERE id = ?', gone);
    await addApp({ send_by, user_id: gone });
    await run();
    expect((await given('deadline')).map((x) => x.link)).toEqual(mine.map((id) => `/apps/${id}`));
  });

  it('nobody is told to send what cannot be sent: a draft for a start before they have finished school or university', async () => {
    const send_by = addDays(DAY, 3);
    const who = async (email: string, study: object | null) => {
      const user_id = await addUser({ email });
      if (study) await insert('profiles', { user_id, study: JSON.stringify(study) });
      return user_id;
    };
    const school = (finished: boolean | null, end_year: number | null) => ({ school: { finished, end_year }, uni: {} });
    const uni = (degree: string, finished: boolean | null, end_year: number | null) => ({ school: { finished: true, end_year: 2022 }, uni: { degree, finished, end_year } });
    const line = async (user_id: number, level: string, over: object = {}) => insertApp({ user_id, program_code: `p${++n}`, program: JSON.stringify({ level }), term: '2027-03', send_by, ...over });
    const [pupil, leaver, silent, last, second] = [
      await who('a1@example.com', school(false, 2027)), await who('a2@example.com', school(true, 2026)), await who('a3@example.com', null),
      await who('a4@example.com', uni('bachelor', false, 2027)), await who('a5@example.com', uni('master', false, 2027)),
    ];
    await line(pupil, 'bachelor');
    await line(last, 'master');
    const told = [
      await line(pupil, 'bachelor', { term: '2027-09' }), await line(leaver, 'bachelor'), await line(silent, 'bachelor'), await line(last, 'bachelor'), await line(second, 'master'),
      // It has been sent once: our staff asked for it to be put right.
      await line(pupil, 'language', { status: 'fix' }),
    ];
    await run();
    expect((await given('deadline')).map((x) => x.link)).toEqual(told.map((id) => `/apps/${id}`));
  });

  it('an offer has to be answered: 7, 3 and 1 days before its last day', async () => {
    const offer_until = '2027-02-10';
    const id = await addApp({ status: 'accepted', offer_until });
    for (const status of ['enrolled', 'declined', 'waitlist']) await addApp({ status, offer_until });
    for (let left = 9; left >= -1; left--) await run(addDays(offer_until, -left));
    const told = (await given('offer')).sort((a, b) => a.user_id - b.user_id);
    expect(told.filter((x) => x.user_id === student)).toEqual([7, 3, 1].map((left) => ({ user_id: student, params: { uni: 'Sejong University', days: left, date: offer_until }, link: `/apps/${id}`, mail: 1 })));
    // Whoever keeps the application can call them; without a keeper or a manager it is the admin.
    expect(told.filter((x) => x.user_id !== student)).toEqual([7, 3, 1].map((left) => ({ user_id: admin, params: { uni: 'Sejong University', days: left, date: offer_until, student: 's1' }, link: `/staff/queue/${id}`, mail: 1 })));
  });

  it('an offer without a last day: 3, 7 and 14 days after it came, to the student and to whoever keeps it', async () => {
    const offered = async (more = {}) => {
      const id = await addApp({ status: 'accepted', staff_id: keeper, ...more });
      await insert('events', { application_id: id, user_id: keeper, kind: 'status', status: 'accepted', created_at: `${DAY} 08:00:00` });
      return id;
    };
    const id = await offered();
    await offered({ offer_until: addDays(DAY, 100) });
    await offered({ status: 'enrolled' });
    for (const d of [0, 1, 2, 3, 4, 6, 7, 8, 13, 14, 15, 30, 60, 61]) await run(addDays(DAY, d));
    const told = await given('unanswered');
    expect(told.filter((x) => x.user_id === student)).toEqual([3, 7, 14].map((days) => ({ user_id: student, params: { uni: 'Sejong University', days }, link: `/apps/${id}`, mail: 1 })));
    expect(told.filter((x) => x.user_id !== student)).toEqual([3, 7, 14].map((days) => ({ user_id: keeper, params: { uni: 'Sejong University', days, student: 's1' }, link: `/staff/queue/${id}`, mail: 1 })));
  });

  it('no answer on the day the university named, or in two months: whoever keeps it is told to ask, once for each day', async () => {
    const waits = { status: 'review', sent_at: '2027-01-02 08:00:00', expected_on: DAY, staff_id: keeper };
    const named = await addApp(waits);
    const silent = await addApp({ ...waits, status: 'sent', sent_at: `${addDays(DAY, -60)} 08:00:00`, expected_on: null });
    // First comes the interview; the answer is there; or something else is to be done.
    await addApp({ ...waits, status: 'interview', interview_at: `${addDays(DAY, 40)} 05:00:00` });
    for (const status of ['fix', 'accepted', 'rejected', 'withdrawn']) await addApp({ ...waits, status });
    for (let d = 0; d <= 5; d++) await run(addDays(DAY, d));
    expect(await given('no_answer')).toEqual([named, silent].map((id) => ({ user_id: keeper, params: { uni: 'Sejong University', date: DAY, student: 's1' }, link: `/staff/queue/${id}`, mail: 1 })));
    // The university has asked for ten days more.
    await sql('UPDATE applications SET expected_on = ? WHERE id = ?', addDays(DAY, 10), named);
    for (let d = 6; d <= 12; d++) await run(addDays(DAY, d));
    expect((await given('no_answer')).map((x) => x.params.date)).toEqual([DAY, DAY, addDays(DAY, 10)]);
  });

  it('a start whose last day nobody has announced: 120, 90, 60 and 45 days before the studies, while one can still apply', async () => {
    const term = '2027-09';
    const start = (over = {}) => [intake({ term, close: null, result: null, start: null, ...over })];
    const university_id = await addUniversity({
      slug: 'no-day', programs: [program({ code: 'open', intakes: start() }), program({ code: 'answers', intakes: start({ result: '2027-06-15' }) }), program({ code: 'other', intakes: start({ term: '2028-03' }) })],
    });
    const pupil = await addUser({ email: 'still-at-school@example.com' });
    await insert('profiles', { user_id: pupil, study: JSON.stringify({ school: { finished: false, end_year: 2028 }, uni: {} }) });
    const line = (program_code: string, more = {}) => insertApp({ university_id, program_code, term, ...more });
    const [id, answers] = [await line('open'), await line('answers')];
    // Too early for this student; sent already; with a last day; a start, or a programme, that is off the list.
    await line('open', { user_id: pupil });
    await line('open', { user_id: admin, status: 'sent' });
    await line('open', { user_id: other, close_on: '2027-08-20', send_by: '2027-08-01' });
    await line('other');
    await line('gone');
    for (const left of [121, 120, 119, 91, 90, 61, 60, 59, 46, 45, 29, 28, 27, 1, 0]) await run(addDays('2027-09-01', -left));
    const word = (app: number) => ({ user_id: student, params: { uni: 'Sejong University', term }, link: `/apps/${app}`, mail: 1 });
    const told = await given('no_day');
    expect(told.filter((x) => x.link === `/apps/${id}`)).toEqual([120, 90, 60, 45].map(() => word(id)));
    // Once the answers are out nobody can apply any more.
    expect(told.filter((x) => x.link !== `/apps/${id}`)).toEqual([120, 90].map(() => word(answers)));
  });

  it('what was asked for and has not come: after 3, 7 and 14 days, from the seventh day on also to whoever keeps it', async () => {
    /** Came back `days` days ago, by the clock of Tashkent. */
    const back = async (days: number, more = {}) => {
      const id = await addApp({ status: 'fix', staff_id: keeper, ...more });
      for (const [status, before] of [['submitted', 20], ['fix', 0]] as const) await insert('events', { application_id: id, user_id: keeper, kind: 'status', status, created_at: `${addDays(DAY, -days - before - 1)} 20:00:00` });
      await insert('events', { application_id: id, user_id: keeper, kind: 'note', created_at: `${DAY} 01:00:00` });
      return id;
    };
    const id = await back(0);
    for (let d = 0; d <= 31; d++) await run(addDays(DAY, d));
    const told = await given('waiting');
    expect(told.filter((x) => x.user_id === student)).toEqual([3, 7, 14].map((days) => ({ user_id: student, params: { uni: 'Sejong University', days }, link: `/apps/${id}`, mail: 1 })));
    expect(told.filter((x) => x.user_id !== student)).toEqual([7, 14].map((days) => ({ user_id: keeper, params: { uni: 'Sejong University', days, student: 's1' }, link: `/staff/queue/${id}`, mail: 1 })));

    // Close to the last day the reminder about that day says it; what the university waits for has none.
    await sql('DELETE FROM applications');
    await sql('DELETE FROM notifications');
    await back(4, { send_by: addDays(DAY, 10), close_on: addDays(DAY, 17) });
    const sent = await back(4, { send_by: addDays(DAY, 10), close_on: addDays(DAY, 17), sent_at: '2027-01-02 08:00:00' });
    await run();
    expect((await given('waiting')).map((x) => x.link)).toEqual([`/apps/${sent}`]);
  });

  it('what lies with us while the door is closing: whoever keeps it hears of it 3 days and a day before, and on the last one', async () => {
    const close_on = '2027-02-10';
    const ours = [await addApp({ status: 'preparing', close_on, staff_id: keeper }), await addApp({ status: 'submitted', close_on, close_sure: 0, staff_id: keeper })];
    // It is the student's turn, or the university has it.
    for (const status of ['draft', 'fix', 'sent', 'withdrawn']) await addApp({ status, close_on, staff_id: keeper });
    await addApp({ status: 'preparing', close_on, sent_at: '2027-01-02 08:00:00', staff_id: keeper });
    for (let left = 5; left >= 0; left--) await run(addDays(close_on, -left));
    const told = await given('closing');
    const word = (id: number, more = {}) => ({ user_id: keeper, params: { uni: 'Sejong University', date: close_on, student: 's1', ...more }, link: `/staff/queue/${id}`, mail: 1 });
    expect(told).toEqual([3, 1, 0].flatMap(() => [word(ours[0]), word(ours[1], { about: 1 })]));
    expect(told.slice(0, 2).map((x) => noticeText('closing', x.params, 'en'))).toEqual([
      { title: 'Sejong University: closes on 10 February 2027', body: 's1: the application has to be submitted by 10 February 2027.' },
      { title: 'Sejong University: closes about 10 February 2027', body: 's1: the application has to be submitted by about 10 February 2027.' },
    ]);
  });

  it('a door that has closed: the student is told once, whoever keeps it only of what had been in our hands', async () => {
    const close_on = addDays(DAY, -1);
    const draft = await addApp({ close_on });
    const fix = await addApp({ close_on, status: 'fix', staff_id: keeper });
    const ours = [await addApp({ close_on, status: 'submitted', staff_id: keeper }), await addApp({ close_on, status: 'preparing', staff_id: keeper })];
    // The university has these, or the day is long gone or still to come.
    await addApp({ close_on, status: 'fix', sent_at: '2027-01-02 08:00:00' });
    await addApp({ close_on, status: 'preparing', sent_at: '2027-01-02 08:00:00', staff_id: keeper });
    await addApp({ close_on: addDays(DAY, -15) });
    await addApp({ close_on: DAY });
    await run();
    await run(DAY, '09:07');
    expect((await given('closed')).sort((a, b) => a.user_id - b.user_id || a.link.localeCompare(b.link))).toEqual([
      { user_id: keeper, params: { uni: 'Sejong University', date: close_on, status: 'fix', student: 's1' }, link: `/staff/queue/${fix}`, mail: 1 },
      { user_id: keeper, params: { uni: 'Sejong University', date: close_on, status: 'submitted', student: 's1' }, link: `/staff/queue/${ours[0]}`, mail: 1 },
      { user_id: keeper, params: { uni: 'Sejong University', date: close_on, status: 'preparing', student: 's1' }, link: `/staff/queue/${ours[1]}`, mail: 1 },
      { user_id: student, params: { uni: 'Sejong University', date: close_on, status: 'draft' }, link: `/apps/${draft}`, mail: 1 },
      { user_id: student, params: { uni: 'Sejong University', date: close_on, status: 'fix' }, link: `/apps/${fix}`, mail: 1 },
    ]);
  });

  it('what the student submits themselves, once it is checked: 14, 7, 3 and 1 days before the last day, and on that day', async () => {
    const close_on = '2027-02-10';
    const id = await addApp({ ...OWN, status: 'preparing', close_on, staff_id: keeper });
    // From before it was written down who submits it, and in what way.
    const old = await addApp({ uni: '{"name":"Sejong University"}', status: 'preparing', close_on });
    // Not checked yet: in the last days nobody has to wait for that.
    const early = await addApp({ ...OWN, status: 'submitted', close_on });
    // We submit it; it is not ours to hand back; the university has it.
    for (const status of ['submitted', 'preparing']) await addApp({ status, close_on });
    for (const status of ['fix', 'sent', 'withdrawn']) await addApp({ ...OWN, status, close_on });
    await addApp({ ...OWN, status: 'preparing', close_on, sent_at: '2027-01-02 08:00:00' });
    for (let left = 16; left >= -1; left--) {
      await run(addDays(close_on, -left));
      await run(addDays(close_on, -left), '09:07');
    }
    const told = await given('submit');
    const word = (app: number, more: object, steps = [14, 7, 3, 1, 0]) => steps.map((days) => ({ user_id: student, params: { uni: 'Sejong University', days, date: close_on, ...more }, link: `/apps/${app}`, mail: 1 }));
    const of = (app: number) => told.filter((x) => x.link === `/apps/${app}`);
    expect(of(id)).toEqual(word(id, { own: 2 }));
    expect(of(old)).toEqual(word(old, { own: 1 }));
    expect(of(early)).toEqual(word(early, { own: 2, status: 'submitted' }, [3, 1, 0]));
    expect(told).toHaveLength(13);
    expect(noticeText('submit', of(id)[0].params, 'en')).toEqual({
      title: 'Sejong University: 14 days left to submit',
      body: 'Your documents are checked. Now submit the application yourself on the university’s own site by 10 February 2027, then mark it in the app.',
    });
    expect(noticeText('submit', of(early)[2].params, 'en')).toEqual({
      title: 'Sejong University: today is the last day to submit',
      body: 'We are still checking your documents, but there is little time left. Do not wait for us: submit the application yourself on the university’s own site by 10 February 2027, then mark it in the app.',
    });
  });

  it('and again when that day is published only later, or moves', async () => {
    const id = await addApp({ ...OWN, status: 'preparing', close_on: null });
    const move = (close_on: string, close_sure = 1) => sql('UPDATE applications SET close_on = ?, close_sure = ? WHERE id = ?', close_on, close_sure, id);
    await run();
    expect(await given('submit')).toEqual([]);
    await move(addDays(DAY, 6), 0);
    await run(addDays(DAY, 1));
    await run(addDays(DAY, 2));
    expect((await given('submit')).map((x) => [x.params.days, x.params.about])).toEqual([[5, 1]]);
    await move(addDays(DAY, 16));
    await run(addDays(DAY, 2));
    await run(addDays(DAY, 3));
    expect((await given('submit')).map((x) => [x.params.days, x.params.about])).toEqual([[5, 1], [14, undefined]]);
  });

  it('what the student has in their own hands is no work of ours: they hear of it, and nobody else', async () => {
    const mine = (row: object) => addApp({ ...OWN, staff_id: keeper, ...row });
    const since = async (row: { status: string }, days: number) => {
      const id = await mine(row);
      await insert('events', { application_id: id, kind: 'status', status: row.status, created_at: `${addDays(DAY, -days)} 08:00:00` });
      return id;
    };
    const sent_at = '2027-01-02 08:00:00';
    const of = {
      closed: await mine({ status: 'preparing', close_on: addDays(DAY, -1), send_due: null }),
      offer: await mine({ status: 'accepted', sent_at, offer_until: addDays(DAY, 3) }),
      unanswered: await since({ status: 'accepted', sent_at } as never, 7),
      waiting: await since({ status: 'fix', sent_at } as never, 7),
      no_answer: await mine({ status: 'review', sent_at, expected_on: addDays(DAY, -1) }),
      submit: await mine({ status: 'preparing', close_on: addDays(DAY, 3) }),
    };
    await run();
    expect(await many('SELECT kind, link FROM notifications WHERE user_id = ? ORDER BY link', student)).toEqual(Object.entries(of).map(([kind, id]) => ({ kind, link: `/apps/${id}` })).sort((a, b) => a.link.localeCompare(b.link)));
    expect(await many('SELECT kind FROM notifications WHERE user_id != ?', student)).toEqual([]);
    for (const kind of Object.keys(of)) expect((await given(kind))[0].params.own, kind).toBeGreaterThan(0);
    expect(noticeText('no_answer', (await given('no_answer'))[0].params, 'en').body).toContain('Look into your account on the university’s own site');

    // Until we have checked it, that is work of ours like any other.
    await sql('DELETE FROM applications');
    await sql('DELETE FROM notifications');
    await mine({ status: 'submitted', close_on: addDays(DAY, 1), check_due: addDays(DAY, -1) });
    await mine({ status: 'submitted', close_on: addDays(DAY, -1), check_due: addDays(DAY, -1) });
    await since({ status: 'fix' }, 7);
    await run();
    expect((await many('SELECT kind FROM notifications WHERE user_id = ? ORDER BY kind', keeper)).map((x) => x.kind)).toEqual(['closed', 'closing', 'overdue', 'waiting']);
    expect(noticeText('closing', (await given('closing'))[0].params, 'en').body).toBe('s1: check it soon, the student has to submit it by 21 January 2027.');
    // For our own fix it is us they keep waiting.
    expect((await given('waiting')).map((x) => x.params.own)).toEqual([undefined, undefined]);
  });

  it('a draft goes by who submits it today, whatever it was when it was begun', async () => {
    const there = await addUniversity({ slug: 'own-hand', submit: 'portal' });
    const [ours, own] = [await addApp({ ...OWN, send_by: DAY }), await insertApp({ university_id: there, program_code: 'bachelor-en', send_by: DAY, program: '{"method":"portal"}' })];
    await run();
    expect((await given('deadline')).map((x) => [x.link, x.params.own])).toEqual([[`/apps/${ours}`, undefined], [`/apps/${own}`, 2]]);
  });

  it('a programme taken off the list is told to those who have a draft for it, once', async () => {
    const hidden = await addUniversity({ slug: 'hidden' });
    await sql(`UPDATE institutions SET state = 'hidden', active = 0 WHERE id = ?`, hidden);
    const [off, away] = [await insertApp({ program_code: 'phd-ko' }), await insertApp({ program_code: 'bachelor-en', university_id: hidden })];
    await insertApp({ program_code: 'bachelor-en' });
    await insertApp({ program_code: 'phd-ko', status: 'submitted', term: '2027-09' });
    await run();
    await run(addDays(DAY, 1));
    // Of a university that is only not shown for a while it says so.
    expect(await given('gone')).toEqual([[off, {}], [away, { hidden: 1 }]].map(([id, more]) => ({ user_id: student, params: { uni: 'Sejong University', ...(more as object) }, link: `/apps/${id}`, mail: 1 })));
    const [, waits] = await given('gone');
    expect(noticeText('gone', waits.params, 'en').title).toBe('Sejong University: the university is not shown at the moment');
  });

  it('an interview today or tomorrow, by the clock of Tashkent', async () => {
    const when = (interview_at: string, more = {}) => addApp({ status: 'interview', interview_at, interview_place: 'Zoom 123', ...more });
    await when('2027-01-20 02:30:00'); // this morning, over
    const today = await when('2027-01-20 05:00:00');
    const late = await when('2027-01-21 18:59:00'); // tomorrow, 23:59
    await when('2027-01-21 19:00:00'); // the day after, 00:00
    // The university has decided without it, or looks at the papers again.
    for (const status of ['accepted', 'review', 'withdrawn']) await when('2027-01-21 05:00:00', { status });
    await run();
    await run(DAY, '04:07');
    expect(await given('interview')).toEqual([
      { user_id: student, params: { uni: 'Sejong University', at: '2027-01-20 05:00:00', place: 'Zoom 123' }, link: `/apps/${today}`, mail: 1 },
      { user_id: student, params: { uni: 'Sejong University', at: '2027-01-21 18:59:00', place: 'Zoom 123' }, link: `/apps/${late}`, mail: 1 },
    ]);
    await sql(`UPDATE applications SET interview_at = '2027-01-21 09:00:00' WHERE id = ?`, late);
    await run(addDays(DAY, 1));
    expect((await given('interview')).map((x) => x.params.at).slice(2).sort()).toEqual(['2027-01-21 09:00:00', '2027-01-21 19:00:00']);
  });

  it('papers that run out: 90, 30 and 7 days before, one word for all parts of a paper', async () => {
    const expires_on = '2027-06-01';
    await addDoc({ expires_on, part: 'translation' });
    const old = await addDoc({ expires_on });
    const now = await addDoc({ expires_on });
    await sql('UPDATE documents SET replaced_by = ? WHERE id = ?', now, old);
    await addDoc({ type: 'photo', expires_on: null });
    const stale = await addDoc({ type: 'medical', expires_on });
    await sql('UPDATE documents SET replaced_by = ? WHERE id = ?', await addDoc({ type: 'medical', expires_on: '2028-06-01' }), stale);
    for (const left of [91, 90, 89, 31, 30, 29, 8, 7, 6, 1, 0, -1]) await run(addDays(expires_on, -left));
    expect(await given('doc_expiring')).toEqual([1, 2, 3].map(() => ({ user_id: student, params: { doc: 'passport', date: expires_on }, link: `/docs?doc=${now}`, mail: 1 })));
    // Another paper with the same last day is another reminder.
    await addDoc({ type: 'medical', expires_on });
    await run(addDays(expires_on, -5));
    expect((await given('doc_expiring')).map((x) => x.params.doc)).toEqual(['passport', 'passport', 'passport', 'medical']);
  });

  it('overdue work reaches the admin once a day', async () => {
    const yesterday = addDays(DAY, -1);
    await addApp({ status: 'submitted', check_due: yesterday });
    await addApp({ status: 'submitted', check_due: yesterday, staff_id: keeper });
    await addApp({ status: 'preparing', send_due: yesterday, check_due: yesterday, staff_id: keeper });
    // Not late: the last day itself, and what waits for somebody else.
    await addApp({ status: 'submitted', check_due: DAY, staff_id: keeper });
    await addApp({ status: 'preparing', send_due: DAY, check_due: yesterday, staff_id: other });
    await addApp({ status: 'fix', check_due: yesterday, send_due: yesterday, staff_id: other });
    // Colleagues who have left hear nothing, but their work is still late.
    const gone = [await addUser({ email: 'left@example.com', role: 'staff' }), await addUser({ email: 'left-too@example.com', role: 'admin' })];
    await sql('UPDATE users SET active = 0 WHERE id IN (?, ?)', ...gone);
    await addApp({ status: 'submitted', check_due: yesterday, staff_id: gone[0] });
    await run();
    await run(DAY, '09:07');
    const told = (await given('overdue')).sort((a, b) => a.user_id - b.user_id);
    expect(told).toEqual([
      { user_id: admin, params: { count: 4 }, link: '/staff/queue', mail: 1 },
      { user_id: keeper, params: { count: 2 }, link: '/staff/queue', mail: 1 },
    ]);
    await run(addDays(DAY, 1));
    expect((await given('overdue')).filter((x) => x.user_id === admin).map((x) => x.params.count)).toEqual([4, 6]);
  });

  it('an admin who works on applications hears of all late ones, once', async () => {
    await addApp({ status: 'submitted', check_due: '2027-01-01', staff_id: admin });
    await addApp({ status: 'submitted', check_due: '2027-01-01', staff_id: keeper });
    await run();
    expect((await given('overdue')).filter((x) => x.user_id === admin)).toEqual([{ user_id: admin, params: { count: 2 }, link: '/staff/queue', mail: 1 }]);
  });

  it('a mail goes only to a proven address of somebody who wants mails', async () => {
    const [off, unproven] = [await addUser({ email: 'off@example.com' }), await addUser({ email: 'unproven@example.com', verified: false })];
    await sql('UPDATE users SET mail_on = 0 WHERE id = ?', off);
    for (const user_id of [off, unproven]) {
      await addApp({ user_id, send_by: DAY });
      await addApp({ user_id, status: 'accepted', offer_until: DAY });
      await addApp({ user_id, status: 'interview', interview_at: `${DAY} 12:00:00` });
      await addDoc({ user_id, expires_on: DAY });
    }
    await run();
    expect(await many('SELECT kind, mail FROM notifications WHERE user_id IN (?, ?) AND mail <> 0', off, unproven)).toEqual([]);
    expect(await one('SELECT count(*) AS n, count(mail_next) AS next FROM notifications WHERE user_id IN (?, ?)', off, unproven)).toEqual({ n: 8, next: 8 });
  });

  it('answers whom to wake, the most urgent first and last those whose drafts moved to a later start', async () => {
    const [busy, moved] = [await addUser({ email: 'busy@example.com' }), await addUser({ email: 'moved@example.com' })];
    vi.mocked(refreshDrafts).mockResolvedValue([moved, student]);
    await addDoc({ expires_on: addDays(DAY, 30) });
    await addApp({ user_id: busy, status: 'interview', interview_at: `${DAY} 12:00:00` });
    await addApp({ send_by: DAY });
    expect(await run()).toEqual([busy, student, moved]);
    vi.mocked(refreshDrafts).mockResolvedValue([]);
    expect(await run()).toEqual([]);
  });
});

/** The Central Bank's list as it is published: everything is text, and not all of it is a country's money. */
const bank = (soums: Record<string, [nominal: string, rate: string]>, Date = '19.01.2027') =>
  Object.entries(soums).map(([Ccy, [Nominal, Rate]], i) => ({ id: i, Code: '000', Ccy, CcyNm_EN: Ccy, Nominal, Rate, Diff: '-1.5', Date }));
const LIST = { USD: ['1', '12500.00'], EUR: ['1', '14500.00'], KRW: ['1', '8.75'], JPY: ['10', '800.00'], XDR: ['1', '17000.00'] } satisfies Record<string, [string, string]>;
const OLD: Rates = { USD: 1, EUR: 0.86, KRW: 1450, JPY: 155, UZS: 12000, GBP: 0.75 };

describe('exchange rates', () => {
  it('units per dollar, from soums per so many units', () => {
    expect(ratesFrom(bank(LIST), OLD)).toEqual({ on: '2027-01-19', rates: { USD: 1, UZS: 12500, EUR: 0.862069, KRW: 1428.57, JPY: 156.25, GBP: 0.75 } });
  });

  it('refuses what cannot be right', () => {
    const { USD: _, ...noDollar } = LIST;
    for (const [why, list] of Object.entries({
      'no dollar': bank(noDollar), 'the dollar jumps up': bank({ ...LIST, USD: ['1', '15700'] }), 'the dollar falls': bank({ ...LIST, USD: ['1', '8300'] }),
      'no number': bank({ ...LIST, USD: ['1', 'n/a'] }), 'no nominal': bank({ ...LIST, USD: ['0', '12500'] }), 'no day': bank(LIST, ''), 'no list': { error: 'x' }, 'empty': [], 'nothing': null, 'odd rows': [null, 1, 'USD'],
    })) {
      expect(ratesFrom(list, OLD), why).toBeNull();
    }
    for (const usd of [8500, 15500]) expect(ratesFrom(bank({ ...LIST, USD: ['1', String(usd)], EUR: ['1', String(usd * 1.16)] }), OLD)?.rates).toMatchObject({ UZS: usd, EUR: 0.862069 });
  });

  it('one wrong currency keeps its old rate and does not hold up the others', () => {
    for (const KRW of [['1', '875'], ['1', '0'], ['1', '-8.75'], ['', '8.75'], ['1', '']] as [string, string][]) {
      expect(ratesFrom(bank({ ...LIST, KRW }), OLD)?.rates, String(KRW)).toMatchObject({ KRW: 1450, EUR: 0.862069 });
    }
  });

  it('come from the Central Bank, unless our admin sets them by hand', async () => {
    const fetched = vi.fn(async (_url: string, _init?: RequestInit) => Response.json(bank(LIST)));
    vi.stubGlobal('fetch', fetched);
    await run();
    expect(fetched).not.toHaveBeenCalled();
    await putSetting(env.DB, 'rates_auto', true);
    await run();
    expect(fetched.mock.calls.map((x) => x[0])).toEqual(['https://cbu.uz/uz/arkhiv-kursov-valyut/json/']);
    const s = await getSettings(env.DB);
    expect(s.rates).toMatchObject({ USD: 1, UZS: 12500, EUR: 0.862069, KRW: 1428.57 });
    expect(s.rates).not.toHaveProperty('XDR');
    expect(s.rates_on).toBe('2027-01-19');
  });

  it('stay as they are when the bank does not answer or answers nonsense', async () => {
    const log = quiet();
    await putSetting(env.DB, 'rates_auto', true);
    await putSetting(env.DB, 'rates', { UZS: 12100 });
    await putSetting(env.DB, 'rates_on', '2027-01-18');
    const answers = [() => Response.json([]), () => new Response('<html>', { status: 200 }), () => Response.json(bank(LIST), { status: 503 }), () => Promise.reject(new Error('no route'))];
    for (const answer of answers) {
      vi.stubGlobal('fetch', async () => answer());
      await run();
    }
    const s = await getSettings(env.DB);
    expect([s.rates.UZS, s.rates_on]).toEqual([12100, '2027-01-18']);
    expect(log).toHaveBeenCalledTimes(answers.length);
  });

  it('do not take the place of those our admin sets by hand at that very moment', async () => {
    await putSetting(env.DB, 'rates_auto', true);
    vi.stubGlobal('fetch', async () => {
      await putSetting(env.DB, 'rates_auto', false);
      await putSetting(env.DB, 'rates', { UZS: 13000 });
      return Response.json(bank(LIST));
    });
    await run();
    expect((await getSettings(env.DB)).rates.UZS).toBe(13000);
  });
});

it('cleans up what has run out, and read notifications after 180 days', async () => {
  for (const t of ['sessions', 'one_time', 'attempts']) await sql(`DELETE FROM ${t}`);
  for (const [key, end] of [['old', `${DAY} 03:07:00`], ['live', `${DAY} 03:07:01`]]) {
    await insert('sessions', { token_hash: key, user_id: student, expires_at: end });
    await insert('one_time', { token_hash: key, kind: 'reset', user_id: student, expires_at: end });
    await insert('attempts', { key, n: 1, until: end });
  }
  const notice = (link: string, age: number, read: boolean) =>
    insert('notifications', { user_id: student, kind: 'note', link, created_at: `${addDays(DAY, -age)} 12:00:00`, read_at: read ? `${DAY} 01:00:00` : null });
  await notice('read long ago', 181, true);
  await notice('never read', 400, false);
  await notice('read', 179, true);
  await run();
  for (const [t, key] of [['sessions', 'token_hash'], ['one_time', 'token_hash'], ['attempts', 'key']]) expect(await many(`SELECT ${key} AS k FROM ${t}`), t).toEqual([{ k: 'live' }]);
  expect((await many('SELECT link FROM notifications ORDER BY id')).map((x) => x.link)).toEqual(['never read', 'read']);
});

it('what a run that was cut off in the middle has left goes after a day', async () => {
  const [old, fresh] = [`${addDays(DAY, -2)} 01:00:00`, `${DAY} 01:00:00`];
  const file = async (created_at: string, store = 'd1') => {
    const id = await insert('files', { user_id: student, name: 'a.pdf', mime: 'application/pdf', size: 1, parts: 2, store, created_at });
    if (store === 'd1') await insert('file_parts', { file_id: id, seq: 0, data: 'x' });
    return id;
  };
  const letter = (created_at: string, body: string) => insert('letters', { user_id: student, source: 'mail', body, created_at });
  const [paper, replaced, scan] = [await file(old), await file(old), await file(old)];
  const now = await insert('documents', { user_id: student, type: 'passport', file_id: paper });
  await insert('documents', { user_id: student, type: 'passport', file_id: replaced, replaced_by: now });
  const whole = await letter(old, 'sealed');
  await insert('letter_files', { letter_id: whole, file_id: scan });
  // Somebody may be storing these at this moment.
  const [begun, half] = [await file(fresh), await letter(fresh, '')];
  await file(old);
  const away = await file(old, 'r2');
  await letter(old, '');

  const gone: string[] = [];
  const FILES = { delete: async (keys: string[]) => void gone.push(...keys) } as unknown as R2Bucket;
  await dailyJobs({ ...env, FILES }, DAY, at(DAY));
  expect((await many('SELECT id FROM files ORDER BY id')).map((x) => x.id)).toEqual([paper, replaced, scan, begun]);
  expect((await many('SELECT file_id FROM file_parts ORDER BY file_id')).map((x) => x.file_id)).toEqual([paper, replaced, scan, begun]);
  expect((await many('SELECT id FROM letters ORDER BY id')).map((x) => x.id)).toEqual([whole, half]);
  expect(gone).toEqual([`files/${away}/0`, `files/${away}/1`]);
});

it('older versions of a paper go a month after the newer one came, unless an application holds them', async () => {
  /** Versions of one paper that came so many days ago, the last one the current. */
  const versions = async (type: string, ...ages: number[]) => {
    const ids: number[] = [];
    for (const age of ages) {
      const file_id = await insert('files', { user_id: student, name: 'a.pdf', mime: 'application/pdf', size: 1, parts: 1, created_at: `${addDays(DAY, -age)} 01:00:00` });
      ids.push(await insert('documents', { user_id: student, type, file_id, created_at: `${addDays(DAY, -age)} 01:00:00` }));
      if (ids.length > 1) await sql('UPDATE documents SET replaced_by = ? WHERE id = ?', ids.at(-1)!, ids.at(-2)!);
    }
    return ids;
  };
  await sql('DELETE FROM documents');
  const [, p2, p3] = await versions('passport', 90, 60, 40);
  const held = await versions('photo', 90, 60);
  await insert('application_docs', { application_id: await addApp({ status: 'sent', sent_at: '2026-11-01 08:00:00' }), key: 'photo:main', document_id: held[0] });
  const recent = await versions('medical', 90, 29);
  const ids = async (table: string) => (await many(`SELECT id FROM ${table} ORDER BY id`)).map((x) => x.id);
  await run();
  // From the oldest on, so that the one before it never becomes the current paper.
  expect(await ids('documents')).toEqual([p2, p3, ...held, ...recent].sort((a, b) => a - b));
  await run(addDays(DAY, 1));
  const left = [p3, ...held, ...recent].sort((a, b) => a - b);
  expect(await ids('documents')).toEqual([...left].filter((id) => id !== recent[0]));
  expect((await ids('files')).length).toBe(left.length - 1);
  expect(await many('SELECT id FROM documents WHERE replaced_by IS NULL ORDER BY id')).toEqual([p3, held[1], recent[1]].map((id) => ({ id })));
});

it('what comes in for a student while they are being erased goes the next day, whatever it is', async () => {
  const stays = await addDoc({});
  const late: [string, (id: number) => Promise<unknown>][] = [
    ['documents WHERE user_id', (id) => addDoc({ user_id: id })],
    ['messages WHERE student_id', (id) => insert('messages', { student_id: id, author_id: id, staff: 0, body: 'x' })],
    ['requests WHERE user_id', (id) => insert('requests', { user_id: id, name: 'x' })],
    ['reports WHERE user_id', (id) => insert('reports', { user_id: id, institution_id: uni, text: 'x' })],
    [`applications WHERE status = 'draft' AND user_id`, (id) => insert('applications', { user_id: id, university_id: uni, program_code: 'late', uni: '{}', program: '{}' })],
    ['push_subs WHERE user_id', (id) => insert('push_subs', { user_id: id, endpoint: `https://push.example/${id}` })],
    ['favorites WHERE user_id', (id) => insert('favorites', { user_id: id, university_id: uni })],
    ['country_watch WHERE user_id', (id) => insert('country_watch', { user_id: id, country: 'DE' })],
  ];
  for (const [i, [where, comes]] of late.entries()) {
    const id = await addUser({ email: `late${i}@example.com` });
    await eraseStudent(env, id);
    await comes(id);
    await run();
    expect(await many(`SELECT 1 FROM ${where} = ?`, id), where).toEqual([]);
    expect(await many('SELECT 1 FROM files WHERE user_id = ?', id)).toEqual([]);
  }
  expect(await many('SELECT id FROM documents WHERE id = ?', stays)).toHaveLength(1);
});

it('one part failing does not stop the others', async () => {
  const log = quiet();
  /** Something to do for every part. */
  const work = async () => {
    await sql('DELETE FROM notifications');
    await sql('DELETE FROM attempts');
    await insert('attempts', { key: 'old', n: 1, until: '2027-01-01 00:00:00' });
    await insert('files', { user_id: student, name: 'left.pdf', mime: 'application/pdf', size: 1, parts: 1, created_at: '2027-01-01 00:00:00' });
  };
  await addApp({ send_by: DAY });
  await addApp({ status: 'accepted', offer_until: DAY });
  await addApp({ status: 'interview', interview_at: `${DAY} 12:00:00` });
  await addApp({ status: 'submitted', check_due: '2027-01-01' });
  await insert('events', { application_id: await addApp({ status: 'fix' }), kind: 'status', status: 'fix', created_at: `${addDays(DAY, -3)} 08:00:00` });
  await addApp({ close_on: addDays(DAY, -1) });
  await insertApp({ program_code: 'phd-ko' });
  await addApp({ status: 'preparing', close_on: DAY });
  await addApp({ ...OWN, status: 'preparing', close_on: DAY });
  await insert('events', { application_id: await addApp({ status: 'accepted' }), kind: 'status', status: 'accepted', created_at: `${addDays(DAY, -3)} 08:00:00` });
  await addApp({ status: 'sent', sent_at: '2027-01-02 08:00:00', expected_on: addDays(DAY, -1) });
  const announced = await addUniversity({ slug: 'no-day-either', programs: [program({ intakes: [intake({ term: '2027-04', close: null, result: null, start: null })] })] });
  await insertApp({ university_id: announced, program_code: 'bachelor-en', term: '2027-04' });
  await addDoc({ expires_on: DAY });
  await putSetting(env.DB, 'rates_auto', true);
  vi.stubGlobal('fetch', async () => Response.json(bank(LIST)));
  const done = async () => ({
    ...Object.fromEntries((await many('SELECT DISTINCT kind FROM notifications')).map((x) => [x.kind, true])),
    ...((await getSettings(env.DB)).rates.UZS === 12500 ? { rates: true } : {}),
    ...((await many('SELECT 1 FROM attempts')).length ? {} : { cleaned: true }),
    ...((await many(`SELECT 1 FROM files WHERE name = 'left.pdf'`)).length ? {} : { leftovers: true }),
  });
  const kinds = ['interview', 'offer', 'unanswered', 'closing', 'submit', 'deadline', 'waiting', 'closed', 'no_day', 'gone', 'doc_expiring', 'no_answer', 'overdue'];
  const everything: Record<string, true> = { ...Object.fromEntries(kinds.map((k) => [k, true as const])), rates: true, cleaned: true, leftovers: true };

  await work();
  vi.mocked(refreshDrafts).mockRejectedValue(new Error('down'));
  await run();
  expect(await done()).toEqual(everything);
  expect(log).toHaveBeenCalledTimes(1);

  // Each statement in turn is the one that fails.
  const hit = { ...Object.fromEntries(kinds.map((k) => [k, `'${k}:'`])), rates: `'rates_on'`, cleaned: 'attempts', leftovers: 'letter_files' };
  for (const [part, words] of Object.entries(hit)) {
    await work();
    await sql(`DELETE FROM settings WHERE key = 'rates'`);
    log.mockClear();
    vi.mocked(refreshDrafts).mockResolvedValue([]);
    const broken = new Proxy(env.DB, {
      get: (t, k) => (k === 'prepare' ? (q: string) => { if (q.includes(words)) throw new Error('down'); return t.prepare(q); } : (t[k as 'batch'] as Function).bind(t)),
    });
    await dailyJobs({ ...env, DB: broken }, DAY, at(DAY));
    const { [part]: _, ...rest } = everything;
    expect(await done(), part).toEqual(rest);
    expect(log, part).toHaveBeenCalledTimes(1);
  }
});

describe('every hour', () => {
  it("the day's work is done once per Tashkent day, from eight in the morning", async () => {
    const hour = async (day: string, time: string) => {
      vi.mocked(refreshDrafts).mockClear();
      await hourly(env, at(day, time));
      return vi.mocked(refreshDrafts).mock.calls.length;
    };
    expect(await hour(DAY, '02:07')).toBe(0); // 07:07
    expect(await hour(DAY, '03:00')).toBe(1);
    expect(await hour(DAY, '04:07')).toBe(0);
    expect(await hour(DAY, '19:07')).toBe(0); // 00:07 of the next day
    expect(await hour('2027-01-21', '02:07')).toBe(0);
    // Two hours were missed.
    expect(await hour('2027-01-21', '05:07')).toBe(1);
    // An old run that comes late does not turn the clock back.
    expect(await hour(DAY, '05:07')).toBe(0);
    expect(await hour('2027-01-21', '06:07')).toBe(0);
  });

  it('two runs at the same moment do it once', async () => {
    await Promise.all([1, 2, 3].map(() => hourly(env, at(DAY))));
    expect(refreshDrafts).toHaveBeenCalledTimes(1);
  });

  it('a morning that is cut off in the middle is taken up by a later run', async () => {
    await addApp({ send_by: DAY });
    // Out of processor time after the day was taken: such a run gets no more answers and writes nothing more.
    const cut = counted(env.DB, 3, () => new Promise(() => {}));
    await Promise.race([hourly({ ...env, DB: cut.DB }, at(DAY)), new Promise((stop) => setTimeout(stop, 300))]);
    expect(cut.calls.n).toBe(4);
    // It may still be at work.
    await hourly(env, at(DAY, '03:17'));
    expect(await days('deadline')).toEqual([]);
    expect(refreshDrafts).toHaveBeenCalledTimes(1);
    for (const time of ['04:07', '04:17', '05:07', '09:07']) await hourly(env, at(DAY, time));
    expect(await days('deadline')).toEqual([0]);
    expect(refreshDrafts).toHaveBeenCalledTimes(2);
  });

  it('a database that does not answer for a moment does not cost the day', async () => {
    const log = quiet();
    await addApp({ send_by: DAY });
    await hourly({ ...env, DB: counted(env.DB, 2).DB }, at(DAY));
    expect(log).toHaveBeenCalled();
    expect(await days('deadline')).toEqual([]);
    for (const time of ['04:07', '05:07', '09:07']) await hourly(env, at(DAY, time));
    expect(await days('deadline')).toEqual([0]);
    // The drafts are moved in every try, because the reminders count the days to where they stand.
    expect(refreshDrafts).toHaveBeenCalledTimes(2);
  });

  it('what stays broken is tried a few times and not all day long: the database lets us read only so much in a day', async () => {
    const log = quiet();
    vi.mocked(refreshDrafts).mockRejectedValue(new Error('broken'));
    await addApp({ send_by: DAY });
    /** Three times an hour, from 08:07 to midnight. */
    const wholeDay = async (day: string) => {
      vi.mocked(refreshDrafts).mockClear();
      for (let i = 0; i < 48; i++) await hourly(env, new Date(at(day).getTime() + i * 1_200_000));
      return vi.mocked(refreshDrafts).mock.calls.length;
    };
    expect(await wholeDay(DAY)).toBe(4);
    expect(await days('deadline')).toEqual([0]);
    vi.mocked(refreshDrafts).mockResolvedValue([]);
    expect(await wholeDay(addDays(DAY, 1))).toBe(1);
    expect(log).toHaveBeenCalledTimes(4);
  });

  it('writes down when it ran', async () => {
    await hourly(env, at(DAY, '01:07'));
    expect(JSON.parse((await one(`SELECT value FROM settings WHERE key = 'job_at'`)).value)).toBe('2027-01-20 01:07:00');
  });

  it('sends waiting mails, 20 at a time, when the address of the site is known', async () => {
    const mails: { to: string[]; html: string }[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => (mails.push(JSON.parse(String(init.body))), Response.json({ id: '1' })));
    const e: Bindings = { ...env, ...MAILS };
    await waitingMails(45);
    await hourly(e, at(DAY, '01:07'));
    expect(mails).toHaveLength(0);
    await putSetting(env.DB, 'origin', 'https://apply.example');
    await hourly(e, at(DAY, '02:07'));
    expect(mails).toHaveLength(20);
    expect(mails[0].html).toContain('https://apply.example/apps/1');
    // The day's work needs a part of the 50 queries that one run may make.
    await hourly(e, at(DAY, '03:07'));
    expect(mails).toHaveLength(30);
    await hourly(e, at(DAY, '04:07'));
    expect(mails).toHaveLength(45);
  });

  it('a mail that has waited for days is not sent any more: what it says is over, and the new ones wait behind it', async () => {
    const subjects: string[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => (subjects.push(JSON.parse(String(init.body)).subject), Response.json({ id: '1' })));
    const waiting = (age: string, days: number) =>
      sql(`INSERT INTO notifications (user_id, kind, params, link, mail, mail_next, created_at) VALUES (?, 'deadline', ?, '/apps/1', 1, '2026-01-01 00:00:00', datetime('now', ?))`,
        student, JSON.stringify({ uni: 'Inha University', days, date: '2026-12-31' }), age);
    // Weeks without a mail service, which is connected today.
    for (let i = 0; i < 25; i++) await waiting('-20 days', 14);
    // Those that went out or failed long ago stay marked as such.
    await sql(`UPDATE notifications SET mail = 2 + id % 2 WHERE id IN (SELECT max(id) FROM notifications UNION SELECT max(id) - 1 FROM notifications)`);
    await waiting('-1 day', 3);
    await putSetting(env.DB, 'origin', 'https://apply.example');
    await hourly({ ...env, ...MAILS }, at(DAY));
    expect(subjects).toEqual(['Inha University: yuborishga 3 kun qoldi']);
    // They stay in the app.
    expect(await many(`SELECT mail, count(*) AS n FROM notifications WHERE kind = 'deadline' GROUP BY mail`)).toEqual([{ mail: 0, n: 23 }, { mail: 2, n: 2 }, { mail: 3, n: 1 }]);
  });

  it('wakes the phones of those who got a reminder', async () => {
    const e: Bindings = { ...env, ...(await pushKeys()) };
    const woken: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => (woken.push(url), new Response(null, { status: 201 })));
    await insert('push_subs', { endpoint: 'https://fcm.googleapis.com/fcm/send/student', user_id: student });
    await insert('push_subs', { endpoint: 'https://fcm.googleapis.com/fcm/send/keeper', user_id: keeper });
    await addApp({ send_by: DAY });
    await hourly(e, at(DAY));
    await hourly(e, at(DAY, '04:07'));
    expect(woken).toEqual(['https://fcm.googleapis.com/fcm/send/student']);
  });

  it('one run reaches 20 people, the next one those who were left', async () => {
    const e: Bindings = { ...env, ...(await pushKeys()) };
    const woken: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => (woken.push(url), new Response(null, { status: 201 })));
    for (let i = 0; i < 25; i++) {
      const user_id = await addUser({ email: `many${i}@example.com` });
      await insert('push_subs', { endpoint: `https://fcm.googleapis.com/fcm/send/${user_id}`, user_id });
      await addApp({ user_id, send_by: addDays(DAY, i % 10) });
    }
    await hourly(e, at(DAY));
    expect(woken).toHaveLength(20);
    await hourly(e, at(DAY, '04:07'));
    expect(new Set(woken).size).toBe(25);
    await hourly(e, at(DAY, '05:07'));
    expect(woken).toHaveLength(25);
  });

  it('a phone and a computer each: nobody is left out, nobody is woken twice, whoever has read it already is left alone', async () => {
    const e: Bindings = { ...env, ...(await pushKeys()) };
    const woken: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => (woken.push(url), new Response(null, { status: 201 })));
    const ids: number[] = [];
    for (let i = 0; i < 18; i++) {
      const user_id = await addUser({ email: `two${i}@example.com` });
      ids.push(user_id);
      for (const on of ['phone', 'computer']) await insert('push_subs', { endpoint: `https://fcm.googleapis.com/fcm/send/${user_id}-${on}`, user_id });
      await addApp({ user_id, send_by: DAY });
    }
    await hourly(e, at(DAY));
    expect(woken).toHaveLength(30);
    const left = ids.filter((id) => !woken.some((x) => x.includes(`/${id}-`)));
    expect(left).toHaveLength(3);
    await sql(`UPDATE notifications SET read_at = datetime('now') WHERE user_id = ?`, left[0]);
    await hourly(e, at(DAY, '04:07'));
    expect(new Set(woken).size).toBe(34);
    expect(woken).toHaveLength(34);
    expect(woken.some((x) => x.includes(`/${left[0]}-`))).toBe(false);
  });

  it('however many are reminded on one morning, everybody is woken the same day and nobody at night', async () => {
    const line = /"crons": \["([\d,]+) \* \* \* \*"\]/.exec(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'))!;
    const e: Bindings = { ...env, ...(await pushKeys()) };
    const MANY = 320;
    await sql(
      `INSERT INTO users (id, email, name, find, consent_at, consent_version, email_verified)
       WITH RECURSIVE k(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM k WHERE i < ?) SELECT 90000 + i, 'wave' || i || '@example.com', 'S', '', datetime('now'), '1', 1 FROM k`, MANY,
    );
    await sql(`INSERT INTO push_subs (endpoint, user_id) SELECT 'https://fcm.googleapis.com/fcm/send/' || id, id FROM users WHERE id > 90000`);
    await sql(`INSERT INTO applications (user_id, university_id, program_code, uni, program, send_by) SELECT id, ?, 'p1', '{"name":"Sejong University"}', '{}', ? FROM users WHERE id > 90000`, uni, DAY);
    const rang: string[] = [];
    let clock = '';
    vi.stubGlobal('fetch', async () => (rang.push(clock), new Response(null, { status: 201 })));
    const two = (x: number | string) => String(x).padStart(2, '0');
    // From eight in the morning in Tashkent for 24 hours, whenever wrangler.jsonc starts the job.
    for (let h = 3; h < 27; h++) for (const m of line[1].split(',')) {
      clock = `${two((h + 5) % 24)}:${two(m)}`;
      await hourly(e, at(h < 24 ? DAY : addDays(DAY, 1), `${two(h % 24)}:${two(m)}`));
    }
    await sql('DELETE FROM users WHERE id > 90000');
    expect(rang).toHaveLength(MANY);
    expect(rang.filter((t) => t >= '22:00' || t < '08:00')).toEqual([]);
    // Our admin is shown the same line, should it have to be put in again by hand.
    expect(readFileSync(new URL('../src/client/staff/office/links.tsx', import.meta.url), 'utf8')).toContain(`"${line[1]} * * * *"`);
  });

  it('stays below the 50 queries that one run may make, even on a busy morning', async () => {
    const { DB, calls } = counted(env.DB);
    const e: Bindings = { ...env, DB, ...MAILS };
    vi.stubGlobal('fetch', async (url: string) => (url.includes('cbu.uz') ? Response.json(bank(LIST)) : Response.json({ id: '1' })));
    await putSetting(env.DB, 'origin', 'https://apply.example');
    await putSetting(env.DB, 'rates_auto', true);
    for (let i = 0; i < 40; i++) await addApp({ send_by: addDays(DAY, i % 10) });
    await hourly(e, at(DAY));
    expect(await sentMails()).toBe(10);
    // Some are left for refreshDrafts, which is not at work here, and for devices that are gone.
    expect(calls.n).toBeLessThan(36);
    calls.n = 0;
    await hourly(e, at(DAY, '04:07'));
    expect(await sentMails()).toBe(30);
    expect(calls.n).toBeLessThanOrEqual(50);
  });

  it('what went out is marked as sent, even when forgetting old devices uses up the queries', async () => {
    const e: Bindings = { ...env, ...MAILS, ...(await pushKeys()), DB: counted(env.DB, 50).DB };
    let mails = 0;
    vi.stubGlobal('fetch', async (url: string) => (url.includes('resend') ? (mails++, Response.json({ id: '1' })) : new Response(null, { status: 410 })));
    for (let i = 0; i < 30; i++) await insert('push_subs', { endpoint: `https://fcm.googleapis.com/fcm/send/${i}`, user_id: student });
    await putSetting(env.DB, 'origin', 'https://apply.example');
    await waitingMails(12);
    await addApp({ send_by: DAY });
    const errors = quiet();
    await hourly(e, at(DAY));
    expect(errors).toHaveBeenCalled();
    expect(mails).toBe(10);
    expect(await sentMails()).toBe(10);
  });
});
