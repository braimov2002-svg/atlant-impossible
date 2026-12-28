import { Hono } from 'hono';
import { only } from '../auth';
import { all, bad, run, text, type Env } from '../db';

const app = new Hono<Env>();
const writers = only('warehouse', 'foreman', 'master', 'boss');
const boss = only('boss');
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isMonth = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}$/.test(v);
const count = (v: unknown) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 100000 ? n : null;
};
const objectId = (v: unknown) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? n : null;
};
const isClosed = async (db: D1Database, month: string) =>
  (await all<{ month: string }>(db, 'SELECT month FROM meal_months WHERE month = ?', month)).length > 0;

/** Meal counts of one object for one month: every day with lunch and dinner, and whether the month is closed. */
app.get('/', async (c) => {
  const month = c.req.query('month') ?? '';
  const obj = objectId(c.req.query('object_id'));
  if (!isMonth(month)) bad('invalid:month');
  if (obj === null) bad('invalid:object');
  const rows = await all<{ day: string; lunch: number; dinner: number; supplier: string }>(
    c.env.DB, 'SELECT day, lunch, dinner, supplier FROM meals WHERE object_id = ? AND substr(day, 1, 7) = ? ORDER BY day', obj, month,
  );
  const lunch = rows.reduce((acc, r) => acc + r.lunch, 0);
  const dinner = rows.reduce((acc, r) => acc + r.dinner, 0);
  return c.json({ rows, closed: await isClosed(c.env.DB, month), total: { lunch, dinner, all: lunch + dinner } });
});

/** Month totals per object: the basis of the object-wise report. */
app.get('/by-object', async (c) => {
  const month = c.req.query('month') ?? '';
  if (!isMonth(month)) bad('invalid:month');
  const rows = await all<{ object_id: number; name: string; lunch: number; dinner: number; days: number }>(
    c.env.DB,
    `SELECT m.object_id, COALESCE(o.name, 'Белгиланмаган') AS name,
            SUM(m.lunch) AS lunch, SUM(m.dinner) AS dinner, COUNT(*) AS days
       FROM meals m LEFT JOIN objects o ON o.id = m.object_id
      WHERE substr(m.day, 1, 7) = ?
      GROUP BY m.object_id, name ORDER BY name`,
    month,
  );
  const lunch = rows.reduce((acc, r) => acc + r.lunch, 0);
  const dinner = rows.reduce((acc, r) => acc + r.dinner, 0);
  return c.json({ rows, total: { lunch, dinner, all: lunch + dinner } });
});

/** Every recorded day of one object (or of all objects when object_id is left out), for the period reports. */
app.get('/all', async (c) => {
  const obj = c.req.query('object_id');
  const id = obj === undefined || obj === '' ? null : objectId(obj);
  if (obj && id === null) bad('invalid:object');
  const rows = await all<{ day: string; lunch: number; dinner: number; supplier: string | null }>(
    c.env.DB,
    id === null
      ? `SELECT day, SUM(lunch) AS lunch, SUM(dinner) AS dinner,
                GROUP_CONCAT(DISTINCT CASE WHEN supplier <> '' THEN supplier END) AS supplier
           FROM meals GROUP BY day ORDER BY day`
      : 'SELECT day, lunch, dinner, supplier FROM meals WHERE object_id = ? ORDER BY day',
    ...(id === null ? [] : [id]),
  );
  return c.json({ rows });
});

/** Closed months: which months are closed. */
app.get('/months', async (c) => {
  const rows = await all<{ month: string; closed_by: string; closed_at: string }>(
    c.env.DB, 'SELECT month, closed_by, closed_at FROM meal_months ORDER BY month DESC',
  );
  return c.json({ rows });
});

/** Closes a month: its counts can no longer change without a logged correction. */
app.post('/close', writers, async (c) => {
  const b = await c.req.json();
  if (!isMonth(b.month)) bad('invalid:month');
  const user = c.get('user');
  await run(c.env.DB, 'INSERT OR IGNORE INTO meal_months (month, closed_by) VALUES (?, ?)', b.month, user.name);
  return c.json({ ok: true });
});

/** Reopens a closed month (boss only). */
app.post('/open', boss, async (c) => {
  const b = await c.req.json();
  if (!isMonth(b.month)) bad('invalid:month');
  await run(c.env.DB, 'DELETE FROM meal_months WHERE month = ?', b.month);
  return c.json({ ok: true });
});

