// The student's papers: uploaded once, used in every application.
import { Hono } from 'hono';
import { PARTS, type Part } from '../../shared/checklist';
import { DOC_TYPES, TEACH_LANGS, type DocType } from '../../shared/names';
import type { DocInfo, DocReview } from '../../shared/types';
import { canSee, limit, logAccess, needStudent } from '../access';
import { docRejected, docReplaced } from '../apps';
import { staffOnly } from '../auth';
import { all, bad, body, day, first, idOf, later, need, paramId, stamp, stmt, text, type Bindings, type Ctx, type Env } from '../db';
import { dropFiles, fileResponse, formFile, MAX_BYTES, saveFile, type FileRow } from '../files';
import { deliver, noticeStmt } from '../notices';
import { readProfile } from '../profiles';
import { again } from './profile';

const app = new Hono<Env>();

/** A student may have several of these: a new one takes the place of another only when told to. */
const SEVERAL: DocType[] = ['recommendation', 'other', 'experience', 'portfolio'];
/** For one student; the free database holds 500 MB altogether. */
const MAX_DOCS = 80;
const MAX_STORED = 80 * 1024 * 1024;

const ORDER = Object.keys(DOC_TYPES);
/** Applications that hold document ?1, and those of them that were sent. */
const HELD = 'SELECT 1 FROM application_docs WHERE document_id = ?1';
const SENT = `SELECT 1 FROM application_docs x JOIN applications a ON a.id = x.application_id WHERE x.document_id = ?1 AND a.status != 'draft'`;

/** The current version of each document. The caller has checked who is asking. */
export async function docsOf(db: D1Database, student: number): Promise<DocInfo[]> {
  const docs = await all<DocInfo>(
    db,
    `SELECT d.id, d.type, d.part, d.lang, d.status, d.reason, d.expires_on, d.title, f.name, f.mime, f.size, d.created_at, d.reviewed_at,
            (SELECT count(DISTINCT a.id) FROM application_docs x JOIN applications a ON a.id = x.application_id WHERE x.document_id = d.id AND a.status != 'draft') AS used
       FROM documents d JOIN files f ON f.id = d.file_id
      WHERE d.user_id = ? AND d.replaced_by IS NULL ORDER BY d.id`,
    student,
  );
  return docs.sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type) || PARTS.indexOf(a.part) - PARTS.indexOf(b.part));
}

/** Students work with their own documents, staff with those of the student they name. */
async function studentOf(c: Ctx, id: unknown): Promise<number> {
  const me = c.get('user');
  return me.role === 'student' && !id ? me.id : (await needStudent(c, idOf(id))).id;
}

interface Doc extends FileRow {
  file_id: number;
  type: DocType;
  uploaded_by: number | null;
}
/** The document with its file, older versions too, if the signed-in person may see it; otherwise 404. */
async function needDoc(c: Ctx): Promise<Doc> {
  const d = await first<Doc>(
    c.env.DB,
    `SELECT d.id, d.user_id, d.type, d.file_id, f.name, f.mime, f.size, f.parts, f.store, f.uploaded_by
       FROM documents d JOIN files f ON f.id = d.file_id WHERE d.id = ?`,
    paramId(c),
  );
  if (!d || !(await canSee(c.env.DB, c.get('user'), d.user_id))) return bad('not_found', 404);
  return d;
}

/**
 * Deletes a document unless `held` finds an application that needs it. An older version is tied
 * to the one after it first, or it would become current again; without one after it, it does.
 */
const remove = (db: D1Database, student: number, id: number, held: string) => [
  stmt(db, `UPDATE documents SET replaced_by = (SELECT replaced_by FROM documents WHERE id = ?1) WHERE user_id = ?2 AND replaced_by = ?1 AND NOT EXISTS (${held})`, id, student),
  stmt(db, `DELETE FROM documents WHERE id = ?1 AND NOT EXISTS (${held})`, id),
];

/** Removes those of the files that no document has any more. */
async function dropUnused(env: Bindings, ids: number[]) {
  if (!ids.length) return;
  await dropFiles(env, await all<FileRow>(
    env.DB,
    `SELECT id, parts, store FROM files f
      WHERE id IN (SELECT value FROM json_each(?)) AND NOT EXISTS (SELECT 1 FROM documents d WHERE d.user_id = f.user_id AND d.file_id = f.id)`,
    JSON.stringify(ids),
  ));
}

app.get('/', async (c) => c.json({ documents: await docsOf(c.env.DB, await studentOf(c, c.req.query('student'))) }));

