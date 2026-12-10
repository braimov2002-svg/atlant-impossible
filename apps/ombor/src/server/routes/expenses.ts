import { Hono } from 'hono';
import { notify, objectName } from '../telegram';
import type { Expense } from '../../shared/types';
import { only } from '../auth';
import { all, batch, bad, date, first, lc, need, num, run, text, type Env } from '../db';

type PendingRow = { id: number; date: string; auto_date?: string; object_id: number | null; object?: string | null; name: string; unit: string; qty: number };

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

  const autoWhere = [`x.large = 0`, `x.written_off IS NULL`, `x.hold = 0`, `date(x.date, '+15 days') <= date('now')`];
  const manualWhere: string[] = [];
  const p: (string | number)[] = [];
  const pa: (string | number)[] = [];
  if (from) { autoWhere.push(`date(x.date, '+15 days') >= ?`); pa.push(from); manualWhere.push(`e.date >= ?`); p.push(from); }
  if (to) { autoWhere.push(`date(x.date, '+15 days') <= ?`); pa.push(to); manualWhere.push(`e.date <= ?`); p.push(to); }
  if (object) { autoWhere.push(`x.object_id = ?`); pa.push(object); manualWhere.push(`e.object_id = ?`); p.push(object); }

  const sql = `
    SELECT * FROM (
      SELECT 'auto' AS source, NULL AS id, date(x.date, '+15 days') AS date, x.object_id, o.name AS object,
             x.name, x.unit, x.qty, '' AS note, x.buyer AS foreman, x.id AS receipt_id
        FROM receipts x LEFT JOIN objects o ON o.id = x.object_id
       WHERE ${autoWhere.join(' AND ')}
       ORDER BY date DESC LIMIT ${take}
    )
    UNION ALL
    SELECT * FROM (
      SELECT 'manual' AS source, e.id, e.date, e.object_id, o.name AS object, e.name, e.unit, e.qty, e.note, e.foreman, e.receipt_id
        FROM expenses e LEFT JOIN objects o ON o.id = e.object_id
       ${manualWhere.length ? `WHERE ${manualWhere.join(' AND ')}` : ''}
       ORDER BY e.date DESC, e.id DESC LIMIT ${take}
    )
    ORDER BY date DESC, id DESC LIMIT ${limit} OFFSET ${offset}`;
  // Parameters: the auto part first, then the manual part, as written above.
  const rows = await all<Expense>(c.env.DB, sql, ...pa, ...p);
  return c.json(rows);
});

/**
 * Small materials received but not yet written off by the 15-day rule.
 * They are listed so the warehouse can write one off by hand on a chosen day.
 */
/**
 * Қолдиқ: what is left of each material. Received minus everything written off,
 * the automatic 15-day write-offs included (they are not rows of expenses).
 */
