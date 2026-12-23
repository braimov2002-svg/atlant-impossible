import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eraseStudent } from '../src/server/accounts';
import { addLetter, lettersFor, type NewLetter } from '../src/server/letters';
import { addUniversity, env, many, one, pdf, person, startDb, stopDb, upload } from './helpers';

type Someone = Awaited<ReturnType<typeof person>>;
let admin: Someone, keeper: Someone, other: Someone;
let student: Someone, stranger: Someone;
let app: number, second: number, foreign: number;

beforeAll(async () => {
  await startDb();
  admin = await person({ email: 'admin@example.com', role: 'admin' });
  keeper = await person({ email: 'keeper@example.com', name: 'Keeper', role: 'staff' });
  other = await person({ email: 'other@example.com', role: 'staff' });
  student = await person({ email: 's1@example.com', name: 'Malika Karimova' });
  stranger = await person({ email: 's2@example.com', name: 'Aziz Aliyev' });
  app = await addApp(student.id, 'Sejong University');
  second = await addApp(student.id, 'Inha University');
  foreign = await addApp(stranger.id, 'Ajou University');
}, 60_000);
afterAll(() => stopDb());
beforeEach(async () => {
  for (const t of ['letters', 'files', 'events', 'notifications', 'access_log']) await env.DB.prepare(`DELETE FROM ${t}`).run();
});

/** An application we have handed to a partner, kept by `keeper`; or one the student has made there themselves. */
async function addApp(user: number, uni: string, submit = 'cabinet') {
  const id = await addUniversity({ slug: uni.split(' ')[0].toLowerCase(), name: uni });
  const res = await env.DB.prepare(`INSERT INTO applications (user_id, university_id, program_code, status, staff_id, uni, program) VALUES (?, ?, 'x', 'sent', ?, ?, '{}')`)
    .bind(user, id, keeper.id, JSON.stringify({ name: uni, submit })).run();
  return res.meta.last_row_id;
}
const arrived = (over: Partial<NewLetter> = {}) =>
  addLetter(env, { studentId: student.id, applicationId: app, source: 'mail', from: 'office@example.edu', subject: 'Result', body: 'Dear Malika', files: [], ...over }) as Promise<number>;
const counts = async () => Object.fromEntries(await Promise.all(['letters', 'files', 'file_parts', 'events', 'notifications'].map(async (t) => [t, (await one(`SELECT count(*) n FROM ${t}`)).n])));
const NOTHING = { letters: 0, files: 0, file_parts: 0, events: 0, notifications: 0 };

