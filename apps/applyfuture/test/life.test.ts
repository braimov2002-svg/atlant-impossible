// Whole stories of applications, over several requests and days, told as what people should
// experience. The single requests are tested in applications.test.ts and documents.test.ts.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { refreshDrafts } from '../src/server/apps';
import { dailyJobs } from '../src/server/daily';
import { saveFile } from '../src/server/files';
import { addLetter } from '../src/server/letters';
import { profileStmt } from '../src/server/profiles';
import { putSetting } from '../src/server/settings';
import type { Intake, Program, University } from '../src/shared/catalog';
import { addDays, tashkentToday } from '../src/shared/dates';
import type { DocType } from '../src/shared/names';
import { nextStep } from '../src/shared/next';
import type { AppDetail, AppRow, DocInfo } from '../src/shared/types';
import { addUniversity, env, many, meanwhile, one, pdf, person, startDb, stopDb, upload, type Client } from './helpers';
import { program, student as sampleStudent, sure } from './sample';

let staff: { id: number; c: Client };
let admin: { id: number; c: Client };
beforeAll(async () => {
  await startDb();
  admin = await person({ email: 'admin@example.com', role: 'admin', name: 'Admin' });
  staff = await person({ email: 'staff@example.com', role: 'staff', name: 'Xodim' });
}, 60_000);
afterAll(() => stopDb());

const today = tashkentToday();
const day = (n: number) => addDays(today, n);
const month = (n: number) => day(n).slice(0, 7);
const start = (term: string, close: string | null, over: Partial<Intake> = {}): Intake => ({ term, open: null, close, sure: true, proof: sure(0, today), ...over });
/** A start `term` days from now whose doors close in `close` days. */
const at = (term: number, close: number) => start(month(term), day(close));
const live = (intakes: Intake[] = [at(200, 60)], over: Partial<Program> = {}) => program({ intakes, ...over });

const NEEDED: [type: DocType, part: string, lang: string][] = [
  ['passport', 'main', ''], ['photo', 'main', ''], ['school_diploma', 'main', ''], ['school_diploma', 'apostille', ''], ['school_diploma', 'translation', 'en'],
  ['school_transcript', 'main', ''], ['language_cert', 'main', ''],
];
async function addDoc(user: number, type: DocType, part = 'main', lang = '', status = 'uploaded') {
  const file = await saveFile(env, { studentId: user, by: user, name: `${type}.pdf`, bytes: new TextEncoder().encode('%PDF-1.4 sinov') });
  const res = await env.DB.prepare('INSERT INTO documents (user_id, type, part, lang, file_id, status) VALUES (?, ?, ?, ?, ?, ?)').bind(user, type, part, lang, file, status).run();
  return res.meta.last_row_id;
}

let n = 0;
/** A student with a full profile and every paper, and a draft for a university of its own: a partner, unless `submit` says that they apply there themselves. */
async function story(p: Program = live(), profile = {}, submit: University['submit'] = 'cabinet') {
  const s = await person({ email: `s${++n}@example.com`, name: 'Malika Karimova', manager: staff.id });
  await (await profileStmt(env, s.id, sampleStudent(profile))).run();
  const docs: Record<string, number> = {};
  for (const [type, part, lang] of NEEDED) docs[`${type}:${part}`] = await addDoc(s.id, type, part, lang);
  const uni = await addUniversity({ slug: `u${++n}`, name: `University ${n}`, submit, programs: [p] });
  const id: number = (await s.c('POST', '/applications', { university_id: uni, program_code: p.code })).body.id;
  const page = async (c: Client): Promise<AppDetail> => (await c('GET', `/applications/${id}`)).body;
  return {
    c: s.c, me: s.id, docs, uni, id, page,
    row: () => one('SELECT * FROM applications WHERE id = ?', id),
    submit: (body?: object) => s.c('POST', `/applications/${id}/submit`, body),
    /** The student chooses another start. */
    choose: (term: string) => s.c('PATCH', `/applications/${id}`, { term }),
    step: async (status: string, more: object = {}) => (await staff.c('POST', `/applications/${id}/status`, { status, ...more })).status,
    bring: async (fields: Record<string, string>, c = s.c): Promise<number> => (await c('POST', '/documents', upload({ ...fields, ...(c === s.c ? {} : { student: String(s.id) }), file: pdf() }))).body.id,
    line: async (key: string) => (await page(staff.c)).items.find((i) => i.key === key),
    /** The catalog learns something new; answers who is told of it. */
    catalog: async (...programs: Program[]) => {
      await env.DB.prepare(`UPDATE institutions SET data = json_set(data, '$.programs', json(?)) WHERE id = ?`).bind(JSON.stringify(programs), uni).run();
      return refreshDrafts(env, uni);
    },
    told: async (kind: string, who = s.id) =>
      (await many('SELECT params, link, mail FROM notifications WHERE user_id = ? AND kind = ? AND link LIKE ? ORDER BY id', who, kind, `%/${id}`)).map((x) => ({ ...x, params: JSON.parse(x.params) })),
  };
}

/** Does `work` some days from now. */
async function later<T>(days: number, work: () => Promise<T>) {
  vi.useFakeTimers({ now: Date.now() + days * 86_400_000, toFake: ['Date'] });
  try {
    return await work();
  } finally {
    vi.useRealTimers();
  }
}