/** Logged corrections of one month. */
app.get('/corrections', async (c) => {
  const month = c.req.query('month') ?? '';
  if (!isMonth(month)) bad('invalid:month');
  const rows = await all<Record<string, unknown>>(
    c.env.DB,
    `SELECT k.day, k.object_id, COALESCE(o.name, 'Белгиланмаган') AS object_name,
            k.old_lunch, k.old_dinner, k.new_lunch, k.new_dinner, k.reason, k.by_user, k.at
       FROM meal_corrections k LEFT JOIN objects o ON o.id = k.object_id
      WHERE substr(k.day, 1, 7) = ? ORDER BY k.at DESC, k.id DESC`,
    month,
  );
  return c.json({ rows });
});

/**
 * Saves the counts of one day for one object. Zero for both removes the entry.
 * In a closed month the save is refused unless it is a correction with a reason; corrections are logged.
 */
app.put('/:day', writers, async (c) => {
  const day = c.req.param('day');
  if (!isDay(day)) bad('invalid:day');
  const b = await c.req.json();
  const obj = objectId(b.object_id) ?? bad('invalid:object');
  const lunch = count(b.lunch) ?? bad('invalid:count');
  const dinner = count(b.dinner) ?? bad('invalid:count');
  if (obj > 0) {
    const exists = await all<{ id: number }>(c.env.DB, 'SELECT id FROM objects WHERE id = ?', obj);
    if (!exists.length) bad('invalid:object', 404);
  }
  const month = day.slice(0, 7);
  const closed = await isClosed(c.env.DB, month);
  const correction = b.correction === true;
  if (closed && !correction) bad('month_closed', 409);
  const reason = text(b.reason, 300).trim();
  const supplier = text(b.supplier, 200).trim();
  if (closed && correction && !reason) bad('reason_required');
  const old = await all<{ lunch: number; dinner: number }>(
    c.env.DB, 'SELECT lunch, dinner FROM meals WHERE day = ? AND object_id = ?', day, obj,
  );
  if (closed && correction) {
    const prev = old[0] ?? { lunch: 0, dinner: 0 };
    await run(
      c.env.DB,
      'INSERT INTO meal_corrections (day, object_id, old_lunch, old_dinner, new_lunch, new_dinner, reason, by_user) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      day, obj, prev.lunch, prev.dinner, lunch, dinner, reason, c.get('user').name,
    );
  }
  if (lunch === 0 && dinner === 0) {
    await run(c.env.DB, 'DELETE FROM meals WHERE day = ? AND object_id = ?', day, obj);
  } else {
    await run(
      c.env.DB,
      `INSERT INTO meals (day, object_id, lunch, dinner, supplier, updated_at) VALUES (?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(day, object_id) DO UPDATE SET lunch = excluded.lunch, dinner = excluded.dinner,
         supplier = excluded.supplier, updated_at = excluded.updated_at`,
      day, obj, lunch, dinner, supplier,
    );
  }
  return c.json({ ok: true });
});

/** Removes one day's entry of an object. In a closed month it needs a correction with a reason, and it is logged. */
app.delete('/:day', writers, async (c) => {
  const day = c.req.param('day');
  if (!isDay(day)) bad('invalid:day');
  const obj = objectId(c.req.query('object_id')) ?? bad('invalid:object');
  const month = day.slice(0, 7);
  const closed = await isClosed(c.env.DB, month);
  const reason = text(c.req.query('reason'), 300).trim();
  if (closed && !reason) bad('reason_required');
  const old = await all<{ lunch: number; dinner: number }>(
    c.env.DB, 'SELECT lunch, dinner FROM meals WHERE day = ? AND object_id = ?', day, obj,
  );
  if (!old.length) bad('not_found', 404);
  if (closed) {
    await run(
      c.env.DB,
      'INSERT INTO meal_corrections (day, object_id, old_lunch, old_dinner, new_lunch, new_dinner, reason, by_user) VALUES (?, ?, ?, ?, 0, 0, ?, ?)',
      day, obj, old[0].lunch, old[0].dinner, reason, c.get('user').name,
    );
  }
  await run(c.env.DB, 'DELETE FROM meals WHERE day = ? AND object_id = ?', day, obj);
  return c.json({ ok: true });
});

export default app;
