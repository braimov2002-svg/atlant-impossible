import { Hono } from 'hono';
import { studentOnly } from '../auth';
import { all, bad, first, paramId, run, type Env } from '../db';

const app = new Hono<Env>();
app.use(studentOnly);

app.get('/', async (c) => {
  const rows = await all<{ id: number; active: number }>(
    c.env.DB,
    'SELECT u.id, u.active FROM favorites f JOIN institutions u ON u.id = f.university_id WHERE f.user_id = ? ORDER BY f.created_at, u.id',
    c.get('user').id,
  );
  const ids = rows.filter((r) => r.active).map((r) => r.id);
  // Those that are not shown at the moment stay kept.
  return c.json({ ids, away: rows.length - ids.length || undefined });
});

app.put('/:id', async (c) => {
  // Answers a row also when it was a favourite already; none for an unknown or hidden university.
  const row = await first(
    c.env.DB,
    `INSERT INTO favorites (user_id, university_id) SELECT ?, id FROM institutions WHERE id = ? AND active = 1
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
