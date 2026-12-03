import { Hono } from 'hono';
import type { Expense } from '../../shared/types';
import { only } from '../auth';
import { all, bad, date, first, need, num, run, text, type Env } from '../db';

const app = new Hono<Env>();
// The warehouse and the director enter расход of the large materials.
const writers = only('warehouse', 'boss');

/**
 * Расход: a small material counts as written off 15 days after it was
 * received (automatic, from the receipt itself); a large one shows only when
 * it was entered by hand.
 */
app.get('/', async (c) => {
  const limit = Math.min(Number(c.req.query('limit')) || 50, 200);
  const offset = Math.max(Number(c.req.query('offset')) || 0, 0);
  const from = c.req.query('from') ? date(c.req.query('from'), 'from') : null;
  const to = c.req.query('to') ? date(c.req.query('to'), 'to') : null;
  const object = c.req.query('object_id') ? Number(c.req.query('object_id')) : null;
  const take = offset + limit;

  const autoWhere = [`x.large = 0`, `date(x.date, '+15 days') <= date('now')`];
  const manualWhere: string[] = [];
  const p: (string | number)[] = [];
  const pa: (string | number)[] = [];
  if (from) { autoWhere.push(`date(x.date, '+15 days') >= ?`); pa.push(from); manualWhere.push(`e.date >= ?`); p.push(from); }
  if (to) { autoWhere.push(`date(x.date, '+15 days') <= ?`); pa.push(to); manualWhere.push(`e.date <= ?`); p.push(to); }
  if (object) { autoWhere.push(`x.object_id = ?`); pa.push(object); manualWhere.push(`e.object_id = ?`); p.push(object); }

  const sql = `
    SELECT * FROM (
      SELECT 'auto' AS source, NULL AS id, date(x.date, '+15 days') AS date, x.object_id, o.name AS object,
             x.name, x.unit, x.qty, '' AS note, '' AS foreman
        FROM receipts x LEFT JOIN objects o ON o.id = x.object_id
       WHERE ${autoWhere.join(' AND ')}
       ORDER BY date DESC LIMIT ${take}
    )
    UNION ALL
    SELECT * FROM (
      SELECT 'manual' AS source, e.id, e.date, e.object_id, o.name AS object, e.name, e.unit, e.qty, e.note, e.foreman
        FROM expenses e LEFT JOIN objects o ON o.id = e.object_id
       ${manualWhere.length ? `WHERE ${manualWhere.join(' AND ')}` : ''}
       ORDER BY e.date DESC, e.id DESC LIMIT ${take}
    )
    ORDER BY date DESC, id DESC LIMIT ${limit} OFFSET ${offset}`;
  // Parameters: the auto part first, then the manual part, as written above.
  const rows = await all<Expense>(c.env.DB, sql, ...pa, ...p);
  return c.json(rows);
});

app.post('/', writers, async (c) => {
  const b = await c.req.json();
  const qty = num(b.qty, 'qty')!;
  if (qty <= 0) bad('invalid:qty');
  const res = await run(
    c.env.DB,
    `INSERT INTO expenses (date, object_id, name, unit, qty, note, foreman, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    date(b.date, 'date')!, b.object_id ? Number(b.object_id) : null, need(b.name, 'name', 300),
    text(b.unit, 30), qty, text(b.note, 300), text(b.foreman, 100), c.get('user').id,
  );
  return c.json({ id: res.meta.last_row_id });
});

app.delete('/:id', writers, async (c) => {
  const id = Number(c.req.param('id'));
  const row = await first<{ id: number }>(c.env.DB, 'SELECT id FROM expenses WHERE id = ?', id);
  if (!row) return bad('not_found', 404);
  await run(c.env.DB, 'DELETE FROM expenses WHERE id = ?', id);
  return c.json({ ok: true });
});

export default app;