describe('a letter our staff write down', () => {
  it('reaches the student with its files, the history and a notification', async () => {
    const form = upload({ from: 'Admission Office', subject: 'Certificate of  admission', body: 'Dear Malika,\n\nsee the file.', file: pdf(300, 'admission.pdf') });
    form.append('file', pdf(200, 'visa.pdf'));
    const res = await keeper.c('POST', `/applications/${app}/letters`, form);
    expect(res).toEqual({ status: 200, body: { id: expect.any(Number) } });
    const letter = {
      id: res.body.id, application_id: app, from: 'Admission Office', subject: 'Certificate of admission', body: 'Dear Malika,\n\nsee the file.',
      source: 'staff', suggested: null, handled: true, created_at: expect.any(String),
      files: [{ id: expect.any(Number), name: 'admission.pdf', mime: 'application/pdf', size: 300 }, { id: expect.any(Number), name: 'visa.pdf', mime: 'application/pdf', size: 200 }],
    };
    expect(await lettersFor(env, app)).toEqual([letter]);
    expect((await student.c('GET', '/letters')).body).toEqual({ letters: [{ ...letter, student: { id: student.id, name: 'Malika Karimova' }, university: 'Sejong University' }] });
    expect(await many('SELECT application_id, user_id, kind, note, public FROM events')).toEqual([{ application_id: app, user_id: keeper.id, kind: 'letter', note: 'Certificate of admission', public: 1 }]);
    const [n] = await many('SELECT user_id, kind, params, link FROM notifications');
    expect({ ...n, params: JSON.parse(n.params) }).toEqual({ user_id: student.id, kind: 'letter', params: { uni: 'Sejong University', subject: 'Certificate of admission' }, link: `/apps/${app}` });
  });

  it('without a sender comes from the university, and moves the application up in the lists', async () => {
    await env.DB.prepare(`UPDATE applications SET updated_at = '2026-01-01 00:00:00' WHERE id = ?`).bind(app).run();
    await keeper.c('POST', `/applications/${app}/letters`, upload({ subject: 'Scan', file: pdf() }));
    expect(await lettersFor(env, app)).toMatchObject([{ from: 'Sejong University', body: '' }]);
    expect((await one('SELECT updated_at FROM applications WHERE id = ?', app)).updated_at > '2026-12').toBe(true);
  });

  it('sent once more because its answer was lost, is there once', async () => {
    const to = `/applications/${app}/letters`;
    const letter = { subject: 'By phone', body: 'They ask for the original.' };
    const { body: first } = await keeper.c('POST', to, letter);
    expect((await keeper.c('POST', to, { ...letter, tried: 4 })).body).toEqual(first);
    expect(await counts()).toMatchObject({ letters: 1, events: 1, notifications: 1 });
    // Other words are another letter, and so are the same ones that nobody has tried before.
    await keeper.c('POST', to, { ...letter, body: 'They have received it.', tried: 4 });
    await keeper.c('POST', to, letter);
    expect(await counts()).toMatchObject({ letters: 3 });
  });

  it('needs a subject, and a text or a file', async () => {
    const to = `/applications/${app}/letters`;
    expect(await keeper.c('POST', to, upload({ body: 'text' }))).toEqual({ status: 400, body: { error: 'required:subject' } });
    expect(await keeper.c('POST', to, upload({ subject: 'S', body: ' \n ' }))).toEqual({ status: 400, body: { error: 'required:body' } });
    expect(await keeper.c('POST', to, 'words')).toEqual({ status: 400, body: { error: 'bad_json' } });
    expect(await counts()).toEqual(NOTHING);
  });

  it('is not written when one of its files is refused', async () => {
    const send = async (...files: File[]) => {
      const form = upload({ subject: 'S', body: 'B' });
      for (const f of files) form.append('file', f);
      return keeper.c('POST', `/applications/${app}/letters`, form);
    };
    expect(await send(pdf(), pdf(), pdf(), pdf(), pdf(), pdf())).toEqual({ status: 400, body: { error: 'too_many_files' } });
    expect(await send(pdf(), new File(['plain words'], 'letter.pdf'))).toEqual({ status: 400, body: { error: 'file_type' } });
    expect(await send(pdf(10 * 1024 * 1024 + 1))).toEqual({ status: 413, body: { error: 'file_big' } });
    expect(await counts()).toMatchObject({ letters: 0, events: 0, notifications: 0 });
  });

  it('is not stored readable, and not at all without the key', async () => {
    await arrived({ body: 'You are admitted, Malika' });
    const row = await one('SELECT id, body FROM letters');
    expect(row.body).not.toMatch(/Malika|admitted/);
    // The text of one letter cannot be passed off as the text of another.
    const twin = await arrived();
    await env.DB.prepare('UPDATE letters SET body = ? WHERE id = ?').bind(row.body, twin).run();
    await expect(lettersFor(env, app)).rejects.toMatchObject({ status: 503, message: 'storage_key' });
    await env.DB.prepare('DELETE FROM letters').run();
    await env.DB.prepare('DELETE FROM events').run();

    const key = env.FILE_KEY;
    env.FILE_KEY = undefined;
    try {
      const res = await keeper.c('POST', `/applications/${app}/letters`, upload({ subject: 'S', body: 'secret', file: pdf() }));
      expect(res).toEqual({ status: 503, body: { error: 'storage_off' } });
      const plain = await keeper.c('POST', `/applications/${app}/letters`, upload({ subject: 'S', body: 'secret' }));
      expect(plain).toEqual({ status: 503, body: { error: 'storage_off' } });
    } finally {
      env.FILE_KEY = key;
    }
    expect(await counts()).toEqual(NOTHING);
  });

  it('only staff write them, and only for applications they may see', async () => {
    const form = () => upload({ subject: 'S', body: 'B' });
    expect(await student.c('POST', `/applications/${app}/letters`, form())).toEqual({ status: 403, body: { error: 'forbidden' } });
    for (const id of [app, 99999]) expect(await other.c('POST', `/applications/${id}/letters`, form())).toEqual({ status: 404, body: { error: 'not_found' } });
    expect(await counts()).toEqual(NOTHING);
  });
});

