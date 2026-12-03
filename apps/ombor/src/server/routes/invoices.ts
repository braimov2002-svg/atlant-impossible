import { Hono } from 'hono';
import type { Invoice, Receipt } from '../../shared/types';
import { all, cached, lc, text, type Env } from '../db';

const app = new Hono<Env>();

// An invoice (счёт-фактура) is the invoice number written on the receipts
// (приход) that came under it: no separate table, so nothing to keep in step.
// The list is one walk over the journal, cached until the journal changes.
app.get('/', async (c) => {
  const list = await cached(c.env.DB, 'invoice_totals', async () => {
    const rows = await all<{ no: string; supplier: string | null; first: string; last: string; lines: number; sum: number; objects: number }>(
      c.env.DB,
      `SELECT x.invoice_no AS no, MAX(s.name) AS supplier, MIN(x.date) AS first, MAX(x.date) AS last,
              count(*) AS lines, coalesce(sum(x.qty * x.price), 0) AS sum, count(DISTINCT x.object_id) AS objects
         FROM receipts x LEFT JOIN suppliers s ON s.id = x.supplier_id
        WHERE x.invoice_no != ''
        GROUP BY x.invoice_no`,
    );
    // Letter case is folded here, not in SQL: SQLite folds only Latin letters.
    const out = new Map<string, Invoice>();
    for (const r of rows) {
      const key = lc(r.no);
      const cur = out.get(key);
      if (!cur) {
        out.set(key, { no: r.no, supplier: r.supplier, first: r.first, last: r.last, lines: r.lines, sum: r.sum, objects: r.objects });
      } else {
        cur.lines += r.lines;
        cur.sum += r.sum;
        cur.first = r.first < cur.first ? r.first : cur.first;
        cur.last = r.last > cur.last ? r.last : cur.last;
        cur.supplier ??= r.supplier;
      }
    }
    return [...out.values()].sort((a, b) => (b.last > a.last ? 1 : b.last < a.last ? -1 : 0));
  }, { on: 'rev_data' });
  return c.json(list);
});

// The receipts under one invoice number, as the list above shows it.
app.get('/lines', async (c) => {
  const no = text(c.req.query('no'), 100);
  if (!no) return c.json([] as Receipt[]);
  const rows = await all<Receipt>(
    c.env.DB,
    `SELECT x.id, x.date, x.code, x.object_id, o.name AS object, x.request_item_id, x.name, x.unit, x.qty, x.price,
            s.name AS supplier, x.buyer, x.contract_no, x.invoice_no, x.vehicle, x.vehicle_date, x.currency, x.note
       FROM receipts x LEFT JOIN objects o ON o.id = x.object_id LEFT JOIN suppliers s ON s.id = x.supplier_id
      WHERE x.invoice_no = ? ORDER BY x.date DESC, x.id DESC LIMIT 500`,
    no,
  );
  return c.json(rows);
});

export default app;
