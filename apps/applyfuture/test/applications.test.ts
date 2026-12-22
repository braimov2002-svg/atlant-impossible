import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { appRows, docRejected, docReplaced, refreshDrafts } from '../src/server/apps';
import { saveFile } from '../src/server/files';
import { addLetter } from '../src/server/letters';
import { profileStmt } from '../src/server/profiles';
import { addDays, addWorkDays, tashkentToday } from '../src/shared/dates';
import type { DocType } from '../src/shared/names';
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
const uni = (over = {}) => addUniversity({ slug: `u${++n}`, name: `University ${n}`, programs: [live()], ...over });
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
    const u = await uni({ programs: [live({ intakes: [{ term: month(200), close: today, sure: true }, { term: month(400), close: addDays(today, 200), sure: false }] })] });
    const id = await apply(s.c, u);
    // The closing day itself still counts, although our own last day has passed.
    expect((await get(s.c, id)).blocks).toEqual([]);
    vi.useFakeTimers({ now: Date.now() + 86400_000, toFake: ['Date'] });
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

    const fresh = await doc(s.id, 'photo');
    await env.DB.batch([env.DB.prepare('UPDATE documents SET replaced_by = ? WHERE id = ?').bind(fresh, old), ...docReplaced(env.DB, old, fresh)]);
    a = await get(s.c, id);
    expect(a.items.find((i) => i.key === 'photo:main')).toMatchObject({ state: 'uploaded', doc_id: fresh });
    expect((await s.c('POST', `/applications/${id}/submit`)).status).toBe(200);
    a = await get(s.c, id);
    expect(a.status).toBe('submitted');
    // The earlier version stays on record.
    expect(await many('SELECT document_id, replaced_at IS NULL AS now FROM application_docs WHERE application_id = ? AND key = ? ORDER BY id', id, 'photo:main')).toEqual([
      { document_id: old, now: 0 }, { document_id: fresh, now: 1 },
    ]);
    expect(await one(`SELECT kind FROM notifications WHERE user_id = ? ORDER BY id DESC`, admin.id)).toEqual({ kind: 'fixed' });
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
    await step(s.app, { status: 'sent', expected_on: addDays(today, 40), number: 'A-77', portal_url: 'https://apply.example.edu', portal_login: 'malika', portal_password: 'maxfiy-parol' });
    await step(s.app, { status: 'review' });
    await step(s.app, { status: 'interview', interview_at: '2027-02-10T06:00:00.000Z', interview_place: 'Zoom' });
    expect(await get(s.c, s.app)).toMatchObject({ interview_at: '2027-02-10 06:00:00', interview_place: 'Zoom', turn: 'student' });
    await step(s.app, { status: 'accepted', offer_until: addDays(today, 100), note: '100% grant' });
    const a = await get(s.c, s.app);
    expect(a).toMatchObject({ status: 'accepted', offer_until: addDays(today, 100), portal: { url: 'https://apply.example.edu', login: 'malika', number: 'A-77', has_password: true } });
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

  it('an interview needs a time; a wrong link or day is refused', async () => {
    const s = await sent();
    await step(s.app, { status: 'sent' });
    expect((await step(s.app, { status: 'interview' })).body.error).toBe('required:interview_at');
    expect((await step(s.app, { status: 'review', portal_url: 'javascript:alert(1)' })).body.error).toBe('invalid:portal_url');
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

  it('portal password is sealed, shown to owner and staff, every look is logged', async () => {
    const s = await sent();
    await step(s.app, { status: 'sent', portal_password: 'maxfiy-parol' });
    expect((await one('SELECT portal_secret s FROM applications WHERE id = ?', s.app)).s).not.toContain('maxfiy');
    expect(JSON.stringify(await get(s.c, s.app))).not.toContain('maxfiy');
    expect((await s.c('GET', `/applications/${s.app}/portal`)).body.password).toBe('maxfiy-parol');
    expect((await staff.c('GET', `/applications/${s.app}/portal`)).body.password).toBe('maxfiy-parol');
    expect(await many(`SELECT user_id, ref FROM access_log WHERE student_id = ? AND action = 'portal_password'`, s.id)).toEqual([{ user_id: staff.id, ref: String(s.app) }]);
  });

  it('the portal password is for whoever keeps the application, and for the admin', async () => {
    const s = await sent();
    await step(s.app, { status: 'sent', portal_password: 'maxfiy-parol' });
    // The keeper has left the team: everybody may see the application and take it.
    await env.DB.prepare('UPDATE applications SET staff_id = NULL WHERE id = ?').bind(s.app).run();
    const next = await person({ email: `x${++n}@example.com`, role: 'staff' });
    expect(await next.c('GET', `/applications/${s.app}/portal`)).toEqual({ status: 403, body: { error: 'take_first' } });
    expect((await admin.c('GET', `/applications/${s.app}/portal`)).body.password).toBe('maxfiy-parol');
    expect((await next.c('PATCH', `/applications/${s.app}/work`, { staff_id: next.id })).status).toBe(200);
    expect((await next.c('GET', `/applications/${s.app}/portal`)).body.password).toBe('maxfiy-parol');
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

describe('who may', () => {
  it('an application of another student is not found', async () => {
    const [a, b] = [await ready(), await ready()];
    const id = await apply(a.c, await uni());
    await a.c('POST', `/applications/${id}/submit`);
    for (const [m, p, body] of [
      ['GET', '', undefined], ['PATCH', '', { major: 'x' }], ['DELETE', '', undefined], ['POST', '/submit', undefined], ['POST', '/withdraw', undefined],
      ['POST', '/offer', { accept: true }], ['GET', '/portal', undefined],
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
  });

  it('lists are quick to read and complete', async () => {
    const s = await ready({ lang: 'ru' });
    const id = await apply(s.c, await uni({ name: 'Zeta University', city: 'Busan' }));
    await s.c('POST', `/applications/${id}/submit`);
    const [row] = await appRows(env, { id: admin.id, role: 'admin' } as never, 'a.id = ?', [id]);
    expect(row).toMatchObject({
      id, status: 'submitted', university: { name: 'Zeta University', city: 'Busan', country: 'KR' }, program: { code: 'bachelor-en', level: 'bachelor' },
      student: { id: s.id, name: 'Malika Karimova' }, due: { what: 'check', on: addWorkDays(today, 2), late: false }, docs: { done: 7, total: 7 },
    });
    const [own] = (await s.c('GET', '/applications')).body.applications;
    expect(own.student).toBeUndefined();
    expect(own.due).toBeUndefined();
    expect(await signIn(await addUser({ email: 'nobody@example.com' })).then((c) => c('GET', '/applications'))).toMatchObject({ body: { applications: [] } });
  });
});

beforeEach(() => void vi.useRealTimers());
