// One conversation per student: the student on one side, all of our staff on the other.
import { Hono } from 'hono';
import type { Message } from '../../shared/types';
import { limit, needApplication, needStudent, type StudentRowDb } from '../access';
import { all, bad, body, first, idOf, longText, stmt, text, type Env } from '../db';
import { deliver, noticeStmt, staffFor } from '../notices';
import { getSettings } from '../settings';

const app = new Hono<Env>();

/** The page of a conversation, for our staff or for the student: what the notifications open. */
const pageFor = (staff: boolean, studentId: number) => (staff ? `/staff/messages?student=${studentId}` : '/messages');

app.get('/', async (c) => {
  const db = c.env.DB;
  const me = c.get('user');
  const staff = me.role !== 'student';
  const asked = c.req.query('student');
  if (staff && !asked) bad('required:student');
  const student = await needStudent(c, asked ? idOf(asked) : me.id);
  const after = Number(c.req.query('after'));
  const [list] = await db.batch([
    stmt(
      db,
      `SELECT * FROM (
         SELECT m.id, m.staff, w.name AS author, m.body, m.application_id, m.created_at, m.read_at IS NOT NULL AS read
           FROM messages m LEFT JOIN users w ON w.id = m.author_id WHERE m.student_id = ? AND m.id > ? ORDER BY m.id DESC LIMIT 200
       ) ORDER BY id`,
      student.id, Number.isSafeInteger(after) ? after : 0,
    ),
    stmt(db, `UPDATE messages SET read_at = datetime('now') WHERE student_id = ? AND read_at IS NULL AND staff = ?`, student.id, staff ? 0 : 1),
    stmt(db, `UPDATE notifications SET read_at = datetime('now') WHERE user_id = ? AND kind = 'message' AND link = ? AND read_at IS NULL`, me.id, pageFor(staff, student.id)),
  ]);
  return c.json({
    student: { id: student.id, name: student.name },
    messages: (list.results as (Omit<Message, 'staff' | 'read'> & { staff: number; read: number })[]).map((m): Message => ({ ...m, author: m.author ?? '', staff: !!m.staff, read: !!m.read })),
  });
});

/** Without a manager, whoever keeps the student's latest application knows them best. */
async function keeperOf(db: D1Database, s: StudentRowDb) {
  if (s.manager_id) return null;
  const row = await first<{ staff_id: number }>(db, 'SELECT staff_id FROM applications WHERE user_id = ? AND staff_id IS NOT NULL ORDER BY updated_at DESC LIMIT 1', s.id);
  return row?.staff_id ?? null;
}

app.post('/', async (c) => {
  const db = c.env.DB;
  const me = c.get('user');
  const staff = me.role !== 'student';
  const b = await body(c);
  if (staff && b.student_id == null) bad('required:student_id');
  const student = await needStudent(c, b.student_id == null ? me.id : idOf(b.student_id));
  const words = longText(b.body);
  if (!words) bad('required:body');
  const a = b.application_id == null ? null : await needApplication(c, idOf(b.application_id));
  if (a && a.user_id !== student.id) bad('not_found', 404);
  if (!staff) await limit(db, `message:${me.id}`, 60, 60);

  const to = staff ? [student.id] : await staffFor(db, student.id, a ? a.staff_id : await keeperOf(db, student));
  const link = pageFor(!staff, student.id);
  const params = { name: staff ? (await getSettings(db)).org.name : student.name, text: [...text(words, 300)].slice(0, 140).join('') };
  const unread = await all<{ id: number; user_id: number }>(
    db, `SELECT id, user_id FROM notifications WHERE user_id IN (SELECT value FROM json_each(?)) AND kind = 'message' AND link = ? AND read_at IS NULL`, JSON.stringify(to), link,
  );
  const [added] = await db.batch([
    stmt(db, 'INSERT INTO messages (student_id, author_id, staff, body, application_id) VALUES (?, ?, ?, ?, ?)', student.id, me.id, staff ? 1 : 0, words, a?.id ?? null),
    // Who has not opened the last one yet gets it renewed: one line and one mail for a whole conversation.
    ...unread.map((n) => stmt(db, `UPDATE notifications SET params = ?, created_at = datetime('now'), read_at = NULL WHERE id = ?`, JSON.stringify(params), n.id)),
    ...to.filter((id) => !unread.some((n) => n.user_id === id)).map((id) => noticeStmt(db, { to: id, kind: 'message', params, link })),
  ]);
  await deliver(c, to);
  return c.json({ id: added.meta.last_row_id });
});

export default app;