describe('the lists', () => {
  it('what a university writes about an application the student has made there themselves waits for nobody of us', async () => {
    const own = await addApp(student.id, 'Hanyang University', 'portal');
    const id = await arrived({ applicationId: own });
    const list = async (p: Someone) => (await p.c('GET', '/letters')).body.letters.map((l: { id: number }) => l.id);
    expect([await list(student), await list(keeper), await list(admin)]).toEqual([[id], [], []]);
    // It is there for whoever wants to help.
    expect((await keeper.c('GET', `/applications/${own}`)).body.letters).toMatchObject([{ id, handled: false }]);
    await env.DB.prepare('DELETE FROM applications WHERE id = ?').bind(own).run();
  });

  it('students see all their own, staff the ones nobody has dealt with, each only what is theirs', async () => {
    const [a, b] = [await arrived({ suggested: 'accepted' }), await arrived({ applicationId: null, subject: 'Hello' })];
    const c = await arrived({ studentId: stranger.id, applicationId: foreign });
    const done = await arrived({ by: keeper.id });
    const ids = async (p: Someone) => (await p.c('GET', '/letters')).body.letters.map((l: { id: number }) => l.id);
    expect(await ids(student)).toEqual([done, b, a]);
    expect(await ids(stranger)).toEqual([c]);
    expect(await ids(keeper)).toEqual([c, b, a]);
    expect(await ids(admin)).toEqual([c, b, a]);
    expect(await ids(other)).toEqual([]);
    const seen = (await keeper.c('GET', '/letters')).body.letters;
    expect(seen[1]).toMatchObject({ application_id: null, university: '', student: { id: student.id, name: 'Malika Karimova' } });
    expect(seen[2]).toMatchObject({ suggested: 'accepted', handled: false, university: 'Sejong University' });
  });

  it('what a letter seems to say is a hint for our staff, not for the student', async () => {
    await arrived({ suggested: 'rejected' });
    expect((await student.c('GET', '/letters')).body.letters[0].suggested).toBeNull();
  });

  it('a colleague who may not open the application does not see its letters either', async () => {
    // `other` now knows the student through another application.
    await env.DB.prepare('UPDATE applications SET staff_id = ? WHERE id = ?').bind(other.id, second).run();
    try {
      const [a, b] = [await arrived(), await arrived({ applicationId: second })];
      const loose = await arrived({ applicationId: null });
      const ids = async (p: Someone) => (await p.c('GET', '/letters')).body.letters.map((l: { id: number }) => l.id);
      expect(await ids(other)).toEqual([loose, b]);
      expect(await ids(keeper)).toEqual([loose, a]);
      const gone = { status: 404, body: { error: 'not_found' } };
      expect(await other.c('POST', `/letters/${a}/handled`, {})).toEqual(gone);
      expect(await other.c('POST', `/letters/${b}/handled`, { application_id: app })).toEqual(gone);
      expect((await other.c('POST', `/letters/${loose}/handled`, { application_id: second })).status).toBe(200);
      // The number on the dashboard is the length of this list.
      for (const p of [keeper, other, admin]) expect((await p.c('GET', '/staff/dashboard')).body.counts.letters).toBe((await ids(p)).length);
    } finally {
      await env.DB.prepare('UPDATE applications SET staff_id = ? WHERE id = ?').bind(keeper.id, second).run();
    }
  });

  it('a letter that is still being written is not shown', async () => {
    const { meta } = await env.DB.prepare(`INSERT INTO letters (user_id, application_id, source, subject) VALUES (?, ?, 'mail', 'half')`).bind(student.id, app).run();
    expect(await lettersFor(env, app)).toEqual([]);
    expect((await student.c('GET', '/letters')).body.letters).toEqual([]);
    expect((await keeper.c('GET', '/letters')).body.letters).toEqual([]);
    expect(await keeper.c('POST', `/letters/${meta.last_row_id}/handled`)).toEqual({ status: 404, body: { error: 'not_found' } });
  });
});

