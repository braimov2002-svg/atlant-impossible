// Files: checked by their first bytes, encrypted part by part, kept in the database
// until R2 is switched on.
import { FILE_MAX } from '../shared/limits';
import { bad, first, run, text, type Bindings } from './db';
import { canSeal, fromHex, open, seal, toHex } from './crypto';

const PART = 512 * 1024;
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

/** Checks, encrypts and stores; answers the file's id. Nothing is left behind when a part fails. */
export async function saveFile(env: Bindings, o: { studentId: number; by: number | null; name: string; bytes: Bytes }): Promise<number> {
  if (!canSeal(env)) bad('storage_off', 503);
  if (!o.bytes.length) bad('file_empty');
  if (o.bytes.length > FILE_MAX) bad('file_big', 413);
  const mime = sniff(o.bytes);
  if (!mime) return bad('file_type');
  // The name always ends with what the file really is.
  const base = text(o.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' '), 120).replace(/\s*\.(pdf|jpe?g|png|webp|heic)$/i, '') || 'hujjat';
  const parts = Math.ceil(o.bytes.length / PART);
  const store = env.FILES ? 'r2' : 'd1';
  const res = await run(
    env.DB, 'INSERT INTO files (user_id, name, mime, size, parts, store, uploaded_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
    o.studentId, `${base}.${EXT[mime]}`, mime, o.bytes.length, parts, store, o.by,
  );
  const file = { id: res.meta.last_row_id, parts };
  try {
    if (!env.FILES && res.meta.size_after > FULL) bad('no_room', 503);
    for (let seq = 0; seq < parts; seq++) {
      const sealed = await seal(env, o.bytes.slice(seq * PART, (seq + 1) * PART), about(file, seq));
      if (env.FILES) await env.FILES.put(r2Key(file.id, seq), sealed);
      // As text: binding raw bytes would turn every byte into a number on the way.
      else await run(env.DB, 'INSERT INTO file_parts (file_id, seq, data) VALUES (?, ?, unhex(?))', file.id, seq, toHex(sealed));
    }
    // R2 knows nothing of an account that was erased while the file was on its way.
    if (env.FILES && !(await fileRow(env.DB, file.id))) bad('not_found', 404);
  } catch (err) {
    await dropFiles(env, [{ ...file, store }]);
    // The same in the database: a part without its file is refused.
    if (/FOREIGN KEY constraint failed/.test(String(err))) bad('not_found', 404);
    throw err;
  }
  return file.id;
}

async function readPart(env: Bindings, f: FileRow, seq: number): Promise<Bytes> {
  let sealed: Bytes | null = null;
  if (f.store === 'r2') {
    const obj = await env.FILES?.get(r2Key(f.id, seq));
    if (obj) sealed = new Uint8Array(await obj.arrayBuffer());
  } else {
    const row = await first<{ h: string }>(env.DB, 'SELECT hex(data) AS h FROM file_parts WHERE file_id = ? AND seq = ?', f.id, seq);
    if (row) sealed = fromHex(row.h);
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

/**
 * Sends the file part by part. The caller has already checked who is asking.
 * The first part is opened before the answer starts, so a missing file or a wrong
 * key is a proper error and not a broken download.
 */
export async function fileResponse(env: Bindings, f: FileRow, download = false): Promise<Response> {
  const head = await readPart(env, f, 0);
  let seq = 1;
  const stream = new ReadableStream<Uint8Array>({
    start(ctl) {
      ctl.enqueue(head);
      if (f.parts === 1) ctl.close();
    },
    async pull(ctl) {
      if (seq >= f.parts) return;
      ctl.enqueue(await readPart(env, f, seq++));
      if (seq === f.parts) ctl.close();
    },
  });
  // A Worker says how long the file is, so that the browser can show how far it got, only for such a stream.
  const sized = typeof FixedLengthStream === 'undefined' ? stream : stream.pipeThrough(new FixedLengthStream(f.size));
  return new Response(sized, {
    headers: {
      'content-type': f.mime,
      'content-length': String(f.size),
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

/** The file of a multipart form. */
export async function formFile(form: FormData, field = 'file'): Promise<{ name: string; bytes: Bytes }> {
  const f = form.get(field) as unknown;
  if (!(f instanceof File)) return bad(`required:${field}`);
  // Refuse before reading it into memory.
  if (f.size > FILE_MAX) bad('file_big', 413);
  return { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) };
}