describe('closing days', () => {
  it('one that is put off reaches an application that came back for a fix', async () => {
    const w = await story(live([at(200, 10)]));
    expect((await w.submit()).status).toBe(200);
    expect(await w.step('fix', { note: 'Rasm' })).toBe(200);
    await w.catalog(live([at(200, 25)]));
    await later(12, async () => expect((await w.submit()).status).toBe(200));
  });

  it('one that turns out to be earlier hurries our own work, and whoever does it hears of it once', async () => {
    const w = await story(live([at(200, 30)]));
    await w.submit();
    await w.step('preparing');
    expect(await w.catalog(live([at(200, 2)]))).toEqual([staff.id]);
    const { close_on, send_due } = await w.row();
    expect(close_on).toBe(day(2));
    expect(send_due <= day(2)).toBe(true);
    expect(await w.told('closing', staff.id)).toEqual([{ params: { uni: `University ${n}`, student: 'Malika Karimova', date: day(2) }, link: `/staff/queue/${w.id}`, mail: 1 }]);
    expect(await refreshDrafts(env, w.uni)).toEqual([]);
    // More time than they had thought is no reason to disturb anybody.
    expect(await w.catalog(live([at(200, 20)]))).toEqual([]);
    expect((await w.row()).close_on).toBe(day(20));
  });

  it('what lies with us stays in the round it was sent for, also while our staff are submitting it', async () => {
    const w = await story(live([at(200, 8), at(200, 90)]));
    await w.submit();
    await w.step('preparing');
    // The day by which a student has to hand it in has passed; a new draft would aim at the second round.
    await later(5, async () => {
      expect(await refreshDrafts(env, w.uni)).toEqual([]);
      expect((await w.row()).close_on).toBe(day(8));
      // The first round is put right: it is not taken for the second.
      expect(await w.catalog(live([at(200, 7), at(200, 90)]))).toEqual([staff.id]);
      expect((await w.row()).close_on).toBe(day(7));
      expect((await w.told('closing', staff.id)).map((x) => x.params.date)).toEqual([day(7)]);
    });
    // The round is over and it has not been submitted: there is another one, and whoever keeps it has to know.
    await later(9, async () => {
      expect(await refreshDrafts(env, w.uni)).toEqual([staff.id]);
      expect((await w.row()).close_on).toBe(day(90));
      expect((await w.told('closing', staff.id)).map((x) => x.params.date)).toEqual([day(7), day(90)]);
    });
  });

  it('a slip that said «closed» is taken back', async () => {
    const w = await story(live([at(200, 30)]));
    await w.submit();
    await w.step('preparing');
    await w.catalog(live([at(200, -1)]));
    expect(await w.told('closed', staff.id)).toHaveLength(1);
    expect(await w.catalog(live([at(200, 30)]))).toEqual([staff.id]);
    expect((await w.told('closing', staff.id)).map((x) => x.params.date)).toEqual([day(30)]);
  });

  it('one that has passed already is told as what it is', async () => {
    const w = await story(live([at(200, 30)]));
    await w.submit();
    expect(await w.catalog(live([at(200, -1)]))).toEqual([staff.id]);
    expect((await w.told('closed', staff.id)).map((x) => x.params.date)).toEqual([day(-1)]);
    expect(await w.told('closing', staff.id)).toEqual([]);
  });

  it('a fix whose start has closed can go on to the next one', async () => {
    const w = await story(live([at(200, 10), at(400, 200)]));
    await w.submit();
    await w.step('fix', { note: 'Rasm' });
    await later(12, async () => {
      expect(await w.page(w.c)).toMatchObject({ shut: 'closed', blocks: ['closed'], intakes: [{ term: month(400) }] });
      expect((await w.choose(month(400))).status).toBe(200);
      expect((await w.submit()).status).toBe(200);
      expect(await w.row()).toMatchObject({ term: month(400), close_on: day(200), status: 'submitted' });
    });
  });

  it('the day of the answer moves along to the other start', async () => {
    const [first, next] = [start(month(200), day(10), { result: day(90) }), start(month(400), day(200), { result: day(300) })];
    const w = await story(live([first, next]));
    await w.submit();
    await w.step('fix', { note: 'Rasm' });
    await later(12, async () => {
      expect((await w.choose(next.term)).status).toBe(200);
      expect((await w.page(w.c)).expected_on).toBe(day(300));
    });
  });

  it('a start before the end of school is not sent', async () => {
    // Finishes in the summer of next year; one start is before that, one after.
    const next = Number(today.slice(0, 4)) + 1;
    const [early, good] = [start(`${next}-03`, day(20)), start(`${next}-09`, day(100))];
    const w = await story(live([early, good], { docs: [{ type: 'passport', required: true }] }), {
      school: { name: 'School No. 17', city: 'Tashkent', end_year: next, years: 11, finished: false, grade: 4.5, scale: '5' }, goals: { level: 'bachelor', term: early.term },
    });
    await w.bring({ type: 'enrollment' });
    expect((await w.row()).term).toBe(good.term);
    // The early one is not offered, and nobody gets there.
    expect((await w.page(w.c)).intakes).toEqual([]);
    expect((await w.choose(early.term)).status).toBe(400);
    expect((await w.submit()).status).toBe(200);
  });

  it('a draft for a start before the end of school waits for a later one, and nobody is told to send it', async () => {
    const next = Number(today.slice(0, 4)) + 1;
    const [early, good] = [start(`${next}-03`, day(20)), start(`${next}-09`, day(100))];
    const pupil = { school: { name: 'School No. 17', city: 'Tashkent', end_year: next, years: 11, finished: false, grade: 4.5, scale: '5' } };
    const only = { docs: [{ type: 'passport' as const, required: true }] };
    // The catalog knows of nothing later yet: the wish stands.
    const w = await story(live([early], only), pupil);
    await w.bring({ type: 'enrollment' });
    expect(await w.page(w.c)).toMatchObject({ term: early.term, shut: 'early', blocks: ['too_early'], intakes: [] });
    expect((await w.submit()).body).toMatchObject({ error: 'blocked', blocks: ['too_early'] });
    expect(await refreshDrafts(env, w.uni)).toEqual([]);
    const { applications } = (await w.c('GET', '/applications')).body as { applications: AppRow[] };
    expect(nextStep({ apps: applications, percent: 100, today })).toEqual({ kind: 'choose' });
    // It goes on as soon as there is a start after school, although the first one is still open, and stays there.
    expect(await w.catalog(live([early, good], only))).toEqual([w.me]);
    expect(await w.page(w.c)).toMatchObject({ term: good.term, blocks: [], intakes: [] });
    expect((await w.told('intake')).map((x) => x.params.term)).toEqual([good.term]);
    expect(await refreshDrafts(env)).toEqual([]);
    expect((await w.submit()).status).toBe(200);
    // Whoever has finished already is not moved.
    const done = await story(live([early, good], only), { goals: { level: 'bachelor', term: early.term } });
    expect(await refreshDrafts(env, done.uni)).toEqual([]);
    expect(await done.page(done.c)).toMatchObject({ term: early.term, blocks: [], intakes: [{ term: good.term }] });
  });

  it('a master\'s begins after the last year at university', async () => {
    const next = Number(today.slice(0, 4)) + 1;
    const [early, good] = [start(`${next}-03`, day(20)), start(`${next}-09`, day(100))];
    const uni = (over: object) => ({ goals: { level: 'master' }, uni: { name: 'TSU', degree: 'bachelor', end_year: next, finished: false, grade: 80, scale: '100', ...over } });
    const master = (...intakes: Intake[]) => live(intakes, { code: 'master-en', level: 'master' });
    const [last, second] = [await story(master(early), uni({})), await story(master(early), uni({ degree: 'master' }))];
    expect((await last.page(last.c)).shut).toBe('early');
    expect((await second.page(second.c)).shut).toBeUndefined();
    expect(await last.catalog(master(early, good))).toEqual([last.me]);
    expect(await second.catalog(master(early, good))).toEqual([]);
  });

  it('a start without a closing day ends when the papers are due or the answers are out, for the page and for the list alike', async () => {
    const endless = (over: Partial<Intake> = {}) => start(month(200), null, over);
    const next = at(400, 300);
    for (const over of [{ docs_by: day(10) }, { result: day(10) }, { start: day(38) }]) {
      const w = await story(live([endless(over), next]));
      expect((await w.page(w.c)).blocks).toEqual([]);
      await later(10, async () => expect(await refreshDrafts(env, w.uni)).toEqual([]));
      await later(11, async () => {
        expect(await w.page(w.c)).toMatchObject({ term: month(200), shut: 'closed', blocks: ['closed'] });
        expect(await refreshDrafts(env, w.uni)).toEqual([w.me]);
        expect((await w.row()).term).toBe(next.term);
      });
    }
    // Four weeks before the first of its month when even the day of the first lecture is not known.
    const w = await story(live([endless(), next]));
    const [y, m] = month(200).split('-').map(Number);
    const first = Math.round((Date.UTC(y, m - 1, 1) - Date.parse(today)) / 86_400_000);
    await later(first - 28, async () => expect((await w.page(w.c)).shut).toBeUndefined());
    await later(first - 27, async () => expect((await w.page(w.c)).shut).toBe('closed'));
  });
});