describe('dealing with a letter', () => {
  it('takes it off the list, and the first who did it stays on record', async () => {
    const id = await arrived();
    expect(await keeper.c('POST', `/letters/${id}/handled`)).toEqual({ status: 200, body: { ok: true } });
    expect(await admin.c('POST', `/letters/${id}/handled`, {})).toEqual({ status: 200, body: { ok: true } });
    expect(await one('SELECT handled_by FROM letters WHERE id = ?', id)).toEqual({ handled_by: keeper.id });
    expect((await keeper.c('GET', '/letters')).body.letters).toEqual([]);
    expect((await student.c('GET', '/letters')).body.letters).toMatchObject([{ id, handled: true }]);
  });

  it('attaches it to another application, where its line in the history goes too', async () => {
    const id = await arrived({ applicationId: null });
    expect(await many('SELECT 1 FROM events')).toEqual([]);
    const events = () => many(`SELECT application_id, user_id, note, public FROM events WHERE kind = 'letter'`);
    for (const to of [second, app, app]) {
      expect(await keeper.c('POST', `/letters/${id}/handled`, { application_id: to })).toEqual({ status: 200, body: { ok: true } });
      expect(await events()).toEqual([{ application_id: to, user_id: null, note: 'Result', public: 1 }]);
    }
    expect(await lettersFor(env, second)).toEqual([]);
    // Still open: somebody has yet to act on it.
    expect(await lettersFor(env, app)).toMatchObject([{ id, handled: false }]);
  });

  it('of two letters with the same subject the right line moves', async () => {
    await arrived();
    for (const t of ['letters', 'events']) await env.DB.prepare(`UPDATE ${t} SET created_at = '2026-01-01 10:00:00'`).run();
    const later = await arrived();
    await keeper.c('POST', `/letters/${later}/handled`, { application_id: second });
    expect(await many('SELECT application_id, substr(created_at, 1, 10) AS day FROM events ORDER BY id')).toEqual([{ application_id: app, day: '2026-01-01' }, { application_id: second, day: expect.not.stringContaining('2026-01-01') }]);
  });

  it('a letter or an application of another student is not found', async () => {
    const id = await arrived();
    const gone = { status: 404, body: { error: 'not_found' } };
    expect(await other.c('POST', `/letters/${id}/handled`, {})).toEqual(gone);
    expect(await keeper.c('POST', '/letters/99999/handled', {})).toEqual(gone);
    // The keeper may see both students, but the letter is not the other one's.
    expect(await keeper.c('POST', `/letters/${id}/handled`, { application_id: foreign })).toEqual(gone);
    expect(await student.c('POST', `/letters/${id}/handled`, {})).toEqual({ status: 403, body: { error: 'forbidden' } });
    expect(await one('SELECT application_id, handled_at FROM letters WHERE id = ?', id)).toEqual({ application_id: app, handled_at: null });
  });
});

