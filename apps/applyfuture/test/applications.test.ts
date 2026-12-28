import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { appRows, docRejected, docReplaced, refreshDrafts } from '../src/server/apps';
import { saveFile } from '../src/server/files';
import { addLetter } from '../src/server/letters';
import { profileStmt } from '../src/server/profiles';
import { addDays, addWorkDays, tashkentToday, todayIn } from '../src/shared/dates';
import type { DocType } from '../src/shared/names';
import { noticeText } from '../src/shared/notify';
import type { AppDetail, Needed } from '../src/shared/types';
import { addUniversity, addUser, env, many, meanwhile, one, person, signIn, startDb, stopDb, type Client } from './helpers';
import { program, student as sampleStudent, sure } from './sample';

beforeAll(() => startDb(), 60_000);
afterAll(() => stopDb());

const today = tashkentToday();
const month = (n: number) => addDays(today, n).slice(0, 7);
let n = 0;

/** A program whose dates are always ahead of today; somebody has looked at them today. */
const live = (over = {}) => {
  const p = program({ intakes: [{ term: month(200), open: addDays(today, -10), close: addDays(today, 60), result: addDays(today, 90), sure: true, proof: sure() }], ...over });
  return { ...p, intakes: p.intakes.map((i) => ({ ...i, proof: sure(0, today) })) };
};

async function doc(userId: number, type: DocType, part = 'main', lang = '', status = 'uploaded') {
  const bytes = new TextEncoder().encode('%PDF-1.4 sinov');
  const file = await saveFile(env, { studentId: userId, by: userId, name: `${type}.pdf`, bytes });
  const r = await env.DB.prepare('INSERT INTO documents (user_id, type, part, lang, file_id, status) VALUES (?, ?, ?, ?, ?, ?)').bind(userId, type, part, lang, file, status).run();
  return r.meta.last_row_id;
}
const NEEDED: [DocType, string, string][] = [
  ['passport', 'main', ''], ['photo', 'main', ''], ['school_diploma', 'main', ''], ['school_diploma', 'apostille', ''], ['school_diploma', 'translation', 'en'],
  ['school_transcript', 'main', ''], ['language_cert', 'main', ''],
];
/** A student with a full profile and every document. */
async function ready(over: Parameters<typeof person>[0] | object = {}, profile = {}) {
  const s = await person({ email: `s${++n}@example.com`, name: 'Malika Karimova', ...over });
  await (await profileStmt(env, s.id, sampleStudent(profile))).run();
  const docs: Record<string, number> = {};
  for (const [type, part, lang] of NEEDED) docs[`${type}:${part}`] = await doc(s.id, type, part, lang);
  return { ...s, docs };
}
/** A partner: we hand the application in. */
const uni = (over = {}) => addUniversity({ slug: `u${++n}`, name: `University ${n}`, submit: 'cabinet', programs: [live()], ...over });
const apply = async (c: Client, university_id: number, program_code = 'bachelor-en') => (await c('POST', '/applications', { university_id, program_code })).body.id as number;
const get = async (c: Client, id: number) => (await c('GET', `/applications/${id}`)).body as AppDetail;

let staff: { id: number; c: Client };
let admin: { id: number; c: Client };
beforeAll(async () => {
  admin = await person({ email: 'admin@example.com', role: 'admin', name: 'Admin' });
  staff = await person({ email: 'staff@example.com', role: 'staff', name: 'Xodim' });
});

describe('a draft', () => {
  it('lists what is missing and cannot be sent', async () => {
    const s = await person({ email: 'empty@example.com' });
    const id = await apply(s.c, await uni());
    const a = await get(s.c, id);
    expect(a).toMatchObject({ status: 'draft', turn: 'student', term: month(200), close_on: addDays(today, 60), close_sure: true, docs: { done: 0, total: 7 } });
    expect(a.send_by).toBe(addWorkDays(addDays(today, 60), -5));
    expect(a.blocks.sort()).toEqual(['documents', 'profile']);
    expect(a.missing).toContain('person.passport_no');
    const res = await s.c('POST', `/applications/${id}/submit`);
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: 'blocked', blocks: ['documents', 'profile'] });
    expect(await one('SELECT status FROM applications WHERE id = ?', id)).toEqual({ status: 'draft' });
  });

  it('the same program twice is refused and the first one is named', async () => {
    const s = await ready();
    const u = await uni();
    const id = await apply(s.c, u);
    expect(await s.c('POST', '/applications', { university_id: u, program_code: 'bachelor-en' })).toEqual({ status: 409, body: { error: 'duplicate', id } });
  });

  it('only for real, visible universities and programs', async () => {
    const s = await ready();
    const u = await uni();
    expect((await s.c('POST', '/applications', { university_id: 99999, program_code: 'bachelor-en' })).status).toBe(404);
    expect((await s.c('POST', '/applications', { university_id: u, program_code: 'nope' })).status).toBe(404);
    expect((await s.c('POST', '/applications', { university_id: u, program_code: 'bachelor-en', term: '2020-01' })).body.error).toBe('invalid:term');
    await env.DB.prepare('UPDATE institutions SET active = 0 WHERE id = ?').bind(u).run();
    expect((await s.c('POST', '/applications', { university_id: u, program_code: 'bachelor-en' })).status).toBe(404);
  });

  it('its closing day ends by the clock of the university, in Seoul four hours before Tashkent', async () => {
    const s = await ready();
    const rounds = [{ term: month(200), close: today, sure: true }];
    const seoul = await uni({ country: 'KR', programs: [live({ intakes: rounds })] });
    const begin = async (at: string) => {
      vi.useFakeTimers({ now: new Date(`${today}T${at}:00Z`), toFake: ['Date'] });
      try {
        return await s.c('POST', '/applications', { university_id: seoul, program_code: 'bachelor-en', term: month(200) });
      } finally {
        vi.useRealTimers();
      }
    };
    // 21:00 in Tashkent is 01:00 of the next day in Seoul.
    expect((await begin('16:00')).body.error).toBe('invalid:term');
    expect((await begin('14:00')).status).toBe(200);
  });

  it('its copy of the program counts among what one connection may write in a day', async () => {
    const [s, managed] = [await person({ email: `s${++n}@example.com` }), await person({ email: `s${++n}@example.com`, manager: staff.id })];
    await env.DB.prepare('DELETE FROM attempts').run();
    const id = await apply(s.c, await uni());
    const { size } = (await one<{ size: number }>('SELECT length(program) AS size FROM applications WHERE id = ?', id))!;
    expect(size).toBeGreaterThan(500);
    expect(await one(`SELECT n FROM attempts WHERE key LIKE 'words:%'`)).toEqual({ n: Math.ceil(size / 1024) });
    await env.DB.prepare(`UPDATE attempts SET n = 5000 WHERE key LIKE 'words:%'`).run();
    expect(await s.c('POST', '/applications', { university_id: await uni(), program_code: 'bachelor-en' })).toEqual({ status: 429, body: { error: 'day_full' } });
    expect(await apply(managed.c, await uni())).toBeGreaterThan(0);
    await env.DB.prepare('DELETE FROM attempts').run();
  });

  it('moves to another intake, takes a major and a note, and can be thrown away', async () => {
    const s = await ready();
    const far = { term: month(400), close: addDays(today, 260), sure: false };
    const id = await apply(s.c, await uni({ programs: [live({ intakes: [...live().intakes, far] })] }));
    await s.c('PATCH', `/applications/${id}`, { term: far.term, major: ' Computer   Science ', student_note: 'Yotoqxona kerak' });
    expect(await get(s.c, id)).toMatchObject({ term: far.term, close_on: far.close, close_sure: false, major: 'Computer Science', student_note: 'Yotoqxona kerak' });
    expect((await s.c('PATCH', `/applications/${id}`, { term: '2031-01' })).status).toBe(400);
    expect((await s.c('DELETE', `/applications/${id}`)).status).toBe(200);
    expect((await s.c('GET', `/applications/${id}`)).status).toBe(404);
  });

  it('follows the catalog, and says when the program is gone', async () => {
    const s = await ready();
    const u = await uni();
    const id = await apply(s.c, u);
    const put = (programs: unknown) => env.DB.prepare(`UPDATE institutions SET data = json_set(data, '$.programs', json(?)) WHERE id = ?`).bind(JSON.stringify(programs), u).run();
    await put([live({ intakes: [{ term: month(200), close: addDays(today, 30), sure: true }] })]);
    await refreshDrafts(env, u);
    expect(await one('SELECT close_on FROM applications WHERE id = ?', id)).toEqual({ close_on: addDays(today, 30) });
    await put([live({ intakes: [{ term: month(400), close: addDays(today, 300), sure: true }] })]);
    expect((await get(s.c, id)).blocks).toEqual(['no_intake']);
    await put([live({ code: 'other' })]);
    expect((await get(s.c, id)).blocks).toEqual(['program_gone']);
  });

  it('waits while its university is not shown, and goes on when that is back', async () => {
    const s = await ready();
    const u = await uni();
    const id = await apply(s.c, u);
    const { blocks, close_on } = await get(s.c, id);
    const show = (active: number) => env.DB.prepare('UPDATE institutions SET active = ? WHERE id = ?').bind(active, u).run();
    await show(0);
    expect(await get(s.c, id)).toMatchObject({ shut: 'hidden', blocks: ['hidden'], listed: false, intakes: [] });
    expect((await s.c('GET', '/applications')).body.applications[0].shut).toBe('hidden');
    expect((await s.c('POST', `/applications/${id}/submit`)).status).toBe(409);
    await env.DB.prepare(`UPDATE institutions SET data = json_set(data, '$.programs', json('[]')) WHERE id = ?`).bind(u).run();
    expect(await get(s.c, id)).toMatchObject({ shut: 'gone', blocks: ['program_gone'], listed: false });
    await env.DB.prepare(`UPDATE institutions SET data = json_set(data, '$.programs', json(?)) WHERE id = ?`).bind(JSON.stringify([live()]), u).run();
    await show(1);
    expect(await get(s.c, id)).toMatchObject({ blocks, close_on, listed: true });
  });
});

