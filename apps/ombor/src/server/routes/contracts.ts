import { Hono } from 'hono';
import type { Contract, ContractDetail, Receipt } from '../../shared/types';
import { only } from '../auth';
import { all, bad, cached, date, first, lc, need, num, refId, run, text, type Env } from '../db';

const app = new Hono<Env>();
// The head of the warehouse, the director, supply and the warehouse keeper
// keep contracts; the director and supply may also delete one. Every change
// is written to the log that the head of the warehouse reads.
const writers = only('boss', 'supply', 'warehouse');
const deleters = only('boss', 'supply');

const CONTRACT = `SELECT c.id, c.number, c.date, c.supplier_id, s.name AS supplier, c.object_id, o.name AS object,
                         c.amount, c.note
                    FROM contracts c
                    LEFT JOIN suppliers s ON s.id = c.supplier_id
                    LEFT JOIN objects o ON o.id = c.object_id`;

/** What has arrived per contract number: one walk over the journal, cached until it changes. */
const arrivals = (db: D1Database) =>
  cached(db, 'contract_totals', async () => {
    const rows = await all<{ k: string; n: number; s: number }>(
      db,
      `SELECT contract_no AS k, count(*) AS n, coalesce(sum(qty * price), 0) AS s
         FROM receipts WHERE contract_no != '' GROUP BY contract_no`,
    );
    // Letter case is folded here, not in SQL: SQLite folds only Latin letters.
    const out: Record<string, { n: number; s: number }> = {};
    for (const r of rows) {
      const key = lc(r.k);
      out[key] = { n: (out[key]?.n ?? 0) + r.n, s: (out[key]?.s ?? 0) + r.s };
    }
    return out;
  });

type Snap = { number: string; date: string; supplier: string | null; object: string | null; amount: number | null; note: string };

async function snapshot(db: D1Database, id: number): Promise<Snap | null> {
  const c = await first<Contract>(db, `${CONTRACT} WHERE c.id = ?`, id);
  return c ? { number: c.number, date: c.date, supplier: c.supplier, object: c.object, amount: c.amount, note: c.note } : null;
}

/** Writes one line to the change log: field → [before, after] for what really changed. */
async function record(db: D1Database, id: number, action: 'create' | 'edit' | 'delete', before: Snap | null, after: Snap | null, userId: number) {
  const changes: Record<string, [unknown, unknown]> = {};
  for (const f of Object.keys(after ?? before ?? {}) as (keyof Snap)[]) {
    const a = before?.[f] ?? null;
    const b = after?.[f] ?? null;
    if (a !== b) changes[f] = [a, b];
  }
  if (action === 'edit' && Object.keys(changes).length === 0) return; // saved without a change
  await run(
    db,
    'INSERT INTO contract_log (contract_id, number, action, changes, user_id) VALUES (?, ?, ?, ?, ?)',
    id, (after ?? before)!.number, action, JSON.stringify(changes), userId,
  );
}

app.get('/', async (c) => {
  const db = c.env.DB;
  const rows = await all<Contract>(db, `${CONTRACT} ORDER BY c.date DESC, c.id DESC`);
  const got = await arrivals(db);
  const out = rows.map((r) => ({ ...r, receipts: got[lc(r.number)]?.n ?? 0, received_sum: got[lc(r.number)]?.s ?? 0, from_receipts: false }));
  // Contract numbers that came in with receipts but were never entered by hand are listed too.
  const known = new Set(rows.map((r) => lc(r.number)));
  const loose = await all<{ number: string; date: string; object_id: number | null; object: string | null; supplier: string | null }>(
    db,
    `SELECT x.contract_no AS number, min(x.date) AS date, max(x.object_id) AS object_id, max(o.name) AS object, max(s.name) AS supplier
       FROM receipts x
       LEFT JOIN objects o ON o.id = x.object_id
       LEFT JOIN suppliers s ON s.id = x.supplier_id
      WHERE x.contract_no != ''
      GROUP BY x.contract_no`,
  );
  const seen = new Set<string>();
  for (const l of loose) {
    const key = lc(l.number);
    if (known.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: 0, number: l.number, date: l.date, supplier_id: null, supplier: l.supplier, object_id: l.object_id, object: l.object,
      amount: null, note: '', receipts: got[key]?.n ?? 0, received_sum: got[key]?.s ?? 0, from_receipts: true,
    });
  }
  return c.json(out);
});

// Who changed what: for the head of the warehouse only. Registered before /:id.
app.get('/log', only(), async (c) =>
  c.json(
    await all(
      c.env.DB,
      `SELECT k.id, k.contract_id, k.number, k.action, k.changes, k.created_at, u.name AS user
         FROM contract_log k LEFT JOIN users u ON u.id = k.user_id ORDER BY k.id DESC LIMIT 300`,
    ),
  ),
);