describe('files of letters', () => {
  const file = async (name = 'a.pdf') => ({ name, bytes: new Uint8Array(await pdf(700).arrayBuffer()) });

  it('come back byte for byte, to the student and to staff, whose looks are logged', async () => {
    const f = await file('natija.pdf');
    const id = await arrived({ files: [f] });
    const [{ id: fid }] = (await lettersFor(env, app))[0].files;
    const shown = await student.c.raw('GET', `/letters/${id}/files/${fid}`);
    expect(shown.status).toBe(200);
    expect(shown.headers.get('content-disposition')).toMatch(/^inline/);
    expect(new Uint8Array(await shown.arrayBuffer())).toEqual(f.bytes);
    expect(await many('SELECT 1 FROM access_log')).toEqual([]);
    const taken = await keeper.c.raw('GET', `/letters/${id}/files/${fid}?download=1`);
    expect(taken.headers.get('content-disposition')).toMatch(/^attachment.*natija\.pdf/);
    await taken.arrayBuffer();
    expect(await many('SELECT user_id, student_id, action FROM access_log')).toEqual([{ user_id: keeper.id, student_id: student.id, action: 'file' }]);
  });

  it('a file of another student is not found', async () => {
    const [mine, theirs] = [await arrived({ files: [await file()] }), await arrived({ studentId: stranger.id, applicationId: foreign, files: [await file()] })];
    const [a] = (await lettersFor(env, app))[0].files;
    const [b] = (await lettersFor(env, foreign))[0].files;
    const gone = { status: 404, body: { error: 'not_found' } };
    expect(await student.c('GET', `/letters/${theirs}/files/${b.id}`)).toEqual(gone);
    // Nor through a letter of one's own.
    expect(await student.c('GET', `/letters/${mine}/files/${b.id}`)).toEqual(gone);
    expect(await other.c('GET', `/letters/${mine}/files/${a.id}`)).toEqual(gone);
    expect(await student.c('GET', `/letters/${mine}/files/x`)).toEqual(gone);
    expect(await many('SELECT 1 FROM access_log')).toEqual([]);
  });
});

describe('storing', () => {
  it('the same mail is kept once, and its second copy leaves no files', async () => {
    const id = await arrived({ messageId: '<1@example.edu>' });
    const before = await counts();
    expect(await arrived({ messageId: '<1@example.edu>', files: [{ name: 'a.pdf', bytes: new Uint8Array(await pdf().arrayBuffer()) }] })).toBeNull();
    expect(await counts()).toEqual(before);
    expect(await one('SELECT id FROM letters')).toEqual({ id });
    // Another student may get the same one.
    expect(await arrived({ messageId: '<1@example.edu>', studentId: stranger.id, applicationId: foreign })).toBeTruthy();
  });

  it('nothing is stored for a student who has been removed', async () => {
    const gone = await person({ email: 's9@example.com', name: 'Gone Away' });
    const a = await addApp(gone.id, 'Kookmin University');
    await eraseStudent(env, gone.id);
    await env.DB.prepare('DELETE FROM events').run();
    const bytes = new Uint8Array(await pdf().arrayBuffer());
    // A mail that was on its way in at that moment.
    await expect(arrived({ studentId: gone.id, applicationId: a, files: [{ name: 'a.pdf', bytes }], notices: [{ to: keeper.id, kind: 'new_letter', params: { student: 'Gone Away', subject: 'Result' }, link: `/staff/queue/${a}` }] })).rejects.toThrow();
    // The application itself stays, for the numbers.
    expect(await keeper.c('POST', `/applications/${a}/letters`, upload({ subject: 'S', body: 'B', file: pdf() }))).toEqual({ status: 404, body: { error: 'not_found' } });
    expect(await counts()).toEqual(NOTHING);
  });

  it('is all or nothing', async () => {
    const bytes = new Uint8Array(await pdf().arrayBuffer());
    // The database gives up at the very last step.
    const db = new Proxy(env.DB, {
      get: (t, k) => (k === 'batch' ? (list: D1PreparedStatement[]) => (list.length > 2 ? Promise.reject(new Error('down')) : t.batch(list)) : (t[k as 'prepare'] as Function).bind(t)),
    });
    const letter: NewLetter = { studentId: student.id, applicationId: app, source: 'mail', from: '', subject: 'S', body: 'B', files: [{ name: 'a.pdf', bytes }] };
    await expect(addLetter({ ...env, DB: db }, letter)).rejects.toThrow('down');
    expect(await counts()).toEqual(NOTHING);
  });
});
