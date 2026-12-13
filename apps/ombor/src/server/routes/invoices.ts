import { Hono } from 'hono';
import { only } from '../auth';
import { notify, objectName } from '../telegram';
import { all, bad, date, first, lc, need, num, refId, run, text, type Env } from '../db';
import { concreteLines, saveGrade } from './concrete';

// The photo is stored in the row: keep it well under D1's row size limit.
const MAX_PHOTO = 1_900_000;
import { PHOTO_MODEL } from '../photo';
import { INVOICE_MODEL, INVOICE_PROMPT, parseInvoice } from '../invoice';

const app = new Hono<Env>();
// Счёт-фактуры belong to the head of the warehouse only.
const admins = only('admin');

/** Receipts whose invoice number is this one (any letter case): what came, where and under which contract. */
async function matchReceipts(db: D1Database, number: string) {
  const rows = await all<{ id: number; date: string; name: string; qty: number; price: number | null; contract_no: string; object: string | null; object_id: number | null }>(
    db,
    `SELECT x.id, x.date, x.name, x.qty, x.price, x.contract_no, x.object_id, o.name AS object
       FROM receipts x LEFT JOIN objects o ON o.id = x.object_id
      WHERE lower(x.invoice_no) = ? ORDER BY x.date, x.id`,
    lc(number.trim()),
  );
  const total = rows.reduce((a, r) => a + r.qty * (r.price ?? 0), 0);
  const objects = [...new Set(rows.map((r) => r.object).filter((o): o is string => !!o))];
  const contracts = [...new Set(rows.map((r) => r.contract_no).filter(Boolean))];
  const objectIds = [...new Set(rows.map((r) => r.object_id).filter((o): o is number => o !== null))];
  return {
    count: rows.length,
    total,
    objects,
    objectIds,
    contracts,
    first_date: rows[0]?.date ?? null,
    last_date: rows[rows.length - 1]?.date ?? null,
    rows,
  };
}

/** Reads a счёт-фактура photo and matches it with the receipts; nothing is saved until the head confirms it. */
app.post('/parse', admins, async (c) => {
  const b = await c.req.json();
  const image = typeof b.image === 'string' ? b.image : '';
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image)) bad('invalid:image');
  if (image.length > 8_000_000) bad('too_large:image');
  const ai: any = await c.env.AI.run(PHOTO_MODEL as any, {
    messages: [{ role: 'user', content: [{ type: 'text', text: INVOICE_PROMPT }, { type: 'image_url', image_url: { url: image } }] }],
    max_tokens: 4000,
  } as any);
  const parsed = parseInvoice(String(ai?.response ?? ai?.result?.response ?? ''));
  if (!parsed) return c.json({ invoice: null, match: null });
  const exists = await first<{ id: number }>(c.env.DB, 'SELECT id FROM invoices WHERE number_lc = ?', lc(parsed.number));
  const match = await matchReceipts(c.env.DB, parsed.number);
  // The object named on the photo, when it is one of ours (by name, any letter case).
  const objs = await all<{ id: number; name: string }>(c.env.DB, 'SELECT id, name FROM objects WHERE active = 1');
  const want = lc(parsed.object || '');
  const named = want ? objs.find((o) => lc(o.name) === want || lc(o.name).includes(want) || want.includes(lc(o.name))) : undefined;
  return c.json({
    invoice: parsed,
    match: { ...match, rows: undefined },
    already_saved: exists?.id ?? null,
    object_named: named ? { id: named.id, name: named.name } : null,
    concrete: concreteLines(parsed.items),
  });
});

app.get('/', admins, async (c) => {
  const db = c.env.DB;
  const rows = await all<Record<string, unknown> & { id: number }>(
    db,
    `SELECT i.id, i.number, i.date, i.supplier, i.contract_no, i.amount, i.object_id, o.name AS object, i.created_at,
            EXISTS (SELECT 1 FROM invoice_photos p WHERE p.invoice_id = i.id) AS has_photo
       FROM invoices i LEFT JOIN objects o ON o.id = i.object_id ORDER BY i.created_at DESC, i.id DESC LIMIT 200`,
  );
  // Every object each invoice covers, in one query.
  const links = await all<{ invoice_id: number; object_id: number; name: string }>(
    db,
    `SELECT io.invoice_id, io.object_id, o.name FROM invoice_objects io JOIN objects o ON o.id = io.object_id ORDER BY o.name`,
  );
  const by = new Map<number, { ids: number[]; names: string[] }>();
  for (const l of links) {
    const g = by.get(l.invoice_id) ?? { ids: [], names: [] };
    g.ids.push(l.object_id);
    g.names.push(l.name);
    by.set(l.invoice_id, g);
  }
  return c.json(rows.map((r) => ({ ...r, object_ids: by.get(r.id)?.ids ?? [], objects: by.get(r.id)?.names ?? [] })));
});

