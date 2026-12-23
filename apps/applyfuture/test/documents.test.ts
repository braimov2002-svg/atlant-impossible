import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../src/server/index';
import { profileStmt } from '../src/server/profiles';
import { addDays, tashkentToday } from '../src/shared/dates';
import type { Status } from '../src/shared/status';
import type { DocInfo } from '../src/shared/types';
import { addUniversity, env, holding, many, one, PASSWORD, pdf, person, startDb, stopDb, upload, withDb, type Client } from './helpers';
import { program, student as sampleStudent } from './sample';

type Who = { id: number; c: Client };
let admin: Who;
let staff: Who;
/** A colleague who has nothing to do with anybody here. */
let other: Who;
beforeAll(async () => {
  await startDb();
  admin = await person({ email: 'admin@example.com', role: 'admin', name: 'Admin' });
  staff = await person({ email: 'staff@example.com', role: 'staff', name: 'Xodim' });
  other = await person({ email: 'other@example.com', role: 'staff', name: 'Begona' });
}, 60_000);
afterAll(() => stopDb());

const MB = 1024 * 1024;
const NOT_FOUND = { status: 404, body: { error: 'not_found' } };
const refused = (status: number, error: string) => ({ status, body: { error } });
let n = 0;

const sql = (q: string, ...p: (string | number | null)[]) => env.DB.prepare(q).bind(...p).run();
const learner = () => person({ email: `d${++n}@example.com`, name: 'Malika Karimova', manager: staff.id });
const send = (c: Client, fields: Record<string, string | File>) => c('POST', '/documents', upload({ file: pdf(), ...fields }));
async function put(c: Client, type: string, fields: Record<string, string | File> = {}): Promise<number> {
  const res = await send(c, { type, ...fields });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body.id;
}
const list = async (c: Client, query = '') => (await c('GET', `/documents${query}`)).body.documents as DocInfo[];
const ids = (docs: DocInfo[]) => docs.map((d) => d.id);
const row = (id: number) => one('SELECT * FROM documents WHERE id = ?', id);
/** The files of papers. One whose form was refused waits for the next try: pieces.test.ts. */
const filesOf = (student: number) => many<{ id: number; size: number }>('SELECT id, size FROM files f WHERE user_id = ? AND EXISTS (SELECT 1 FROM documents WHERE file_id = f.id) ORDER BY id', student);
/** The last one that came, with a paper or without. */
const lastFile = async (student: number) => (await one<{ id: number }>('SELECT max(id) AS id FROM files WHERE user_id = ?', student))!.id;
const logOf = (student: number) => many('SELECT user_id, action, ref FROM access_log WHERE student_id = ? ORDER BY id', student);

/** An application kept by `staff` that was given these documents, written straight into the database. */
async function application(student: number, status: Status, docs: Record<string, number>): Promise<number> {
  const u = await addUniversity({ slug: `u${++n}` });
  const res = await sql(
    `INSERT INTO applications (user_id, university_id, program_code, term, status, staff_id, needs, uni, program) VALUES (?, ?, 'bachelor-en', '2027-09', ?, ?, '[]', ?, ?)`,
    student, u, status, staff.id, JSON.stringify({ id: u, name: 'Sample University' }), JSON.stringify(program()),
  );
  for (const [key, doc] of Object.entries(docs)) await sql('INSERT INTO application_docs (application_id, key, document_id) VALUES (?, ?, ?)', res.meta.last_row_id, key, doc);
  return res.meta.last_row_id;
}
let waiting = false;
afterEach(() => expect(waiting, 'before() never had its turn').toBe(false));
/**
 * Does `first` right before the next batch of the server, or the one after `skip` others, as if
 * another request had been faster; `times` in a row. An upload looks with one batch and writes with the next.
 */
