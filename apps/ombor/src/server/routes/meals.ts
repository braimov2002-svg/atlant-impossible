import { Hono } from 'hono';
import { only } from '../auth';
import { all, bad, run, type Env } from '../db';

const app = new Hono<Env>();
const writers = only('warehouse', 'foreman', 'master', 'boss');
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isMonth = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}$/.test(v);
const count = (v: unknown) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 100000 ? n : null;
};
const objectId = (v: unknown) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

/** Meal counts of one object for one month: every day with lunch and dinner. */
app.get('/', async (c) => {
  const month = c.req.query('month') ?? '';
  const obj = objectId(c.req.query('object_id'));
  if (!isMonth(month)) bad('invalid:month');
  if (obj === null) bad('invalid:object');
  const rows = await all<{ day: string; lunch: number; dinner: number }>(
    c.env.DB, 'SELECT day, lunch, dinner FROM meals WHERE object_id = ? AND substr(day, 1, 7) = ? ORDER BY day', obj, month,
  );
  const lunch = rows.reduce((acc, r) => acc + r.lunch, 0);
  const dinner = rows.reduce((acc, r) => acc + r.dinner, 0);
  return c.json({ rows, total: { lunch, dinner, all: lunch + dinner } });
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
  const rows = await all<{ day: string; lunch: number; dinner: number }>(
    c.env.DB,
    id === null
      ? 'SELECT day, SUM(lunch) AS lunch, SUM(dinner) AS dinner FROM meals GROUP BY day ORDER BY day'
      : 'SELECT day, lunch, dinner FROM meals WHERE object_id = ? ORDER BY day',
    ...(id === null ? [] : [id]),
  );
  return c.json({ rows });
});

/** Saves the counts of one day for one object. Zero for both removes the entry. */
app.put('/:day', writers, async (c) => {
  const day = c.req.param('day');
  if (!isDay(day)) bad('invalid:day');
  const b = await c.req.json();
  const obj = objectId(b.object_id);
  const lunch = count(b.lunch);
  const dinner = count(b.dinner);
  if (obj === null) bad('invalid:object');
  if (lunch === null || dinner === null) bad('invalid:count');
  const exists = await all<{ id: number }>(c.env.DB, 'SELECT id FROM objects WHERE id = ?', obj);
  if (!exists.length) bad('invalid:object', 404);
  if (lunch === 0 && dinner === 0) {
    await run(c.env.DB, 'DELETE FROM meals WHERE day = ? AND object_id = ?', day, obj);
  } else {
    await run(
      c.env.DB,
      `INSERT INTO meals (day, object_id, lunch, dinner, updated_at) VALUES (?, ?, ?, ?, datetime('now'))
       ON CONFLICT(day, object_id) DO UPDATE SET lunch = excluded.lunch, dinner = excluded.dinner, updated_at = excluded.updated_at`,
      day, obj, lunch, dinner,
    );
  }
  return c.json({ ok: true });
});

export default app;