describe('papers after the first sending', () => {
  it('one that may come later is seen in the application, and whoever keeps it hears of it', async () => {
    const w = await story();
    await w.submit();
    await w.step('preparing');
    const id = await w.bring({ type: 'bank_statement' });
    expect(await w.line('bank_statement:main')).toMatchObject({ state: 'uploaded', doc_id: id });
    expect(await w.told('new_paper', staff.id)).toEqual([{ params: { uni: `University ${n}`, student: 'Malika Karimova', doc: 'bank_statement' }, link: `/staff/queue/${w.id}`, mail: 0 }]);
    expect((await w.page(staff.c)).events.at(-1)).toMatchObject({ kind: 'edit', doc: 'bank_statement', by: { id: w.me } });
    // What our staff bring themselves is on record, and news to nobody.
    await w.bring({ type: 'bank_statement' }, staff.c);
    expect((await w.page(staff.c)).events.filter((e) => e.doc === 'bank_statement').map((e) => e.by?.id)).toEqual([w.me, staff.id]);
    expect(await w.told('new_paper', staff.id)).toHaveLength(1);
  });

  it('a better version while we check is told as well', async () => {
    const w = await story();
    await w.submit();
    const id = await w.bring({ type: 'passport' });
    expect(await w.line('passport:main')).toMatchObject({ state: 'uploaded', doc_id: id });
    expect((await w.told('new_paper', staff.id)).map((x) => x.params.doc)).toEqual(['passport']);
  });

  it('the university keeps what it was sent; a paper refused since then makes room for the new one', async () => {
    const w = await story();
    await w.submit();
    await w.step('sent');
    await w.bring({ type: 'photo' });
    expect(await w.line('photo:main')).toMatchObject({ doc_id: w.docs['photo:main'] });
    expect(await w.told('new_paper', staff.id)).toEqual([]);
    expect((await staff.c('POST', `/documents/${w.docs['passport:main']}/review`, { status: 'rejected', reason: 'Muddati tugagan' })).status).toBe(200);
    expect((await w.row()).status).toBe('sent');
    expect(await w.line('passport:main')).toMatchObject({ state: 'rejected' });
    const id = await w.bring({ type: 'passport' });
    expect(await w.line('passport:main')).toMatchObject({ state: 'uploaded', doc_id: id });
    expect((await w.told('new_paper', staff.id)).map((x) => x.params.doc)).toEqual(['passport']);
  });

  it('one that has run out, or will have by the time studies begin, makes room for the new one', async () => {
    const w = await story();
    await w.submit();
    await w.step('sent');
    const ends = (id: number, on: string) => env.DB.prepare('UPDATE documents SET expires_on = ? WHERE id = ?').bind(on, id).run();
    const first = w.docs['passport:main'];
    // Good for the whole time: the university keeps what it was sent.
    await ends(first, day(400));
    const spare = await w.bring({ type: 'passport' });
    expect((await w.line('passport:main'))?.doc_id).toBe(first);
    await env.DB.prepare('UPDATE documents SET replaced_by = NULL WHERE id = ?').bind(first).run();
    await env.DB.prepare('DELETE FROM documents WHERE id = ?').bind(spare).run();
    await ends(first, day(-1));
    expect(await w.line('passport:main')).toMatchObject({ state: 'expired', doc_id: first });
    expect((await w.c('GET', '/applications/needed')).body.needed.map((x: { key: string }) => x.key)).toContain('passport:main');
    const next = await w.bring({ type: 'passport' });
    expect(await w.line('passport:main')).toMatchObject({ state: 'uploaded', doc_id: next });
    expect((await w.c('GET', '/applications/needed')).body.needed.map((x: { key: string }) => x.key)).not.toContain('passport:main');
    expect((await w.told('new_paper', staff.id)).map((x) => x.params.doc)).toEqual(['passport']);
    // It ends before the first day of studies.
    await env.DB.prepare(`UPDATE documents SET status = 'verified', expires_on = ? WHERE id = ?`).bind(day(30), next).run();
    const last = await w.bring({ type: 'passport' });
    expect((await w.line('passport:main'))?.doc_id).toBe(last);
  });

  it('one that we have asked to renew makes room, and one that has run out for whatever answers its line', async () => {
    // Studies begin before it ends.
    const w = await story(live([at(40, 10)]));
    await w.submit();
    await w.step('sent');
    const ends = (id: number, on: string) => env.DB.prepare('UPDATE documents SET expires_on = ? WHERE id = ?').bind(on, id).run();
    const first = w.docs['passport:main'];
    await ends(first, day(100));
    // Three months before the end the student is asked for a new one: this came sooner, and the university keeps the first.
    const early = await w.bring({ type: 'passport', expires_on: day(3000) });
    expect((await w.line('passport:main'))?.doc_id).toBe(first);
    await ends(first, day(-1));
    expect(await w.line('passport:main')).toMatchObject({ state: 'expired' });
    const second = await w.bring({ type: 'passport', expires_on: day(3000), replaces: String(first) });
    expect(second).not.toBe(early);
    expect(await w.line('passport:main')).toMatchObject({ state: 'uploaded', doc_id: second });
    await ends(second, day(85));
    // A clearer scan of the same passport is no news to the university.
    const scan = await w.bring({ type: 'passport', expires_on: day(85) });
    expect((await w.line('passport:main'))?.doc_id).toBe(second);
    await env.DB.prepare('UPDATE documents SET expires_on = ? WHERE id IN (?, ?)').bind(day(80), second, scan).run();
    const third = await w.bring({ type: 'passport', expires_on: day(3000) });
    expect((await w.line('passport:main'))?.doc_id).toBe(third);

    // Another exam.
    const cert = w.docs['language_cert:main'];
    await ends(cert, day(60));
    await w.bring({ type: 'language_cert', about: 'toefl', expires_on: day(700) });
    expect((await w.line('language_cert:main'))?.doc_id).toBe(cert);
    await ends(cert, day(-1));
    const other = await w.bring({ type: 'language_cert', about: 'ielts', expires_on: day(700) });
    expect(await w.line('language_cert:main')).toMatchObject({ state: 'uploaded', doc_id: other });
  });

  it('one that was to follow may be replaced until our staff have looked at it', async () => {
    const w = await story();
    await w.submit();
    await w.step('sent');
    const line = async () => (await w.line('bank_statement:main'))?.doc_id;
    await w.bring({ type: 'bank_statement' });
    const clear = await w.bring({ type: 'bank_statement' });
    expect(await line()).toBe(clear);
    expect(await w.told('new_paper', staff.id)).toHaveLength(2);
    expect((await staff.c('POST', `/documents/${clear}/review`, { status: 'verified' })).status).toBe(200);
    await w.bring({ type: 'bank_statement' });
    expect(await line()).toBe(clear);
  });

  it('what the university has already takes no paper it could do without: that one was brought for another', async () => {
    const w = await story();
    await w.submit();
    await w.step('sent');
    await w.bring({ type: 'recommendation' });
    expect(await w.line('recommendation:main')).toMatchObject({ state: 'optional', doc_id: null });
    expect(await w.told('new_paper', staff.id)).toEqual([]);
  });

  it('a refused paper one could do without does not hold anything up', async () => {
    const w = await story();
    await w.bring({ type: 'recommendation' });
    const refuse = async () => {
      const { id } = await one(`SELECT id FROM documents WHERE user_id = ? AND type = 'recommendation' AND replaced_by IS NULL`, w.me);
      return (await staff.c('POST', `/documents/${id}/review`, { status: 'rejected', reason: 'Imzo yo‘q' })).status;
    };
    await w.submit();
    expect(await refuse()).toBe(200);
    // It came back for that. The student may send it again without a new one, or our staff move it on.
    expect((await w.row()).status).toBe('fix');
    expect((await w.page(w.c)).blocks).toEqual([]);
    expect((await w.submit()).status).toBe(200);
    expect(await w.step('preparing')).toBe(200);
    expect(await w.step('sent')).toBe(200);
  });

  it('a paper refused in the very moment in which the student sends it brings the application back as well', async () => {
    const w = await story();
    const refuse = () => staff.c('POST', `/documents/${w.docs['passport:main']}/review`, { status: 'rejected', reason: 'Burchagi kesilgan' });
    expect((await meanwhile(async () => expect((await w.submit()).status).toBe(200), refuse)).status).toBe(200);
    expect((await w.row()).status).toBe('fix');
    expect(await w.line('passport:main')).toMatchObject({ state: 'rejected' });
    expect((await w.page(w.c)).events.at(-1)).toMatchObject({ status: 'fix', doc: 'passport', note: 'Burchagi kesilgan' });
  });

  it('a paper refused by mistake and put right: every application goes on from where it was, and nobody has to press anything', async () => {
    const w = await story();
    await w.submit();
    await w.step('preparing');
    const uni = await addUniversity({ slug: `u${++n}`, name: `University ${n}`, submit: 'cabinet', programs: [live()] });
    const other: number = (await w.c('POST', '/applications', { university_id: uni, program_code: live().code })).body.id;
    expect((await w.c('POST', `/applications/${other}/submit`)).status).toBe(200);
    await env.DB.prepare('UPDATE applications SET staff_id = ? WHERE id = ?').bind(admin.id, other).run();
    const states = async () => (await many('SELECT status FROM applications WHERE user_id = ? ORDER BY id', w.me)).map((x) => x.status);
    const told = async (who: number, link: string) =>
      (await many(`SELECT params FROM notifications WHERE user_id = ? AND kind IN ('status', 'student_step') AND link = ? ORDER BY id`, who, link)).map((x) => JSON.parse(x.params).status);
    const review = async (key: string, body: object) => expect((await staff.c('POST', `/documents/${w.docs[key]}/review`, body)).status).toBe(200);
    const due = (await w.row()).send_due;

    await review('passport:main', { status: 'rejected', reason: 'Boshqa odamniki' });
    await review('photo:main', { status: 'rejected', reason: 'Rasm xira' });
    expect(await states()).toEqual(['fix', 'fix']);
    // A colleague may be in the middle of submitting it.
    expect(await told(admin.id, `/staff/queue/${other}`)).toEqual(['fix']);
    const bank = await w.bring({ type: 'bank_statement' });
    await review('passport:main', { status: 'verified' });
    expect(await states()).toEqual(['fix', 'fix']);
    await review('photo:main', { status: 'verified' });
    expect(await states()).toEqual(['preparing', 'submitted']);
    expect((await w.row()).send_due).toBe(due);
    expect(await w.line('passport:main')).toMatchObject({ state: 'verified', doc_id: w.docs['passport:main'] });
    expect(await w.line('bank_statement:main')).toMatchObject({ state: 'uploaded', doc_id: bank });
    expect(await told(w.me, `/apps/${w.id}`)).toEqual(['submitted', 'preparing', 'preparing']);
    expect(await told(w.me, `/apps/${other}`)).toEqual(['submitted', 'submitted']);
    expect(await told(admin.id, `/staff/queue/${other}`)).toEqual(['fix', 'submitted']);
  });

  it('it stays with the student when something else was asked for, or when the door has closed meanwhile', async () => {
    const [w, late] = [await story(), await story(live([at(200, 10)]))];
    const review = async (x: typeof w, body: object) => expect((await staff.c('POST', `/documents/${x.docs['passport:main']}/review`, body)).status).toBe(200);
    for (const x of [w, late]) {
      await x.submit();
      await review(x, { status: 'rejected', reason: 'Boshqa odamniki' });
    }
    expect(await w.step('fix', { from: 'fix', ask: [{ type: 'medical' }] })).toBe(200);
    await review(w, { status: 'verified' });
    expect((await w.row()).status).toBe('fix');
    await later(12, () => review(late, { status: 'verified' }));
    expect((await late.row()).status).toBe('fix');
  });

  it('an asked paper stays when our staff move the application on by hand', async () => {
    const w = await story();
    await w.submit();
    await w.step('fix', { ask: [{ type: 'motivation' }] });
    const id = await w.bring({ type: 'motivation' });
    expect(await w.step('preparing')).toBe(200);
    expect(await w.line('motivation:main')).toMatchObject({ state: 'uploaded', doc_id: id });
  });

  it('a paper asked for anew is not the one the university has already', async () => {
    const w = await story();
    await w.submit();
    await w.step('sent');
    await w.step('fix', { ask: [{ type: 'passport', note: 'Muddati uzaytirilgani' }] });
    expect((await w.page(w.c)).blocks).toEqual(['documents']);
    expect((await w.submit()).status).toBe(409);
    await w.bring({ type: 'passport' });
    expect((await w.submit()).status).toBe(200);
  });

  it('a checked translation counts although one into another language was refused', async () => {
    const w = await story();
    await env.DB.prepare(`UPDATE documents SET status = 'rejected', reason = 'Muhr yo‘q' WHERE id = ?`).bind(w.docs['school_diploma:translation']).run();
    const ko = await addDoc(w.me, 'school_diploma', 'translation', 'ko', 'verified');
    expect((await w.page(w.c)).items.find((i) => i.key === 'school_diploma:translation')).toMatchObject({ state: 'verified', doc_id: ko });
    expect((await w.submit()).status).toBe(200);
  });

  it('a letter written for one university does not go to another', async () => {
    const letter = live(undefined, { docs: [{ type: 'motivation', required: true }] });
    const w = await story(letter);
    const second = await addUniversity({ slug: `u${++n}`, name: `University ${n}`, programs: [letter] });
    const id = (await w.c('POST', '/applications', { university_id: second, program_code: letter.code })).body.id;
    const line = async (app: number) => ((await w.c('GET', `/applications/${app}`)).body as AppDetail).items.find((i) => i.key === 'motivation:main')!;
    const [mine, theirs] = [await line(w.id), await line(id)];
    expect(mine.about).toBeTruthy();
    expect(theirs.about).not.toBe(mine.about);

    const first = await w.bring({ type: 'motivation', about: mine.about! });
    expect(await line(w.id)).toMatchObject({ state: 'uploaded', doc_id: first });
    expect(await line(id)).toMatchObject({ state: 'missing', doc_id: null });
    const other = await w.bring({ type: 'motivation', about: theirs.about! });
    // A better one takes the place of its own forerunner only.
    const better = await w.bring({ type: 'motivation', about: mine.about! });
    expect([(await line(w.id)).doc_id, (await line(id)).doc_id]).toEqual([better, other]);
    const { documents } = (await w.c('GET', '/documents')).body as { documents: DocInfo[] };
    expect(documents.filter((d) => d.type === 'motivation').map((d) => [d.id, d.about])).toEqual([[other, theirs.about], [better, mine.about]]);
    for (const about of ['x', '1:bachelor-en:motivation:main; DROP', '../../etc']) expect((await w.c('POST', '/documents', upload({ type: 'motivation', about, file: pdf() }))).body).toEqual({ error: 'invalid:about' });
    expect((await w.c('POST', '/documents', upload({ type: 'language_cert', about: 'klingon', file: pdf() }))).body).toEqual({ error: 'invalid:about' });
  });

  it('an "other" paper nobody has said a word about is not taken for the one that is waited for', async () => {
    const w = await story(live(undefined, { docs: [{ type: 'other', required: true, later: true, note: { uz: 'Sog‘lig‘i haqida shakl' } }] }));
    await w.submit();
    const about = (await w.line('other:main'))!.about!;
    await w.bring({ type: 'other', title: 'Diplom ilovasi' });
    expect(await w.line('other:main')).toMatchObject({ state: 'missing' });
    const id = await w.bring({ type: 'other', about });
    expect(await w.line('other:main')).toMatchObject({ state: 'uploaded', doc_id: id });
  });

  it('a last day put right in the profile is put right on the paper, unless it is another passport', async () => {
    const w = await story();
    const save = (over: object) => w.c('PATCH', '/profile', { person: { ...sampleStudent().person, ...over } });
    const id = await w.bring({ type: 'passport' });
    const ends = async () => (await one('SELECT expires_on FROM documents WHERE id = ?', id)).expires_on;
    expect(await ends()).toBe('2034-01-31');
    expect((await save({ passport_expires: '2033-01-31' })).status).toBe(200);
    expect(await ends()).toBe('2033-01-31');
    await save({ passport_no: 'FA7654321', passport_expires: '2036-05-05' });
    expect(await ends()).toBe('2033-01-31');
    // Two years for an IELTS, counted from the exam.
    const cert = await w.bring({ type: 'language_cert', about: 'ielts' });
    expect((await one('SELECT expires_on, about FROM documents WHERE id = ?', cert))).toEqual({ expires_on: '2028-10-09', about: 'ielts' });
    await w.c('PATCH', '/profile', { certs: [{ test: 'ielts', score: 6.5, date: '2026-11-10' }] });
    expect((await one('SELECT expires_on FROM documents WHERE id = ?', cert)).expires_on).toBe('2028-11-09');
  });
});

