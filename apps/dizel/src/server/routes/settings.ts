import { Hono } from 'hono';
import { can } from '../auth';
import { all, date, num, run, type Env } from '../db';

const app = new Hono<Env>();

app.get('/', async (c) => {
  const rows = await all<{ key: string; value: string }>(c.env.DB, 'SELECT key, value FROM settings');
  const s = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return c.json({ start_date: s.start_date, refresh_minutes: Number(s.refresh_minutes ?? 3), gemini_key_set: !!s.gemini_key });
});

app.patch('/', can('settings'), async (c) => {
  const b = await c.req.json();
  const put = (k: string, v: string) =>
    run(c.env.DB, 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', k, v);
  if (b.start_date !== undefined) await put('start_date', date(b.start_date, 'start_date')!);
  if (b.refresh_minutes !== undefined) await put('refresh_minutes', String(Math.min(60, num(b.refresh_minutes, 'refresh_minutes', { min: 1 })!)));
  if (b.gemini_key !== undefined) await put('gemini_key', String(b.gemini_key ?? '').trim().slice(0, 200));
  return c.json({ ok: true });
});

export default app;
