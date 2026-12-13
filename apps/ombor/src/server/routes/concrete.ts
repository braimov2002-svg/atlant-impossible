import { Hono, type MiddlewareHandler } from 'hono';
import { only } from '../auth';
import { all, batch, bad, date, first, lc, need, num, refId, run, text, type Env } from '../db';

// Concrete (АС бетон): each delivery in m³ by grade, supplier, object and date.
const app = new Hono<Env>();

const viewer: MiddlewareHandler<Env> = async (c, next) => {
  const u = c.get('user');
  const ok = ['admin', 'warehouse', 'foreman', 'master', 'supply'].includes(u.role) || (u.role === 'boss' && !!u.director);
  if (!ok) bad('forbidden', 403);
  await next();
};
const writers = only('warehouse');

/** A grade (марка) as typed: saved once, then offered every time. */
export async function saveGrade(db: D1Database, name: unknown) {
  const n = text(name, 120);
  if (!n) return null;
  await run(db, 'INSERT OR IGNORE INTO concrete_grades (name, name_lc) VALUES (?, ?)', n, lc(n));
  const row = await first<{ id: number }>(db, 'SELECT id FROM concrete_grades WHERE name_lc = ?', lc(n));
  return row!.id;
}

/** The concrete lines of an invoice: items whose name says бетон / beton, with their m³. */
export function concreteLines(items: unknown): { grade: string; qty: number }[] {
  if (!Array.isArray(items)) return [];
  return items.flatMap((i: any) => {
    const name = text(i?.name, 120);
    const qty = Number(i?.qty);
    if (!name || !/бетон|beton/i.test(name) || !Number.isFinite(qty) || qty <= 0) return [];
    return [{ grade: name, qty }];
  });
}

app.get('/grades', viewer, async (c) =>
  c.json(await all(c.env.DB, 'SELECT id, name FROM concrete_grades ORDER BY name')),
);

app.get('/', viewer, async (c) => {
  const today = new Date().toISOString().slice(0, 10);
  const to = date(c.req.query('to') || today, 'to')!;
  const from = date(c.req.query('from') || `${to.slice(0, 8)}01`, 'from')!;
  if (from > to) bad('invalid:period');
  const objectId = num(c.req.query('object_id') || 0, 'object', { min: 0 }) ?? 0;
  const gradeId = num(c.req.query('grade_id') || 0, 'grade', { min: 0 }) ?? 0;
  const where = `d.date BETWEEN ? AND ? AND (? = 0 OR d.object_id = ?) AND (? = 0 OR d.grade_id = ?)`;
  const args = [from, to, objectId, objectId, gradeId, gradeId];
  const rows = await all(
    c.env.DB,
    `SELECT d.id, d.date, g.name AS grade, d.qty, s.name AS supplier, o.name AS object, d.invoice_id,
            i.number AS invoice_number
       FROM concrete_deliveries d
       JOIN concrete_grades g ON g.id = d.grade_id
       LEFT JOIN suppliers s ON s.id = d.supplier_id
       LEFT JOIN objects o ON o.id = d.object_id
       LEFT JOIN invoices i ON i.id = d.invoice_id
      WHERE ${where}
      ORDER BY d.date, g.name, d.id`,
    ...args,
  );
  const byGrade = await all<{ grade: string; qty: number }>(
    c.env.DB,
    `SELECT g.name AS grade, SUM(d.qty) AS qty FROM concrete_deliveries d JOIN concrete_grades g ON g.id = d.grade_id
      WHERE ${where} GROUP BY g.name ORDER BY g.name`,
    ...args,
  );
  return c.json({ from, to, rows, by_grade: byGrade });
});

