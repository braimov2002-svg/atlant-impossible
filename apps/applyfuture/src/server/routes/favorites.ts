import { Hono } from 'hono';
import { studentOnly } from '../auth';
import { all, bad, first, paramId, run, type Env } from '../db';

const app = new Hono<Env>();
app.use(studentOnly);

app.get('/', async (c) => {
  const rows = await all<{ id: number }>(
    c.env.DB,
    'SELECT u.id FROM favorites f JOIN universities u ON u.id = f.university_id AND u.active = 1 WHERE f.user_id = ? ORDER BY f.created_at, u.id',
    c.get('user').id,
  );
  return c.json({ ids: rows.map((r) => r.id) });
});

app.put('/:id', async (c) => {
  // Answers a row also when it was a favourite already; none for an unknown or hidden university.
  const row = await first(
    c.env.DB,
    `INSERT INTO favorites (user_id, university_id) SELECT ?, id FROM universities WHERE id = ? AND active = 1
     ON CONFLICT (user_id, university_id) DO UPDATE SET created_at = created_at RETURNING university_id`,
    c.get('user').id, paramId(c),
  );
  if (!row) bad('not_found', 404);
  return c.json({ ok: true });
});

app.delete('/:id', async (c) => {
  await run(c.env.DB, 'DELETE FROM favorites WHERE user_id = ? AND university_id = ?', c.get('user').id, paramId(c));
  return c.json({ ok: true });
});

export default app;
