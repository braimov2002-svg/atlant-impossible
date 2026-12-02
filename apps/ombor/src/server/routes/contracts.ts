import { Hono } from 'hono';
import type { Contract, ContractDetail, Receipt } from '../../shared/types';
import { only } from '../auth';
import { all, bad, cached, date, first, lc, need, num, refId, run, text, type Env } from '../db';

const app = new Hono<Env>();
// Supply, the warehouse keeper and the head of the warehouse keep contracts;
// only the head of the warehouse deletes one.
const writers = only('supply', 'warehouse');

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

app.get('/', async (c) => {
  const db = c.env.DB;
  const rows = await all<Contract>(db, `${CONTRACT} ORDER BY c.date DESC, c.id DESC`);
  const got = await arrivals(db);
  return c.json(
    rows.map((r) => ({ ...r, receipts: got[lc(r.number)]?.n ?? 0, received_sum: got[lc(r.number)]?.s ?? 0 })),
  );
});

app.get('/:id', async (c) => {
  const db = c.env.DB;
  const contract = await first<Contract>(db, `${CONTRACT} WHERE c.id = ?`, Number(c.req.param('id')));
  if (!contract) return bad('not_found', 404);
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
  return c.json(out);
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
  return c.json({ id: res.meta.last_row_id });
});

app.put('/:id', writers, async (c) => {
  const db = c.env.DB;
  const id = Number(c.req.param('id'));
  const v = await parse(db, await c.req.json());
  if (await first(db, 'SELECT 1 FROM contracts WHERE number_lc = ? AND id != ?', v.numberLc, id)) bad('number_taken', 409);
  const res = await run(
    db,
    `UPDATE contracts SET number = ?, number_lc = ?, date = ?, supplier_id = ?, object_id = ?, amount = ?, note = ?
      WHERE id = ?`,
    v.number, v.numberLc, v.day, v.supplier, v.object, v.amount, v.note, id,
  );
  if (!res.meta.changes) bad('not_found', 404);
  return c.json({ ok: true });
});

app.delete('/:id', only(), async (c) => {
  const res = await run(c.env.DB, 'DELETE FROM contracts WHERE id = ?', Number(c.req.param('id')));
  if (!res.meta.changes) bad('not_found', 404);
  return c.json({ ok: true });
});

export default app;