app.post('/', async (c) => {
  const db = c.env.DB;
  const me = c.get('user');
  // Far too big: not even read.
  if (Number(c.req.header('content-length')) > MAX_BYTES + 100_000) bad('file_big', 413);
  const form = await c.req.formData().catch(() => bad('bad_form'));
  const student = await studentOf(c, form.get('student'));

  const type = text(form.get('type')) as DocType;
  if (!Object.hasOwn(DOC_TYPES, type)) bad('invalid:type');
  if (DOC_TYPES[type].by === 'staff' && me.role === 'student') bad('forbidden', 403);
  const part = (text(form.get('part')) || 'main') as Part;
  if (part !== 'main' && !(DOC_TYPES[type].parts && PARTS.includes(part))) bad('invalid:part');
  const lang = part === 'translation' ? text(form.get('lang')) : '';
  if (part === 'translation' && !Object.hasOwn(TEACH_LANGS, lang)) bad('required:lang');
  const replaces = form.get('replaces') ? idOf(form.get('replaces')) : 0;
  let expires = day(form.get('expires_on'), 'expires_on');
  const file = await formFile(form);
  // Typed in the profile already: not asked for again.
  if (type === 'passport') expires ??= (await readProfile(c.env, student)).profile.person.passport_expires || null;

  await limit(db, `upload:${student}`, 60, 60);
  const saved = await saveFile(c.env, { studentId: student, by: me.id, ...file });
  // What our staff upload needs no checking.
  const checker = me.role === 'student' ? null : me.id;
  try {
    // Two uploads at once want the same number. The second one looks again: the first may be the version it replaces.
    const id = await again(/UNIQUE constraint failed: documents\.id/, async () => {
      const [state, versions] = await db.batch([
        stmt(
          db,
          `SELECT (SELECT coalesce(max(id), 0) + 1 FROM documents) AS next,
                  (SELECT count(*) FROM documents WHERE user_id = ?1 AND replaced_by IS NULL) AS docs,
                  (SELECT sum(size) FROM files WHERE user_id = ?1) AS bytes`,
          student,
        ),
        stmt(
          db,
          `SELECT d.id, d.file_id, f.size, EXISTS (SELECT 1 FROM application_docs WHERE document_id = d.id) AS held
             FROM documents d JOIN files f ON f.id = d.file_id
            WHERE d.user_id = ? AND d.replaced_by IS NULL AND d.type = ? AND d.part = ? AND (d.id = ? OR (d.lang = ? AND ?))`,
          student, type, part, replaces, lang, SEVERAL.includes(type) ? 0 : 1,
        ),
      ]);
      const { next, docs, bytes } = state.results[0] as { next: number; docs: number; bytes: number };
      const old = versions.results as { id: number; file_id: number; size: number; held: number }[];
      if (replaces && !old.some((o) => o.id === replaces)) bad('not_found', 404);
      // The new file is among the bytes already.
      const freed = old.reduce((sum, o) => sum + (o.held ? 0 : o.size), 0);
      if (docs - old.length >= MAX_DOCS || bytes - freed > MAX_STORED) bad('storage_full', 409);
      await db.batch([
        stmt(
          db,
          `INSERT INTO documents (id, user_id, type, part, lang, title, file_id, expires_on, status, reviewed_by, reviewed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          next, student, type, part, lang, text(form.get('title'), 120), saved, expires, checker ? 'verified' : 'uploaded', checker, checker && stamp(),
        ),
        ...old.flatMap((o) => [
          stmt(db, 'UPDATE documents SET replaced_by = ? WHERE id = ?', next, o.id),
          ...docReplaced(db, o.id, next),
          ...remove(db, student, o.id, HELD),
        ]),
      ]);
      await later(c, dropUnused(c.env, old.map((o) => o.file_id)));
      return next;
    });
    return c.json({ id });
  } catch (err) {
    await dropUnused(c.env, [saved]);
    throw err;
  }
});

app.get('/:id/file', async (c) => {
  const d = await needDoc(c);
  const res = await fileResponse(c.env, { ...d, id: d.file_id }, c.req.query('download') === '1');
  await logAccess(c, 'file', { student: d.user_id, ref: d.type });
  return res;
});

app.delete('/:id', async (c) => {
  const db = c.env.DB;
  const d = await needDoc(c);
  // What students have uploaded themselves is not ours to throw away.
  if (c.get('user').role !== 'student' && d.uploaded_by === d.user_id) bad('forbidden', 403);
  const done = await db.batch([...remove(db, d.user_id, d.id, SENT), stmt(db, 'SELECT 1 FROM documents WHERE id = ?', d.id)]);
  if (done.at(-1)!.results.length) bad('doc_used', 409);
  await later(c, dropUnused(c.env, [d.file_id]));
  return c.json({ ok: true });
});

app.post('/:id/review', staffOnly, async (c) => {
  const db = c.env.DB;
  const me = c.get('user');
  const d = await needDoc(c);
  const b = await body(c);
  const status = b.status as DocReview['status'];
  if (status !== 'verified' && status !== 'rejected') bad('invalid:status');
  const reason = status === 'rejected' ? need(b.reason, 'reason', 500) : '';
  const back = reason ? await docRejected(c, { id: d.id, user_id: d.user_id, type: d.type, reason }) : { stmts: [], tell: [] };
  try {
    await db.batch([
      stmt(db, `UPDATE documents SET status = ?, reason = ?, reviewed_by = ?, reviewed_at = datetime('now') WHERE id = ? AND replaced_by IS NULL`, status, reason, me.id, d.id),
      // Not the current version (any more): action becomes NULL, which the table refuses, and the whole batch is undone.
      stmt(db, `INSERT INTO access_log (user_id, student_id, action, ref) SELECT ?, ?, CASE WHEN changes() = 1 THEN 'review' END, ?`, me.id, d.user_id, d.type),
      ...back.stmts,
      ...(reason ? [noticeStmt(db, { to: d.user_id, kind: 'doc_rejected', params: { doc: d.type, reason }, link: `/docs?doc=${d.id}` })] : []),
    ]);
  } catch (err) {
    if (/NOT NULL constraint failed: access_log\.action/.test(String(err))) bad('doc_replaced', 409);
    throw err;
  }
  if (reason) await deliver(c, [d.user_id, ...back.tell]);
  return c.json({ ok: true });
});

export default app;
