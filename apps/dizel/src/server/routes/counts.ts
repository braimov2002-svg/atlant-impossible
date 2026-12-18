import { Hono } from 'hono';
import { countGap, stock } from '../../shared/calc';
import type { Count } from '../../shared/types';
import { can } from '../auth';
import { all, date, first, id, num, run, setting, text, type Env } from '../db';
import { correctable } from './corrections';

const app = new Hono<Env>();

app.get('/', can('receipts'), async (c) => {
  const db = c.env.DB;
  const start = await setting(db, 'start_date');
  const rows = await all<Omit<Count, 'gap'> & { created_at: string }>(
    db,
    `SELECT k.id, k.product_id, p.name AS product, p.name_ru AS product_ru, p.unit, k.date, k.qty, k.note, u.name AS created_by_name, k.created_at
       FROM counts k JOIN products p ON p.id = k.product_id LEFT JOIN users u ON u.id = k.created_by
      ORDER BY k.date DESC, k.id DESC LIMIT 300`,
  );
  type R = { product_id: number; date: string; qty: number; created_at: string };
  const rec = await all<R>(db, 'SELECT product_id, date, qty, created_at FROM receipts WHERE date >= ?', start);
  const out = await all<R>(db, `SELECT product_id, date, qty, created_at FROM entries WHERE status = 'approved' AND date >= ?`, start);
  // Each count against what the books expected just before it, from the previous count on.
  const gapOf = (k: (typeof rows)[number]) => {
    const before = (x: R) => x.date < k.date || (x.date === k.date && x.created_at < k.created_at);
    const earlier = rows.filter((o) => o.product_id === k.product_id && before(o) && o.date >= start);
    if (!earlier.length) return null;
    const s = stock(
      rec.filter((x) => x.product_id === k.product_id && before(x)),
      out.filter((x) => x.product_id === k.product_id && before(x)),
      earlier,
    );
    return countGap(s.known!.balance, k.qty);
  };
  return c.json(rows.map((k) => ({ ...k, gap: gapOf(k) })));
});

app.post('/', can('counts'), async (c) => {
  const b = await c.req.json();
  const pid = id(b.product_id, 'product_id')!;
  if (!(await first(c.env.DB, 'SELECT 1 FROM products WHERE id = ?', pid))) return c.json({ error: 'invalid:product_id' }, 400);
  const r = await run(
    c.env.DB, 'INSERT INTO counts (product_id, date, qty, note, created_by) VALUES (?, ?, ?, ?, ?)',
    pid, date(b.date, 'date')!, num(b.qty, 'qty')!, text(b.note, 500), c.get('user').id,
  );
  return c.json({ id: r.meta.last_row_id });
});

correctable(app, 'count');
export default app;