describe('a start that has closed', () => {
  const put = (u: number, programs: unknown) => env.DB.prepare(`UPDATE institutions SET data = json_set(data, '$.programs', json(?)) WHERE id = ?`).bind(JSON.stringify(programs), u).run();
  const notices = (user: number) => many(`SELECT params, link FROM notifications WHERE user_id = ? AND kind = 'intake'`, user);

  it('the draft goes on to the next one as soon as it is known, and the student hears of it once', async () => {
    const s = await ready();
    const shut = { term: month(100), close: addDays(today, -20), sure: true };
    const u = await uni({ programs: [live({ intakes: [shut] })] });
    const id = await apply(s.c, u);
    expect(await get(s.c, id)).toMatchObject({ term: shut.term, blocks: ['closed'], intakes: [] });
    expect(await refreshDrafts(env, u)).toEqual([]);

    const next = { term: month(300), close: addDays(today, 200), sure: true };
    await put(u, [live({ intakes: [shut, next] })]);
    expect(await refreshDrafts(env, u)).toEqual([s.id]);
    const a = await get(s.c, id);
    expect(a).toMatchObject({ term: next.term, close_on: next.close, close_sure: true, blocks: [] });
    const [n] = await notices(s.id);
    expect(n.link).toBe(`/apps/${id}`);
    expect(JSON.parse(n.params as string)).toEqual({ uni: a.university.name, term: next.term, date: a.send_by });
    expect(await refreshDrafts(env)).toEqual([]);
    expect(await notices(s.id)).toHaveLength(1);
  });

  it('nothing moves while the start is open, was only recommended, or has gone out', async () => {
    const s = await ready();
    const next = { term: month(400), close: addDays(today, 300), sure: true };
    const soft = { term: month(200), close: addDays(today, -5), sure: false, soft: true };
    const u = await uni({ programs: [live({ intakes: [soft, next] })] });
    const id = await apply(s.c, u);
    // The recommended day has passed: no closing day any more, and nothing stops the student.
    expect(await get(s.c, id)).toMatchObject({ term: soft.term, close_on: null, send_by: null, blocks: [] });
    expect(await refreshDrafts(env, u)).toEqual([]);
    expect((await s.c('POST', `/applications/${id}/submit`)).status).toBe(200);
    await put(u, [live({ intakes: [{ ...soft, soft: false }, next] })]);
    // Only whoever works on it hears that the doors have closed.
    expect(await refreshDrafts(env, u)).toEqual([admin.id]);
    expect(await refreshDrafts(env, u)).toEqual([]);
    expect((await get(s.c, id)).term).toBe(soft.term);
    expect(await notices(s.id)).toEqual([]);
  });

  it('for the citizens of one country, who have days and papers of their own, may still be open for the others', async () => {
    const [soon, next] = [month(200), month(400)];
    const round = (term: string, close: number) => ({ term, close: addDays(today, close), sure: true, proof: sure(0, today) });
    const paper = (type: DocType) => ({ type, required: true });
    const offer = (all: number, uz: number) =>
      [live({ intakes: [round(soon, all), round(next, 300)], docs: [paper('passport')], only: { UZ: { intakes: [round(soon, uz), round(next, 250)], docs: [paper('passport'), paper('cv')] } } })];
    const u = await uni({ programs: offer(60, 30) });
    const [uz, kz] = [await ready(), await ready({}, { extra: { citizenship: 'KZ' } })];
    const [a, b] = [await apply(uz.c, u), await apply(kz.c, u)];
    const days = async () => (await many('SELECT term, close_on FROM applications WHERE id IN (?, ?) ORDER BY id', a, b)).map((r) => [r.term, r.close_on]);
    expect(await days()).toEqual([[soon, addDays(today, 30)], [soon, addDays(today, 60)]]);
    expect([await get(uz.c, a), await get(kz.c, b)].map((x) => x.items.some((i) => i.type === 'cv'))).toEqual([true, false]);
    await put(u, offer(50, 20));
    await refreshDrafts(env, u);
    expect(await days()).toEqual([[soon, addDays(today, 20)], [soon, addDays(today, 50)]]);
    await put(u, offer(50, -1));
    expect(await refreshDrafts(env, u)).toEqual([uz.id]);
    expect(await days()).toEqual([[next, addDays(today, 250)], [soon, addDays(today, 50)]]);
  });

  it('is counted the same way as at the start where the papers go by post, and the postmark decides', async () => {
    const s = await ready();
    const term = month(300);
    const offer = (postmark?: true) => [live({ method: 'post', intakes: [{ term, open: addDays(today, -5), close: addDays(today, 60), docs_by: addDays(today, 50), sure: true, ...(postmark ? { postmark } : {}) }] })];
    const u = await uni({ programs: offer() });
    const id = await apply(s.c, u);
    const { send_by } = await get(s.c, id);
    await refreshDrafts(env, u);
    expect((await get(s.c, id)).send_by).toBe(send_by);
    await put(u, offer(true));
    await refreshDrafts(env, u);
    // No week on the way any more.
    expect((await get(s.c, id)).send_by! > send_by!).toBe(true);
  });

  it('does not make a second application for the same start', async () => {
    const s = await ready();
    const shut = { term: month(100), close: addDays(today, 5), sure: true };
    const next = { term: month(300), close: addDays(today, 200), sure: true };
    const u = await uni({ programs: [live({ intakes: [shut, next] })] });
    const start = async (term: string) => (await s.c('POST', '/applications', { university_id: u, program_code: 'bachelor-en', term })).body.id as number;
    const [a, b] = [await start(shut.term), await start(next.term)];
    await put(u, [live({ intakes: [{ ...shut, close: addDays(today, -1) }, next] })]);
    await refreshDrafts(env, u);
    expect((await get(s.c, a)).term).toBe(shut.term);
    expect((await get(s.c, b)).term).toBe(next.term);
    expect(await notices(s.id)).toEqual([]);
  });
});

describe('what is still needed', () => {
  it('names each paper once, with every application that waits for it', async () => {
    const s = await person({ email: `s${++n}@example.com` });
    await (await profileStmt(env, s.id, sampleStudent())).run();
    const both = { docs: [{ type: 'passport', required: true, note: { uz: 'Rangli' } }, { type: 'school_diploma', required: true, translate: ['en', 'ko'] }] };
    const english = { docs: [{ type: 'passport', required: true }, { type: 'school_diploma', required: true, translate: ['en'] }, { type: 'cv', required: true }] };
    const a = await apply(s.c, await uni({ programs: [live({ ...both, intakes: [{ term: month(200), close: addDays(today, 60), sure: true }] })] }));
    const b = await apply(s.c, await uni({ programs: [live({ ...english, intakes: [{ term: month(200), close: addDays(today, 40), sure: true }] })] }));
    const needed = async () => (await s.c('GET', '/applications/needed')).body.needed as Needed[];
    const list = await needed();
    const line = (key: string) => list.filter((n) => n.key === key).map((n) => ({ langs: n.langs, state: n.state, for: n.for.map((x) => x.from.id) }));
    // The one that closes first comes first.
    expect(line('passport:main')).toEqual([{ langs: undefined, state: 'missing', for: [b, a] }]);
    expect(list.find((n) => n.key === 'passport:main')!.for.map((x) => x.note?.uz)).toEqual([undefined, 'Rangli']);
    // An English translation serves both.
    expect(line('school_diploma:translation')).toEqual([{ langs: ['en'], state: 'missing', for: [b, a] }]);
    expect(line('cv:main')).toEqual([{ langs: undefined, state: 'missing', for: [b] }]);
    expect(list.every((n) => n.for[0].from.university.name)).toBe(true);

    // A Korean one serves only the university that takes it.
    await doc(s.id, 'school_diploma', 'translation', 'ko');
    expect((await needed()).filter((n) => n.key === 'school_diploma:translation').map((n) => [n.langs?.join(), n.state, n.for[0].from.id])).toEqual([['en', 'missing', b], ['en,ko', 'uploaded', a]]);
    expect((await staff.c('GET', '/applications/needed')).status).toBe(403);
  });
});

