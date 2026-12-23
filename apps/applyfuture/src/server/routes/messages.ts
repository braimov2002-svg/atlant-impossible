// One conversation per student: the student on one side, all of our staff on the other.
import { Hono } from 'hono';
import type { Message } from '../../shared/types';
import { limit, needApplication, needStudent, type StudentRowDb } from '../access';
import { share } from '../auth';
import { bad, body, first, idOf, longText, stmt, text, triedSince, type Env } from '../db';
import { deliver, staffFor } from '../notices';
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
  const id = (k: string, other: number) => { const n = Number(c.req.query(k)); return n && Number.isSafeInteger(n) ? n : other; };
  const [list] = await db.batch([
    stmt(
      db,
      `SELECT * FROM (
         SELECT m.id, m.staff, w.name AS author, m.body, m.application_id, m.created_at, m.read_at IS NOT NULL AS read
           FROM messages m LEFT JOIN users w ON w.id = m.author_id WHERE m.student_id = ? AND m.id > ? AND m.id < ? ORDER BY m.id DESC LIMIT 200
       ) ORDER BY id`,
      student.id, id('after', 0), id('before', Number.MAX_SAFE_INTEGER),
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
  const since = triedSince(b);
  const there = since && (await first<{ id: number }>(
    db, `SELECT id FROM messages WHERE student_id = ? AND author_id = ? AND body = ? AND application_id IS ? AND created_at >= datetime('now', ?)`,
    student.id, me.id, words, a?.id ?? null, since,
  ));
  if (there) return c.json({ id: there.id });
  if (!staff) {
    await limit(db, `message:${me.id}`, 60, 60);
    await share(c, words);
  }

  const to = staff ? [student.id] : await staffFor(db, student.id, a ? a.staff_id : await keeperOf(db, student));
  const link = pageFor(!staff, student.id);
  const params = JSON.stringify({ name: staff ? (await getSettings(db)).org.name : student.name, text: [...text(words, 300)].slice(0, 140).join('') });
  const [added] = await db.batch([
    stmt(db, 'INSERT INTO messages (student_id, author_id, staff, body, application_id) VALUES (?, ?, ?, ?, ?)', student.id, me.id, staff ? 1 : 0, words, a?.id ?? null),
    // Who has not opened the last one yet gets it renewed: one line and one mail for a whole conversation.
    stmt(
      db,
      `UPDATE notifications SET params = ?1, created_at = datetime('now')
        WHERE user_id IN (SELECT value FROM json_each(?3)) AND kind = 'message' AND link = ?2 AND read_at IS NULL`,
      params, link, JSON.stringify(to),
    ),
    // The rest get a new one, by the mail rule of noticeStmt. Who they are is decided in here,
    // so that two messages at the same moment do not both find nothing to renew.
    stmt(
      db,
      `INSERT INTO notifications (user_id, kind, params, link, mail, mail_next)
       SELECT u.id, 'message', ?1, ?2, CASE WHEN u.mail_on = 1 AND u.email_verified = 1 THEN 1 ELSE 0 END, datetime('now')
         FROM users u WHERE u.id IN (SELECT value FROM json_each(?3)) AND u.active = 1
          AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.user_id = u.id AND n.kind = 'message' AND n.link = ?2 AND n.read_at IS NULL)`,
      params, link, JSON.stringify(to),
    ),
  ]);
  await deliver(c, to);
  return c.json({ id: added.meta.last_row_id });
});

export default app;
