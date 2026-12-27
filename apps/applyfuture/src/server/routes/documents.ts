// The student's papers: uploaded once, used in every application.
import { Hono } from 'hono';
import { ABOUT, PARTS, SEVERAL, type Part } from '../../shared/checklist';
import { tashkentToday } from '../../shared/dates';
import { DOCS_BYTES, DOCS_MAX, FILE_MAX } from '../../shared/limits';
import { certEnds } from '../../shared/rounds';
import { DOC_TYPES, TEACH_LANGS, TESTS, type DocType } from '../../shared/names';
import type { DocInfo, DocReview } from '../../shared/types';
import { canSee, logLook, logStmt, needStudent } from '../access';
import { docArrived, docRejected, docReplaced, docRestored } from '../apps';
import { staffOnly } from '../auth';
import { all, bad, body, day, first, idOf, later, need, paramId, stamp, stmt, text, type Bindings, type Ctx, type Env } from '../db';
import { dropFiles, fileResponse, FREE, sentFile, type FileRow } from '../files';
import { deliver, noticeStmt } from '../notices';
import { readProfile } from '../profiles';
import { again } from './profile';

const app = new Hono<Env>();

/** What one student may upload; the free database holds 500 MB altogether. */
const MAX_DOCS = DOCS_MAX;
const MAX_STORED = DOCS_BYTES;

const ORDER = Object.keys(DOC_TYPES);
/** What student ?1 has uploaded for papers, without what our staff refused. A file without a paper is on its way, or was left by an upload that was given up. */
const BYTES = `SELECT coalesce(sum(size), 0) FROM files f WHERE user_id = ?1 AND uploaded_by = ?1 AND EXISTS (SELECT 1 FROM documents WHERE file_id = f.id AND status != 'rejected')`;
/** Applications that hold document ?1, and those of them that were sent. */
const HELD = 'SELECT 1 FROM application_docs WHERE document_id = ?1';
const SENT = `SELECT 1 FROM application_docs x JOIN applications a ON a.id = x.application_id WHERE x.document_id = ?1 AND a.status != 'draft'`;
/** The versions a new file takes the place of: the one it names (?6) and, unless there may be several (?7 = 0), the one of its kind. */
const OLD = 'documents d WHERE d.user_id = ?1 AND d.type = ?2 AND d.part = ?3 AND d.replaced_by IS NULL AND (d.id = ?6 OR (d.lang = ?4 AND d.about = ?5 AND ?7))';

/** The current version of each document. The caller has checked who is asking. */
export async function docsOf(db: D1Database, student: number): Promise<DocInfo[]> {
  const docs = await all<Omit<DocInfo, 'by_staff'> & { by_staff: number }>(
    db,
    `SELECT d.id, d.type, d.part, d.lang, d.about, d.status, d.reason, d.expires_on, d.title, f.name, f.mime, f.size, d.created_at, d.reviewed_at,
            (SELECT count(DISTINCT a.id) FROM application_docs x JOIN applications a ON a.id = x.application_id WHERE x.document_id = d.id AND a.status != 'draft') AS used,
            f.uploaded_by IS NOT d.user_id AS by_staff
       FROM documents d JOIN files f ON f.id = d.file_id
      WHERE d.user_id = ? AND d.replaced_by IS NULL ORDER BY d.id`,
    student,
  );
  return docs.map((d) => ({ ...d, by_staff: !!d.by_staff })).sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type) || PARTS.indexOf(a.part) - PARTS.indexOf(b.part));
}

/** Students work with their own documents, staff with those of the student they name. */
async function studentOf(c: Ctx, id: unknown): Promise<number> {
  const me = c.get('user');
  return me.role === 'student' && !id ? me.id : (await needStudent(c, idOf(id))).id;
}

