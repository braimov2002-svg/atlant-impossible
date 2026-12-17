import { Hono } from 'hono';
import { only } from '../auth';
import { notify, objectName } from '../telegram';
import { all, bad, date, first, lc, need, num, refId, run, text, type Env } from '../db';
import { suggestLine, type MatchCandidate } from '../../shared/invoiceMatch';
import { concreteLines, saveGrade, syncIncoming } from './concrete';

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

/** A receipt that can still take a счёт-фактура number: not tied to another one. */
interface OpenReceipt extends MatchCandidate {
  price: number | null;
  supplier: string | null;
  contract_no: string;
  invoice_no: string;
}

/**
 * Receipts of a contract and supplier that are free or already carry this invoice number. The contract number is
 * compared in JavaScript (it has Cyrillic letters, which SQLite's lower() does not fold); the supplier by its stored key.
 */
async function openReceipts(db: D1Database, contract: string, supplier: string, number: string): Promise<OpenReceipt[]> {
  const where = ["(x.invoice_no = '' OR x.invoice_no = ?)"];
  const params: (string | number)[] = [number];
  const cn = contract.trim();
  if (cn) {
    const known = await all<{ contract_no: string }>(db, "SELECT DISTINCT contract_no FROM receipts WHERE contract_no != ''");
    const same = known.map((r) => r.contract_no).filter((n) => lc(n) === lc(cn));
    if (same.length === 0) return [];
    where.push(`x.contract_no IN (${same.map(() => '?').join(', ')})`);
    params.push(...same);
  }
  const sname = lc(supplier.trim());
  if (sname) {
    where.push('s.name_lc = ?');
    params.push(sname);
  }
  return all<OpenReceipt>(
    db,
    `SELECT x.id, x.date, x.name, x.qty, x.price, x.spec_no, x.contract_no, x.invoice_no, s.name AS supplier
       FROM receipts x LEFT JOIN suppliers s ON s.id = x.supplier_id
      WHERE ${where.join(' AND ')} ORDER BY x.date, x.id LIMIT 3000`,
    ...params,
  );
}

/** One object that received goods under a contract number. */
interface ContractObject {
  object_id: number | null;
  object: string | null;
  receipts: number;
  first_date: string;
  last_date: string;
  sum: number;
}

/**
 * Where a contract's goods went: the contract's own object (if it is in the contracts list) and every object
 * that received goods under its number, with the first and last arrival and the sum. Read from the receipts.
 */
async function analyzeContract(db: D1Database, contractNo: string) {
  const key = lc(contractNo.trim());
  if (!key) return { contract: null, objects: [] as ContractObject[] };
  const contract = await first<{ number: string; date: string; supplier: string | null; object: string | null; object_id: number | null }>(
    db,
    `SELECT c.number, c.date, s.name AS supplier, c.object_id, o.name AS object
       FROM contracts c
       LEFT JOIN suppliers s ON s.id = c.supplier_id
       LEFT JOIN objects o ON o.id = c.object_id
      WHERE lower(c.number) = ?`,
    key,
  );
  const rows = await all<{ object_id: number | null; object: string | null; date: string; qty: number; price: number | null }>(
    db,
    `SELECT x.object_id, o.name AS object, x.date, x.qty, x.price
       FROM receipts x LEFT JOIN objects o ON o.id = x.object_id
      WHERE lower(x.contract_no) = ? ORDER BY x.date, x.id`,
    key,
  );
  const by = new Map<string, ContractObject>();
  for (const r of rows) {
    const k = r.object_id === null ? 'none' : String(r.object_id);
    const g = by.get(k) ?? { object_id: r.object_id, object: r.object, receipts: 0, first_date: r.date, last_date: r.date, sum: 0 };
    g.receipts += 1;
    g.last_date = r.date;
    g.sum += r.qty * (r.price ?? 0);
    by.set(k, g);
  }
  return {
    contract: contract
      ? { number: contract.number, date: contract.date, supplier: contract.supplier, object_id: contract.object_id, object: contract.object }
      : null,
    objects: [...by.values()].sort((a, b) => a.first_date.localeCompare(b.first_date)),
  };
}

