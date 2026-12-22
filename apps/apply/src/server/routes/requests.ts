import { Hono } from 'hono';
import type { RequestStatus, UniRequest } from '../../shared/types';
import { limit } from '../access';
import { staffOnly, studentOnly } from '../auth';
import { all, bad, body, first, longText, need, paramId, run, stmt, text, type Env, type P } from '../db';
import { deliver, noticeStmt, staffFor } from '../notices';

const MAX_OPEN = 10;

type Row = Omit<UniRequest, 'university' | 'student'> & { uni_id: number | null; slug: string; uni: string; user_id: number; student: string };

/** `seen` says which linked universities may be named: a student gets no link to a hidden one. */
const rowsOf = (db: D1Database, seen: string, where: string, order: string, ...params: P[]) =>
  all<Row>(
    db,
    `SELECT r.id, r.name, r.country, r.note, r.status, r.answer, r.created_at, r.answered_at, r.user_id, s.name AS student,
            u.id AS uni_id, u.slug, json_extract(u.data, '$.name') AS uni
       FROM requests r JOIN users s ON s.id = r.user_id LEFT JOIN universities u ON u.id = r.university_id AND ${seen}
      WHERE ${where} ORDER BY ${order} LIMIT 300`,
    ...params,
  );
const shown = ({ uni_id, slug, uni, user_id, student, ...r }: Row, staff = false): UniRequest => ({
  ...r,
  university: uni_id ? { id: uni_id, slug, name: uni } : null,
  ...(staff ? { student: { id: user_id, name: student } } : {}),
});

const app = new Hono<Env>();
app.use(studentOnly);

app.get('/', async (c) => {
  const rows = await rowsOf(c.env.DB, 'u.active = 1', 'r.user_id = ?', 'r.id DESC', c.get('user').id);
  return c.json({ requests: rows.map((r) => shown(r)) });
});

app.post('/', async (c) => {
  const db = c.env.DB;
  const me = c.get('user');
  const b = await body(c);
  const name = need(b.name, 'name', 120);
  // Every request sends mails to our staff, also one that is taken back right away.
  await limit(db, `request:${me.id}`, 30, 24 * 60);
  const staff = await staffFor(db, me.id);
  try {
    const [res] = await db.batch([
      // One too many: the name becomes NULL, which the table refuses, and nobody is told.
      stmt(
        db,
        `INSERT INTO requests (user_id, name, country, note)
         SELECT ?1, CASE WHEN count(*) < ${MAX_OPEN} THEN ?2 END, ?3, ?4 FROM requests WHERE user_id = ?1 AND status = 'open'`,
        me.id, name, text(b.country, 60), longText(b.note, 1000),
      ),
      ...staff.map((to) => noticeStmt(db, { to, kind: 'new_request', params: { name, student: me.name }, link: '/staff/requests' })),
    ]);
    await deliver(c, staff);
    return c.json({ id: res.meta.last_row_id });
  } catch (err) {
    if (/NOT NULL constraint failed: requests\.name/.test(String(err))) bad('too_many_requests', 409);
    throw err;
  }
});

app.delete('/:id', async (c) => {
  const db = c.env.DB;
  const own = [paramId(c), c.get('user').id];
  const res = await run(db, `DELETE FROM requests WHERE id = ? AND user_id = ? AND status = 'open'`, ...own);
  if (!res.meta.changes) {
    if (await first(db, 'SELECT 1 FROM requests WHERE id = ? AND user_id = ?', ...own)) bad('changed', 409);
    bad('not_found', 404);
  }
  return c.json({ ok: true });
});

export default app;

/** The staff side, mounted at /staff/requests. A request says nothing about a student but the name, so all staff see all. */
export const staffRequests = new Hono<Env>();
staffRequests.use(staffOnly);

staffRequests.get('/', async (c) => {
  const status = c.req.query('status') || 'open';
  if (!['open', 'done', 'declined', 'all'].includes(status)) bad('invalid:status');
  // Open ones have no answered_at: they come first, the longest waiting on top.
  const order = 'r.answered_at IS NOT NULL, r.answered_at DESC, r.id';
  const rows = await (status === 'all' ? rowsOf(c.env.DB, '1 = 1', '1 = 1', order) : rowsOf(c.env.DB, '1 = 1', 'r.status = ?', order, status));
  return c.json({ requests: rows.map((r) => shown(r, true)) });
});

staffRequests.post('/:id', async (c) => {
  const db = c.env.DB;
  const id = paramId(c);
  const b = await body(c);
  const status = b.status as RequestStatus;
  if (status !== 'done' && status !== 'declined') bad('invalid:status');
  const answer = longText(b.answer, 1000);
  if (!answer) bad('required:answer');
  const link = status === 'done' && b.university_id != null;
  const r = await first<{ user_id: number; name: string; uni_id: number | null; slug: string }>(
    db,
    `SELECT r.user_id, r.name, u.id AS uni_id, u.slug
       FROM requests r LEFT JOIN universities u ON u.id = ? AND u.active = 1 WHERE r.id = ?`,
    link ? Number(b.university_id) || 0 : 0, id,
  );
  if (!r) return bad('not_found', 404);
  if (link && !r.uni_id) bad('invalid:university_id');
  try {
    await db.batch([
      stmt(
        db,
        `UPDATE requests SET status = ?1, answer = ?2, university_id = ?3, answered_by = ?4, answered_at = datetime('now')
          WHERE id = ?5 AND (status <> ?1 OR answer <> ?2 OR university_id IS NOT ?3)`,
        status, answer, r.uni_id, c.get('user').id, id,
      ),
      // Nothing was changed: the table refuses this row, and the student is told nothing.
      stmt(db, 'INSERT INTO requests (user_id, name) SELECT NULL, NULL WHERE changes() = 0'),
      noticeStmt(db, { to: r.user_id, kind: 'request', params: { name: r.name, text: answer }, link: r.uni_id ? `/u/${r.slug}` : '/requests' }),
    ]);
  } catch (err) {
    if (!/NOT NULL constraint failed: requests\./.test(String(err))) throw err;
    // Either this very answer was there already, or the student has taken the request back.
    if (!(await first(db, 'SELECT 1 FROM requests WHERE id = ?', id))) bad('not_found', 404);
    return c.json({ ok: true });
  }
  await deliver(c, [r.user_id]);
  return c.json({ ok: true });
});
