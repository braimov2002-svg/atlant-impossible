import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { toHex } from '../src/server/crypto';
import { hourly } from '../src/server/daily';
import { FILE_PART } from '../src/shared/limits';
import { addUniversity, env, many, one, pdf, person, startDb, stopDb, upload, type Client } from './helpers';

// Large files, sent ahead of their form and opened piece by piece (server/routes/files.ts).

type Who = { id: number; c: Client };
let staff: Who, student: Who, stranger: Who;
beforeAll(async () => {
  await startDb();
  staff = await person({ email: 'staff@example.com', role: 'staff', name: 'Xodim' });
  student = await person({ email: 's1@example.com', name: 'Malika Karimova', manager: staff.id });
  stranger = await person({ email: 's2@example.com', name: 'Aziz Aliyev' });
}, 60_000);
afterAll(() => stopDb());

const MB = 1024 * 1024;
const GONE = { status: 409, body: { error: 'file_gone' } };
const sql = (q: string, ...p: (string | number | null)[]) => env.DB.prepare(q).bind(...p).run();
const bytesOf = async (f: File) => new Uint8Array(await f.arrayBuffer());
const piece = (all: Uint8Array, seq: number) => all.slice(seq * FILE_PART, (seq + 1) * FILE_PART);

const begin = async (c: Client, f: File, headers: Record<string, string> = {}) =>
  c('POST', '/files', piece(await bytesOf(f), 0), { 'x-name': encodeURIComponent(f.name), 'x-size': String(f.size), ...headers });
/** All pieces but those in `without`; answers the file's number. */
async function ahead(c: Client, f: File, without: number[] = []): Promise<string> {
  const first = await begin(c, f);
  expect(first.status, JSON.stringify(first.body)).toBe(200);
  const all = await bytesOf(f);
  for (let seq = 1; seq * FILE_PART < f.size; seq++) {
    if (!without.includes(seq)) expect(await c('PUT', `/files/${first.body.id}/${seq}`, piece(all, seq))).toEqual({ status: 200, body: { ok: true } });
  }
  return String(first.body.id);
}
const hand = (c: Client, file: string, fields: Record<string, string> = {}) => c('POST', '/documents', upload({ type: 'other', file, ...fields }));
const files = (user: number) => many<{ id: number; user_id: number; size: number }>('SELECT id, user_id, size FROM files WHERE user_id = ? ORDER BY id', user);
const opened = () => many<{ user_id: number; ref: string }>(`SELECT user_id, ref FROM access_log WHERE action = 'file' ORDER BY id`);