describe('steps of our staff', () => {
  const way = async (w: Awaited<ReturnType<typeof story>>) => Object.fromEntries((await w.page(w.c)).line.map((x) => [x.key, x.state]));

  it('«sent» taken back is as if it had not been', async () => {
    const w = await story(live([at(200, 10)]));
    await w.submit();
    await w.step('sent');
    expect((await w.row()).sent_at).toBeTruthy();
    expect(await w.step('preparing', { note: 'adashib bosildi' })).toBe(200);
    expect((await w.row()).sent_at).toBeNull();
    await w.step('fix', { note: 'Rasm' });
    // The student still has our last day before them, so they have to see it.
    expect(await way(w)).toMatchObject({ submitted: 'now', sent: 'next' });
    await later(12, async () => expect((await w.submit()).body).toMatchObject({ error: 'blocked', blocks: ['closed'] }));
  });

  it('a paper brought while «sent» stood there by mistake goes along once that is taken back', async () => {
    const w = await story();
    await w.submit();
    await w.step('sent');
    await w.bring({ type: 'passport' });
    const better = await w.bring({ type: 'passport' });
    expect((await w.line('passport:main'))?.doc_id).toBe(w.docs['passport:main']);
    expect(await w.step('preparing', { note: 'adashib bosildi' })).toBe(200);
    expect(await w.line('passport:main')).toMatchObject({ state: 'uploaded', doc_id: better });
    expect((await w.line('photo:main'))?.doc_id).toBe(w.docs['photo:main']);
  });

  it('a wrong step past «sent» can be taken back as well', async () => {
    const w = await story(live([at(200, 10)]));
    await w.submit();
    await w.step('preparing');
    await w.step('review', { note: 'adashib' });
    expect((await w.row()).sent_at).toBeTruthy();
    await w.step('preparing', { note: 'adashib bosildi' });
    expect((await w.row()).sent_at).toBeNull();
  });

  it('what the university had long before is not taken back with a later «sent»', async () => {
    const w = await story(live([at(200, 10)]));
    await w.submit();
    await w.step('sent');
    await w.step('fix', { note: 'Rasm' });
    await w.submit();
    await w.step('sent');
    await w.step('preparing', { note: 'adashib bosildi' });
    expect((await w.row()).sent_at).toBeTruthy();
    await w.step('fix', { note: 'Rasm' });
    await later(12, async () => expect((await w.submit()).status).toBe(200));
  });

  it('with «sent» left out, a fix the university asks for is still not stopped by the closing day', async () => {
    const w = await story(live([at(200, 10)]));
    await w.submit();
    await w.step('review', { note: 'pochta orqali' });
    await later(12, async () => {
      await w.step('fix', { note: 'Rasm' });
      expect(await way(w)).toMatchObject({ sent: 'done', review: 'now' });
      expect((await w.submit()).body).toEqual({ ok: true, status: 'preparing' });
    });
  });

  it('an answer to the university leaves the application there, and nobody has looked at it yet', async () => {
    const w = await story();
    await w.submit();
    await w.step('sent');
    await w.step('fix', { note: 'Rasm' });
    expect((await w.submit()).body).toEqual({ ok: true, status: 'preparing' });
    expect(await way(w)).toMatchObject({ submitted: 'done', sent: 'done', review: 'now' });
    expect((await w.page(w.c)).line.find((x) => x.state === 'now')).toMatchObject({ status: 'preparing', due: (await w.row()).send_due });
    // Not «your documents are checked».
    expect((await w.told('status')).map((x) => x.params.status)).toEqual(['submitted', 'sent', 'fix', 'submitted']);
  });

  it('what the university has never seen is still marked as changed after an answer to it', async () => {
    const w = await story();
    await w.submit();
    await w.step('sent');
    await w.c('PATCH', '/profile', { person: { passport_no: 'FA7654321' } });
    expect((await w.page(staff.c)).changed).toEqual(['person.passport_no']);
    await w.step('fix', { note: 'Rasm' });
    expect((await w.submit()).status).toBe(200);
    expect((await w.page(staff.c)).changed).toEqual(['person.passport_no']);
  });

  it('a step is taken only from where the page stood, not after a colleague or the student was quicker', async () => {
    const w = await story();
    await w.submit();
    // Both have it open. The admin refuses the passport, then whoever keeps it presses the next step.
    expect((await admin.c('POST', `/documents/${w.docs['passport:main']}/review`, { status: 'rejected', reason: 'Burchagi kesilgan' })).status).toBe(200);
    expect(await w.step('preparing', { from: 'submitted' })).toBe(409);
    expect((await w.row()).status).toBe('fix');
    expect((await w.told('status')).map((x) => x.params.status)).toEqual(['submitted']);
    expect((await w.c('POST', `/applications/${w.id}/withdraw`)).status).toBe(200);
    expect(await w.step('sent', { from: 'fix', note: 'Raqami 2027-00123' })).toBe(409);
    expect((await w.row()).status).toBe('withdrawn');
    // Seen as it is, it can still be opened again.
    expect(await w.step('submitted', { from: 'withdrawn', note: 'adashib' })).toBe(200);
  });

  it('what the university has cannot be moved to another start', async () => {
    const w = await story(live([at(200, 30), at(400, 200)]));
    await w.submit();
    await w.step('sent');
    await w.step('fix', { note: 'Rasm' });
    expect((await w.page(w.c)).intakes).toEqual([]);
    expect(await w.choose(month(400))).toEqual({ status: 409, body: { error: 'changed' } });
    // Nor to another major; what stood there may come along.
    const major = (x: string) => w.c('PATCH', `/applications/${w.id}`, { major: x });
    expect((await major((await w.row()).major)).status).toBe(200);
    expect(await major('Law')).toEqual({ status: 409, body: { error: 'changed' } });
  });

  it('a new link for an interview reaches the student', async () => {
    const w = await story();
    await w.submit();
    await w.step('interview', { note: 'x', interview_at: `${day(5)}T06:00:00Z`, interview_place: 'https://zoom.us/j/1' });
    await staff.c('PATCH', `/applications/${w.id}/work`, { interview_place: 'https://zoom.us/j/2' });
    expect((await w.told('interview')).map((x) => x.params.place)).toEqual(['https://zoom.us/j/2']);
    // The time that was announced cannot simply vanish.
    for (const interview_at of [null, '']) expect(await staff.c('PATCH', `/applications/${w.id}/work`, { interview_at })).toEqual({ status: 400, body: { error: 'required:interview_at' } });
  });

  it('an offer whose last day has passed is not accepted without a word; our staff may still write it down', async () => {
    const w = await story();
    await w.submit();
    await w.step('accepted', { note: 'x', offer_until: day(3) });
    await later(5, async () => {
      expect(await w.c('POST', `/applications/${w.id}/offer`, { accept: true })).toEqual({ status: 409, body: { error: 'offer_over' } });
      expect((await w.row()).status).toBe('accepted');
      expect(await w.step('enrolled')).toBe(200);
    });
  });

  it('a guess at what a letter means stays with our staff', async () => {
    const w = await story();
    await w.submit();
    await addLetter(env, { studentId: w.me, applicationId: w.id, from: 'a@example.edu', subject: 'x', body: 'y', source: 'mail', suggested: 'rejected', files: [] });
    expect((await w.page(w.c)).letters.map((l) => l.suggested)).toEqual([null]);
    expect((await w.page(staff.c)).letters.map((l) => l.suggested)).toEqual(['rejected']);
  });
});