app.get('/stock', async (c) => {
  const db = c.env.DB;
  const rec = await all<{ name: string; unit: string; qty: number; large: number; written_off: string | null; hold: number; date: string }>(
    db, 'SELECT name, unit, qty, large, written_off, hold, date FROM receipts',
  );
  const exp = await all<{ name: string; unit: string; qty: number }>(db, 'SELECT name, unit, qty FROM expenses');
  const today = new Date().toISOString().slice(0, 10);
  const m = new Map<string, { name: string; unit: string; qty: number }>();
  const add = (name: string, unit: string, qty: number) => {
    const k = `${lc(name)}|${lc(unit)}`;
    const row = m.get(k) ?? { name, unit, qty: 0 };
    row.qty += qty;
    m.set(k, row);
  };
  for (const r of rec) add(r.name, r.unit, Number(r.qty));
  for (const e of exp) add(e.name, e.unit, -Number(e.qty));
  // A small material not yet written off by hand goes out by itself on the 15th day.
  for (const r of rec) {
    if (r.large || r.hold || r.written_off) continue;
    const d = new Date(`${r.date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 15);
    if (d.toISOString().slice(0, 10) <= today) add(r.name, r.unit, -Number(r.qty));
  }
  return c.json([...m.values()].filter((x) => Math.abs(x.qty) > 1e-9).sort((a, b) => a.name.localeCompare(b.name)));
});

/** The foremen of one object, to pick from when a material is written off. */
app.get('/foremen', async (c) => {
  const objectId = Number(c.req.query('object_id'));
  if (!objectId) return c.json([]);
  return c.json(await all<{ name: string; note: string }>(c.env.DB, 'SELECT name, note FROM object_foremen WHERE object_id = ? ORDER BY name', objectId));
});

app.get('/pending', async (c) => {
  const object = c.req.query('object_id') ? Number(c.req.query('object_id')) : null;
  // Within the 15 days, or kept out of the rule by hand ("автоматикни ўчириш").
  const where = [`x.large = 0`, `x.written_off IS NULL`, `(x.hold = 1 OR date(x.date, '+15 days') > date('now'))`];
  const p: (string | number)[] = [];
  if (object) { where.push(`x.object_id = ?`); p.push(object); }
  const rows = await all<PendingRow>(
    c.env.DB,
    `SELECT x.id, x.date, date(x.date, '+15 days') AS auto_date, x.hold, x.object_id, o.name AS object, x.name, x.unit, x.qty
       FROM receipts x LEFT JOIN objects o ON o.id = x.object_id
      WHERE ${where.join(' AND ')}
      ORDER BY x.date ASC, x.id ASC LIMIT 200`,
    ...p,
  );
  return c.json(rows);
});

/** Turns the automatic write-off of a received small material off (hold=1) or back on (hold=0). */
app.post('/hold/:receiptId', writers, async (c) => {
  const id = Number(c.req.param('receiptId'));
  const b = await c.req.json();
  const row = await first<{ large: number; written_off: string | null }>(
    c.env.DB,
    `SELECT large, written_off FROM receipts WHERE id = ?`,
    id,
  );
  if (!row) return bad('not_found', 404);
  if (row.large) bad('large:enter_by_hand');
  if (row.written_off) bad('already_written_off', 409);
  await run(c.env.DB, `UPDATE receipts SET hold = ? WHERE id = ?`, b.hold ? 1 : 0, id);
  return c.json({ ok: true });
});

/** Writes a small material off by hand on the day chosen, with the foreman who took it. */
app.post('/write-off/:receiptId', writers, async (c) => {
  const id = Number(c.req.param('receiptId'));
  const b = await c.req.json();
  const row = await first<{ object_id: number | null; name: string; unit: string; qty: number; large: number; written_off: string | null }>(
    c.env.DB,
    `SELECT x.object_id, x.name, x.unit, x.qty, x.large, x.written_off FROM receipts x WHERE x.id = ?`,
    id,
  );
  if (!row) return bad('not_found', 404);
  if (row.large) bad('large:enter_by_hand');
  if (row.written_off) bad('already_written_off', 409);
  const day = date(b.date, 'date')!;
  await batch(c.env.DB, [
    c.env.DB.prepare(`UPDATE receipts SET written_off = ? WHERE id = ? AND written_off IS NULL`).bind(day, id),
    c.env.DB.prepare(
      `INSERT INTO expenses (date, object_id, name, unit, qty, note, foreman, created_by, receipt_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(day, row.object_id, row.name, row.unit, row.qty, text(b.note, 300), need(b.foreman, 'foreman', 100), c.get('user').id, id),
  ]);
  return c.json({ ok: true });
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
  const obj = await objectName(c.env.DB, b.object_id ? Number(b.object_id) : null);
  notify(c, `Янги расход: ${b.name}\nОбъект: ${obj}\nКим: ${c.get('user').name}`);
  return c.json({ id: res.meta.last_row_id });
});

app.delete('/:id', writers, async (c) => {
  const id = Number(c.req.param('id'));
  const row = await first<{ id: number; receipt_id: number | null }>(c.env.DB, 'SELECT id, receipt_id FROM expenses WHERE id = ?', id);
  if (!row) return bad('not_found', 404);
  // Deleting a hand write-off gives the material back to the 15-day rule.
  await batch(c.env.DB, [
    c.env.DB.prepare('DELETE FROM expenses WHERE id = ?').bind(id),
    ...(row.receipt_id ? [c.env.DB.prepare('UPDATE receipts SET written_off = NULL WHERE id = ?').bind(row.receipt_id)] : []),
  ]);
  return c.json({ ok: true });
});

export default app;