app.get('/:id', admins, async (c) => {
  const id = Number(c.req.param('id'));
  const inv = await first<any>(
    c.env.DB,
    `SELECT i.*, o.name AS object FROM invoices i LEFT JOIN objects o ON o.id = i.object_id WHERE i.id = ?`,
    id,
  );
  if (!inv) return bad('not_found', 404);
  const match = await matchReceipts(c.env.DB, inv.number);
  const photo = await first(c.env.DB, 'SELECT 1 AS x FROM invoice_photos WHERE invoice_id = ?', id);
  return c.json({ ...inv, match: { ...match, rows: undefined }, lines: match.rows, has_photo: !!photo });
});

/** Confirms a счёт-фактура the head checked: it is kept in its own list. */
app.post('/', admins, async (c) => {
  const b = await c.req.json();
  const number = need(b.number, 'number', 60);
  const day = b.date ? date(b.date, 'date', true) : null;
  // Every object the invoice covers; the first one is also kept on the invoice itself.
  const objectIds: number[] = Array.isArray(b.object_ids)
    ? [...new Set((b.object_ids as unknown[]).map(Number).filter((n) => Number.isInteger(n) && n > 0))]
    : b.object_id ? [Number(b.object_id)] : [];
  const objectId = objectIds[0] ?? null;
  if (await first(c.env.DB, 'SELECT 1 FROM invoices WHERE number_lc = ?', lc(number))) bad('already_saved', 409);
  const amount = b.amount === null || b.amount === undefined || b.amount === '' ? null : num(b.amount, 'amount', { min: 0 });
  const res = await run(
    c.env.DB,
    `INSERT INTO invoices (number, number_lc, date, supplier, contract_no, object_id, amount, note, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    number, lc(number), day, text(b.supplier, 200), text(b.contract_no, 60), objectId, amount, text(b.note, 500), c.get('user').id,
  );
  const id = res.meta.last_row_id;
  for (const oid of objectIds) {
    await run(c.env.DB, 'INSERT INTO invoice_objects (invoice_id, object_id) VALUES (?, ?)', id, oid);
  }
  // The photo, when it fits, is kept with the invoice (the list shows it).
  const m = typeof b.photo === 'string' ? /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(b.photo) : null;
  if (m && b.photo.length <= MAX_PHOTO) {
    const bin = Uint8Array.from(atob(m[1]), (ch) => ch.charCodeAt(0));
    await c.env.DB.prepare('INSERT INTO invoice_photos (invoice_id, mime, data) VALUES (?, ?, ?)').bind(id, 'image/jpeg', bin).run();
  }
  // Concrete lines of the invoice go into the concrete journal, on the invoice date.
  const supplierId = b.supplier ? await refId(c.env.DB, 'suppliers', b.supplier) : null;
  for (const line of concreteLines(b.items)) {
    const gradeId = await saveGrade(c.env.DB, line.grade);
    await run(
      c.env.DB,
      'INSERT INTO concrete_deliveries (date, grade_id, qty, supplier_id, object_id, invoice_id, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
      day ?? new Date().toISOString().slice(0, 10), gradeId, line.qty, supplierId, objectId, id, c.get('user').id,
    );
  }
  const obj = objectIds.length ? (await Promise.all(objectIds.map((oid) => objectName(c.env.DB, oid)))).join(', ') : '—';
  notify(c, `Янги счёт-фактура ${b.number}\nОбъект: ${obj}\nКим: ${c.get('user').name}`);
  return c.json({ id, has_photo: !!m && b.photo.length <= MAX_PHOTO });
});

/** The photo of a confirmed счёт-фактура, shown in the list. */
app.get('/:id/photo', admins, async (c) => {
  const row = await first<{ mime: string; data: ArrayBuffer }>(
    c.env.DB, 'SELECT mime, data FROM invoice_photos WHERE invoice_id = ?', Number(c.req.param('id')),
  );
  if (!row) return bad('not_found', 404);
  return c.body(new Uint8Array(row.data), 200, { 'Content-Type': row.mime, 'Cache-Control': 'private, max-age=300' });
});

app.delete('/:id', admins, async (c) => {
  const id = Number(c.req.param('id'));
  await run(c.env.DB, 'DELETE FROM invoice_objects WHERE invoice_id = ?', id);
  await run(c.env.DB, 'DELETE FROM invoices WHERE id = ?', id);
  return c.json({ ok: true });
});

export default app;