describe('sending', () => {
  it('a full one is sent, takes a snapshot and waits for staff', async () => {
    const s = await ready();
    const id = await apply(s.c, await uni());
    expect((await get(s.c, id)).blocks).toEqual([]);
    expect((await s.c('POST', `/applications/${id}/submit`)).status).toBe(200);
    const a = await get(s.c, id);
    expect(a).toMatchObject({ status: 'submitted', turn: 'staff', docs: { done: 7, total: 7 }, staff: null, expected_on: addDays(today, 90) });
    expect(a.line.find((x) => x.state === 'now')).toMatchObject({ key: 'submitted', due: addWorkDays(today, 2) });
    const row = await one('SELECT snapshot, needs, check_due, send_due FROM applications WHERE id = ?', id);
    expect(row.snapshot).not.toContain('KARIMOVA');
    expect(row.check_due).toBe(addWorkDays(today, 2));
    expect(row.send_due).toBe(addWorkDays(addWorkDays(today, 2), 3));
    expect(await many('SELECT key FROM application_docs WHERE application_id = ?', id)).toHaveLength(7);
    // The admins hear of it, the student gets a confirmation.
    expect(await one(`SELECT link FROM notifications WHERE user_id = ? AND kind = 'new_application' ORDER BY id DESC`, admin.id)).toEqual({ link: `/staff/queue/${id}` });
    expect(await one(`SELECT json_extract(params, '$.status') s FROM notifications WHERE user_id = ?`, s.id)).toEqual({ s: 'submitted' });
    // Later changes of the profile do not change what was sent.
    await (await profileStmt(env, s.id, sampleStudent({ school: { name: 'S', end_year: 2027, finished: false, years: 11, grade: 5, scale: '5' } }))).run();
    expect((await get(s.c, id)).docs).toEqual({ done: 7, total: 7 });
  });

  it('our days for submitting count from when the university takes applications', async () => {
    const s = await ready();
    const open = addDays(today, 40);
    const id = await apply(s.c, await uni({ programs: [live({ intakes: [{ term: month(200), open, close: addDays(today, 90), sure: true, proof: sure() }] })] }));
    const due = async () => one('SELECT check_due, send_due FROM applications WHERE id = ?', id);
    await s.c('POST', `/applications/${id}/submit`);
    // The papers are checked at once all the same.
    expect(await due()).toEqual({ check_due: addWorkDays(today, 2), send_due: addWorkDays(open, 2 + 3) });
    await staff.c('POST', `/applications/${id}/status`, { status: 'preparing' });
    expect((await due()).send_due).toBe(addWorkDays(open, 3));
  });

  it('our staff see what the student has changed since', async () => {
    const s = await ready();
    const id = await apply(s.c, await uni());
    await s.c('POST', `/applications/${id}/submit`);
    expect((await get(staff.c, id)).changed).toEqual([]);
    const { profile } = (await s.c('GET', '/profile')).body;
    // A wish is nothing the university has on its form.
    await s.c('PATCH', '/profile', { goals: { ...profile.goals, budget: 1234 } });
    expect((await get(staff.c, id)).changed).toEqual([]);
    await s.c('PATCH', '/profile', { person: { passport_no: 'AC7654321', phone: '+998 90 765 43 21' }, certs: [] });
    expect((await get(staff.c, id)).changed).toEqual(['person.passport_no', 'person.phone', 'certs']);
    expect((await get(s.c, id)).changed).toEqual([]);
    // Over: nobody has to tell the university any more.
    expect((await get(admin.c, id)).changed).toHaveLength(3);
    await s.c('POST', `/applications/${id}/withdraw`, {});
    expect((await get(admin.c, id)).changed).toEqual([]);
  });

  it('cannot send after the closing day', async () => {
    const s = await ready();
    // It ends with the day there: late in the evening in Tashkent it is tomorrow in Seoul already.
    const last = todayIn('Asia/Seoul');
    const u = await uni({ programs: [live({ intakes: [{ term: month(200), close: last, sure: true }, { term: month(400), close: addDays(today, 200), sure: false }] })] });
    const id = await apply(s.c, u);
    // The closing day itself still counts, although our own last day has passed.
    expect((await get(s.c, id)).blocks).toEqual([]);
    // Nine in the evening in Tashkent, still the same day here; there the next one has begun.
    vi.useFakeTimers({ now: Date.parse(`${last}T16:00:00Z`), toFake: ['Date'] });
    try {
      const a = await get(s.c, id);
      expect(a.blocks).toEqual(['closed']);
      expect(a.intakes.map((i) => i.term)).toEqual([month(400)]);
      expect((await s.c('POST', `/applications/${id}/submit`)).body).toMatchObject({ error: 'blocked', blocks: ['closed'] });
    } finally {
      vi.useRealTimers();
    }
  });

  it('moves on to the next round for the same start', async () => {
    const s = await ready();
    const rounds = [addDays(today, 90), addDays(today, 20)].map((close) => ({ term: month(200), close, sure: true }));
    const u = await uni({ programs: [live({ intakes: rounds })] });
    const id = await apply(s.c, u);
    expect((await get(s.c, id)).close_on).toBe(addDays(today, 20));
    const later = await ready();
    const waits = await apply(later.c, u);
    await later.c('POST', `/applications/${waits}/submit`);
    await staff.c('POST', `/applications/${waits}/status`, { status: 'fix', note: 'Yangi skan kerak' });
    vi.useFakeTimers({ now: Date.now() + 30 * 86400_000, toFake: ['Date'] });
    try {
      const a = await get(s.c, id);
      expect(a).toMatchObject({ close_on: addDays(today, 90), blocks: [], intakes: [] });
      await refreshDrafts(env, u);
      expect(await one('SELECT close_on FROM applications WHERE id = ?', id)).toEqual({ close_on: addDays(today, 90) });
      // The first round closed while the student was fixing a document: the next one is still open.
      expect(await get(later.c, waits)).toMatchObject({ status: 'fix', close_on: addDays(today, 90), blocks: [] });
      expect((await later.c('POST', `/applications/${waits}/submit`)).status).toBe(200);
      expect(await one('SELECT close_on FROM applications WHERE id = ?', waits)).toEqual({ close_on: addDays(today, 90) });
    } finally {
      vi.useRealTimers();
    }
  });

  it('a double press sends once', async () => {
    const s = await ready();
    const id = await apply(s.c, await uni());
    const res = await Promise.all([1, 2, 3].map(() => s.c('POST', `/applications/${id}/submit`)));
    expect(res.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    expect(await many(`SELECT 1 FROM events WHERE application_id = ? AND status = 'submitted'`, id)).toHaveLength(1);
    expect(await many('SELECT 1 FROM application_docs WHERE application_id = ?', id)).toHaveLength(7);
  });

  it("goes straight to the student's manager", async () => {
    const s = await ready({ manager: staff.id });
    const id = await apply(s.c, await uni());
    await s.c('POST', `/applications/${id}/submit`);
    expect((await get(s.c, id)).staff).toMatchObject({ id: staff.id });
  });

  it('a paper that is deleted, replaced or rejected at that very moment stops it, also when it is sent once more', async () => {
    const CHANGED = { status: 409, body: { error: 'changed' } };
    const photo = (set: string) => async (id: number) => env.DB.prepare(`UPDATE documents SET ${set} WHERE id = ?`).bind(id).run();
    const ways: ((id: number, user: number) => Promise<unknown>)[] = [
      (id) => env.DB.prepare('DELETE FROM documents WHERE id = ?').bind(id).run(),
      async (id, user) => photo(`replaced_by = ${await doc(user, 'photo')}`)(id),
      photo(`status = 'rejected'`),
    ];
    for (const way of ways) {
      const s = await ready();
      const id = await apply(s.c, await uni());
      const send = () => s.c('POST', `/applications/${id}/submit`);
      expect(await meanwhile(() => way(s.docs['photo:main'], s.id), send)).toEqual(CHANGED);
      expect(await get(s.c, id)).toMatchObject({ status: 'draft' });
      expect(await many('SELECT 1 FROM application_docs WHERE application_id = ?', id)).toEqual([]);
    }
    const s = await ready();
    const id = await apply(s.c, await uni());
    const send = () => s.c('POST', `/applications/${id}/submit`);
    expect((await send()).status).toBe(200);
    await admin.c('POST', `/applications/${id}/status`, { status: 'fix', note: 'Rasmni tekshiring' });
    expect(await meanwhile(() => ways[2](s.docs['photo:main'], s.id), send)).toEqual(CHANGED);
    expect(await get(s.c, id)).toMatchObject({ status: 'fix', blocks: ['documents'] });
  });

  it('works for a university whose documents and dates nobody knows yet', async () => {
    const s = await ready();
    const id = await apply(s.c, await uni({ programs: [live({ docs: [], intakes: [], routes: [{ kind: 'any', proof: { state: 'unknown', src: -1, at: '' } }] })] }));
    expect(await get(s.c, id)).toMatchObject({ blocks: [], close_on: null, send_by: null, term: '' });
    expect((await s.c('POST', `/applications/${id}/submit`)).status).toBe(200);
  });
});

describe('documents and applications', () => {
  it('a rejected document sends the application back and a new version returns it', async () => {
    const s = await ready();
    const id = await apply(s.c, await uni());
    await s.c('POST', `/applications/${id}/submit`);
    const old = s.docs['photo:main'];
    // What the document route does when staff reject it:
    const ctx = { env, get: () => ({ id: staff.id, role: 'staff' }) } as never;
    const { stmts } = await docRejected(ctx, { id: old, user_id: s.id, type: 'photo', reason: 'Yuz ko‘rinmayapti' });
    await env.DB.batch([env.DB.prepare(`UPDATE documents SET status = 'rejected', reason = 'Yuz ko‘rinmayapti' WHERE id = ?`).bind(old), ...stmts]);
    let a = await get(s.c, id);
    expect(a.events.at(-1)).toMatchObject({ kind: 'status', status: 'fix', doc: 'photo', note: 'Yuz ko‘rinmayapti', by: { id: staff.id } });
    expect(a).toMatchObject({ status: 'fix', turn: 'student', blocks: ['documents'] });
    expect(a.items.find((i) => i.key === 'photo:main')).toMatchObject({ state: 'rejected', reason: 'Yuz ko‘rinmayapti' });
    expect((await s.c('POST', `/applications/${id}/submit`)).status).toBe(409);
    // The list names it, so that the home page can say what to replace.
    const back = async () => (await s.c('GET', '/applications')).body.applications[0].back;
    expect(await back()).toMatchObject({ key: 'photo:main', type: 'photo', state: 'rejected' });

    const fresh = await doc(s.id, 'photo');
    await env.DB.batch([env.DB.prepare('UPDATE documents SET replaced_by = ? WHERE id = ?').bind(fresh, old), ...docReplaced(env.DB, old, fresh)]);
    a = await get(s.c, id);
    expect(a.items.find((i) => i.key === 'photo:main')).toMatchObject({ state: 'uploaded', doc_id: fresh });
    expect(await back()).toBeUndefined();
    expect((await s.c('POST', `/applications/${id}/submit`)).status).toBe(200);
    a = await get(s.c, id);
    expect(a.status).toBe('submitted');
    // The earlier version stays on record.
    expect(await many('SELECT document_id, replaced_at IS NULL AS now FROM application_docs WHERE application_id = ? AND key = ? ORDER BY id', id, 'photo:main')).toEqual([
      { document_id: old, now: 0 }, { document_id: fresh, now: 1 },
    ]);
    // Whoever sent it back hears that it has been put right, and not somebody who has never seen it.
    expect(await many(`SELECT user_id FROM notifications WHERE kind = 'fixed' AND link = ?`, `/staff/queue/${id}`)).toEqual([{ user_id: staff.id }]);
  });

  it('a better version uploaded while we check is taken at once; a sent application keeps what was sent', async () => {
    const s = await ready();
    const [a, b] = [await apply(s.c, await uni()), await apply(s.c, await uni())];
    for (const id of [a, b]) await s.c('POST', `/applications/${id}/submit`);
    await staff.c('POST', `/applications/${b}/status`, { status: 'sent' });
    const old = s.docs['language_cert:main'];
    const fresh = await doc(s.id, 'language_cert');
    await env.DB.batch([env.DB.prepare('UPDATE documents SET replaced_by = ? WHERE id = ?').bind(fresh, old), ...docReplaced(env.DB, old, fresh)]);
    const cert = async (id: number) => (await get(s.c, id)).items.find((i) => i.type === 'language_cert')!.doc_id;
    expect(await cert(a)).toBe(fresh);
    expect(await cert(b)).toBe(old);
  });
});

describe('our staff', () => {
  const sent = async (over = {}) => {
    const s = await ready(over);
    const id = await apply(s.c, await uni());
    await s.c('POST', `/applications/${id}/submit`);
    return { ...s, app: id };
  };
  const step = (id: number, body: object, c = staff.c) => c('POST', `/applications/${id}/status`, body);

  it('take it through to the answer, and every step reaches the student', async () => {
    const s = await sent();
    expect((await step(s.app, { status: 'preparing' })).status).toBe(200);
    expect(await get(s.c, s.app)).toMatchObject({ status: 'preparing', staff: { id: staff.id } });
    await step(s.app, { status: 'sent', expected_on: addDays(today, 40), number: 'A-77' });
    await step(s.app, { status: 'review' });
    await step(s.app, { status: 'interview', interview_at: '2027-02-10T06:00:00.000Z', interview_place: 'Zoom' });
    expect(await get(s.c, s.app)).toMatchObject({ interview_at: '2027-02-10 06:00:00', interview_place: 'Zoom', turn: 'student' });
    await step(s.app, { status: 'accepted', offer_until: addDays(today, 100), note: '100% grant' });
    const a = await get(s.c, s.app);
    expect(a).toMatchObject({ status: 'accepted', offer_until: addDays(today, 100), number: 'A-77', marks: [] });
    expect(a.events.filter((e) => e.kind === 'status').map((e) => e.status)).toEqual(['submitted', 'preparing', 'sent', 'review', 'interview', 'accepted']);
    const told = await many(`SELECT json_extract(params, '$.status') s, json_extract(params, '$.date') date, link FROM notifications WHERE user_id = ? AND kind = 'status' ORDER BY id`, s.id);
    expect(told.map((x) => [x.s, x.date])).toEqual([['submitted', null], ['preparing', null], ['sent', addDays(today, 40)], ['review', null], ['interview', null], ['accepted', addDays(today, 100)]]);
    expect(told[0].link).toBe(`/apps/${s.app}`);
    expect((await s.c('POST', `/applications/${s.app}/offer`, { accept: true })).status).toBe(200);
    expect((await get(s.c, s.app)).status).toBe('enrolled');
    expect((await s.c('POST', `/applications/${s.app}/offer`, { accept: false })).status).toBe(409);
  });

  it('an unusual move needs a note', async () => {
    const s = await sent();
    expect((await step(s.app, { status: 'accepted' })).body.error).toBe('required:note');
    expect((await step(s.app, { status: 'accepted', note: 'Telefon orqali aytishdi' })).status).toBe(200);
    expect((await get(s.c, s.app)).events.at(-1)).toMatchObject({ status: 'accepted', unusual: true });
    expect((await step(s.app, { status: 'draft', note: 'x' })).status).toBe(400);
    expect((await step(s.app, { status: 'king', note: 'x' })).status).toBe(400);
    expect((await step(s.app, { status: 'accepted', note: 'yana' })).status).toBe(409);
  });

  it('send it back asking for one more document', async () => {
    const s = await sent();
    expect((await step(s.app, { status: 'fix' })).body.error).toBe('required:note');
    await step(s.app, { status: 'fix', note: 'Tibbiy ma’lumotnoma kerak', ask: [{ type: 'medical', note: 'Forma 086' }] });
    const a = await get(s.c, s.app);
    expect(a.items.find((i) => i.type === 'medical')).toMatchObject({ state: 'missing', required: true, note: { uz: 'Forma 086' } });
    expect(a.blocks).toEqual(['documents']);
    await doc(s.id, 'medical');
    expect((await s.c('POST', `/applications/${s.app}/submit`)).status).toBe(200);
    expect((await get(s.c, s.app)).docs).toEqual({ done: 8, total: 8 });
  });

  it('one thing more can be asked for while the student still looks for the first', async () => {
    const s = await sent();
    await step(s.app, { status: 'sent' });
    await step(s.app, { status: 'fix', note: 'Familiyangizni to‘liq yozing', ask: [{ type: 'recommendation' }] });
    expect((await step(s.app, { status: 'fix', from: 'fix', ask: [{ type: 'medical' }] })).status).toBe(200);
    const a = await get(s.c, s.app);
    expect(a.items.filter((i) => i.state === 'missing' && i.required && !i.later).map((i) => i.type)).toEqual(['recommendation', 'medical']);
    expect(a.events.filter((e) => e.status === 'fix').map((e) => e.unusual)).toEqual([false, false]);
    // Words alone will do as well, but not a second press on the first request.
    expect((await step(s.app, { status: 'fix', from: 'fix' })).body.error).toBe('required:note');
    expect((await step(s.app, { status: 'fix', from: 'fix', note: 'Rasm foni oq bo‘lsin' })).status).toBe(200);
    for (const from of [undefined, 'sent']) expect((await step(s.app, { status: 'fix', from, note: 'Familiyangizni to‘liq yozing', ask: [{ type: 'medical' }] })).status).toBe(409);
    expect(await many(`SELECT 1 FROM notifications WHERE user_id = ? AND kind = 'status' AND json_extract(params, '$.status') = 'fix'`, s.id)).toHaveLength(3);
  });

  it('the student has to read why: a note that only we can see is not enough', async () => {
    const s = await sent();
    const secret = { note: 'Har kuni qo‘ng‘iroq qiladi', public: false };
    for (const status of ['fix', 'rejected']) expect((await step(s.app, { status, ...secret })).body.error, status).toBe('required:note');
    expect((await get(s.c, s.app)).status).toBe('submitted');
    // The papers that are asked for speak for themselves, and other steps can do without a word.
    expect((await step(s.app, { status: 'fix', ask: [{ type: 'medical' }], ...secret })).status).toBe(200);
    expect((await step(s.app, { status: 'preparing', ...secret })).status).toBe(200);
  });

  it('a fix the university asked for goes back to «preparing», not to the start', async () => {
    const s = await sent();
    await step(s.app, { status: 'sent' });
    await step(s.app, { status: 'fix', note: 'Bank ma’lumotnomasi eskirgan' });
    await s.c('POST', `/applications/${s.app}/submit`);
    expect((await get(s.c, s.app)).status).toBe('preparing');
  });

  it('an interview needs a time; a wrong day is refused', async () => {
    const s = await sent();
    await step(s.app, { status: 'sent' });
    expect((await step(s.app, { status: 'interview' })).body.error).toBe('required:interview_at');
    expect((await step(s.app, { status: 'review', expected_on: '2027-02-31' })).body.error).toBe('invalid:expected_on');
  });

  it('private notes stay private', async () => {
    const s = await sent();
    await staff.c('POST', `/applications/${s.app}/notes`, { note: 'Faqat bizga', public: false });
    await staff.c('POST', `/applications/${s.app}/notes`, { note: 'Talabaga ham', public: true });
    await step(s.app, { status: 'preparing', note: 'Ichki', public: false });
    const seen = JSON.stringify(await get(s.c, s.app));
    expect(seen).toContain('Talabaga ham');
    expect(seen).not.toContain('Faqat bizga');
    expect(seen).not.toContain('Ichki');
    expect(JSON.stringify(await get(staff.c, s.app))).toContain('Faqat bizga');
    const told = JSON.stringify(await many('SELECT params FROM notifications WHERE user_id = ?', s.id));
    expect(told).not.toContain('Ichki');
  });

  it('what a letter seems to say is only for our staff', async () => {
    const s = await sent();
    await addLetter(env, { studentId: s.id, applicationId: s.app, source: 'mail', from: 'office@example.edu', subject: 'Result', body: 'Dear Malika', files: [], suggested: 'accepted' });
    expect((await get(s.c, s.app)).letters).toMatchObject([{ suggested: null }]);
    expect((await get(staff.c, s.app)).letters).toMatchObject([{ suggested: 'accepted' }]);
  });

  it('fields change without a step, and the keeper changes hands', async () => {
    const s = await sent();
    const other = await person({ email: `x${++n}@example.com`, role: 'staff', name: 'Boshqa' });
    expect((await staff.c('PATCH', `/applications/${s.app}/work`, { staff_id: staff.id, tracking: 'EE123', courier: 'EMS' })).status).toBe(200);
    expect(await get(s.c, s.app)).toMatchObject({ staff: { id: staff.id }, post: { courier: 'EMS', tracking: 'EE123' } });
    // Now it is not the other one's business any more.
    expect((await other.c('GET', `/applications/${s.app}`)).status).toBe(404);
    expect((await staff.c('PATCH', `/applications/${s.app}/work`, { staff_id: other.id })).status).toBe(200);
    expect((await staff.c('GET', `/applications/${s.app}`)).status).toBe(404);
    expect((await admin.c('PATCH', `/applications/${s.app}/work`, { staff_id: s.id })).status).toBe(400);
  });

  it('whoever is switched off at that very moment keeps nothing: it stays open to all', async () => {
    const leaver = async () => {
      const who = await person({ email: `x${++n}@example.com`, role: 'staff' });
      return { ...who, off: () => env.DB.prepare('UPDATE users SET active = 0 WHERE id = ?').bind(who.id).run() };
    };
    const keeper = (id: number) => one('SELECT status, staff_id FROM applications WHERE id = ?', id);
    const [manager, colleague, next] = [await leaver(), await leaver(), await leaver()];

    const s = await ready({ manager: manager.id });
    const id = await apply(s.c, await uni());
    expect((await meanwhile(manager.off, () => s.c('POST', `/applications/${id}/submit`))).status).toBe(200);
    expect(await keeper(id)).toEqual({ status: 'submitted', staff_id: null });
    expect((await meanwhile(colleague.off, () => step(id, { status: 'preparing' }, colleague.c))).status).toBe(200);
    expect(await keeper(id)).toEqual({ status: 'preparing', staff_id: null });
    expect((await meanwhile(next.off, () => admin.c('PATCH', `/applications/${id}/work`, { staff_id: next.id }))).status).toBe(200);
    expect(await keeper(id)).toEqual({ status: 'preparing', staff_id: null });
  });

  it('two people cannot take the same step twice', async () => {
    const s = await sent();
    const res = await Promise.all([step(s.app, { status: 'preparing' }), step(s.app, { status: 'preparing' }, admin.c)]);
    expect(res.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it('a mistaken end can be reopened, unless a newer one took its place', async () => {
    const s = await ready();
    const u = await uni();
    const id = await apply(s.c, u);
    await s.c('POST', `/applications/${id}/submit`);
    expect((await s.c('POST', `/applications/${id}/withdraw`)).status).toBe(200);
    expect(await one(`SELECT kind, json_extract(params, '$.status') s FROM notifications WHERE user_id = ? ORDER BY id DESC`, admin.id)).toEqual({ kind: 'student_step', s: 'withdrawn' });
    const again = await apply(s.c, u);
    expect(again).not.toBe(id);
    expect((await step(id, { status: 'submitted', note: 'adashib' }, admin.c)).body.error).toBe('duplicate');
    await s.c('DELETE', `/applications/${again}`);
    expect((await step(id, { status: 'submitted', note: 'adashib' }, admin.c)).status).toBe(200);
  });
});

describe('to a university the student applies to themselves', () => {
  const own = (over = {}) => uni({ submit: 'portal', ...over });
  const mark = (c: Client, id: number, from: string, to: string, more = {}) => c('POST', `/applications/${id}/mark`, { from, to, ...more });
  const step = (id: number, body: object) => staff.c('POST', `/applications/${id}/status`, body);
  /** Our staff have checked it: now it is up to the student. */
  const checked = async (over = {}, u = own()) => {
    const s = await ready(over);
    const id = await apply(s.c, await u);
    await s.c('POST', `/applications/${id}/submit`);
    expect((await step(id, { status: 'preparing' })).status).toBe(200);
    return { ...s, app: id };
  };
  const sent = async (over = {}) => {
    const s = await checked(over);
    expect(await mark(s.c, s.app, 'preparing', 'sent')).toEqual({ status: 200, body: { ok: true, status: 'sent' } });
    return s;
  };
  const row = (id: number) => one('SELECT * FROM applications WHERE id = ?', id);

  it('a draft says who sends it, where and what that costs, as the catalog has it today', async () => {
    const s = await ready();
    const u = await own({ programs: [live({
      apply_url: 'https://apply.example.edu/ba', fees: [{ kind: 'application', min: 70_000, max: 70_000, currency: 'KRW', per: 'once', year: 2027, proof: sure() }],
      docs: [{ type: 'passport', required: true }, { type: 'school_diploma', required: true, original: true }],
    })] });
    const id = await apply(s.c, u);
    expect(await get(s.c, id)).toMatchObject({
      university: { submit: 'portal' }, program: { method: 'portal' }, turn: 'student', blocks: [], number: '', marks: ['sent'],
      apply: { url: 'https://apply.example.edu/ba', fee: { amount: 70_000, currency: 'KRW' }, originals: true },
    });
    await env.DB.prepare(`UPDATE institutions SET submit = 'cabinet' WHERE id = ?`).bind(u).run();
    expect(await get(s.c, id)).toMatchObject({ university: { submit: 'cabinet' }, marks: [] });
    // Where the programme names no page of its own there is the one of the university; what is not known is not said to be free.
    const plain = await apply(s.c, await own());
    expect((await get(s.c, plain)).apply).toEqual({ url: 'https://example.edu', fee: null, originals: false });
  });

  it('goes the whole way by the student’s own marks, with our check in between', async () => {
    const s = await ready({ manager: staff.id });
    const id = await apply(s.c, await own({ programs: [live({ docs: [{ type: 'passport', required: true }, { type: 'school_diploma', required: true, original: true }] })] }));
    expect((await s.c('POST', `/applications/${id}/submit`)).body).toEqual({ ok: true, status: 'submitted' });
    // We check it, and that is all we do: there is no day by which we would submit it.
    expect(await row(id)).toMatchObject({ status: 'submitted', check_due: addWorkDays(today, 2), send_due: null, sent_at: null });
    await step(id, { status: 'preparing' });
    expect(await row(id)).toMatchObject({ status: 'preparing', send_due: null });
    const a = await get(s.c, id);
    expect(a).toMatchObject({ status: 'preparing', turn: 'student', marks: ['sent'] });
    expect(a.line.find((x) => x.state === 'now')).toMatchObject({ key: 'preparing', due: addDays(today, 60) });
    expect((await get(staff.c, id)).due).toBeNull();

    expect((await mark(s.c, id, 'preparing', 'sent', { number: ' A-77 ' })).body).toEqual({ ok: true, status: 'sent' });
    expect(await get(s.c, id)).toMatchObject({ status: 'sent', turn: 'university', number: 'A-77', expected_on: addDays(today, 90), marks: ['sent', 'mailed', 'review', 'fix', 'interview', 'waitlist', 'accepted', 'rejected'] });
    await mark(s.c, id, 'sent', 'mailed', { courier: 'EMS', tracking: 'EE123' });
    await mark(s.c, id, 'mailed', 'review');
    expect((await mark(s.c, id, 'review', 'fix')).body.error).toBe('required:asked');
    await mark(s.c, id, 'review', 'fix', { note: 'Yangi bank ma’lumotnomasi' });
    // It lies with the student and the university: nothing of it is sent to us.
    expect(await get(s.c, id)).toMatchObject({ status: 'fix', blocks: [] });
    expect((await s.c('POST', `/applications/${id}/submit`)).body.error).toBe('you_send');
    await mark(s.c, id, 'fix', 'review');
    await mark(s.c, id, 'review', 'interview', { interview_at: `${addDays(today, 20)}T06:00:00.000Z`, interview_place: 'Zoom' });
    expect(await get(s.c, id)).toMatchObject({ status: 'interview', interview_at: `${addDays(today, 20)} 06:00:00`, interview_place: 'Zoom' });
    await mark(s.c, id, 'interview', 'accepted', { offer_until: addDays(today, 100) });
    expect(await get(s.c, id)).toMatchObject({ status: 'accepted', offer_until: addDays(today, 100), post: { courier: 'EMS', tracking: 'EE123' } });
    expect((await row(id)).decided_at).toBeTruthy();
    expect((await s.c('POST', `/applications/${id}/offer`, { accept: true })).status).toBe(200);
    expect(await get(s.c, id)).toMatchObject({ status: 'enrolled', marks: [] });

    const steps = (await get(staff.c, id)).events.filter((e) => e.kind === 'status').map((e) => [e.status, e.by?.id === s.id, e.note]);
    expect(steps).toEqual([
      ['submitted', true, ''], ['preparing', false, ''], ['sent', true, ''], ['mailed', true, ''], ['review', true, ''], ['fix', true, 'Yangi bank ma’lumotnomasi'],
      ['review', true, ''], ['interview', true, ''], ['accepted', true, ''], ['enrolled', true, ''],
    ]);
    // Nobody is told what they have done themselves; whoever takes care of the student is, without a mail.
    const told = (who: number, kind: string) => many(`SELECT json_extract(params, '$.status') s, json_extract(params, '$.own') own, mail FROM notifications WHERE user_id = ? AND kind = ? AND link LIKE '%/${id}' ORDER BY id`, who, kind);
    expect((await told(s.id, 'status')).map((x) => x.s)).toEqual(['submitted', 'preparing']);
    const heard = await told(staff.id, 'student_step');
    expect(heard.map((x) => x.s)).toEqual(['sent', 'mailed', 'review', 'fix', 'review', 'interview', 'accepted', 'enrolled']);
    expect(heard.slice(0, -1).every((x) => x.mail === 0 && x.own === 1)).toBe(true);
  });

  it('is told, when it is ready, that and by when they have to submit it', async () => {
    const told = async (id: number) => JSON.parse((await one(`SELECT params FROM notifications WHERE user_id = ? AND kind = 'status' ORDER BY id DESC`, id)).params);
    expect(await told((await checked()).id)).toMatchObject({ status: 'preparing', own: 2, date: addDays(today, 60) });
    // By post, and nobody has announced the day yet.
    const by = own({ programs: [live({ method: 'post', intakes: [{ term: month(200), open: null, close: addDays(today, 60), sure: false, proof: sure() }] })] });
    expect(await told((await checked({}, by)).id)).toMatchObject({ status: 'preparing', own: 1, date: addDays(today, 60), about: 1 });
    // To a partner nothing is left to the student.
    const s = await ready();
    const id = await apply(s.c, await uni());
    await s.c('POST', `/applications/${id}/submit`);
    await step(id, { status: 'preparing' });
    expect(await told(s.id)).toEqual({ uni: expect.any(String), status: 'preparing' });
  });

  it('handed back to them, nothing counts as submitted, however much was marked by mistake', async () => {
    const s = await sent();
    await mark(s.c, s.app, 'sent', 'review');
    await mark(s.c, s.app, 'review', 'fix', { note: 'Rasm' });
    expect((await step(s.app, { status: 'preparing', note: 'Boshqasi bilan adashtirgan' })).status).toBe(200);
    // So they are reminded of the last day again, and have nothing to mark but that it is submitted.
    const a = await get(s.c, s.app);
    expect(a).toMatchObject({ status: 'preparing', turn: 'student', marks: ['sent'] });
    expect(a.line.filter((x) => x.state !== 'done').map((x) => x.key)).toEqual(['preparing', 'sent', 'review', 'decision']);
    expect(await row(s.app)).toMatchObject({ sent_at: null, send_due: null, expected_on: addDays(today, 90) });
    const told = await one(`SELECT params FROM notifications WHERE user_id = ? AND kind = 'status' ORDER BY id DESC`, s.id);
    expect(JSON.parse(told.params)).toMatchObject({ status: 'preparing', date: addDays(today, 60), note: 'Boshqasi bilan adashtirgan' });
  });

  it('may have been submitted without us and without all the papers: what stood here then is kept', async () => {
    const s = await person({ email: `s${++n}@example.com`, name: 'Malika Karimova', manager: staff.id });
    await (await profileStmt(env, s.id, sampleStudent())).run();
    await doc(s.id, 'passport');
    const u = await own();
    const id = await apply(s.c, u);
    expect((await get(s.c, id)).blocks).toEqual(['documents']);
    expect((await mark(s.c, id, 'draft', 'sent', { day: addDays(today, -3), number: 'B-1' })).status).toBe(200);
    const a = await row(id);
    expect(a).toMatchObject({ status: 'sent', sent_at: `${addDays(today, -3)} 07:00:00`, submitted_at: null, app_number: 'B-1', staff_id: staff.id, close_on: addDays(today, 60), expected_on: addDays(today, 90) });
    expect(a.snapshot).toBeTruthy();
    expect(a.snapshot).not.toContain('KARIMOVA');
    expect(JSON.parse(a.uni)).toMatchObject({ submit: 'portal' });
    expect(await many('SELECT key FROM application_docs WHERE application_id = ?', id)).toHaveLength(1);
    const line = (await get(s.c, id)).line;
    expect(line.slice(0, 2)).toMatchObject([{ key: 'draft', state: 'done' }, { key: 'sent', state: 'now', at: `${addDays(today, -3)} 07:00:00` }]);
    // Later changes are changes here only: of the catalog, of the papers, of the profile.
    await env.DB.prepare(`UPDATE institutions SET submit = 'cabinet', data = json_remove(data, '$.programs[0].docs') WHERE id = ?`).bind(u).run();
    await doc(s.id, 'photo');
    expect(await get(s.c, id)).toMatchObject({ docs: { done: 1, total: 7 }, university: { submit: 'portal' } });
    await (await profileStmt(env, s.id, sampleStudent({ certs: [] }))).run();
    expect((await get(staff.c, id)).changed).toEqual(['certs']);
  });

  it('may be written down also while its university is not shown, or when the programme has left the catalog', async () => {
    for (const change of ['active = 0', `data = json_set(data, '$.programs', json('[]'))`]) {
      const s = await ready();
      const u = await own();
      const id = await apply(s.c, u);
      const { close_on, expected_on } = await get(s.c, id);
      await env.DB.prepare(`UPDATE institutions SET ${change} WHERE id = ?`).bind(u).run();
      expect(await get(s.c, id)).toMatchObject({ marks: ['sent'], university: { submit: 'portal' } });
      expect((await mark(s.c, id, 'draft', 'sent', { number: 'H-1' })).status).toBe(200);
      expect(await get(s.c, id)).toMatchObject({ status: 'sent', turn: 'university', number: 'H-1', blocks: [], close_on, expected_on });
    }
  });

  it('asks for no paper any more once it has been submitted, but for one that everybody brings later', async () => {
    const s = await person({ email: `s${++n}@example.com` });
    await (await profileStmt(env, s.id, sampleStudent())).run();
    const asks = { programs: [live({ docs: [{ type: 'passport', required: true }, { type: 'cv', required: true, later: true }] })] };
    const needed = async () => ((await s.c('GET', '/applications/needed')).body.needed as Needed[]).filter((x) => x.required).map((x) => [x.key, x.for[0].from.send_by]);
    const id = await apply(s.c, await own(asks));
    const by = (await get(s.c, id)).send_by;
    expect(await needed()).toEqual(expect.arrayContaining([['passport:main', by], ['cv:main', by]]));
    // The university has the passport, or asks the student for it.
    await mark(s.c, id, 'draft', 'sent');
    expect(await needed()).toEqual([['cv:main', null]]);
    await mark(s.c, id, 'sent', 'fix', { note: 'Pasport nusxasi' });
    expect(await needed()).toEqual([['cv:main', null]]);
  });

  it('belongs to the start and the round that were open on the day it was sent, also when that is marked later', async () => {
    const round = (term: string, close: number) => ({ term, open: null, close: addDays(today, close), result: addDays(today, close + 30), sure: true });
    const [spring, autumn] = [month(100), month(300)];
    const intakes = [round(spring, -20), round(spring, -5), round(autumn, 200)];
    const late = async (day: number, list = intakes, from: string | null = spring) => {
      const s = await ready();
      const id = await apply(s.c, await own({ programs: [live({ intakes: list })] }));
      expect((await get(s.c, id)).term).toBe(list === intakes ? autumn : spring);
      // Its start had closed, and it went on to the next one by itself.
      await env.DB.prepare('UPDATE applications SET moved_from = ? WHERE id = ?').bind(from, id).run();
      expect((await mark(s.c, id, 'draft', 'sent', { day: addDays(today, day) })).status).toBe(200);
      return row(id);
    };
    expect(await late(-8)).toMatchObject({ term: spring, moved_from: null, close_on: addDays(today, -5), expected_on: addDays(today, 25) });
    expect(await late(-30)).toMatchObject({ term: spring, close_on: addDays(today, -20), expected_on: addDays(today, 10) });
    expect(await late(-4)).toMatchObject({ term: autumn, close_on: addDays(today, 200) });
    expect(await late(-8, [round(spring, -5), round(spring, 40)], null)).toMatchObject({ term: spring, close_on: addDays(today, -5), expected_on: addDays(today, 25) });
    // No round is left: they had submitted it before they came here.
    expect(await late(-30, [round(spring, -20)], null)).toMatchObject({ term: spring, close_on: addDays(today, -20), expected_on: addDays(today, 10) });
    // Too late for our check, and in time for the university.
    expect(await late(0, [round(spring, 1), round(spring, 40)], null)).toMatchObject({ term: spring, close_on: addDays(today, 1), expected_on: addDays(today, 31) });
  });

  it('takes along what was brought while something was being corrected', async () => {
    const s = await ready();
    const id = await apply(s.c, await own());
    await s.c('POST', `/applications/${id}/submit`);
    await step(id, { status: 'fix', ask: [{ type: 'medical' }] });
    const before = (await row(id)).snapshot;
    const medical = await doc(s.id, 'medical');
    expect((await mark(s.c, id, 'fix', 'sent')).status).toBe(200);
    expect(await many('SELECT document_id AS id FROM application_docs WHERE application_id = ? AND replaced_at IS NULL', id)).toContainEqual({ id: medical });
    // Nobody waited for us to look at it again.
    expect((await row(id)).snapshot).not.toBe(before);
    const other = await ready();
    const waits = await apply(other.c, await own());
    await other.c('POST', `/applications/${waits}/submit`);
    expect((await mark(other.c, waits, 'submitted', 'sent')).status).toBe(200);
  });

  it('whatever was marked can be put right, and the history keeps it', async () => {
    const s = await sent();
    const id = s.app;
    expect((await mark(s.c, id, 'sent', 'sent', { day: addDays(today, -5), number: 'C-9' })).status).toBe(200);
    expect(await row(id)).toMatchObject({ status: 'sent', sent_at: `${addDays(today, -5)} 07:00:00`, app_number: 'C-9' });
    expect((await get(s.c, id)).events.at(-1)).toMatchObject({ kind: 'edit', status: null, note: 'app_number,sent_at', public: true });
    // The same once more changes nothing, and nobody hears of it.
    const all = (await get(s.c, id)).events.length;
    expect((await mark(s.c, id, 'sent', 'sent', { number: 'C-9' })).body).toEqual({ ok: true, status: 'sent' });
    expect((await get(s.c, id)).events).toHaveLength(all);

    await mark(s.c, id, 'sent', 'interview', { interview_at: `${addDays(today, 9)}T06:00:00.000Z`, interview_place: 'Zoom' });
    await mark(s.c, id, 'interview', 'accepted', { offer_until: addDays(today, 30) });
    await mark(s.c, id, 'accepted', 'rejected', { note: 'Adashib bosdim' });
    await mark(s.c, id, 'rejected', 'review');
    // Admitted after all: the day of the first time is not the day of this one.
    await mark(s.c, id, 'review', 'accepted');
    expect(await row(id)).toMatchObject({ status: 'accepted', offer_until: null });
    await mark(s.c, id, 'accepted', 'interview');
    // It is still ahead. Nobody has named the day of another one yet.
    expect(await row(id)).toMatchObject({ interview_at: `${addDays(today, 9)} 06:00:00`, interview_place: 'Zoom' });
    await env.DB.prepare('UPDATE applications SET interview_at = ? WHERE id = ?').bind(`${addDays(today, -9)} 06:00:00`, id).run();
    await mark(s.c, id, 'interview', 'review');
    await mark(s.c, id, 'review', 'interview');
    expect(await row(id)).toMatchObject({ status: 'interview', interview_at: null, interview_place: '' });
    // One thing more is asked for while the first is still looked for.
    await mark(s.c, id, 'interview', 'fix', { note: 'Diplom ilovasi' });
    expect((await mark(s.c, id, 'fix', 'fix', { note: 'Tavsiyanoma ham' })).status).toBe(200);
    expect((await get(s.c, id)).events.filter((e) => e.status === 'fix').map((e) => e.note)).toEqual(['Diplom ilovasi', 'Tavsiyanoma ham']);
  });

  it('refuses what cannot be, and says why', async () => {
    const s = await checked();
    const why = async (from: string, to: string, more = {}) => {
      const r = await mark(s.c, s.app, from, to, more);
      return [r.status, r.body.error];
    };
    for (const to of ['enrolled', 'declined', 'withdrawn', 'draft', 'preparing', 'king', undefined as never]) expect(await why('preparing', to), to).toEqual([400, 'invalid:to']);
    expect(await why('submitted', 'sent')).toEqual([409, 'changed']);
    // The university has not had it: it cannot have answered.
    for (const to of ['review', 'fix', 'accepted']) expect(await why('preparing', to, { note: 'x' }), to).toEqual([409, 'not_sent']);
    for (const day of [addDays(today, 1), addDays(today, -400), '2026-02-31', 'kecha']) expect(await why('preparing', 'sent', { day }), day).toEqual([400, 'invalid:day']);
    expect((await get(s.c, s.app)).status).toBe('preparing');
    expect(await why('preparing', 'sent')).toEqual([200, undefined]);
    expect(await why('sent', 'interview', { interview_at: 'ertaga' })).toEqual([400, 'invalid:interview_at']);
    expect(await why('sent', 'interview', { interview_at: '2099-01-01T06:00:00.000Z' })).toEqual([400, 'invalid:interview_at']);
    expect(await why('sent', 'accepted', { offer_until: '2099-01-01' })).toEqual([400, 'invalid:offer_until']);
    expect(await why('sent', 'fix', { note: '  ' })).toEqual([400, 'required:asked']);
    // Long words are cut, not refused.
    expect(await why('sent', 'review', { note: 'a'.repeat(5000), number: 'b'.repeat(500) })).toEqual([200, undefined]);
    expect((await get(s.c, s.app)).events.at(-1)!.note.length).toBeLessThanOrEqual(1000);
    expect((await get(s.c, s.app)).number).toHaveLength(80);
    // What has an ending of its own is over.
    await s.c('POST', `/applications/${s.app}/withdraw`);
    expect(await why('withdrawn', 'review')).toEqual([409, 'app_over']);
    // To a partner we hand it in, and its answer comes to us; so it is with the draft.
    const p = await ready();
    const id = await apply(p.c, await uni());
    expect((await mark(p.c, id, 'draft', 'sent')).body).toEqual({ error: 'we_send' });
    await p.c('POST', `/applications/${id}/submit`);
    expect(await mark(p.c, id, 'submitted', 'sent')).toEqual({ status: 409, body: { error: 'we_send' } });
  });

  it('one from before the two ways says nothing of them in its brief, and is the student’s own', async () => {
    const s = await checked();
    await env.DB.prepare(`UPDATE applications SET uni = json_remove(uni, '$.submit') WHERE id = ?`).bind(s.app).run();
    expect(await get(s.c, s.app)).toMatchObject({ university: { submit: 'portal' }, turn: 'student', marks: ['sent'] });
    const listed = async (filter: string) => (await staff.c('GET', `/staff/queue?filter=${filter}`)).body.applications.some((x: { id: number }) => x.id === s.app);
    expect([await listed('work'), await listed('student')]).toEqual([false, true]);
    expect((await mark(s.c, s.app, 'preparing', 'sent')).status).toBe(200);
  });

  it('two marks at the same moment: one of them counts', async () => {
    const s = await sent();
    const res = await meanwhile(() => mark(s.c, s.app, 'sent', 'review'), () => mark(s.c, s.app, 'sent', 'rejected'));
    expect(res).toEqual({ status: 409, body: { error: 'changed' } });
    expect(await get(s.c, s.app)).toMatchObject({ status: 'review' });
    // Our staff may be faster as well.
    const t = await sent();
    expect((await meanwhile(() => step(t.app, { status: 'accepted', note: 'Universitet qo‘ng‘iroq qildi' }), () => mark(t.c, t.app, 'sent', 'review'))).status).toBe(409);
    expect((await get(t.c, t.app)).status).toBe('accepted');
  });

  it('no more than 60 in an hour', async () => {
    const s = await sent();
    let [status, from, to] = [200, 'sent', 'review'];
    let count = 1;
    while (status === 200 && count < 100) {
      status = (await mark(s.c, s.app, from, to)).status;
      [from, to] = [to, from];
      count++;
    }
    expect([status, count]).toEqual([429, 61]);
  });

  it('our staff can put it right by hand, also a «sent» that never was', async () => {
    const s = await sent();
    expect((await step(s.app, { status: 'preparing', note: 'Hali topshirmagan ekan' })).status).toBe(200);
    expect(await row(s.app)).toMatchObject({ status: 'preparing', sent_at: null, send_due: null });
    expect(await get(s.c, s.app)).toMatchObject({ turn: 'student', marks: ['sent'] });
    await mark(s.c, s.app, 'preparing', 'sent');
    expect((await step(s.app, { status: 'accepted', offer_until: addDays(today, -2), note: 'Telefonda aytdi' })).status).toBe(200);
    // The student confirms the place at the university itself: whether it was in time is between the two.
    expect((await s.c('POST', `/applications/${s.app}/offer`, { accept: true })).status).toBe(200);
  });

  it('our staff mark nothing of it without saying why, as if they had handed it over', async () => {
    const s = await ready();
    const id = await apply(s.c, await own());
    await s.c('POST', `/applications/${id}/submit`);
    const why = async (body: object) => (await step(id, body)).body.error ?? '';
    expect(await why({ status: 'sent' })).toBe('required:note');
    // The check is ours, and so is what it finds.
    expect(await why({ status: 'fix', ask: [{ type: 'photo' }] })).toBe('');
    expect(await why({ status: 'preparing' })).toBe('');
    expect(await why({ status: 'sent' })).toBe('required:note');
    expect(await why({ status: 'sent', note: 'Telefonda aytdi', public: false })).toBe('');
    for (const status of ['review', 'waitlist', 'accepted']) expect(await why({ status }), status).toBe('required:note');
    expect(await why({ status: 'accepted', note: 'Xatini ko‘rsatdi' })).toBe('');
    expect(await why({ status: 'enrolled' })).toBe('required:note');
    // To a partner we hand it over ourselves, and hear the answers.
    const t = await ready();
    const theirs = await apply(t.c, await uni());
    await t.c('POST', `/applications/${theirs}/submit`);
    for (const status of ['preparing', 'sent', 'review', 'accepted']) expect((await step(theirs, { status })).status, status).toBe(200);
  });

  describe('a wrong first «sent»', () => {
    const back = (c: Client, id: number, from = 'sent') => mark(c, id, from, 'back');
    const steps = async (id: number) => (await many('SELECT status FROM events WHERE application_id = ? AND kind = \'status\' ORDER BY id', id)).map((e) => e.status);

    it('is taken back by the student alone: it was never there, the history keeps it and our staff hear of it', async () => {
      const s = await checked();
      await env.DB.prepare(`UPDATE events SET created_at = '2026-12-01 08:00:00' WHERE application_id = ?`).bind(s.app).run();
      const before = await row(s.app);
      await mark(s.c, s.app, 'preparing', 'sent', { day: addDays(today, -1) });
      expect(await get(s.c, s.app)).toMatchObject({ status: 'sent', undo: 'preparing' });
      // The number may be put right in between.
      await mark(s.c, s.app, 'sent', 'sent', { number: 'A-1' });
      expect((await back(s.c, s.app)).body).toEqual({ ok: true, status: 'preparing' });
      const { updated_at, ...now } = await row(s.app);
      expect(now).toEqual({ ...before, updated_at: undefined, app_number: 'A-1' });
      const a = await get(s.c, s.app);
      expect(a).toMatchObject({ status: 'preparing', turn: 'student', marks: ['sent'], undo: null });
      expect(a.line.filter((x) => x.state !== 'done').map((x) => x.key)).toEqual(['preparing', 'sent', 'review', 'decision']);
      expect(a.line.find((x) => x.key === 'preparing')!.at).toBe('2026-12-01 08:00:00');
      expect(await steps(s.app)).toEqual(['submitted', 'preparing', 'sent', 'preparing']);
      const told = JSON.parse((await one(`SELECT params FROM notifications WHERE user_id = ? AND kind = 'student_step' ORDER BY id DESC`, staff.id)).params);
      expect(noticeText('student_step', told, 'en')).toEqual({ title: `${told.uni}: not submitted after all`, body: 'Marked by the student: Malika Karimova' });
      // And the next time it is true.
      await mark(s.c, s.app, 'preparing', 'sent');
      expect(await get(s.c, s.app)).toMatchObject({ status: 'sent', undo: 'preparing', number: 'A-1' });
    });

    it('goes back to where it came from: nobody gets round our check that way', async () => {
      const s = await ready();
      const id = await apply(s.c, await own());
      const draft = await row(id);
      await mark(s.c, id, 'draft', 'sent');
      expect(await many('SELECT 1 FROM application_docs WHERE application_id = ?', id)).not.toEqual([]);
      // Whoever of us has taken it meanwhile hears of it, and is not led to a page that is the student's alone again.
      await staff.c('PATCH', `/applications/${id}/work`, { staff_id: staff.id });
      expect((await back(s.c, id)).body.status).toBe('draft');
      expect(await one(`SELECT kind, link FROM notifications WHERE user_id = ? ORDER BY id DESC`, staff.id)).toEqual({ kind: 'student_step', link: '/staff/queue' });
      const { updated_at, ...now } = await row(id);
      // What it takes from the catalog it takes anew every time.
      expect(now).toEqual({ ...draft, updated_at: undefined, uni: now.uni, program: now.program, expected_on: now.expected_on });
      expect(await many('SELECT 1 FROM application_docs WHERE application_id = ?', id)).toEqual([]);
      expect(await get(s.c, id)).toMatchObject({ status: 'draft', blocks: [], undo: null });
      // With us, and not yet checked: our days for it begin anew.
      await s.c('POST', `/applications/${id}/submit`);
      await env.DB.prepare(`UPDATE applications SET check_due = '2026-01-01' WHERE id = ?`).bind(id).run();
      await mark(s.c, id, 'submitted', 'sent');
      expect((await back(s.c, id)).body.status).toBe('submitted');
      expect(await row(id)).toMatchObject({ sent_at: null, check_due: addWorkDays(today, 2) });
      // Sent back by us: what we have asked for is still asked for.
      await step(id, { status: 'fix', note: 'Rasm xira', ask: [{ type: 'portfolio' }] });
      const { needs } = await row(id);
      await mark(s.c, id, 'fix', 'sent');
      expect((await back(s.c, id)).body.status).toBe('fix');
      expect(await row(id)).toMatchObject({ status: 'fix', sent_at: null, needs });
    });

    it('takes the versions along that have come since', async () => {
      const s = await sent();
      const old = (await one(`SELECT document_id AS id FROM application_docs WHERE application_id = ? AND key = 'passport:main' AND replaced_at IS NULL`, s.app)).id;
      const fresh = await doc(s.id, 'passport');
      await env.DB.prepare('UPDATE documents SET replaced_by = ? WHERE id = ?').bind(fresh, old).run();
      await back(s.c, s.app);
      expect(await many(`SELECT document_id AS id FROM application_docs WHERE application_id = ? AND key = 'passport:main' AND replaced_at IS NULL`, s.app)).toEqual([{ id: fresh }]);
    });

    it('stays once anything has happened, and where somebody else has marked it', async () => {
      const no = { status: 409, body: { error: 'changed' } };
      const s = await sent();
      expect(await back((await ready()).c, s.app)).toEqual({ status: 404, body: { error: 'not_found' } });
      expect((await back(staff.c, s.app)).status).toBe(403);
      expect(await back(s.c, s.app, 'preparing')).toEqual(no);
      // The university has answered, and that was wrong as well: from there we help.
      await mark(s.c, s.app, 'sent', 'review');
      expect(await back(s.c, s.app, 'review')).toEqual(no);
      await mark(s.c, s.app, 'review', 'sent');
      expect(await back(s.c, s.app)).toEqual(no);
      await mark(s.c, s.app, 'sent', 'fix', { note: 'Rasm' });
      await mark(s.c, s.app, 'fix', 'sent');
      expect(await back(s.c, s.app)).toEqual(no);
      expect(await get(s.c, s.app)).toMatchObject({ status: 'sent', undo: null });
      const t = await checked();
      await step(t.app, { status: 'sent', note: 'Telefonda aytdi' });
      expect(await back(t.c, t.app)).toEqual(no);
      // A partner's is not theirs to mark at all.
      const p = await ready();
      const id = await apply(p.c, await uni());
      await p.c('POST', `/applications/${id}/submit`);
      await step(id, { status: 'sent' });
      expect(await back(p.c, id)).toEqual({ status: 409, body: { error: 'we_send' } });
    });

    it('of twenty at once one counts, and a step of ours in the same moment is not lost', async () => {
      const s = await sent();
      const all = await Promise.all(Array.from({ length: 20 }, () => back(s.c, s.app)));
      expect(all.map((r) => r.status).sort()).toEqual([200, ...Array(19).fill(409)]);
      expect(await steps(s.app)).toEqual(['submitted', 'preparing', 'sent', 'preparing']);
      const t = await sent();
      const r = await meanwhile(() => step(t.app, { status: 'review', note: 'Telefonda aytdi' }), () => back(t.c, t.app));
      expect(r).toEqual({ status: 409, body: { error: 'changed' } });
      expect((await row(t.app)).status).toBe('review');
    });
  });
});

describe('who may', () => {
  it('an application of another student is not found', async () => {
    const [a, b] = [await ready(), await ready()];
    const id = await apply(a.c, await uni());
    await a.c('POST', `/applications/${id}/submit`);
    for (const [m, p, body] of [
      ['GET', '', undefined], ['PATCH', '', { major: 'x' }], ['DELETE', '', undefined], ['POST', '/submit', undefined], ['POST', '/withdraw', undefined],
      ['POST', '/offer', { accept: true }], ['POST', '/mark', { from: 'submitted', to: 'sent' }],
    ] as const) expect(await b.c(m, `/applications/${id}${p}`, body), `${m} ${p}`).toEqual({ status: 404, body: { error: 'not_found' } });
    expect((await b.c('GET', '/applications')).body.applications).toEqual([]);
    expect(((await a.c('GET', '/applications')).body.applications as unknown[]).length).toBe(1);
  });

  it('a student cannot do what staff do, staff do not see drafts', async () => {
    const s = await ready();
    const id = await apply(s.c, await uni());
    expect((await staff.c('GET', `/applications/${id}`)).status).toBe(404);
    expect((await admin.c('POST', `/applications/${id}/status`, { status: 'sent', note: 'x' })).status).toBe(409);
    await s.c('POST', `/applications/${id}/submit`);
    for (const [m, p] of [['POST', '/status'], ['PATCH', '/work'], ['POST', '/notes']] as const) {
      expect((await s.c(m, `/applications/${id}${p}`, { status: 'accepted', note: 'men' })).status).toBe(403);
    }
    expect((await staff.c('POST', '/applications', { university_id: 1, program_code: 'bachelor-en' })).status).toBe(403);
    for (const c of [staff.c, admin.c]) expect((await c('POST', `/applications/${id}/mark`, { from: 'submitted', to: 'sent' })).status).toBe(403);
  });

  it('lists are quick to read and complete', async () => {
    const s = await ready({ lang: 'ru' });
    const id = await apply(s.c, await uni({ name: 'Zeta University', city: 'Busan' }));
    await s.c('POST', `/applications/${id}/submit`);
    const [row] = await appRows(env, { id: admin.id, role: 'admin' } as never, 'a.id = ?', [id]);
    expect(row).toMatchObject({
      id, status: 'submitted', university: { name: 'Zeta University', city: 'Busan', country: 'KR' }, program: { code: 'bachelor-en', level: 'bachelor', method: 'portal' },
      student: { id: s.id, name: 'Malika Karimova' }, due: { what: 'check', on: addWorkDays(today, 2), late: false }, docs: { done: 7, total: 7 },
    });
    const [own] = (await s.c('GET', '/applications')).body.applications;
    expect(own.student).toBeUndefined();
    expect(own.due).toBeUndefined();
    expect(await signIn(await addUser({ email: 'nobody@example.com' })).then((c) => c('GET', '/applications'))).toMatchObject({ body: { applications: [] } });
  });
});

beforeEach(() => void vi.useRealTimers());
