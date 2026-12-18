import { Hono } from 'hono';
import type { ProductKind, Receipt } from '../../shared/types';
import { can } from '../auth';
import { all, bad, date, first, id, lc, num, run, setting, text, type Env } from '../db';
import { correctable } from './corrections';
import { addProduct } from './refs';

const app = new Hono<Env>();

const RECEIPT_SQL = `
  SELECT r.id, r.product_id, p.name AS product, p.name_ru AS product_ru, p.unit, r.date, r.qty, r.supplier, r.price, r.invoice, r.note,
         u.name AS created_by_name, r.created_at,
         (SELECT count(*) FROM photos ph WHERE ph.target = 'receipt' AND ph.target_id = r.id) AS photos
    FROM receipts r JOIN products p ON p.id = r.product_id LEFT JOIN users u ON u.id = r.created_by`;

/** A new product's kind, guessed from its name. */
export const guessKind = (name: string): ProductKind =>
  /дизел|дизель|солярк|diesel|dizel/i.test(name) ? 'fuel' : /мой|масл|oil|moy/i.test(name) ? 'oil' : 'part';

/** Finds a product by id or name, creating it from the name when it is new. */
async function productFor(db: D1Database, line: any): Promise<number> {
  const pid = id(line.product_id, 'product_id', true);
  if (pid) {
    if (!(await first(db, 'SELECT 1 FROM products WHERE id = ?', pid))) bad('invalid:product_id');
    return pid;
  }
  const name = text(line.name, 160);
  if (!name) bad('required:name');
  const hit = await first<{ id: number }>(db, 'SELECT id FROM products WHERE name_lc = ?', lc(name));
  if (hit) return hit.id;
  const kind = ['fuel', 'oil', 'part'].includes(line.kind) ? line.kind : guessKind(name);
  return addProduct(db, { name, kind, unit: line.unit });
}

app.get('/', can('receipts'), async (c) => {
  const q = (k: string) => c.req.query(k);
  const where: string[] = [];
  const p: (string | number)[] = [];
  if (q('from')) where.push('r.date >= ?') && p.push(date(q('from'), 'from')!);
  if (q('to')) where.push('r.date <= ?') && p.push(date(q('to'), 'to')!);
  if (q('product_id')) where.push('r.product_id = ?') && p.push(Number(q('product_id')));
  const limit = Math.min(5000, Number(q('limit')) || 300);
  return c.json(await all<Receipt>(c.env.DB, `${RECEIPT_SQL} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY r.date DESC, r.id DESC LIMIT ${limit}`, ...p));
});

async function insert(db: D1Database, userId: number, head: any, line: any) {
  const pid = await productFor(db, line);
  const r = await run(
    db,
    'INSERT INTO receipts (product_id, date, qty, supplier, price, invoice, note, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    pid, date(head.date, 'date')!, num(line.qty, 'qty', { min: 0.000001 })!, text(head.supplier, 160),
    num(line.price, 'price', { optional: true }), text(head.invoice, 60), text(line.note ?? head.note, 500), userId,
  );
  return r.meta.last_row_id;
}

app.post('/', can('receipts'), async (c) => {
  const b = await c.req.json();
  return c.json({ id: await insert(c.env.DB, c.get('user').id, b, b) });
});

// One invoice: several lines sharing the date, supplier and invoice number.
app.post('/batch', can('receipts'), async (c) => {
  const b = await c.req.json();
  const lines = Array.isArray(b.lines) ? b.lines.slice(0, 200) : [];
  if (!lines.length) bad('required:lines');
  date(b.date, 'date');
  const ids: number[] = [];
  for (const l of lines) ids.push(await insert(c.env.DB, c.get('user').id, b, l));
  return c.json({ ids });
});

// --- reading an invoice photo with Gemini -------------------------------------------

const PROMPT = `This is a photo of a delivery note or invoice for fuel, oils or vehicle spare parts (Uzbek or Russian).
Return JSON only: {"date":"YYYY-MM-DD or empty","supplier":"","invoice":"document number","lines":[{"name":"","qty":0,"unit":"л or дона or as written","price":0}]}.
Use the item names exactly as written. price is per unit, 0 if not shown. Do not invent lines.`;

const MAX_SCAN = 8 * 1024 * 1024;

function b64(bytes: Uint8Array) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

app.post('/scan', can('receipts'), async (c) => {
  const key = await setting(c.env.DB, 'gemini_key');
  if (!key) bad('no_ai_key', 409);
  const file = (await c.req.parseBody())['file'];
  if (!(file instanceof File)) return bad('required:file');
  if (file.size === 0 || file.size > MAX_SCAN) bad('file_size');
  const mime = /^image\/(jpeg|png|webp|heic|heif)$/.test(file.type) ? file.type : 'image/jpeg';
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key)}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: PROMPT }, { inline_data: { mime_type: mime, data: b64(new Uint8Array(await file.arrayBuffer())) } }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0 },
      }),
    },
  ).catch(() => null);
  if (!res || !res.ok) bad(res?.status === 400 || res?.status === 403 ? 'ai_key_bad' : 'ai_failed', 409);
  let raw: any;
  try {
    const data = (await res!.json()) as any;
    raw = JSON.parse(data.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}');
  } catch {
    bad('ai_failed', 409);
  }
  const products = await all<{ id: number; name_lc: string }>(c.env.DB, 'SELECT id, name_lc FROM products');
  const n = (v: unknown) => {
    const x = Number(String(v ?? '').replace(/\s/g, '').replace(',', '.'));
    return Number.isFinite(x) && x >= 0 ? x : 0;
  };
  const lines = (Array.isArray(raw?.lines) ? raw.lines : [])
    .map((l: any) => {
      const name = text(l?.name, 160);
      const hit = products.find((p) => p.name_lc === lc(name));
      return { name, qty: n(l?.qty), unit: text(l?.unit, 20), price: n(l?.price) || null, product_id: hit?.id ?? null };
    })
    .filter((l: any) => l.name && l.qty > 0);
  const d = text(raw?.date, 10);
  return c.json({
    date: /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '',
    supplier: text(raw?.supplier, 160),
    invoice: text(raw?.invoice, 60),
    lines,
  });
});

correctable(app, 'receipt');
export default app;
