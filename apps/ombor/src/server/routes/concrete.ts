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

const FIRM = `CASE d.firm_kind WHEN 'subcontractor' THEN (SELECT name FROM subcontractors WHERE id = d.firm_id)
                 WHEN 'contractor' THEN (SELECT name FROM contractors WHERE id = d.firm_id) END`;

/** Concrete in a period, optionally for one object and one kind of firm: used by the reports. */
export async function concreteRows(db: D1Database, from: string, to: string, objectId: number, firmKind: string | null) {
  return all<{ date: string; grade: string; qty: number; price: number; supplier: string | null; object: string | null; firm: string | null; firm_kind: string | null; firm_id: number | null; object_id: number | null }>(
    db,
    `SELECT d.date, g.name AS grade, d.qty, g.price, s.name AS supplier, o.name AS object, d.object_id, d.firm_kind, d.firm_id, ${FIRM} AS firm
       FROM concrete_deliveries d
       JOIN concrete_grades g ON g.id = d.grade_id
       LEFT JOIN suppliers s ON s.id = d.supplier_id
       LEFT JOIN objects o ON o.id = d.object_id
      WHERE d.date BETWEEN ? AND ? AND (? = 0 OR d.object_id = ?) AND (? IS NULL OR d.firm_kind = ?)
      ORDER BY d.date, g.name, d.id`,
    from, to, objectId, objectId, firmKind, firmKind,
  );
}

/**
 * Every concrete delivery is also a row of its object's incoming control journal (Журнал входного контроля):
 * the grade, the invoice, the supplier and its STIR, m³ received and accepted, and the defect field
 * ("нет дефекта"). Each row keeps the delivery id in its data, so a delivery is written once. The journal of
 * the object is created when it is missing. Runs after every write, so earlier deliveries are filled in too.
 */
export async function syncIncoming(db: D1Database) {
  await run(
    db,
    `INSERT INTO journals (kind, number, object, created_by)
     SELECT 'incoming_control', '1', COALESCE(NULLIF(o.journal_name, ''), o.name), NULL FROM objects o
      WHERE (o.id IN (SELECT object_id FROM concrete_deliveries WHERE object_id IS NOT NULL)
             OR (o.journal_name <> '' AND o.id IN (SELECT object_id FROM receipts WHERE request_item_id IS NOT NULL AND date >= '${REQUEST_JOURNAL_FROM}')))
        AND NOT EXISTS (SELECT 1 FROM journals j WHERE j.kind = 'incoming_control' AND j.object = COALESCE(NULLIF(o.journal_name, ''), o.name))`,
  );
  await run(
    db,
    `INSERT INTO journal_entries (journal_id, page, date, data, created_by)
     SELECT j.id, NULL, d.date,
            json_object('material', g.name, 'invoice', coalesce(i.number, ''), 'passport', NULL,
                        'supplier', coalesce(s.name, ''), 'supplier_stir', coalesce(s.stir, ''),
                        'unit', 'м3', 'qty', d.qty, 'defect', 'нет дефекта', 'accepted_qty', d.qty,
                        'storage_qty', NULL, 'signer', 'Каримов Х', 'note', NULL, 'concrete_id', d.id),
            d.created_by
       FROM concrete_deliveries d
       JOIN concrete_grades g ON g.id = d.grade_id
       JOIN objects o ON o.id = d.object_id
       JOIN journals j ON j.kind = 'incoming_control' AND j.object = COALESCE(NULLIF(o.journal_name, ''), o.name)
       LEFT JOIN suppliers s ON s.id = d.supplier_id
       LEFT JOIN invoices i ON i.id = d.invoice_id
      WHERE NOT EXISTS (SELECT 1 FROM journal_entries e WHERE json_extract(e.data, '$.concrete_id') = d.id)`,
  );
  // Goods that came in on a request (заявка): main materials of the objects that keep a journal.
  // Consumable PPR/PVC fittings (ASIYA PLAST) stay out: they are written off, not journaled.
  await run(
    db,
    `INSERT INTO journal_entries (journal_id, page, date, data, created_by)
     SELECT j.id, NULL, x.date,
            json_object('material', x.name, 'invoice', coalesce(x.invoice_no, ''), 'passport', NULL,
                        'supplier', coalesce(s.name, ''), 'supplier_stir', coalesce(s.stir, ''),
                        'unit', x.unit, 'qty', x.qty, 'defect', 'нет дефекта', 'accepted_qty', x.qty,
                        'storage_qty', NULL, 'signer', 'Каримов Х', 'note', NULL, 'receipt_id', x.id),
            x.created_by
       FROM receipts x
       JOIN objects o ON o.id = x.object_id
       JOIN journals j ON j.kind = 'incoming_control' AND j.object = COALESCE(NULLIF(o.journal_name, ''), o.name)
       LEFT JOIN suppliers s ON s.id = x.supplier_id
      WHERE x.request_item_id IS NOT NULL AND x.date >= '${REQUEST_JOURNAL_FROM}' AND o.journal_name <> ''
        AND (s.name IS NULL OR s.name NOT LIKE 'ASIYA%')
        AND NOT EXISTS (SELECT 1 FROM journal_entries e WHERE json_extract(e.data, '$.receipt_id') = x.id)`,
  );
}

