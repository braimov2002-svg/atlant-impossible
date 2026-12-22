// Files: checked by their first bytes, encrypted part by part, kept in the database
// until R2 is switched on.
import { FILE_MAX, FILE_PART } from '../shared/limits';
import { bad, first, run, text, type Bindings } from './db';
import { canSeal, fromBase64, open, seal, toBase64 } from './crypto';

/** The free database holds 500 MB. Files leave the last part of it to everything else: signing in, messages, sending. */
const FULL = 420 * 1024 * 1024;

type Bytes = Uint8Array<ArrayBuffer>;
export interface FileRow {
  id: number;
  user_id: number;
  name: string;
  mime: string;
  size: number;
  parts: number;
  store: 'd1' | 'r2';
}

const EXT: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** What the file really is, whatever it is called. */
export function sniff(b: Uint8Array): string | null {
  const at = (i: number, s: string) => [...s].every((ch, k) => b[i + k] === ch.charCodeAt(0));
  // Some scanners put a few bytes before the PDF header.
  for (let i = 0; i < Math.min(b.length, 1024); i++) if (b[i] === 0x25 && at(i, '%PDF-')) return 'application/pdf';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && at(1, 'PNG\r\n')) return 'image/png';
  if (at(0, 'RIFF') && at(8, 'WEBP')) return 'image/webp';
  return null;
}

const about = (f: { id: number; parts: number }, seq: number) => `file:${f.id}:${seq}:${f.parts}`;
const r2Key = (id: number, seq: number) => `files/${id}/${seq}`;

/** Of a file `f`: no paper and no letter has it. It is on its way to one, or was left behind (daily.ts tidies up). */
export const FREE = 'NOT EXISTS (SELECT 1 FROM documents WHERE file_id = f.id) AND NOT EXISTS (SELECT 1 FROM letter_files WHERE file_id = f.id)';

/** Checks what can be told from the first bytes, and makes the entry its parts belong to (putPart). */
export async function beginFile(env: Bindings, o: { owner: number; by: number | null; name: string; size: number; head: Bytes }): Promise<FileRow> {
  if (!canSeal(env)) bad('storage_off', 503);
  if (!o.size) bad('file_empty');
  if (o.size > FILE_MAX) bad('file_big', 413);
  const mime = sniff(o.head);
  if (!mime) return bad('file_type');
  // The name always ends with what the file really is.
  const base = text(o.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' '), 120).replace(/\s*\.(pdf|jpe?g|png|webp|heic)$/i, '') || 'hujjat';
  const file = { user_id: o.owner, name: `${base}.${EXT[mime]}`, mime, size: o.size, parts: Math.ceil(o.size / FILE_PART), store: env.FILES ? 'r2' : 'd1' } as const;
  const res = await run(
    env.DB,
    `INSERT INTO files (user_id, name, mime, size, parts, store, uploaded_by)
     SELECT id, ?2, ?3, ?4, ?5, ?6, ?7 FROM users WHERE id = ?1 AND erased_at IS NULL`,
    file.user_id, file.name, file.mime, file.size, file.parts, file.store, o.by,
  );
  // Erased while it was on its way.
  if (!res.meta.changes) bad('not_found', 404);
  const f = { ...file, id: res.meta.last_row_id };
  if (!env.FILES && res.meta.size_after > FULL) {
    await dropFiles(env, [f]);
    bad('no_room', 503);
  }
  return f;
}

/** Encrypts and stores one part, also a second time. Refused ('file_gone') once a paper or a letter has the file: what was checked stays as it was. */
export async function putPart(env: Bindings, f: FileRow, seq: number, bytes: Bytes): Promise<void> {
  if (!(seq >= 0 && seq < f.parts) || bytes.length !== Math.min(FILE_PART, f.size - seq * FILE_PART)) bad('bad_form');
  const sealed = await seal(env, bytes, about(f, seq));
  if (f.store === 'r2') return void (await env.FILES!.put(r2Key(f.id, seq), sealed));
  // As text: binding raw bytes would turn every byte into a number on the way. Base64 stays as it is in the
  // database: that takes a third more room than bytes, but most of the work with a file is this turning to and fro,
  // and on the free plan a request has ten milliseconds for all it does.
  const res = await run(
    env.DB, `INSERT INTO file_parts (file_id, seq, data) SELECT f.id, ?2, ?3 FROM files f WHERE f.id = ?1 AND ${FREE} ON CONFLICT (file_id, seq) DO UPDATE SET data = excluded.data`,
    f.id, seq, toBase64(sealed),
  );
  if (!res.meta.changes) bad('file_gone', 409);
}

/** A whole file at once (from a mail); answers its id. Nothing is left behind when a part fails. */
export async function saveFile(env: Bindings, o: { studentId: number; by: number | null; name: string; bytes: Bytes }): Promise<number> {
  const f = await beginFile(env, { owner: o.studentId, by: o.by, name: o.name, size: o.bytes.length, head: o.bytes });
  try {
    for (let seq = 0; seq < f.parts; seq++) await putPart(env, f, seq, o.bytes.slice(seq * FILE_PART, (seq + 1) * FILE_PART));
    // R2 knows nothing of an account that was erased while the file was on its way.
    if (env.FILES && !(await fileRow(env.DB, f.id))) bad('file_gone', 409);
  } catch (err) {
    await dropFiles(env, [f]);
    // Nobody else knows of this file yet: it can only have gone with its student.
    if ((err as Error).message === 'file_gone') bad('not_found', 404);
    throw err;
  }
  return f.id;
}