describe('an application of the student\'s own hand', () => {
  beforeAll(() => putSetting(env.DB, 'rates_auto', false));
  const morning = () => dailyJobs(env, tashkentToday(), new Date());

  it('is reminded of until it is marked as submitted, also when the university closes sooner than it had said', async () => {
    const w = await story(live([at(200, 20)]), {}, 'portal');
    await w.submit();
    // Nobody of us has it in their hands after the check.
    expect(await w.step('preparing')).toBe(200);
    expect(await w.row()).toMatchObject({ send_due: null, close_on: day(20) });
    const days = async () => (await w.told('submit')).map((x) => [x.params.days, x.params.date]);
    await later(5, morning);
    expect(await days()).toEqual([]);
    await later(6, morning);
    expect(await days()).toEqual([[14, day(20)]]);
    await later(7, async () => {
      expect(await w.catalog(live([at(200, 10)]))).toEqual([]);
      await morning();
    });
    expect(await days()).toEqual([[14, day(20)], [3, day(10)]]);
    await later(8, async () => {
      expect((await w.c('POST', `/applications/${w.id}/mark`, { from: 'preparing', to: 'sent', day: day(8), number: 'KR-7' })).status).toBe(200);
      expect(await w.row()).toMatchObject({ status: 'sent', app_number: 'KR-7' });
    });
    for (const d of [9, 10, 11]) await later(d, morning);
    expect(await days()).toHaveLength(2);
    expect(await w.told('closed')).toEqual([]);
    // Of all this our staff have heard only what the student did.
    expect((await many('SELECT DISTINCT kind FROM notifications WHERE user_id = ? AND link = ? ORDER BY kind', staff.id, `/staff/queue/${w.id}`)).map((x) => x.kind)).toEqual(['new_application', 'student_step']);
  });

  it('does not wait for us when the university closes: they hear of its last day while we are still checking, and after it', async () => {
    const w = await story(live([at(200, 5)]), {}, 'portal');
    await w.submit();
    for (const d of [1, 2, 3, 4, 5]) await later(d, morning);
    expect((await w.told('submit')).map((x) => [x.params.days, x.params.status])).toEqual([[3, 'submitted'], [1, 'submitted'], [0, 'submitted']]);
    for (const d of [6, 7]) await later(d, morning);
    expect((await w.told('closed')).map((x) => [x.params.status, x.params.own, x.params.date])).toEqual([['submitted', 2, day(5)]]);
    // Our check comes too late: nobody is told to submit it now.
    await later(7, async () => expect(await w.step('preparing')).toBe(200));
    expect((await w.told('status')).at(-1)?.params).toMatchObject({ status: 'preparing', own: 2, date: day(5), late: 1 });
  });

  it('is still theirs to mark after the door has closed: they may have been there in time and forgotten to say so', async () => {
    const w = await story(live([at(200, 10)]), {}, 'portal');
    await w.submit();
    await w.step('preparing');
    await later(11, async () => {
      await morning();
      expect((await w.told('closed')).map((x) => [x.params.status, x.params.own])).toEqual([['preparing', 2]]);
      expect((await w.page(w.c)).marks).toEqual(['sent']);
      expect((await w.c('POST', `/applications/${w.id}/mark`, { from: 'preparing', to: 'sent', day: day(9) })).status).toBe(200);
      expect((await w.row()).sent_at.slice(0, 10)).toBe(day(9));
    });
  });

  it('goes back to the student and on again like any other while we check', async () => {
    const w = await story(live([at(200, 40)]), {}, 'portal');
    await w.submit();
    await w.step('preparing');
    const review = async (body: object) => expect((await staff.c('POST', `/documents/${w.docs['passport:main']}/review`, body)).status).toBe(200);
    await review({ status: 'rejected', reason: 'Boshqa odamniki' });
    expect((await w.row()).status).toBe('fix');
    await review({ status: 'verified' });
    // Put right: it is theirs to submit again, and no day of ours has come back with it.
    expect(await w.row()).toMatchObject({ status: 'preparing', send_due: null });
    expect((await w.told('status')).at(-1)?.params).toMatchObject({ status: 'preparing', own: 2, date: day(40) });
  });
});