/** A contract with the receipts that carry its number, in any letter case: its positions and totals. */
async function detailOf(db: D1Database, contract: Contract): Promise<ContractDetail> {
  // The receipts whose number is this one in any letter case.
  const seen = await all<{ contract_no: string }>(db, `SELECT DISTINCT contract_no FROM receipts WHERE contract_no != ''`);
  const same = seen.map((r) => r.contract_no).filter((v) => lc(v) === lc(contract.number));
  const lines = same.length === 0 ? [] : await all<Receipt>(
    db,
    `SELECT x.id, x.date, x.code, x.object_id, o.name AS object, x.request_item_id, x.name, x.unit, x.qty, x.price,
            s.name AS supplier, x.buyer, x.contract_no, x.invoice_no, x.vehicle, x.vehicle_date, x.currency, x.note
       FROM receipts x
       LEFT JOIN objects o ON o.id = x.object_id
       LEFT JOIN suppliers s ON s.id = x.supplier_id
      WHERE x.contract_no IN (${same.map(() => '?').join(',')})
      ORDER BY x.date, x.id LIMIT 500`,
    ...same,
  );
  const out: ContractDetail = {
    ...contract,
    receipts: lines.length,
    received_sum: lines.reduce((a, x) => a + x.qty * (x.price ?? 0), 0),
    lines,
  };
  return {
    ...contract,
    receipts: lines.length,
    received_sum: lines.reduce((a, x) => a + x.qty * (x.price ?? 0), 0),
    lines,
  };
}

// A number that exists only on receipts (no contract entered by hand): its positions, by number.
app.get('/by-number', async (c) => {
  const db = c.env.DB;
  const number = need(c.req.query('number'), 'number', 100);
  const exact = await first<Contract>(db, `${CONTRACT} WHERE c.number_lc = ?`, lc(number));
  if (exact) return c.json(await detailOf(db, exact));
  const loose = await all<{ number: string; date: string; object_id: number | null; object: string | null; supplier: string | null }>(
    db,
    `SELECT x.contract_no AS number, min(x.date) AS date, max(x.object_id) AS object_id, max(o.name) AS object, max(s.name) AS supplier
       FROM receipts x
       LEFT JOIN objects o ON o.id = x.object_id
       LEFT JOIN suppliers s ON s.id = x.supplier_id
      WHERE x.contract_no != ''
      GROUP BY x.contract_no`,
  );
  const hit = loose.find((l) => lc(l.number) === lc(number));
  if (!hit) return bad('not_found', 404);
  const contract: Contract = {
    id: 0, number: hit.number, date: hit.date, supplier_id: null, supplier: hit.supplier, object_id: hit.object_id, object: hit.object,
    amount: null, note: '', receipts: 0, received_sum: 0,
  };
  return c.json(await detailOf(db, contract));
});



app.get('/:id', async (c) => {
  const contract = await first<Contract>(c.env.DB, `${CONTRACT} WHERE c.id = ?`, Number(c.req.param('id')));
  if (!contract) return bad('not_found', 404);
  return c.json(await detailOf(c.env.DB, contract));
});

async function parse(db: D1Database, b: any) {
  const number = need(b.number, 'number', 100);
  return {
    number,
    numberLc: lc(number),
    day: date(b.date, 'date')!,
    supplier: await refId(db, 'suppliers', b.supplier),
    object: b.object_id ? Number(b.object_id) : null,
    amount: num(b.amount, 'amount', { optional: true, min: 0 }),
    note: text(b.note, 300),
  };
}

app.post('/', writers, async (c) => {
  const db = c.env.DB;
  const v = await parse(db, await c.req.json());
  if (await first(db, 'SELECT 1 FROM contracts WHERE number_lc = ?', v.numberLc)) bad('number_taken', 409);
  const res = await run(
    db,
    `INSERT INTO contracts (number, number_lc, date, supplier_id, object_id, amount, note, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    v.number, v.numberLc, v.day, v.supplier, v.object, v.amount, v.note, c.get('user').id,
  );
  const id = res.meta.last_row_id;
  await record(db, id, 'create', null, await snapshot(db, id), c.get('user').id);
  return c.json({ id });
});

app.put('/:id', writers, async (c) => {
  const db = c.env.DB;
  const id = Number(c.req.param('id'));
  const before = await snapshot(db, id);
  if (!before) return bad('not_found', 404);
  const v = await parse(db, await c.req.json());
  if (await first(db, 'SELECT 1 FROM contracts WHERE number_lc = ? AND id != ?', v.numberLc, id)) bad('number_taken', 409);
  await run(
    db,
    `UPDATE contracts SET number = ?, number_lc = ?, date = ?, supplier_id = ?, object_id = ?, amount = ?, note = ?
      WHERE id = ?`,
    v.number, v.numberLc, v.day, v.supplier, v.object, v.amount, v.note, id,
  );
  await record(db, id, 'edit', before, await snapshot(db, id), c.get('user').id);
  return c.json({ ok: true });
});

app.delete('/:id', deleters, async (c) => {
  const db = c.env.DB;
  const id = Number(c.req.param('id'));
  const before = await snapshot(db, id);
  if (!before) return bad('not_found', 404);
  await run(db, 'DELETE FROM contracts WHERE id = ?', id);
  await record(db, id, 'delete', before, null, c.get('user').id);
  return c.json({ ok: true });
});

export default app;
