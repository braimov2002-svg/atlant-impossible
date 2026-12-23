// Letters from universities, for the student and for our staff.
import { Hono } from 'hono';
import { logLook, needApplication, needStudent, visible } from '../access';
import { LETTER_WAITS } from '../apps';
import { staffOnly } from '../auth';
import { bad, body, first, idOf, longText, need, paramId, parse, run, stmt, text, triedSince, type Ctx, type Env, type P, type User } from '../db';
import { fileResponse, sentFile, type FileRow } from '../files';
import { addLetter, MAX_FILES, MAX_TOGETHER, readLetters } from '../letters';
import { deliver } from '../notices';

const app = new Hono<Env>();

// A letter is open to whoever may open its application, and one that belongs to no
// application to whoever may see the student.

async function needLetter(c: Ctx, id: number) {
  const l = await first<{ id: number; user_id: number; application_id: number | null }>(c.env.DB, `SELECT id, user_id, application_id FROM letters WHERE id = ? AND body != ''`, id);
  if (!l) return bad('not_found', 404);
  await (l.application_id ? needApplication(c, l.application_id) : needStudent(c, l.user_id));
  return l;
}

/** The same for a list: students see all their own, staff those that still wait for somebody. */
function waiting(me: User): { sql: string; params: P[] } {
  if (me.role === 'student') return { sql: 'l.user_id = ?', params: [me.id] };
  if (me.role === 'admin') return { sql: LETTER_WAITS, params: [] };
  const see = visible(me);
  return {
    sql: `${LETTER_WAITS} AND ${see.sql} AND (a.id IS NULL OR a.staff_id = ? OR u.manager_id = ? OR (a.staff_id IS NULL AND a.status NOT IN ('draft', 'withdrawn')))`,
    params: [...see.params, me.id, me.id],
  };
}

app.get('/letters', async (c) => {
  const me = c.get('user');
  const { sql, params } = waiting(me);
  const rows = await readLetters(c.env, sql, params);
  return c.json({
    letters: rows.map(({ letter, student, university }) => ({
      ...letter,
      // A guess from single words is for our staff to check, not for the student to read.
      suggested: me.role === 'student' ? null : letter.suggested,
      student,
      university,
    })),
  });
});

app.post('/applications/:id/letters', staffOnly, async (c) => {
  // `addLetter` finds out that the student has been removed, and drops what came ahead.
  const a = await needApplication(c, paramId(c), true);
  const b = await body(c);
  const subject = need(b.subject, 'subject');
  const words = longText(b.body, 20_000);
  // Files came ahead (routes/files.ts): one number or several.
  const sent = [b.file ?? []].flat();
  if (!words && !sent.length) bad('required:body');
  if (sent.length > MAX_FILES) bad('too_many_files');
  const files: FileRow[] = [];
  for (const x of sent) files.push(await sentFile(c.env, idOf(x), c.get('user').id));
  if (files.reduce((sum, f) => sum + f.size, 0) > MAX_TOGETHER) bad('file_big', 413);
  const uni = parse<{ name: string }>(a.uni, { name: '' }).name;
  const from = text(b.from, 200) || uni;
  // The same form a second time: the answer to the first was lost on the way.
  const since = triedSince(b);
  const before = files.length ? await readLetters(c.env, 'l.application_id = ? AND l.id = (SELECT letter_id FROM letter_files WHERE file_id = ?)', [a.id, files[0].id])
    : since ? await readLetters(c.env, `l.application_id = ? AND l.source = 'staff' AND l.created_at >= datetime('now', ?)`, [a.id, since]) : [];
  const done = before.find(({ letter: l }) => !l.files.length === !files.length && l.from === from && l.subject === subject && l.body === words)?.letter;
  if (done) return c.json({ id: done.id });
  const id = await addLetter(c.env, {
    studentId: a.user_id, applicationId: a.id, source: 'staff', by: c.get('user').id, from, subject, body: words,
    files: files.map((f) => f.id),
    notices: [{ to: a.user_id, kind: 'letter', params: { uni, subject }, link: `/apps/${a.id}` }],
  });
  await deliver(c, [a.user_id]);
  return c.json({ id });
});

app.post('/letters/:id/handled', staffOnly, async (c) => {
  const db = c.env.DB;
  const l = await needLetter(c, paramId(c));
  const b = c.req.header('content-type') ? await body(c) : {};
  if (b.application_id == null) {
    await run(db, `UPDATE letters SET handled_by = ?, handled_at = datetime('now') WHERE id = ? AND handled_at IS NULL`, c.get('user').id, l.id);
    return c.json({ ok: true });
  }
  const a = await needApplication(c, idOf(b.application_id));
  // One colleague may see both students, but the letter belongs to one of them.
  if (a.user_id !== l.user_id) bad('not_found', 404);
  if (a.id !== l.application_id) {
    await db.batch([
      // The letter's line in the history goes along, or is written now if there was none.
      stmt(
        db,
        `UPDATE events SET application_id = ? WHERE id = (
           SELECT e.id FROM letters l JOIN events e ON e.application_id = l.application_id AND e.kind = 'letter' AND e.note = l.subject AND e.created_at = l.created_at
            WHERE l.id = ? LIMIT 1)`,
        a.id, l.id,
      ),
      stmt(db, `INSERT INTO events (application_id, kind, note, created_at) SELECT ?, 'letter', subject, created_at FROM letters WHERE id = ? AND application_id IS NULL`, a.id, l.id),
      stmt(db, `UPDATE applications SET updated_at = datetime('now') WHERE id IN (?1, (SELECT application_id FROM letters WHERE id = ?2))`, a.id, l.id),
      stmt(db, 'UPDATE letters SET application_id = ? WHERE id = ?', a.id, l.id),
    ]);
  }
  return c.json({ ok: true });
});

app.get('/letters/:id/files/:fileId', async (c) => {
  const l = await needLetter(c, paramId(c));
  const f = await first<FileRow>(
    c.env.DB, 'SELECT f.id, f.user_id, f.name, f.mime, f.size, f.parts, f.store FROM letter_files lf JOIN files f ON f.id = lf.file_id WHERE lf.letter_id = ? AND lf.file_id = ?',
    l.id, paramId(c, 'fileId'),
  );
  if (!f) return bad('not_found', 404);
  await logLook(c, 'file', { student: l.user_id, ref: f.name });
  return fileResponse(c.env, f, { download: c.req.query('download') === '1', range: c.req.header('range') });
});

export default app;