describe('drafts that move', () => {
  const twice = [at(200, 10), at(400, 200)];
  const missed = [at(200, -1), at(400, 200)];

  it('a slip in a closing day, put right a minute later, leaves the draft where it was', async () => {
    const w = await story(live(twice));
    await w.catalog(live(missed));
    expect((await w.row()).term).toBe(month(400));
    await w.catalog(live(twice));
    expect((await w.row()).term).toBe(month(200));
    // Whoever has chosen the later start themselves stays there.
    expect((await w.choose(month(400))).status).toBe(200);
    await w.catalog(live(missed));
    await w.catalog(live(twice));
    expect((await w.row()).term).toBe(month(400));
  });

  it('an earlier start without a day does not hide the next one that is open', async () => {
    const unknown = start(month(100), null, { sure: false });
    const w = await story(live([unknown, at(200, 10), at(400, 200)]));
    await w.choose(month(200));
    await w.catalog(live([unknown, at(200, -1), at(400, 200)]));
    expect(await w.row()).toMatchObject({ term: month(400), close_on: day(200) });
  });

  it('the month of a start put right: the draft follows', async () => {
    const w = await story(live([at(200, 60)]));
    await w.catalog(live([at(170, 60)]));
    expect(await w.row()).toMatchObject({ term: month(170), close_on: day(60) });
  });

  it('every move is told, with the day while there is still one', async () => {
    const w = await story(live(twice));
    expect(await w.catalog(live(missed))).toEqual([w.me]);
    expect(await w.told('intake')).toHaveLength(1);
    await w.catalog(live(twice));
    expect((await w.told('intake')).map((x) => x.params.term)).toEqual([month(400), month(200)]);
    // Our own last day is over, the one of the university is not.
    const soon = await story(live([at(200, 10), at(400, 3)]));
    await soon.catalog(live([at(200, -1), at(400, 3)]));
    expect((await soon.told('intake')).map((x) => x.params)).toEqual([{ uni: `University ${n}`, term: month(400), date: day(3) }]);
  });

  it('only those whose draft has moved are woken', async () => {
    const w = await story(live(twice));
    // They stand at the next start already.
    await w.c('POST', '/applications', { university_id: w.uni, program_code: 'bachelor-en', term: month(400) });
    expect(await w.catalog(live(missed))).toEqual([]);
  });

  it('a page opened before the draft moved does not send it unseen', async () => {
    const w = await story(live(twice));
    const seen = (await w.page(w.c)).term;
    await w.catalog(live(missed));
    expect(await w.submit({ term: seen })).toEqual({ status: 409, body: { error: 'changed' } });
    expect((await w.submit({ term: (await w.page(w.c)).term })).status).toBe(200);
  });

  it('what is sent is one start, not the name of one with the days of another', async () => {
    const w = await story(live(twice));
    const res = await meanwhile(async () => expect((await w.choose(month(400))).status).toBe(200), () => w.submit({ term: month(200) }));
    const { status, term, close_on } = await w.row();
    if (res.status === 200) expect({ status, term, close_on }).toEqual({ status: 'submitted', term: month(200), close_on: day(10) });
    else expect({ status, term, close_on }).toEqual({ status: 'draft', term: month(400), close_on: day(200) });
  });

  describe('more of them than one morning moves', () => {
    const [shut, next] = [at(200, 3), at(400, 250)];
    const MANY = 100_000;
    /** So many more students with a draft like this one, at each of these starts. */
    async function crowd(w: Awaited<ReturnType<typeof story>>, many: number, starts: Intake[]) {
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO users (id, email, name, find, consent_at, consent_version, email_verified)
           WITH RECURSIVE k(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM k WHERE i < ?2) SELECT ?1 + i, 'crowd' || i || '@example.com', 'S', '', datetime('now'), '1', 1 FROM k`,
        ).bind(MANY, many),
        env.DB.prepare('INSERT INTO profiles (user_id, study, percent) SELECT u.id, p.study, 100 FROM users u JOIN profiles p ON p.user_id = ?2 WHERE u.id > ?1').bind(MANY, w.me),
        ...starts.map((i) =>
          env.DB.prepare(
            `INSERT INTO applications (user_id, university_id, program_code, term, uni, program, close_on, close_sure, send_by)
             SELECT u.id, a.university_id, a.program_code, ?3, a.uni, a.program, ?4, 1, a.send_by FROM users u JOIN applications a ON a.id = ?2 WHERE u.id > ?1`,
          ).bind(MANY, w.id, i.term, i.close)),
      ]);
    }
    const morning = (d: number) => later(d, () => dailyJobs(env, tashkentToday(), new Date()));
    /** What the students of this university were told. */
    const words = (w: { uni: number }) =>
      many(`SELECT n.kind, count(*) AS n FROM notifications n JOIN applications a ON n.link = '/apps/' || a.id WHERE a.university_id = ? GROUP BY 1 ORDER BY 1`, w.uni);
    beforeAll(() => putSetting(env.DB, 'rates_auto', false));
    afterEach(() => env.DB.prepare('DELETE FROM users WHERE id > ?').bind(MANY).run());

    it('nobody is told that there is no other start while there is one', async () => {
      const w = await story(live([shut, next]));
      await crowd(w, 230, [shut]);
      await morning(4);
      // Whoever is left goes the next day.
      expect((await words(w)).map((x) => x.kind)).toEqual(['intake']);
      await morning(5);
      expect(await words(w)).toEqual([{ kind: 'intake', n: 231 }]);
    });

    it('those who stand at the next start already stay where they are, hear that the door has closed, and do not hold up the others', async () => {
      const w = await story(live([shut, next]));
      await crowd(w, 230, [shut, next]);
      // Another university, and a draft made after all of theirs.
      const s = await story(live([shut, next]));
      await morning(4);
      expect((await s.row()).term).toBe(next.term);
      expect(await words(s)).toEqual([{ kind: 'intake', n: 1 }]);
      expect(await words(w)).toEqual([{ kind: 'closed', n: 230 }, { kind: 'intake', n: 1 }]);
    });
  });
});