/** A file that came ahead of the form that uses it (routes/files.ts), if `by` sent it and all of it is there. */
export async function sentFile(env: Bindings, id: number, by: number): Promise<FileRow> {
  const f = await first<FileRow & { here: number }>(
    env.DB,
    'SELECT id, user_id, name, mime, size, parts, store, (SELECT count(*) FROM file_parts WHERE file_id = f.id) AS here FROM files f WHERE id = ? AND uploaded_by = ?',
    id, by,
  );
  const here = f?.store === 'r2' ? (await env.FILES?.list({ prefix: r2Key(f.id, 0).slice(0, -1) }))?.objects.length : f?.here;
  return f && here === f.parts ? f : bad('file_gone', 409);
}

async function readPart(env: Bindings, f: FileRow, seq: number): Promise<Bytes> {
  let sealed: Bytes | null = null;
  if (f.store === 'r2') {
    const obj = await env.FILES?.get(r2Key(f.id, seq));
    if (obj) sealed = new Uint8Array(await obj.arrayBuffer());
  } else {
    const row = await first<{ data: string }>(env.DB, 'SELECT data FROM file_parts WHERE file_id = ? AND seq = ?', f.id, seq);
    if (row) sealed = fromBase64(row.data);
  }
  if (!sealed) return bad('not_found', 404);
  return open(env, sealed, about(f, seq));
}

export const fileRow = (db: D1Database, id: number) =>
  first<FileRow>(db, 'SELECT id, user_id, name, mime, size, parts, store FROM files WHERE id = ?', id);

/** The whole file in memory (small ones: mail attachments, tests). */
export async function readFile(env: Bindings, f: FileRow): Promise<Bytes> {
  const out = new Uint8Array(f.size);
  let at = 0;
  for (let seq = 0; seq < f.parts; seq++) {
    const part = await readPart(env, f, seq);
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** What a request asks for: 'bytes=0-524287', 'bytes=500-', 'bytes=-500'. All of it when it asks for nothing or for something else; null for bytes that are not there. */
function asked(range: string | undefined, size: number): { from: number; to: number } | null {
  const [, a, b] = /^bytes=(\d*)-(\d*)$/.exec(range ?? '') ?? [];
  if (!a && !b) return { from: 0, to: size - 1 };
  const from = a ? Number(a) : Math.max(0, size - Number(b));
  const to = a && b ? Math.min(Number(b), size - 1) : size - 1;
  return from <= to ? { from, to } : null;
}

/**
 * Sends the file, or the bytes of it that the request asks for, part by part. The caller has
 * already checked who is asking. The first part is opened before the answer starts, so a
 * missing file or a wrong key is a proper error and not a broken download.
 */
export async function fileResponse(env: Bindings, f: FileRow, { download = false, range }: { download?: boolean; range?: string } = {}): Promise<Response> {
  const some = asked(range, f.size);
  if (!some) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${f.size}` } });
  const { from, to } = some;
  const piece = async (seq: number) => (await readPart(env, f, seq)).subarray(Math.max(0, from - seq * FILE_PART), to + 1 - seq * FILE_PART);
  let seq = Math.floor(from / FILE_PART);
  const last = Math.floor(to / FILE_PART);
  const head = await piece(seq);
  const stream = new ReadableStream<Uint8Array>({
    start(ctl) {
      ctl.enqueue(head);
      if (seq === last) ctl.close();
    },
    async pull(ctl) {
      if (seq >= last) return;
      ctl.enqueue(await piece(++seq));
      if (seq === last) ctl.close();
    },
  });
  // A Worker says how long the file is, so that the browser can show how far it got, only for such a stream.
  const sized = typeof FixedLengthStream === 'undefined' ? stream : stream.pipeThrough(new FixedLengthStream(to + 1 - from));
  const part = to + 1 - from < f.size;
  return new Response(sized, {
    status: part ? 206 : 200,
    headers: {
      'content-type': f.mime,
      'content-length': String(to + 1 - from),
      'accept-ranges': 'bytes',
      ...(part ? { 'content-range': `bytes ${from}-${to}/${f.size}` } : {}),
      'content-disposition': `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(f.name)}`,
      'x-content-type-options': 'nosniff',
      // An uploaded file must never act as a page of this site.
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; object-src 'self'; frame-ancestors 'self'",
      'x-frame-options': 'SAMEORIGIN',
      // Personal papers are not left in caches of shared computers.
      'cache-control': 'private, no-store',
    },
  });
}

/** Removes files with their contents. */
export async function dropFiles(env: Bindings, files: Pick<FileRow, 'id' | 'parts' | 'store'>[]) {
  // One request may ask the database 50 times at most, so many files go in one question.
  for (let i = 0; i < files.length; i += 300) {
    const some = files.slice(i, i + 300);
    const keys = some.flatMap((f) => (f.store === 'r2' ? Array.from({ length: f.parts }, (_, seq) => r2Key(f.id, seq)) : []));
    for (let k = 0; k < keys.length; k += 1000) await env.FILES?.delete(keys.slice(k, k + 1000));
    // Their parts go with them (ON DELETE CASCADE).
    await run(env.DB, 'DELETE FROM files WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(some.map((f) => f.id)));
  }
}