/** Request receipts are journaled from this day on. */
export const REQUEST_JOURNAL_FROM = '2026-12-17';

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
  c.json(await all(c.env.DB, 'SELECT id, name, price FROM concrete_grades ORDER BY name')),
);

/** The price of 1 m³ of a grade, with VAT: every delivery's amount is qty × this price. */
app.put('/grades/:id', writers, async (c) => {
  const id = num(c.req.param('id'), 'id', { min: 1 })!;
  const b = await c.req.json();
  const price = num(b.price ?? 0, 'price', { min: 0 })!;
  await run(c.env.DB, 'UPDATE concrete_grades SET price = ? WHERE id = ?', price, id);
  return c.json({ ok: true });
});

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
    `SELECT d.id, d.date, g.name AS grade, d.qty, g.price, d.qty * g.price AS amount, s.name AS supplier, o.name AS object, d.invoice_id,
            i.number AS invoice_number, ${FIRM} AS firm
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
    `SELECT g.name AS grade, SUM(d.qty) AS qty, SUM(d.qty * g.price) AS amount FROM concrete_deliveries d JOIN concrete_grades g ON g.id = d.grade_id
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
  const kind = b.firm_kind === 'subcontractor' || b.firm_kind === 'contractor' ? b.firm_kind : null;
  const firmId = kind ? num(b.firm_id, 'firm', { min: 1 }) : null;
  const res = await run(
    c.env.DB,
    'INSERT INTO concrete_deliveries (date, grade_id, qty, supplier_id, object_id, created_by, firm_kind, firm_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    day, gradeId, qty, supplierId, objectId, c.get('user').id, kind, firmId,
  );
  await syncIncoming(c.env.DB);
  return c.json({ id: res.meta.last_row_id });
});

app.delete('/:id', writers, async (c) => {
  const id = num(c.req.param('id'), 'id', { min: 1 })!;
  // The journal row made from this delivery goes with it.
  await run(c.env.DB, "DELETE FROM journal_entries WHERE json_extract(data, '$.concrete_id') = ?", id);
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
    return [{ date: day, grade, qty, supplier: text(r?.supplier, 200), firm: text(r?.firm, 200), object: text(r?.object, 200) }];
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
  const existing = await all<{ date: string; grade: string; qty: number; object_id: number | null; firm_kind: string | null; firm_id: number | null }>(
    c.env.DB,
    `SELECT d.date, g.name AS grade, d.qty, d.object_id, d.firm_kind, d.firm_id
       FROM concrete_deliveries d JOIN concrete_grades g ON g.id = d.grade_id WHERE d.date BETWEEN ? AND ?`,
    dates[0], dates[dates.length - 1],
  );
  const subs = await all<{ id: number; name: string }>(c.env.DB, 'SELECT id, name FROM subcontractors');
  const ctrs = await all<{ id: number; name: string }>(c.env.DB, 'SELECT id, name FROM contractors');
  // The firm written in the file: a subcontractor or a contractor by name.
  const firmOf = (name: string): { kind: string; id: number } | null => {
    const want = lc(name);
    if (!want) return null;
    const sub = subs.find((x) => lc(x.name) === want);
    if (sub) return { kind: 'subcontractor', id: sub.id };
    const ctr = ctrs.find((x) => lc(x.name) === want);
    return ctr ? { kind: 'contractor', id: ctr.id } : null;
  };
  const keyOf = (date: string, grade: string, qty: number, objectId: number | null, kind: string | null, firmId: number | null) =>
    [date, lc(grade), qty, objectId ?? 0, kind ?? '', firmId ?? 0].join('|');
  // Identical rows are separate trips, so count them: a row is skipped only while
  // the database already holds as many rows with the same key as the file has so far.
  const saved = new Map<string, number>();
  for (const e of existing) {
    const k = keyOf(e.date, e.grade, e.qty, e.object_id, e.firm_kind, e.firm_id);
    saved.set(k, (saved.get(k) ?? 0) + 1);
  }
  const stmts: D1PreparedStatement[] = [];
  let skipped = 0;
  for (const r of clean) {
    const gradeId = await saveGrade(c.env.DB, r.grade);
    const firm = firmOf(r.firm);
    const supplierId = r.supplier ? await refId(c.env.DB, 'suppliers', r.supplier) : null;
    const oid = objectId(r.object);
    const key = keyOf(r.date, r.grade, r.qty, oid, firm?.kind ?? null, firm?.id ?? null);
    const left = saved.get(key) ?? 0;
    if (left > 0) { saved.set(key, left - 1); skipped++; continue; }
    stmts.push(c.env.DB.prepare(
      'INSERT INTO concrete_deliveries (date, grade_id, qty, supplier_id, object_id, created_by, firm_kind, firm_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ).bind(r.date, gradeId, r.qty, supplierId, oid, c.get('user').id, firm?.kind ?? null, firm?.id ?? null));
  }
  await batch(c.env.DB, stmts);
  await syncIncoming(c.env.DB);
  return c.json({ saved: stmts.length, skipped });
});

export default app;