describe('a file sent ahead, piece by piece', () => {
  it('becomes a paper like any other', async () => {
    const f = pdf(1.2 * MB, 'Diplom: Каримова.PDF');
    const id = await ahead(student.c, f);
    const res = await hand(student.c, id, { title: 'Sport' });
    expect(res).toEqual({ status: 200, body: { id: expect.any(Number) } });
    const { documents } = (await student.c('GET', '/documents')).body;
    expect(documents).toMatchObject([{ id: res.body.id, name: 'Diplom Каримова.pdf', mime: 'application/pdf', size: f.size, title: 'Sport', by_staff: false }]);
    const back = await student.c.raw('GET', `/documents/${res.body.id}/file`);
    expect(back.status).toBe(200);
    expect(toHex(new Uint8Array(await back.arrayBuffer()))).toBe(toHex(await bytesOf(f)));
  });

  it('the same form again gives the same paper: the first answer may have been lost', async () => {
    const id = await ahead(student.c, pdf(700_000));
    const [a, b] = await Promise.all([hand(student.c, id), hand(student.c, id)]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(b.body.id).toBe(a.body.id);
    expect((await hand(student.c, id)).body.id).toBe(a.body.id);
    // Something was corrected in between: that is not what is here. The app then sends the file anew.
    expect(await hand(student.c, id, { title: 'Sport' })).toEqual(GONE);
    expect(await hand(student.c, id, { expires_on: '2031-05-06' })).toEqual(GONE);
    expect(await many('SELECT id FROM documents WHERE file_id = ?', Number(id))).toHaveLength(1);
  });

  it('what a paper has cannot be changed any more', async () => {
    const f = pdf(700_000);
    const id = await ahead(student.c, f);
    // On its way it can: a piece whose answer was lost comes twice.
    expect((await student.c('PUT', `/files/${id}/1`, piece(await bytesOf(f), 1))).status).toBe(200);
    const doc = (await hand(student.c, id)).body.id;
    const other = await bytesOf(pdf(700_000));
    other.fill(7, 0, 100);
    expect(await student.c('PUT', `/files/${id}/0`, piece(other, 0))).toEqual(GONE);
    expect(await student.c('PUT', `/files/${id}/1`, piece(other, 1))).toEqual(GONE);
    const back = new Uint8Array(await (await student.c.raw('GET', `/documents/${doc}/file`)).arrayBuffer());
    expect(toHex(back)).toBe(toHex(await bytesOf(f)));
  });

  it('all of it has to be there; what is missing can still come', async () => {
    const f = pdf(1.7 * MB);
    const id = await ahead(student.c, f, [2]);
    expect(await hand(student.c, id)).toEqual(GONE);
    await student.c('PUT', `/files/${id}/2`, piece(await bytesOf(f), 2));
    expect((await hand(student.c, id)).status).toBe(200);
  });

  it('is only for the one who sent it', async () => {
    const f = pdf(700_000);
    const id = await ahead(student.c, f, [1]);
    const rest = piece(await bytesOf(f), 1);
    for (const who of [stranger, staff]) expect(await who.c('PUT', `/files/${id}/1`, rest)).toEqual(GONE);
    await student.c('PUT', `/files/${id}/1`, rest);
    expect(await hand(stranger.c, id)).toEqual(GONE);
    expect(await hand(staff.c, id, { student: String(student.id) })).toEqual(GONE);
    expect(await hand(student.c, '99999')).toEqual(GONE);
    expect((await hand(student.c, id)).status).toBe(200);
  });

  it('is refused at once when it is nothing for us', async () => {
    const before = await files(student.id);
    const plain = new File([new Uint8Array(700_000).fill(65)], 'a.pdf');
    expect(await begin(student.c, plain)).toEqual({ status: 400, body: { error: 'file_type' } });
    expect(await begin(student.c, new File([], 'a.pdf'))).toEqual({ status: 400, body: { error: 'file_empty' } });
    expect(await begin(student.c, pdf(700_000), { 'x-size': String(10 * MB + 1) })).toEqual({ status: 413, body: { error: 'file_big' } });
    expect(await begin(student.c, pdf(700_000), { 'x-size': 'many' })).toEqual({ status: 400, body: { error: 'bad_form' } });
    // Its first piece is not as long as it should be.
    expect(await begin(student.c, pdf(700_000), { 'x-size': '600' })).toEqual({ status: 400, body: { error: 'bad_form' } });
    expect(await begin(student.c, pdf(100), { 'x-size': '700000' })).toEqual({ status: 400, body: { error: 'bad_form' } });
    expect(await student.c('POST', '/files', new Uint8Array(10), { 'x-size': '10', 'content-length': String(FILE_PART + 1) })).toEqual({ status: 413, body: { error: 'file_big' } });
    expect(await files(student.id)).toEqual(before);

    const id = await ahead(student.c, pdf(700_000), [1]);
    const rest = piece(await bytesOf(pdf(700_000)), 1);
    for (const [seq, bytes] of [[1, rest.slice(1)], [0, rest], [2, rest], [2, new Uint8Array(0)]] as const) {
      expect(await student.c('PUT', `/files/${id}/${seq}`, bytes)).toEqual({ status: 400, body: { error: 'bad_form' } });
    }
    expect((await student.c('PUT', `/files/${id}/x`, rest)).status).toBe(404);
  });

  it('waits when the form has a mistake: only the form is sent again', async () => {
    const id = await ahead(student.c, pdf(700_000));
    expect(await hand(student.c, id, { type: 'passport', expires_on: '2020-01-01' })).toEqual({ status: 400, body: { error: 'doc_over' } });
    expect(await hand(student.c, id, { type: 'passport', replaces: '99999' })).toEqual({ status: 404, body: { error: 'not_found' } });
    expect((await hand(student.c, id, { type: 'passport', expires_on: '2031-05-06' })).status).toBe(200);
  });

  it('of a colleague belongs to the student from the form on', async () => {
    const who = await person({ email: 's7@example.com', manager: staff.id });
    const id = Number(await ahead(staff.c, pdf(700_000)));
    expect(await files(staff.id)).toMatchObject([{ id }]);
    expect(await hand(staff.c, String(id), { student: String(stranger.id) })).toMatchObject({ status: 404 });
    expect(await hand(staff.c, String(id), { student: String(who.id) })).toMatchObject({ status: 200 });
    expect(await one('SELECT user_id, uploaded_by FROM files WHERE id = ?', id)).toEqual({ user_id: who.id, uploaded_by: staff.id });
    expect(await files(staff.id)).toEqual([]);
    expect((await who.c('GET', '/documents')).body.documents).toMatchObject([{ status: 'verified', by_staff: true }]);
  });

  it('given up on the way takes no room, and goes with the next one or in the night', async () => {
    const who = await person({ email: 's3@example.com' });
    const [left, kept] = [Number(await ahead(who.c, pdf(700_000), [1])), Number(await ahead(who.c, pdf(700_000)))];
    await sql('UPDATE files SET size = ? WHERE id = ?', 40 * MB, left);
    expect((await hand(who.c, String(kept))).status).toBe(200);
    // Three hours later the next one takes its place; papers stay.
    await sql(`UPDATE files SET created_at = datetime('now', '-4 hours') WHERE user_id = ?`, who.id);
    const next = Number(await ahead(who.c, pdf(700_000)));
    expect((await files(who.id)).map((f) => f.id)).toEqual([kept, next]);
    await sql(`UPDATE files SET created_at = datetime('now', '-2 days') WHERE user_id = ?`, who.id);
    await sql(`DELETE FROM settings WHERE key LIKE 'daily%'`);
    await hourly(env, new Date());
    await hourly(env, new Date(`${new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)}T04:07:00Z`));
    expect((await files(who.id)).map((f) => f.id)).toEqual([kept]);
  });

  it('counts for its place when it begins, not when it is used', async () => {
    const who = await person({ email: 's4@example.com' });
    const at = { 'cf-connecting-ip': '192.0.2.99' };
    const f = pdf(1.5 * MB);
    const { id } = (await begin(who.c, f, at)).body;
    for (const seq of [1, 2]) await who.c('PUT', `/files/${id}/${seq}`, piece(await bytesOf(f), seq), at);
    expect(await many(`SELECT n FROM attempts WHERE key LIKE 'bytes:%' AND n = 1536`)).toHaveLength(1);
    await sql(`UPDATE attempts SET n = 200 * 1024 WHERE key LIKE 'bytes:%' AND n = 1536`);
    expect(await begin(who.c, f, at)).toEqual({ status: 429, body: { error: 'day_full' } });
    expect((await who.c('POST', '/documents', upload({ type: 'other', file: String(id) }), at)).status).toBe(200);
  });

  it('40 MB is the end, whichever way the files come', async () => {
    const who = await person({ email: 's5@example.com' });
    const [a, b] = [await ahead(who.c, pdf(700_000)), await ahead(who.c, pdf(700_000))];
    expect((await hand(who.c, a)).status).toBe(200);
    await sql('UPDATE files SET size = ? WHERE id = ?', 40 * MB - 699_999, Number(a));
    expect(await hand(who.c, b)).toEqual({ status: 409, body: { error: 'storage_full' } });
    await sql('UPDATE files SET size = ? WHERE id = ?', 40 * MB - 700_000, Number(a));
    expect((await hand(who.c, b)).status).toBe(200);
  });

  it('is the same when files are kept in R2', async () => {
    const box = new Map<string, Uint8Array>();
    env.FILES = {
      put: async (key: string, bytes: Uint8Array) => box.set(key, bytes),
      get: async (key: string) => (box.has(key) ? { arrayBuffer: async () => box.get(key)!.slice().buffer } : null),
      delete: async (keys: string[]) => keys.forEach((k) => box.delete(k)),
      list: async ({ prefix }: { prefix: string }) => ({ objects: [...box.keys()].filter((k) => k.startsWith(prefix)) }),
    } as unknown as R2Bucket;
    try {
      const who = await person({ email: 's6@example.com' });
      const f = pdf(1.2 * MB);
      const id = await ahead(who.c, f, [2]);
      expect([...box.keys()]).toEqual([`files/${id}/0`, `files/${id}/1`]);
      expect(await hand(who.c, id)).toEqual(GONE);
      await who.c('PUT', `/files/${id}/2`, piece(await bytesOf(f), 2));
      const doc = (await hand(who.c, id)).body.id;
      expect(await who.c('PUT', `/files/${id}/2`, piece(await bytesOf(f), 2))).toEqual(GONE);
      const back = await who.c.raw('GET', `/documents/${doc}/file`);
      expect(toHex(new Uint8Array(await back.arrayBuffer()))).toBe(toHex(await bytesOf(f)));
    } finally {
      env.FILES = undefined;
    }
  });
});

describe('a letter with large files', () => {
  let app: number;
  beforeAll(async () => {
    const uni = await addUniversity({ slug: 'sejong', name: 'Sejong University' });
    const res = await sql(
      `INSERT INTO applications (user_id, university_id, program_code, status, staff_id, uni, program) VALUES (?, ?, 'x', 'sent', ?, '{"name":"Sejong University"}', '{}')`,
      student.id, uni, staff.id,
    );
    app = res.meta.last_row_id;
  });
  const letter = (...sent: (string | File)[]) => {
    const form = upload({ subject: 'Offer', body: 'Dear Malika' });
    for (const f of sent) form.append('file', f);
    return staff.c('POST', `/applications/${app}/letters`, form);
  };

  it('takes them ahead or with the form, once', async () => {
    const id = await ahead(staff.c, pdf(700_000, 'offer.pdf'));
    const res = await letter(id, pdf(300, 'visa.pdf'));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await letter(id, pdf(300, 'visa.pdf'))).toEqual(res);
    expect(await staff.c('POST', `/applications/${app}/letters`, { subject: 'Offer', body: 'Dear Malika,', file: id })).toEqual(GONE);
    const { letters } = (await student.c('GET', '/letters')).body;
    expect(letters).toMatchObject([{ id: res.body.id, files: [{ id: Number(id), name: 'offer.pdf', size: 700_000 }, { name: 'visa.pdf', size: 300 }] }]);
    expect(await one('SELECT user_id, uploaded_by FROM files WHERE id = ?', Number(id))).toEqual({ user_id: student.id, uploaded_by: staff.id });
    // The file of a letter is no paper.
    expect(await hand(staff.c, id, { student: String(student.id) })).toEqual(GONE);
  });

  it('leaves nothing half done', async () => {
    const before = await one('SELECT (SELECT count(*) FROM letters) AS letters, (SELECT count(*) FROM letter_files) AS files');
    const [a, b] = [await ahead(staff.c, pdf(700_000)), await ahead(staff.c, pdf(300))];
    await sql('UPDATE files SET size = ? WHERE id = ?', 10 * MB - 699_999, Number(b));
    expect(await letter(a, b)).toEqual({ status: 413, body: { error: 'file_big' } });
    expect(await letter(a, a)).toEqual(GONE);
    expect(await letter(a, new File(['words'], 'letter.pdf'))).toEqual({ status: 400, body: { error: 'file_type' } });
    expect(await one('SELECT (SELECT count(*) FROM letters) AS letters, (SELECT count(*) FROM letter_files) AS files')).toEqual(before);
    // They still wait for a letter without a mistake.
    expect((await letter(a)).status).toBe(200);
  });
});