app.post('/', writers, async (c) => {
  const b = await c.req.json();
  const day = date(b.date, 'date')!;
  const gradeId = await saveGrade(c.env.DB, need(b.grade, 'grade', 120));
  const qty = num(b.qty, 'qty', { min: 0.001 })!;
  const supplierId = b.supplier ? await refId(c.env.DB, 'suppliers', b.supplier) : null;
  const objectId = b.object_id ? num(b.object_id, 'object', { min: 1 }) : null;
  const res = await run(
    c.env.DB,
    'INSERT INTO concrete_deliveries (date, grade_id, qty, supplier_id, object_id, created_by) VALUES (?, ?, ?, ?, ?, ?)',
    day, gradeId, qty, supplierId, objectId, c.get('user').id,
  );
  return c.json({ id: res.meta.last_row_id });
});

app.delete('/:id', writers, async (c) => {
  const id = num(c.req.param('id'), 'id', { min: 1 })!;
  await run(c.env.DB, 'DELETE FROM concrete_deliveries WHERE id = ?', id);
  return c.json({ ok: true });
});

/** A list read from an Excel file: rows with date, grade, m³, supplier and object (by name). Duplicates are skipped. */
app.post('/bulk', writers, async (c) => {
  const b = await c.req.json();
  const rows = Array.isArray(b.rows) ? b.rows.slice(0, 2000) : [];
  if (rows.length === 0) bad('empty:rows');
  const clean = rows.flatMap((r: any) => {
    const day = typeof r?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : null;
    const grade = text(r?.grade, 120);
    const qty = Number(r?.qty);
    if (!day || !grade || !Number.isFinite(qty) || qty <= 0) return [];
    return [{ date: day, grade, qty, supplier: text(r?.supplier, 200), object: text(r?.object, 200) }];
  });
  if (clean.length === 0) bad('empty:rows');
  const objects = await all<{ id: number; name: string }>(c.env.DB, 'SELECT id, name FROM objects');
  const objectId = (name: string) => {
    const want = lc(name);
    if (!want) return null;
    const hit = objects.find((o) => lc(o.name) === want) ?? objects.find((o) => lc(o.name).includes(want) || want.includes(lc(o.name)));
    return hit?.id ?? null;
  };
  const dates = clean.map((r: { date: string }) => r.date).sort();
  // What is already in the journal for these days: the same line is not written twice.
  const existing = await all<{ date: string; grade: string; qty: number; object_id: number | null; supplier_id: number | null }>(
    c.env.DB,
    `SELECT d.date, g.name AS grade, d.qty, d.object_id, d.supplier_id
       FROM concrete_deliveries d JOIN concrete_grades g ON g.id = d.grade_id WHERE d.date BETWEEN ? AND ?`,
    dates[0], dates[dates.length - 1],
  );
  const suppliers = await all<{ id: number; name: string }>(c.env.DB, 'SELECT id, name FROM suppliers');
  const supplierKey = (name: string) => lc(name);
  const seen = new Set(existing.map((e) => [e.date, lc(e.grade), e.qty, e.object_id ?? 0, e.supplier_id ?? 0].join('|')));
  const stmts: D1PreparedStatement[] = [];
  let skipped = 0;
  for (const r of clean) {
    const gradeId = await saveGrade(c.env.DB, r.grade);
    const sup = r.supplier ? suppliers.find((s) => s.name.toLowerCase() === supplierKey(r.supplier)) : undefined;
    const supplierId = r.supplier ? (sup?.id ?? (await refId(c.env.DB, 'suppliers', r.supplier))) : null;
    if (r.supplier && !sup && supplierId) suppliers.push({ id: supplierId, name: r.supplier });
    const oid = objectId(r.object);
    const key = [r.date, lc(r.grade), r.qty, oid ?? 0, supplierId ?? 0].join('|');
    if (seen.has(key)) { skipped++; continue; }
    seen.add(key);
    stmts.push(c.env.DB.prepare(
      'INSERT INTO concrete_deliveries (date, grade_id, qty, supplier_id, object_id, created_by) VALUES (?, ?, ?, ?, ?, ?)',
    ).bind(r.date, gradeId, r.qty, supplierId, oid, c.get('user').id));
  }
  await batch(c.env.DB, stmts);
  return c.json({ saved: stmts.length, skipped });
});

export default app;
