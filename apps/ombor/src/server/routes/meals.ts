import { Hono } from 'hono';
import { only } from '../auth';
import { all, bad, run, type Env } from '../db';

const app = new Hono<Env>();
const writers = only('warehouse', 'foreman', 'master', 'boss');
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const count = (v: unknown) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 100000 ? n : null;
};

/** Meal counts of one month: every day with lunch and dinner. */
app.get('/', async (c) => {
  const month = c.req.query('month') ?? '';
  if (!/^\d{4}-\d{2}$/.test(month)) bad('invalid:month');
  const rows = await all<{ day: string; lunch: number; dinner: number }>(
    c.env.DB, 'SELECT day, lunch, dinner FROM meals WHERE substr(day, 1, 7) = ? ORDER BY day', month,
  );
  const lunch = rows.reduce((acc, r) => acc + r.lunch, 0);
  const dinner = rows.reduce((acc, r) => acc + r.dinner, 0);
  return c.json({ rows, total: { lunch, dinner, all: lunch + dinner } });
});

/** Every recorded day, for the period reports (daily, weekly, monthly, quarterly, yearly). */
app.get('/all', async (c) => {
  const rows = await all<{ day: string; lunch: number; dinner: number }>(
    c.env.DB, 'SELECT day, lunch, dinner FROM meals ORDER BY day',
  );
  return c.json({ rows });
});

/** Saves the counts of one day. Zero for both removes the day. */
app.put('/:day', writers, async (c) => {
  const day = c.req.param('day');
  if (!isDay(day)) bad('invalid:day');
  const b = await c.req.json();
  const lunch = count(b.lunch);
  const dinner = count(b.dinner);
  if (lunch === null || dinner === null) bad('invalid:count');
  if (lunch === 0 && dinner === 0) {
    await run(c.env.DB, 'DELETE FROM meals WHERE day = ?', day);
  } else {
    await run(
      c.env.DB,
      `INSERT INTO meals (day, lunch, dinner, updated_at) VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(day) DO UPDATE SET lunch = excluded.lunch, dinner = excluded.dinner, updated_at = excluded.updated_at`,
      day, lunch, dinner,
    );
  }
  return c.json({ ok: true });
});

export default app;