/** Reads the supplier and the contract of a счёт-фактура photo and analyses where the contract's goods went; nothing is saved until the head confirms it. */
app.post('/parse', admins, async (c) => {
  const b = await c.req.json();
  const image = typeof b.image === 'string' ? b.image : '';
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image)) bad('invalid:image');
  if (image.length > 8_000_000) bad('too_large:image');
  const ai: any = await c.env.AI.run(PHOTO_MODEL as any, {
    messages: [{ role: 'user', content: [{ type: 'text', text: INVOICE_PROMPT }, { type: 'image_url', image_url: { url: image } }] }],
    max_tokens: 1000,
  } as any);
  const parsed = parseInvoice(String(ai?.response ?? ai?.result?.response ?? ''));
  if (!parsed) return c.json({ invoice: null, analysis: null });
  return c.json({ invoice: parsed, analysis: await analyzeContract(c.env.DB, parsed.contract_no) });
});

/** Suggests the receipts for each goods line of a счёт-фактура, by supplier, contract, name, quantity and specification. */
app.post('/match', admins, async (c) => {
  const b = await c.req.json();
  const contract = text(b.contract_no, 60);
  const supplier = text(b.supplier, 200);
  const spec = text(b.spec_no, 60);
  const lines = (Array.isArray(b.items) ? b.items : []).slice(0, 300).flatMap((i: any): { name: string; qty: number }[] => {
    const name = text(i?.name, 300);
    const qty = Number(i?.qty);
    return name && Number.isFinite(qty) && qty > 0 ? [{ name, qty }] : [];
  });
  if (!contract && !supplier) return c.json({ lines: [] });
  const open = await openReceipts(c.env.DB, contract, supplier, '');
  const cands: MatchCandidate[] = open.map(({ id, date, name, qty, spec_no }) => ({ id, date, name, qty, spec_no }));
  return c.json({
    lines: lines.map((l: { name: string; qty: number }) => {
      const s = suggestLine(l, cands, spec);
      return { ...l, ids: s.ids, covered: s.covered, candidates: open.filter((o) => s.pool.some((p) => p.id === o.id)).slice(0, 30) };
    }),
  });
});

/** Every open receipt of a contract and supplier, for choosing by hand. */
app.get('/candidates', admins, async (c) => {
  const rows = await openReceipts(c.env.DB, text(c.req.query('contract'), 60), text(c.req.query('supplier'), 200), text(c.req.query('number'), 60));
  return c.json(rows.slice(0, 300));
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
  const spec = text(b.spec_no, 60);
  const res = await run(
    c.env.DB,
    `INSERT INTO invoices (number, number_lc, date, supplier, contract_no, spec_no, object_id, amount, note, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    number, lc(number), day, text(b.supplier, 200), text(b.contract_no, 60), spec, objectId, amount, text(b.note, 500), c.get('user').id,
  );
  const id = res.meta.last_row_id;
  // The receipts the head chose are tied to this invoice (and its specification); a receipt tied to another one is left alone.
  const receiptIds = Array.isArray(b.receipt_ids)
    ? [...new Set((b.receipt_ids as unknown[]).map(Number).filter((n) => Number.isInteger(n) && n > 0))]
    : [];
  for (const rid of receiptIds) {
    const before = await first<{ id: number; name: string; invoice_no: string; spec_no: string }>(
      c.env.DB, 'SELECT id, name, invoice_no, spec_no FROM receipts WHERE id = ? AND (invoice_no = ? OR invoice_no = ?)', rid, '', number,
    );
    if (!before) continue;
    await run(
      c.env.DB,
      `UPDATE receipts SET invoice_no = ?, spec_no = CASE WHEN spec_no = '' THEN ? ELSE spec_no END WHERE id = ?`,
      number, spec, rid,
    );
    const changes: Record<string, [unknown, unknown]> = { invoice_no: [before.invoice_no, number] };
    if (spec && before.spec_no !== spec) changes.spec_no = [before.spec_no, spec];
    await run(
      c.env.DB,
      'INSERT INTO corrections (receipt_id, action, name, changes, reason, user_id) VALUES (?, ?, ?, ?, ?, ?)',
      rid, 'edit', before.name, JSON.stringify(changes), `Счёт-фактура ${number}`, c.get('user').id,
    );
  }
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
  await syncIncoming(c.env.DB);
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