function before(first: () => Promise<unknown>, skip = 0, times = 1) {
  const db = env.DB;
  let left = skip;
  waiting = true;
  const watched: D1Database = new Proxy(db, {
    get(target, key) {
      if (key === 'batch') {
        return async (statements: D1PreparedStatement[]) => {
          if (left-- === 0) {
            env.DB = db;
            await first();
            waiting = --times > 0;
            if (waiting) {
              left = skip;
              env.DB = watched;
            }
          }
          return db.batch(statements);
        };
      }
      const v = Reflect.get(target, key);
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
  env.DB = watched;
}

describe('uploading', () => {
  it('the list tells everything about each document, in the usual order', async () => {
    const s = await learner();
    const extra = await put(s.c, 'other', { title: '  Sport   sertifikati ' });
    const english = await put(s.c, 'school_diploma', { part: 'translation', lang: 'en' });
    const stamp = await put(s.c, 'school_diploma', { part: 'apostille', lang: 'en' });
    const paper = await put(s.c, 'school_diploma', { title: 'x'.repeat(200) });
    const passport = await put(s.c, 'passport', { file: pdf(700, 'Mening pasportim.PDF'), expires_on: '2031-05-06' });
    const docs = await list(s.c);
    expect(ids(docs)).toEqual([passport, paper, stamp, english, extra]);
    expect(docs[0]).toEqual({
      id: passport, type: 'passport', part: 'main', lang: '', about: '', status: 'uploaded', reason: '', expires_on: '2031-05-06', title: '',
      name: 'Mening pasportim.pdf', mime: 'application/pdf', size: 700, created_at: expect.any(String), reviewed_at: null, used: 0, by_staff: false,
    });
    expect(docs[1].title).toHaveLength(120);
    // Only a translation has a language.
    expect(docs.slice(1).map((d) => [d.part, d.lang])).toEqual([['main', ''], ['apostille', ''], ['translation', 'en'], ['main', '']]);
    expect(docs[4].title).toBe('Sport sertifikati');
  });

  it('a new version replaces the old one', async () => {
    const s = await learner();
    const old = await put(s.c, 'passport');
    const now = await put(s.c, 'passport', { file: pdf(300) });
    expect(ids(await list(s.c))).toEqual([now]);
    // No application needs the old one: it goes with its file.
    expect(await row(old)).toBeNull();
    expect(await filesOf(s.id)).toEqual([{ id: (await row(now)).file_id, size: 300 }]);
    expect(await many('SELECT DISTINCT file_id FROM file_parts WHERE file_id NOT IN (SELECT id FROM files)')).toEqual([]);
  });

  it('the current version changes only for the same part and language', async () => {
    const s = await learner();
    const paper = await put(s.c, 'school_diploma');
    const stamp = await put(s.c, 'school_diploma', { part: 'apostille' });
    const korean = await put(s.c, 'school_diploma', { part: 'translation', lang: 'ko' });
    await put(s.c, 'school_diploma', { part: 'translation', lang: 'en' });
    const english = await put(s.c, 'school_diploma', { part: 'translation', lang: 'en' });
    const marks = await put(s.c, 'school_transcript');
    expect(ids(await list(s.c))).toEqual([paper, stamp, korean, english, marks]);
  });

  it('two recommendation letters live side by side', async () => {
    const s = await learner();
    const [a, b] = [await put(s.c, 'recommendation'), await put(s.c, 'recommendation')];
    expect(ids(await list(s.c))).toEqual([a, b]);
    const c = await put(s.c, 'recommendation', { replaces: String(a) });
    expect(ids(await list(s.c))).toEqual([b, c]);
    for (const type of ['other', 'experience', 'portfolio']) {
      await put(s.c, type);
      await put(s.c, type);
      expect((await list(s.c)).filter((d) => d.type === type), type).toHaveLength(2);
    }
  });

  it('only a current document of the same student and kind can be replaced', async () => {
    const [s, someone] = [await learner(), await learner()];
    const theirs = await put(someone.c, 'recommendation');
    const passport = await put(s.c, 'passport');
    const old = await put(s.c, 'recommendation');
    await application(s.id, 'sent', { 'recommendation:main': old });
    const now = await put(s.c, 'recommendation', { replaces: String(old) });
    for (const replaces of [theirs, passport, old, 999_999, 'x', -1]) {
      expect(await send(s.c, { type: 'recommendation', replaces: String(replaces) }), String(replaces)).toEqual(NOT_FOUND);
    }
    expect(ids(await list(s.c))).toEqual([passport, now]);
    expect(ids(await list(someone.c))).toEqual([theirs]);
    expect(await filesOf(s.id)).toHaveLength(3);
  });

  it('where there is only one, it makes room, whichever version the page still knows', async () => {
    const s = await learner();
    const old = await put(s.c, 'passport');
    await application(s.id, 'sent', { 'passport:main': old });
    await put(s.c, 'passport', { replaces: String(old) });
    // Another file from the same page.
    const better = await put(s.c, 'passport', { replaces: String(old) });
    expect(ids(await list(s.c))).toEqual([better]);
    // Another exam has no place of its own to take.
    const ielts = await put(s.c, 'language_cert', { about: 'ielts', expires_on: '2031-05-06' });
    await application(s.id, 'sent', { 'language_cert:main': ielts });
    const newer = await put(s.c, 'language_cert', { about: 'ielts', expires_on: '2031-05-06' });
    expect(await send(s.c, { type: 'language_cert', about: 'toefl', expires_on: '2031-05-06', replaces: String(ielts) })).toEqual(NOT_FOUND);
    expect(ids(await list(s.c))).toEqual([better, newer]);
  });

  it('refuses what does not fit, and keeps nothing of it', async () => {
    const s = await learner();
    const cases: [Record<string, string | File>, number, string][] = [
      [{ type: 'visa' }, 400, 'invalid:type'],
      [{ type: 'toString' }, 400, 'invalid:type'],
      [{}, 400, 'invalid:type'],
      [{ type: 'application_form' }, 403, 'forbidden'],
      [{ type: 'passport', part: 'apostille' }, 400, 'invalid:part'],
      [{ type: 'school_diploma', part: 'copy' }, 400, 'invalid:part'],
      [{ type: 'school_diploma', part: 'translation' }, 400, 'required:lang'],
      [{ type: 'school_diploma', part: 'translation', lang: 'toString' }, 400, 'required:lang'],
      [{ type: 'passport', expires_on: '2027-02-30' }, 400, 'invalid:expires_on'],
      [{ type: 'passport', file: '' }, 400, 'required:file'],
      [{ type: 'passport', file: 'passport.pdf' }, 404, 'not_found'],
      [{ type: 'passport', file: new File([], 'a.pdf') }, 400, 'file_empty'],
      [{ type: 'passport', file: new File(['<html>'], 'a.pdf', { type: 'application/pdf' }) }, 400, 'file_type'],
      [{ type: 'passport', file: pdf(10 * MB + 1) }, 413, 'file_big'],
    ];
    for (const [fields, status, error] of cases) expect(await send(s.c, fields), error).toEqual(refused(status, error));
    expect(await s.c('POST', '/documents', 'passport')).toEqual(refused(400, 'bad_json'));
    // Refused by its length alone.
    expect(await s.c('POST', '/documents', upload({ type: 'passport', file: pdf() }), { 'content-length': String(11 * MB) })).toEqual(refused(413, 'file_big'));
    expect(await list(s.c)).toEqual([]);
    expect(await filesOf(s.id)).toEqual([]);
  });

  it('the last day of a passport is taken from the profile', async () => {
    const s = await learner();
    const p = sampleStudent();
    const until = async (passport_expires: string) => void (await (await profileStmt(env, s.id, { ...p, person: { ...p.person, passport_expires } })).run());
    await until('2034-06-30');
    const expiry = async (fields = {}, type = 'passport') => (await row(await put(s.c, type, fields))).expires_on;
    expect(await expiry()).toBe('2034-06-30');
    expect(await expiry({ expires_on: '2035-06-30' })).toBe('2035-06-30');
    // That was the old one: this must be another.
    await until('2025-06-30');
    expect(await send(s.c, { type: 'passport' })).toEqual(refused(400, 'required:expires_on'));
    expect(await expiry({ expires_on: '2036-06-30' })).toBe('2036-06-30');
    expect(await expiry({}, 'medical')).toBeNull();
    expect(await expiry({}, 'parents_passport')).toBeNull();
    // Nothing is known yet.
    expect((await row(await put((await learner()).c, 'passport'))).expires_on).toBeNull();
  });

  it('takes no paper whose last day has passed', async () => {
    const s = await learner();
    const today = tashkentToday();
    for (const type of ['passport', 'medical', 'language_cert']) expect(await send(s.c, { type, expires_on: addDays(today, -1) }), type).toEqual(refused(400, 'doc_over'));
    expect(await list(s.c)).toEqual([]);
    expect(await filesOf(s.id)).toEqual([]);
    expect((await row(await put(s.c, 'medical', { expires_on: today }))).expires_on).toBe(today);
  });

  it('what our staff upload is checked at once', async () => {
    const s = await learner();
    const id = await put(staff.c, 'application_form', { student: String(s.id) });
    expect(await list(s.c)).toMatchObject([{ id, type: 'application_form', status: 'verified', reviewed_at: expect.any(String) }]);
    expect(await one('SELECT user_id, uploaded_by FROM files WHERE id = ?', (await row(id)).file_id)).toEqual({ user_id: s.id, uploaded_by: staff.id });
    expect((await row(id)).reviewed_by).toBe(staff.id);
    // It takes the place of the student's own as well.
    await put(s.c, 'photo');
    const photo = await put(admin.c, 'photo', { student: String(s.id) });
    expect((await list(s.c)).filter((d) => d.type === 'photo')).toMatchObject([{ id: photo, status: 'verified' }]);
    // For whom?
    expect(await send(staff.c, { type: 'photo' })).toEqual(NOT_FOUND);
    expect(await send(staff.c, { type: 'photo', student: String(admin.id) })).toEqual(NOT_FOUND);
  });

  it('what our staff put in or take out is on record, and only their own may go', async () => {
    const s = await learner();
    const own = await put(s.c, 'passport');
    const form = await put(staff.c, 'application_form', { student: String(s.id) });
    expect((await list(s.c)).map((d) => [d.id, d.by_staff])).toEqual([[own, false], [form, true]]);
    expect(await staff.c('DELETE', `/documents/${own}`)).toEqual(refused(403, 'forbidden'));
    // Pressed twice: gone once.
    expect((await Promise.all([1, 2].map(() => staff.c('DELETE', `/documents/${form}`)))).map((r) => r.status)).toContain(200);
    await s.c('DELETE', `/documents/${own}`);
    expect(await logOf(s.id)).toEqual([
      { user_id: staff.id, action: 'doc_add', ref: 'application_form' },
      { user_id: staff.id, action: 'doc_delete', ref: 'application_form' },
    ]);
  });

  it('what the student uploaded comes back when our version is deleted', async () => {
    const s = await learner();
    const own = await put(s.c, 'passport');
    const ours = await put(staff.c, 'passport', { student: String(s.id) });
    expect(ids(await list(s.c))).toEqual([ours]);
    expect((await staff.c.raw('GET', `/documents/${own}/file`)).status).toBe(200);
    expect((await staff.c('DELETE', `/documents/${ours}`)).status).toBe(200);
    expect(await list(s.c)).toMatchObject([{ id: own, status: 'uploaded', by_staff: false }]);
    // Their own next version takes its place for good.
    const next = await put(s.c, 'passport');
    expect(await many('SELECT id FROM documents WHERE user_id = ?', s.id)).toEqual([{ id: next }]);
    expect(await filesOf(s.id)).toHaveLength(1);
  });

  it('one place cannot fill the store of everybody: 200 MB a day, without what our staff put in', async () => {
    const [s, someone] = [await learner(), await learner()];
    const big = (c: Client, student: number, ip = '192.0.2.77') =>
      c('POST', '/documents', upload({ file: pdf(1.5 * MB), type: 'other', ...(c === staff.c ? { student: String(student) } : {}) }), { 'cf-connecting-ip': ip });
    expect((await big(s.c, s.id)).status).toBe(200);
    expect(await many(`SELECT n FROM attempts WHERE key LIKE 'bytes:%' AND n = 1536`)).toHaveLength(1);
    await sql(`UPDATE attempts SET n = 199 * 1024 WHERE key LIKE 'bytes:%'`);
    expect(await big(someone.c, someone.id)).toEqual(refused(429, 'day_full'));
    expect((await big(staff.c, someone.id)).status).toBe(200);
    expect((await big(someone.c, someone.id, '192.0.2.78')).status).toBe(200);
    expect(await filesOf(someone.id)).toHaveLength(2);
    await sql(`DELETE FROM attempts WHERE key LIKE 'bytes:%'`);
  });

  it('what came by mail does not take the room of the papers, and their own scan under ours goes with their next one', async () => {
    const s = await learner();
    await sql(`INSERT INTO files (user_id, name, mime, size, parts, uploaded_by) VALUES (?, 'x.pdf', 'application/pdf', ?, 1, NULL)`, s.id, 40 * MB);
    const own = await put(s.c, 'passport');
    const ours = await put(staff.c, 'passport', { student: String(s.id) });
    expect((await many('SELECT id FROM documents WHERE user_id = ? ORDER BY id', s.id)).map((d) => d.id)).toEqual([own, ours]);
    const next = await put(s.c, 'passport');
    expect((await many('SELECT id FROM documents WHERE user_id = ?', s.id)).map((d) => d.id)).toEqual([next]);
  });

  it('files leave the last part of the database to everything else', async () => {
    const s = await learner();
    const db = env.DB;
    const full = (size: number) =>
      withDb(
        () => ({
          prepare: (q: string) =>
            q.startsWith('INSERT INTO files')
              ? { bind: (...p: unknown[]) => ({ run: async () => db.prepare(q).bind(...p).run().then((r) => ({ ...r, meta: { ...r.meta, size_after: size } })) }) }
              : db.prepare(q),
        }),
        () => send(s.c, { type: 'passport' }),
      );
    expect(await full(421 * MB)).toEqual(refused(503, 'no_room'));
    expect(await filesOf(s.id)).toEqual([]);
    expect((await full(419 * MB)).status).toBe(200);
  });

  it('strangers leave the last room for files to our staff and whoever they look after', async () => {
    const [s, stranger] = [await learner(), await person({ email: `d${++n}@example.com` })];
    await holding(361, async () => {
      expect(await send(stranger.c, { type: 'passport' })).toEqual(refused(503, 'no_room'));
      expect(await filesOf(stranger.id)).toEqual([]);
      expect((await send(s.c, { type: 'passport' })).status).toBe(200);
      // Once somebody of ours takes care of them, they go on.
      expect((await admin.c('PATCH', `/staff/students/${stranger.id}`, { manager_id: staff.id })).status).toBe(200);
      expect((await send(stranger.c, { type: 'passport' })).status).toBe(200);
    });
    const another = await person({ email: `d${++n}@example.com` });
    expect((await holding(359, () => send(another.c, { type: 'passport' }))).status).toBe(200);
  });

  it('a failure changes nothing, and the next try needs only the form', async () => {
    const s = await learner();
    const id = await put(s.c, 'passport');
    const files = await filesOf(s.id);
    await sql(`CREATE TRIGGER stop BEFORE INSERT ON documents WHEN NEW.title = 'stop' BEGIN SELECT RAISE(ABORT, 'stop'); END`);
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(await send(s.c, { type: 'passport', title: 'stop' })).toEqual(refused(500, 'server_error'));
    } finally {
      quiet.mockRestore();
      await sql('DROP TRIGGER stop');
    }
    expect(await filesOf(s.id)).toEqual(files);
    expect(ids(await list(s.c))).toEqual([id]);
    const file = await lastFile(s.id);
    const now = await s.c('POST', '/documents', { type: 'passport', file });
    expect(await many('SELECT id, file_id FROM documents WHERE user_id = ?', s.id)).toEqual([{ id: now.body.id, file_id: file }]);
    expect(await many('SELECT id FROM files WHERE user_id = ?', s.id)).toEqual([{ id: file }]);
  });

  it('is the same when files are kept in R2', async () => {
    const s = await learner();
    const box = new Map<string, Uint8Array>();
    env.FILES = {
      put: async (key: string, bytes: Uint8Array) => box.set(key, bytes),
      get: async (key: string) => (box.has(key) ? { arrayBuffer: async () => box.get(key)!.slice().buffer } : null),
      delete: async (keys: string[]) => keys.forEach((k) => box.delete(k)),
      list: async ({ prefix }: { prefix: string }) => ({ objects: [...box.keys()].filter((k) => k.startsWith(prefix)) }),
    } as unknown as R2Bucket;
    try {
      await put(s.c, 'passport', { file: pdf(600_000) });
      expect(box.size).toBe(2);
      const id = await put(s.c, 'passport', { file: pdf(300) });
      expect(box.size).toBe(1);
      expect((await (await s.c.raw('GET', `/documents/${id}/file`)).arrayBuffer()).byteLength).toBe(300);
      expect((await s.c('DELETE', `/documents/${id}`)).status).toBe(200);
      expect(box.size).toBe(0);
      expect(await filesOf(s.id)).toEqual([]);
    } finally {
      env.FILES = undefined;
    }
  });

  it('two uploads of the same paper at once leave one of them', async () => {
    const s = await learner();
    const first = await put(s.c, 'passport');
    await application(s.id, 'sent', { 'passport:main': first });
    const made = await Promise.all([300, 400, 500].map((size) => put(s.c, 'passport', { file: pdf(size) })));
    const docs = await list(s.c);
    expect(docs).toHaveLength(1);
    expect(made).toContain(docs[0].id);
    expect(await filesOf(s.id)).toHaveLength(2);
    expect(await one('SELECT replaced_by FROM documents WHERE id = ?', first)).toEqual({ replaced_by: docs[0].id });
  });
});

describe('uploading while something else happens', () => {
  it('what two other uploads have left meanwhile is replaced as well', async () => {
    const s = await learner();
    before(async () => {
      await put(s.c, 'passport');
      await put(s.c, 'passport');
    }, 1);
    const now = await put(s.c, 'passport');
    expect(ids(await list(s.c))).toEqual([now]);
    expect(await filesOf(s.id)).toHaveLength(1);
  });

  it('a paper that was deleted and uploaded anew meanwhile leaves no file behind', async () => {
    const s = await learner();
    const old = await put(s.c, 'passport');
    before(async () => {
      await s.c('DELETE', `/documents/${old}`);
      await put(s.c, 'passport');
    }, 1);
    const now = await put(s.c, 'passport');
    expect(ids(await list(s.c))).toEqual([now]);
    expect(await filesOf(s.id)).toHaveLength(1);
  });

  it('a letter that was replaced meanwhile is not replaced once more', async () => {
    const s = await learner();
    const old = await put(s.c, 'recommendation');
    await application(s.id, 'sent', { 'recommendation:main': old });
    before(async () => {
      const next = await put(s.c, 'recommendation', { replaces: String(old) });
      await put(s.c, 'recommendation', { replaces: String(next) });
    }, 1);
    expect(await send(s.c, { type: 'recommendation', replaces: String(old) })).toEqual(NOT_FOUND);
    expect(await list(s.c)).toHaveLength(1);
    expect(await filesOf(s.id)).toHaveLength(2);
  });

  it('other papers and other students are not in the way', async () => {
    const all = await Promise.all(Array.from({ length: 12 }, learner));
    const types = ['photo', 'cv', 'motivation', 'medical', 'school_diploma', 'school_transcript', 'bank_statement', 'birth_certificate'];
    const sent = await Promise.all([...all.map((s) => send(s.c, { type: 'passport' })), ...types.map((type) => send(all[0].c, { type }))]);
    expect(sent.map((r) => r.status)).toEqual(sent.map(() => 200));
    expect(await list(all[0].c)).toHaveLength(9);
  });

  it('two of the same millisecond get different numbers', async () => {
    const [s, someone] = [await learner(), await learner()];
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now());
    try {
      before(() => put(someone.c, 'passport'), 1);
      const id = await put(s.c, 'passport');
      expect(ids(await list(s.c))).toEqual([id]);
      expect(ids(await list(someone.c))).toEqual([id - 1]);
    } finally {
      clock.mockRestore();
    }
  });

  it('gives up when others are faster five times, and keeps nothing', async () => {
    const s = await learner();
    before(() => put(s.c, 'passport', { file: pdf(300) }), 1, 5);
    expect(await send(s.c, { type: 'passport' })).toEqual(refused(409, 'changed'));
    expect(await filesOf(s.id)).toMatchObject([{ size: 300 }]);
    expect(await list(s.c)).toMatchObject([{ size: 300 }]);
  });

  it('nothing is kept for an account that was erased meanwhile', async () => {
    const erase = (s: Who) => async () => expect((await s.c('POST', '/auth/delete', { password: PASSWORD })).status).toBe(200);
    // While the file was still on its way.
    const s = await learner();
    const file = pdf();
    const body = file.stream().pipeThrough(new TransformStream({ flush: erase(s) }));
    // As a browser sends it: with its length, so that it is read by the route itself and not before the sign-in.
    const headers = { 'x-size': String(file.size), 'content-length': String(file.size), cookie: `apply_s=${s.c.jar.get('apply_s')}` };
    const res = await app.request('http://test/api/files', { method: 'POST', headers, body, duplex: 'half' } as RequestInit, env);
    expect({ status: res.status, body: await res.json() }).toEqual(NOT_FOUND);
    // Between looking and writing.
    const late = await learner();
    before(erase(late), 1);
    expect(await send(late.c, { type: 'passport' })).toEqual(NOT_FOUND);
    for (const { id } of [s, late]) {
      expect(await many('SELECT id FROM documents WHERE user_id = ?', id)).toEqual([]);
      expect(await lastFile(id)).toBeNull();
    }
  });

  it('clearing away for such an account does not touch the files of others', async () => {
    const [s, someone] = [await learner(), await learner()];
    before(async () => {
      const id = await lastFile(s.id);
      expect((await s.c('POST', '/auth/delete', { password: PASSWORD })).status).toBe(200);
      // Its number goes to an upload that has no document yet.
      await sql(`INSERT INTO files (id, user_id, name, mime, size, parts) VALUES (?, ?, 'x.pdf', 'application/pdf', 100, 1)`, id, someone.id);
    }, 1);
    expect(await send(s.c, { type: 'passport' })).toEqual(NOT_FOUND);
    expect(await lastFile(someone.id)).toBeTruthy();
  });
});

describe('limits', () => {
  it('60 uploads an hour', async () => {
    const s = await learner();
    await put(s.c, 'passport');
    const change = async (set: string) => expect((await sql(`UPDATE attempts SET ${set} WHERE key LIKE ?`, `%:${s.id}`)).meta.changes).toBe(1);
    await change('n = 59');
    await put(s.c, 'photo');
    const files = await filesOf(s.id);
    expect(await send(s.c, { type: 'cv' })).toEqual(refused(429, 'too_many'));
    expect(await filesOf(s.id)).toEqual(files);
    await put((await learner()).c, 'cv');
    // 59 minutes later, and 61.
    await change(`until = datetime(until, '-59 minutes')`);
    expect(await send(s.c, { type: 'cv' })).toEqual(refused(429, 'too_many'));
    await change(`until = datetime(until, '-2 minutes')`);
    await put(s.c, 'cv');
  });

  it('80 documents: then one can only take the place of another', async () => {
    const s = await learner();
    await sql(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 80)
       INSERT INTO files (user_id, name, mime, size, parts) SELECT ?, 'x.pdf', 'application/pdf', 100, 1 FROM n`,
      s.id,
    );
    await sql(`INSERT INTO documents (user_id, type, file_id) SELECT user_id, 'other', id FROM files WHERE user_id = ?`, s.id);
    const [{ id }] = await list(s.c);
    expect(await send(s.c, { type: 'other' })).toEqual(refused(409, 'storage_full'));
    expect(await send(s.c, { type: 'passport' })).toEqual(refused(409, 'storage_full'));
    expect(await filesOf(s.id)).toHaveLength(80);
    await put(s.c, 'other', { replaces: String(id) });
    expect(await list(s.c)).toHaveLength(80);
    // The last place is taken while a file is on its way to it.
    await s.c('DELETE', `/documents/${(await list(s.c))[0].id}`);
    before(() => put(s.c, 'other'), 1);
    expect(await send(s.c, { type: 'other' })).toEqual(refused(409, 'storage_full'));
    expect(await list(s.c)).toHaveLength(80);
    expect(await filesOf(s.id)).toHaveLength(80);
  });

  it('40 MB, older versions included', async () => {
    const s = await learner();
    const passport = await put(s.c, 'passport');
    await sql('UPDATE files SET size = ? WHERE user_id = ?', 40 * MB - 300, s.id);
    expect(await send(s.c, { type: 'photo', file: pdf(301) })).toEqual(refused(409, 'storage_full'));
    const photo = await put(s.c, 'photo', { file: pdf(300) });
    // What goes away makes room, what an application keeps does not.
    await application(s.id, 'sent', { 'passport:main': passport });
    expect(await send(s.c, { type: 'passport' })).toEqual(refused(409, 'storage_full'));
    expect(ids(await list(s.c))).toEqual([passport, photo]);
    await put(s.c, 'photo', { file: pdf(299) });
    expect(await filesOf(s.id)).toHaveLength(2);
  });

  it('what our staff refused takes no room, and there is always some for what they ask for', async () => {
    const s = await learner();
    const full = refused(409, 'storage_full');
    const grow = (id: number, size: number) => sql('UPDATE files SET size = ? WHERE id = (SELECT file_id FROM documents WHERE id = ?)', size, id);
    const [passport, photo] = [await put(s.c, 'passport'), await put(s.c, 'photo')];
    for (const id of [passport, photo]) await grow(id, 20 * MB);
    // The university has both: they stay for good.
    const app = await application(s.id, 'sent', { 'passport:main': passport, 'photo:main': photo });
    expect(await send(s.c, { type: 'photo' })).toEqual(full);
    expect((await staff.c('POST', `/documents/${photo}/review`, { status: 'rejected', reason: 'Rasm xira' })).status).toBe(200);
    await grow(await put(s.c, 'photo'), 20 * MB);
    expect(await send(s.c, { type: 'medical' })).toEqual(full);
    await sql(`UPDATE applications SET status = 'fix' WHERE id = ?`, app);
    await grow(await put(s.c, 'medical'), 10 * MB);
    expect(await send(s.c, { type: 'cv' })).toEqual(full);
  });
});

describe('who sees what', () => {
  it('a document of another student is not found', async () => {
    const [s, someone] = [await learner(), await learner()];
    const id = await put(s.c, 'passport');
    const calls: [string, string, unknown?][] = [
      ['GET', `/documents/${id}/file`], ['DELETE', `/documents/${id}`], ['GET', `/documents?student=${s.id}`],
      ['POST', '/documents', upload({ type: 'passport', student: String(s.id), file: pdf() })],
    ];
    for (const [method, path, body] of calls) expect(await someone.c(method, path, body), `${method} ${path}`).toEqual(NOT_FOUND);
    // The same answer as for one that does not exist.
    expect(await someone.c('GET', '/documents/999999/file')).toEqual(NOT_FOUND);
    expect(await someone.c('DELETE', '/documents/x')).toEqual(NOT_FOUND);
    expect(await list(someone.c)).toEqual([]);
    expect(ids(await list(s.c))).toEqual([id]);
  });

  it('staff see only their students', async () => {
    const s = await learner();
    const id = await put(s.c, 'passport');
    for (const who of [staff, admin]) {
      expect(await list(who.c, `?student=${s.id}`)).toEqual(await list(s.c));
      expect((await who.c.raw('GET', `/documents/${id}/file`)).status).toBe(200);
    }
    const log = await logOf(s.id);
    expect(await other.c('GET', `/documents?student=${s.id}`)).toEqual(NOT_FOUND);
    expect(await other.c('GET', `/documents/${id}/file`)).toEqual(NOT_FOUND);
    expect(await other.c('POST', `/documents/${id}/review`, { status: 'verified' })).toEqual(NOT_FOUND);
    expect(await other.c('DELETE', `/documents/${id}`)).toEqual(NOT_FOUND);
    expect(await send(other.c, { type: 'passport', student: String(s.id) })).toEqual(NOT_FOUND);
    expect(await staff.c('GET', '/documents')).toEqual(NOT_FOUND);
    expect(await list(s.c)).toMatchObject([{ id, status: 'uploaded' }]);
    expect(await logOf(s.id)).toEqual(log);
  });

  it('opening a file is written to the log', async () => {
    const s = await learner();
    const id = await put(s.c, 'passport', { file: pdf(600_000, 'Pasport.pdf') });
    const own = await s.c.raw('GET', `/documents/${id}/file`);
    expect(own.headers.get('content-disposition')).toBe(`inline; filename*=UTF-8''Pasport.pdf`);
    expect(Buffer.from(await own.arrayBuffer()).equals(Buffer.from(await pdf(600_000).arrayBuffer()))).toBe(true);
    // Looking at one's own things is nobody's business.
    expect(await logOf(s.id)).toEqual([]);
    const res = await staff.c.raw('GET', `/documents/${id}/file?download=1`);
    expect(res.headers.get('content-disposition')).toMatch(/^attachment/);
    expect(await logOf(s.id)).toEqual([{ user_id: staff.id, action: 'file', ref: 'passport' }]);
  });

  it('a slow download does not go on with a file that has come since', async () => {
    const [s, someone] = [await learner(), await learner()];
    const scan = (letter: string) => new File(['%PDF-', letter.repeat(3 * 512 * 1024)], 'x.pdf');
    const id = await put(s.c, 'cv', { file: scan('a') });
    const reader = (await s.c.raw('GET', `/documents/${id}/file`)).body!.getReader();
    const got = [(await reader.read()).value!];
    await s.c('DELETE', `/documents/${id}`);
    // The database may give this one the number of the file that is gone.
    await put(someone.c, 'passport', { file: scan('b') });
    const rest = async () => {
      for (let part = await reader.read(); !part.done; part = await reader.read()) got.push(part.value);
    };
    await expect(rest()).rejects.toThrow();
    expect(got.map((part) => String.fromCharCode(part.at(-1)!))).not.toContain('b');
  });

  it('staff do not find another document under the number of one that is gone', async () => {
    const [s, someone] = [await learner(), await learner()];
    const gone = await put(s.c, 'passport');
    await s.c('DELETE', `/documents/${gone}`);
    const next = await put(someone.c, 'passport');
    expect(await staff.c('POST', `/documents/${gone}/review`, { status: 'rejected', reason: 'MALIKA KARIMOVA: rasm xira' })).toEqual(NOT_FOUND);
    expect(await staff.c('GET', `/documents/${gone}/file`)).toEqual(NOT_FOUND);
    expect(await list(someone.c)).toMatchObject([{ id: next, status: 'uploaded', reason: '' }]);
    expect(await many('SELECT 1 FROM notifications WHERE user_id = ?', someone.id)).toEqual([]);
  });

  it('an older version used by an application still opens', async () => {
    const s = await learner();
    const old = await put(s.c, 'passport', { file: pdf(300) });
    await application(s.id, 'review', { 'passport:main': old });
    const next = await put(s.c, 'passport', { file: pdf(400) });
    const now = await put(s.c, 'passport', { file: pdf(500) });
    // The one between them was never sent; without it the first one stays an older version.
    expect(await row(next)).toBeNull();
    expect(ids(await list(s.c))).toEqual([now]);
    for (const c of [s.c, staff.c]) {
      const res = await c.raw('GET', `/documents/${old}/file`);
      expect((await res.arrayBuffer()).byteLength).toBe(300);
    }
    expect(await other.c('GET', `/documents/${old}/file`)).toEqual(NOT_FOUND);
  });

  it('applications still in our hands take the new version', async () => {
    const s = await learner();
    const old = await put(s.c, 'passport');
    const open = await application(s.id, 'preparing', { 'passport:main': old });
    const away = await application(s.id, 'sent', { 'passport:main': old });
    expect(await list(s.c)).toMatchObject([{ id: old, used: 2 }]);
    const now = await put(s.c, 'passport');
    expect(await list(s.c)).toMatchObject([{ id: now, used: 1 }]);
    const using = (app: number) => many('SELECT document_id FROM application_docs WHERE application_id = ? AND replaced_at IS NULL', app);
    expect(await using(open)).toEqual([{ document_id: now }]);
    expect(await using(away)).toEqual([{ document_id: old }]);
  });
});

describe('checking', () => {
  const told = async (student: number) =>
    (await many('SELECT kind, params, link FROM notifications WHERE user_id = ? ORDER BY id', student)).map((x) => ({ ...x, params: JSON.parse(x.params) }));

  it('rejecting needs a reason and tells the student', async () => {
    const s = await learner();
    const id = await put(s.c, 'passport');
    const review = (b: unknown) => staff.c('POST', `/documents/${id}/review`, b);
    for (const reason of [undefined, null, '', '  \n ']) expect(await review({ status: 'rejected', reason })).toEqual(refused(400, 'required:reason'));
    expect(await list(s.c)).toMatchObject([{ status: 'uploaded', reason: '', reviewed_at: null }]);
    expect(await told(s.id)).toEqual([]);

    expect(await review({ status: 'rejected', reason: ' Rasm  xira ' })).toEqual({ status: 200, body: { ok: true } });
    expect(await list(s.c)).toMatchObject([{ id, status: 'rejected', reason: 'Rasm xira', reviewed_at: expect.any(String) }]);
    expect((await row(id)).reviewed_by).toBe(staff.id);
    expect(await told(s.id)).toEqual([{ kind: 'doc_rejected', params: { doc: 'passport', reason: 'Rasm xira' }, link: `/docs?doc=${id}` }]);
    expect(await logOf(s.id)).toEqual([{ user_id: staff.id, action: 'review', ref: 'passport: rejected' }]);

    await review({ status: 'rejected', reason: 'x'.repeat(900) });
    expect((await row(id)).reason).toHaveLength(500);
  });

  it('the mail about it goes out at once', async () => {
    const s = await learner();
    const id = await put(s.c, 'passport');
    await sql('UPDATE notifications SET mail = 0');
    const mails: { to: string[]; html: string }[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => (mails.push(JSON.parse(String(init.body))), Response.json({ id: '1' })));
    Object.assign(env, { RESEND_API_KEY: 'test', MAIL_FROM: 'ApplyFuture <xabar@example.org>' });
    try {
      expect((await staff.c('POST', `/documents/${id}/review`, { status: 'rejected', reason: 'Rasm xira' })).status).toBe(200);
    } finally {
      vi.unstubAllGlobals();
      Object.assign(env, { RESEND_API_KEY: undefined, MAIL_FROM: undefined });
    }
    expect(mails).toMatchObject([{ to: [`d${n}@example.com`], html: expect.stringContaining(`http://test/docs?doc=${id}"`) }]);
  });

  it('a rejected document that is fine after all loses its reason, and nobody is bothered', async () => {
    const s = await learner();
    const id = await put(s.c, 'passport');
    await staff.c('POST', `/documents/${id}/review`, { status: 'rejected', reason: 'Rasm xira' });
    expect((await admin.c('POST', `/documents/${id}/review`, { status: 'verified', reason: 'Yaxshi' })).status).toBe(200);
    expect(await list(s.c)).toMatchObject([{ id, status: 'verified', reason: '' }]);
    expect((await row(id)).reviewed_by).toBe(admin.id);
    expect(await told(s.id)).toHaveLength(1);
  });

  it('is for staff only and knows two answers', async () => {
    const s = await learner();
    const id = await put(s.c, 'passport');
    expect(await s.c('POST', `/documents/${id}/review`, { status: 'verified' })).toEqual(refused(403, 'forbidden'));
    for (const status of ['uploaded', '', undefined, ['verified']]) {
      expect(await staff.c('POST', `/documents/${id}/review`, { status, reason: 'x' })).toEqual(refused(400, 'invalid:status'));
    }
    expect(await list(s.c)).toMatchObject([{ status: 'uploaded' }]);
  });

  it('only the current version can be checked', async () => {
    const s = await learner();
    const old = await put(s.c, 'passport');
    await application(s.id, 'sent', { 'passport:main': old });
    await put(s.c, 'passport');
    expect(await staff.c('POST', `/documents/${old}/review`, { status: 'rejected', reason: 'Rasm xira' })).toEqual(refused(409, 'doc_replaced'));
    expect(await row(old)).toMatchObject({ status: 'uploaded', reason: '' });
  });

  it('a new version that comes while staff are looking wins', async () => {
    const s = await learner();
    const reject = async (id: number) => {
      before(() => put(s.c, 'passport'));
      expect(await staff.c('POST', `/documents/${id}/review`, { status: 'rejected', reason: 'Rasm xira' })).toEqual(refused(409, 'doc_replaced'));
    };
    await reject(await put(s.c, 'passport'));
    const [{ id: kept }] = await list(s.c);
    await application(s.id, 'sent', { 'passport:main': kept });
    await reject(kept);
    expect(await row(kept)).toMatchObject({ status: 'uploaded', reason: '' });
    expect(await list(s.c)).toMatchObject([{ status: 'uploaded' }]);
    expect(await told(s.id)).toEqual([]);
    expect(await logOf(s.id)).toEqual([]);
  });

  it('of two colleagues the second is told what the first has said', async () => {
    const s = await learner();
    const id = await put(s.c, 'passport');
    const say = (who: typeof staff, status: string, was: string, reason = '') => who.c('POST', `/documents/${id}/review`, { status, was, reason });
    expect((await say(staff, 'rejected', 'uploaded', 'Rasm xira')).status).toBe(200);
    expect(await say(admin, 'verified', 'uploaded')).toEqual(refused(409, 'doc_judged'));
    expect(await say(admin, 'rejected', 'uploaded', 'Rasm xira')).toEqual(refused(409, 'doc_judged'));
    expect(await list(s.c)).toMatchObject([{ status: 'rejected', reason: 'Rasm xira' }]);
    expect((await row(id)).reviewed_by).toBe(staff.id);
    // One's own a second time, because no answer came: done, but the student hears of it once.
    expect((await say(staff, 'rejected', 'uploaded', 'Rasm xira')).status).toBe(200);
    expect(await told(s.id)).toHaveLength(1);
    // Whoever has seen it may judge otherwise.
    expect((await say(admin, 'verified', 'rejected')).status).toBe(200);
    expect(await logOf(s.id)).toMatchObject([{ user_id: staff.id, ref: 'passport: rejected' }, { user_id: admin.id, ref: 'passport: verified' }]);
  });

  it('an application with a rejected document goes back to the student', async () => {
    const s = await learner();
    const id = await put(s.c, 'passport');
    const app = await application(s.id, 'submitted', { 'passport:main': id });
    await staff.c('POST', `/documents/${id}/review`, { status: 'rejected', reason: 'Rasm xira' });
    expect(await one('SELECT status FROM applications WHERE id = ?', app)).toEqual({ status: 'fix' });
  });

  it('whoever sends an application back keeps it, unless a colleague does already', async () => {
    const s = await learner();
    const id = await put(s.c, 'passport');
    const [free, theirs] = [await application(s.id, 'submitted', { 'passport:main': id }), await application(s.id, 'submitted', { 'passport:main': id })];
    await sql('UPDATE applications SET staff_id = NULL WHERE id = ?', free);
    await sql('UPDATE applications SET staff_id = ? WHERE id = ?', other.id, theirs);
    await staff.c('POST', `/documents/${id}/review`, { status: 'rejected', reason: 'Rasm xira' });
    expect(await many('SELECT id, status, staff_id FROM applications WHERE user_id = ? ORDER BY id', s.id)).toEqual([
      { id: free, status: 'fix', staff_id: staff.id }, { id: theirs, status: 'fix', staff_id: other.id },
    ]);
  });
});

describe('deleting', () => {
  it('takes the file with it', async () => {
    const s = await learner();
    const [passport, photo] = [await put(s.c, 'passport'), await put(s.c, 'photo')];
    const { file_id } = await row(passport);
    expect(await s.c('DELETE', `/documents/${passport}`)).toEqual({ status: 200, body: { ok: true } });
    expect(ids(await list(s.c))).toEqual([photo]);
    expect(await filesOf(s.id)).toHaveLength(1);
    expect(await many('SELECT 1 FROM file_parts WHERE file_id = ?', file_id)).toEqual([]);
    expect(await s.c('DELETE', `/documents/${passport}`)).toEqual(NOT_FOUND);
  });

  it('pressing twice takes nothing else with it', async () => {
    const s = await learner();
    const id = await put(s.c, 'passport');
    const { file_id } = await row(id);
    before(async () => {
      await s.c('DELETE', `/documents/${id}`);
      // An upload that has stored its file, but no document yet.
      await sql(`INSERT INTO files (id, user_id, name, mime, size, parts) VALUES (?, ?, 'x.pdf', 'application/pdf', 100, 1)`, file_id, s.id);
    });
    expect((await s.c('DELETE', `/documents/${id}`)).status).toBe(200);
    expect(await lastFile(s.id)).toBe(file_id);
  });

  it('a document used in a sent application cannot be deleted', async () => {
    const s = await learner();
    const [passport, photo, cv] = [await put(s.c, 'passport'), await put(s.c, 'photo'), await put(s.c, 'cv')];
    const app = await application(s.id, 'submitted', { 'passport:main': passport, 'other:main': passport, 'photo:main': photo });
    // It was sent with this one once, and that stays on record.
    await sql(`UPDATE application_docs SET replaced_at = datetime('now') WHERE application_id = ? AND document_id = ?`, app, photo);
    await application(s.id, 'draft', { 'cv:main': cv });
    expect((await list(s.c)).map((d) => [d.id, d.used])).toEqual([[passport, 1], [photo, 1], [cv, 0]]);
    for (const id of [passport, photo]) expect(await s.c('DELETE', `/documents/${id}`)).toEqual(refused(409, 'doc_used'));
    expect((await s.c('DELETE', `/documents/${cv}`)).status).toBe(200);
    expect(ids(await list(s.c))).toEqual([passport, photo]);
    expect(await filesOf(s.id)).toHaveLength(2);
  });

  it('one that is refused leaves the versions as they were', async () => {
    const s = await learner();
    await application(s.id, 'sent', { 'passport:main': await put(s.c, 'passport') });
    const now = await put(s.c, 'passport');
    await application(s.id, 'sent', { 'passport:main': now });
    expect(await s.c('DELETE', `/documents/${now}`)).toEqual(refused(409, 'doc_used'));
    expect(ids(await list(s.c))).toEqual([now]);
  });

  it('staff delete only what staff have uploaded', async () => {
    const s = await learner();
    const own = await put(s.c, 'passport');
    const form = await put(staff.c, 'application_form', { student: String(s.id) });
    for (const who of [staff, admin]) expect(await who.c('DELETE', `/documents/${own}`)).toEqual(refused(403, 'forbidden'));
    expect((await admin.c('DELETE', `/documents/${form}`)).status).toBe(200);
    expect(ids(await list(s.c))).toEqual([own]);
  });

  it('brings back the version before it, if an application has kept that one', async () => {
    const s = await learner();
    const first = await put(s.c, 'passport');
    await application(s.id, 'sent', { 'passport:main': first });
    const second = await put(s.c, 'passport');
    const app = await application(s.id, 'sent', { 'passport:main': second });
    const third = await put(s.c, 'passport');
    // The middle one is free again, but the first one must not become current because of that.
    await sql('DELETE FROM applications WHERE id = ?', app);
    expect((await s.c('DELETE', `/documents/${second}`)).status).toBe(200);
    expect(ids(await list(s.c))).toEqual([third]);
    expect((await s.c('DELETE', `/documents/${third}`)).status).toBe(200);
    expect(await list(s.c)).toMatchObject([{ id: first, used: 1 }]);
  });
});