describe('opening', () => {
  const SIZE = 1.2 * MB;
  let doc: number;
  let src: Uint8Array;
  beforeAll(async () => {
    const f = pdf(SIZE);
    src = await bytesOf(f);
    doc = (await hand(student.c, await ahead(student.c, f), { type: 'cv' })).body.id;
  });
  const ask = async (who: Who, range: string) => {
    const res = await who.c.raw('GET', `/documents/${doc}/file`, undefined, { range });
    return { status: res.status, range: res.headers.get('content-range'), length: res.headers.get('content-length'), bytes: new Uint8Array(await res.arrayBuffer()) };
  };

  it('gives just the bytes that are asked for', async () => {
    const size = src.length;
    for (const [range, from, to] of [
      [`bytes=0-${FILE_PART - 1}`, 0, FILE_PART - 1],
      [`bytes=${FILE_PART}-${2 * FILE_PART - 1}`, FILE_PART, 2 * FILE_PART - 1],
      [`bytes=${2 * FILE_PART}-${3 * FILE_PART - 1}`, 2 * FILE_PART, size - 1],
      ['bytes=100-99999999', 100, size - 1],
      [`bytes=${FILE_PART - 1}-${FILE_PART}`, FILE_PART - 1, FILE_PART],
      ['bytes=5-', 5, size - 1],
      ['bytes=-10', size - 10, size - 1],
    ] as const) {
      const got = await ask(student, range);
      expect(got, range).toMatchObject({ status: 206, range: `bytes ${from}-${to}/${size}`, length: String(to + 1 - from) });
      expect(toHex(got.bytes), range).toBe(toHex(src.slice(from, to + 1)));
    }
    // All of it, asked for in whatever way.
    for (const range of [`bytes=0-${size - 1}`, 'bytes=0-', 'bytes=0-1,5-6', 'pages=1-2', '']) {
      expect(await ask(student, range), range).toMatchObject({ status: 200, range: null, length: String(size) });
    }
    expect(await ask(student, `bytes=${size}-`)).toMatchObject({ status: 416, range: `bytes */${size}` });
    expect((await ask(stranger, 'bytes=0-9')).status).toBe(404);
  });

  it('a colleague who opens it leaves one line, and none can be avoided', async () => {
    await sql('DELETE FROM access_log');
    for (const seq of [0, 1, 2]) await ask(staff, `bytes=${seq * FILE_PART}-${(seq + 1) * FILE_PART - 1}`);
    expect(await opened()).toEqual([{ user_id: staff.id, ref: 'cv' }]);
    await ask(staff, 'bytes=0-9');
    expect(await opened()).toHaveLength(2);
    // Everything but the first byte.
    await sql(`UPDATE access_log SET created_at = datetime('now', '-2 hours')`);
    await ask(staff, 'bytes=1-');
    expect(await opened()).toHaveLength(3);
    await ask(student, 'bytes=1-');
    expect(await opened()).toHaveLength(3);
  });
});