interface Doc extends FileRow {
  file_id: number;
  type: DocType;
  status: DocReview['status'] | 'uploaded';
  uploaded_by: number | null;
}
/** The document with its file, older versions too, if the signed-in person may see it; otherwise 404. */
async function needDoc(c: Ctx): Promise<Doc> {
  const d = await first<Doc>(
    c.env.DB,
    `SELECT d.id, d.user_id, d.type, d.status, d.file_id, f.name, f.mime, f.size, f.parts, f.store, f.uploaded_by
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
  stmt(db, `DELETE FROM documents WHERE id = ?1 AND NOT EXISTS (${held}) RETURNING file_id`, id),
];

/** Removes those of the student's files that no document has any more. Others may have got the number of one that is gone. */
async function dropUnused(env: Bindings, owner: number, ids: number[]) {
  if (!ids.length) return;
  await dropFiles(env, await all<FileRow>(
    env.DB,
    `SELECT id, parts, store FROM files f
      WHERE user_id = ? AND id IN (SELECT value FROM json_each(?)) AND NOT EXISTS (SELECT 1 FROM documents d WHERE d.user_id = f.user_id AND d.file_id = f.id)`,
    owner, JSON.stringify(ids),
  ));
}

app.get('/', async (c) => c.json({ documents: await docsOf(c.env.DB, await studentOf(c, c.req.query('student'))) }));

app.post('/', async (c) => {
  const db = c.env.DB;
  const me = c.get('user');
  const b = await body(c);
  const student = await studentOf(c, b.student);

  const type = text(b.type) as DocType;
  if (!Object.hasOwn(DOC_TYPES, type)) bad('invalid:type');
  if (DOC_TYPES[type].by === 'staff' && me.role === 'student') bad('forbidden', 403);
  const part = (text(b.part) || 'main') as Part;
  if (part !== 'main' && !(DOC_TYPES[type].parts && PARTS.includes(part))) bad('invalid:part');
  const lang = part === 'translation' ? text(b.lang) : '';
  if (part === 'translation' && !Object.hasOwn(TEACH_LANGS, lang)) bad('required:lang');
  const about = ABOUT.includes(type) ? text(b.about, 160) : '';
  if (about && !(type === 'language_cert' ? Object.hasOwn(TESTS, about) : /^\d+:[a-z0-9-]+:[a-z_]+\d*:[a-z]+$/.test(about))) bad('invalid:about');
  const title = text(b.title, 120);
  const replaces = b.replaces ? idOf(b.replaces) : 0;
  let expires = day(b.expires_on, 'expires_on');
  const today = tashkentToday();
  if (expires && expires < today) bad('doc_over');
  if (!b.file) bad('required:file');
  // Whatever is refused below, the file waits: only the form has to be sent again.
  const file = await sentFile(c.env, idOf(b.file), me.id);
  // Typed in the profile already: not asked for again, unless what stands there is the end of the old one.
  if (!expires && (type === 'passport' || type === 'language_cert')) {
    const { person, certs } = (await readProfile(c.env, student)).profile;
    expires = type === 'passport' ? person.passport_expires || null : certs.filter((x) => x.test === about).map(certEnds).sort().at(-1) ?? null;
    if (expires && expires < today) bad('required:expires_on');
  }

  // What our staff upload needs no checking.
  const checker = me.role === 'student' ? null : me.id;
  // Several side by side, but only one for each line of a list.
  const kind = [student, type, part, lang, about, replaces, SEVERAL.includes(type) && !about ? 0 : 1];
  // What another request changes between looking and writing undoes the writing; then we look again.
  const id = await again(/UNIQUE constraint failed: documents\.id|NOT NULL constraint failed: documents\.user_id/, async () => {
    const [state, versions, covered] = await db.batch([
      stmt(
        db,
        `SELECT (SELECT coalesce(max(id), 0) FROM documents) AS last,
                (SELECT count(*) FROM documents WHERE user_id = ?1 AND replaced_by IS NULL) AS docs,
                (${BYTES}) AS bytes,
                EXISTS (SELECT 1 FROM applications WHERE user_id = ?1 AND status = 'fix') AS asked,
                (SELECT id FROM documents WHERE file_id = ?2 AND user_id = ?1 AND type = ?3 AND part = ?4 AND lang = ?5 AND about = ?6 AND title = ?7 AND expires_on IS ?8) AS done,
                EXISTS (SELECT 1 FROM files f WHERE id = ?2 AND ${FREE}) AS free
           FROM users WHERE id = ?1 AND erased_at IS NULL`,
        student, file.id, type, part, lang, about, title, expires,
      ),
      stmt(
        db,
        `SELECT d.id, d.file_id, coalesce((SELECT size FROM files WHERE id = d.file_id AND uploaded_by = ?1 AND d.status != 'rejected'), 0) AS size,
                EXISTS (SELECT 1 FROM application_docs WHERE document_id = d.id) OR (?8 AND (SELECT uploaded_by FROM files WHERE id = d.file_id) = ?1) AS kept
           FROM ${OLD} ORDER BY d.id`,
        // What the student uploaded is not ours to throw away: it comes back when our version is deleted.
        ...kind, checker ? 1 : 0,
      ),
      // Their own scan under our version has waited only until they bring a better one.
      stmt(
        db,
        `SELECT v.id, v.file_id, coalesce((SELECT size FROM files WHERE id = v.file_id AND uploaded_by = ?1 AND v.status != 'rejected'), 0) AS size FROM documents v
          WHERE v.replaced_by IN (SELECT d.id FROM ${OLD}) AND ?8 = 0 AND NOT EXISTS (SELECT 1 FROM application_docs WHERE document_id = v.id) ORDER BY v.id`,
        ...kind, checker ? 1 : 0,
      ),
    ]);
    const now = state.results[0] as { last: number; docs: number; bytes: number; asked: number; done: number | null; free: number } | undefined;
    if (!now) {
      // Erased while the file was on its way: nothing about them waits for a better form.
      await dropUnused(c.env, file.user_id, [file.id]);
      return bad('not_found', 404);
    }
    const { last, docs, bytes, asked, done, free } = now;
    // The same form a second time: the answer to the first was lost on the way.
    if (done) return done;
    if (!free) bad('file_gone', 409);
    const old = versions.results as { id: number; file_id: number; size: number; kept: number }[];
    const under = covered.results as typeof old;
    if (replaces && !old.length) bad('not_found', 404);
    const freed = [...old, ...under].reduce((sum, o) => sum + (o.kept ? 0 : o.size), 0);
    // What has been handed in cannot be deleted: there is always room for one paper we ask for.
    const room = MAX_STORED + (asked ? FILE_MAX : 0) + freed - (checker ? 0 : file.size);
    if (docs - old.length >= MAX_DOCS || bytes > room) bad('storage_full', 409);
    // By the clock, so that a number never comes back: staff may still be looking at a document that is gone.
    const next = Math.max(Date.now(), last + 1);
    const news = await docArrived(c, student, { id: next, type, part, lang, about, status: checker ? 'verified' : 'uploaded', reason: '', expires_on: expires }, old.map((o) => o.id));
    await db.batch([
      stmt(
        db,
        // Not as it was: user_id becomes NULL, which the table refuses, and the whole batch is undone.
        `INSERT INTO documents (user_id, type, part, lang, about, id, title, file_id, expires_on, status, reviewed_by, reviewed_at)
         SELECT CASE WHEN EXISTS (SELECT 1 FROM users WHERE id = ?1 AND erased_at IS NULL)
                      AND (SELECT count(*) FROM documents WHERE user_id = ?1 AND replaced_by IS NULL) < ?8
                      AND (SELECT json_group_array(id) FROM (SELECT d.id FROM ${OLD} ORDER BY d.id)) = ?9
                      AND (${BYTES}) <= ?17 AND EXISTS (SELECT 1 FROM files f WHERE id = ?12 AND ${FREE}) THEN ?1 END,
                ?2, ?3, ?4, ?5, ?10, ?11, ?12, ?13, ?14, ?15, ?16`,
        ...kind, MAX_DOCS + old.length, JSON.stringify(old.map((o) => o.id)),
        next, title, file.id, expires, checker ? 'verified' : 'uploaded', checker, checker && stamp(), room,
      ),
      // A colleague's file was their own until now.
      ...(checker ? [stmt(db, 'UPDATE files SET user_id = ? WHERE id = ?', student, file.id)] : []),
      ...old.flatMap((o) => [
        stmt(db, 'UPDATE documents SET replaced_by = ? WHERE id = ?', next, o.id),
        ...docReplaced(db, o.id, next),
        ...(o.kept ? [] : remove(db, student, o.id, HELD)),
      ]),
      ...under.flatMap((o) => remove(db, student, o.id, HELD)),
      ...news.stmts,
      ...(checker ? [logStmt(c, 'doc_add', { student, ref: type })] : []),
    ]);
    await later(c, dropUnused(c.env, student, [...old, ...under].map((o) => o.file_id)));
    if (news.tell.length) await deliver(c, news.tell);
    return next;
  });
  return c.json({ id });
});

app.get('/:id/file', async (c) => {
  const d = await needDoc(c);
  const res = await fileResponse(c.env, { ...d, id: d.file_id }, { download: c.req.query('download') === '1', range: c.req.header('range') });
  await logLook(c, 'file', { student: d.user_id, ref: d.type });
  return res;
});

app.delete('/:id', async (c) => {
  const db = c.env.DB;
  const d = await needDoc(c);
  // What students have uploaded themselves is not ours to throw away.
  if (c.get('user').role !== 'student' && d.uploaded_by === d.user_id) bad('forbidden', 403);
  const [, gone, , still] = await db.batch<{ file_id: number }>([
    ...remove(db, d.user_id, d.id, SENT),
    stmt(db, `INSERT INTO access_log (user_id, student_id, action, ref) SELECT ?1, ?2, 'doc_delete', ?3 WHERE changes() = 1 AND ?1 != ?2`, c.get('user').id, d.user_id, d.type),
    stmt(db, 'SELECT 1 FROM documents WHERE id = ?', d.id),
  ]);
  if (still.results.length) bad('doc_used', 409);
  // Nothing when it was pressed twice: the number of the file may belong to a new one by now.
  await later(c, dropUnused(c.env, d.user_id, gone.results.map((x) => x.file_id)));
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
      stmt(
        db, `UPDATE documents SET status = ?1, reason = ?2, reviewed_by = ?3, reviewed_at = datetime('now') WHERE id = ?4 AND replaced_by IS NULL AND status = coalesce(?5, status)`,
        status, reason, me.id, d.id, text(b.was) || null,
      ),
      // Not the current version (any more), or a colleague was quicker: action becomes NULL, which the table refuses, and the whole batch is undone.
      stmt(db, `INSERT INTO access_log (user_id, student_id, action, ref) SELECT ?, ?, CASE WHEN changes() = 1 THEN 'review' END, ?`, me.id, d.user_id, `${d.type}: ${status}`),
      ...back.stmts,
      ...(reason ? [noticeStmt(db, { to: d.user_id, kind: 'doc_rejected', params: { doc: d.type, reason }, link: `/docs?doc=${d.id}` })] : []),
    ]);
  } catch (err) {
    if (!/NOT NULL constraint failed: access_log\.action/.test(String(err))) throw err;
    const now = await first<{ mine: number }>(db, 'SELECT status = ? AND reason = ? AND reviewed_by IS ? AS mine FROM documents WHERE id = ? AND replaced_by IS NULL', status, reason, me.id, d.id);
    // The same a second time: only the answer to the first was lost on the way.
    if (!now?.mine) bad(now ? 'doc_judged' : 'doc_replaced', 409);
    return c.json({ ok: true });
  }
  const told = reason ? [d.user_id, ...back.tell] : d.status === 'rejected' ? await docRestored(c, d) : [];
  if (told.length) await deliver(c, told);
  return c.json({ ok: true });
});

export default app;
