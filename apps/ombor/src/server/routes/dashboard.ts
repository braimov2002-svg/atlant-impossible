import { Hono } from 'hono';
import { REFRESH_CHOICES, type Dashboard, type PaymentStatus } from '../../shared/types';
import { only } from '../auth';
import { all, bad, cached, date, first, rev, run, type Env } from '../db';

const app = new Hono<Env>();

// Timestamps are stored in UTC; the company works on Tashkent time (UTC+5).
const LOCAL = `'+5 hours'`;

/** Counters for the menu: cheap enough to ask for on every refresh. */
async function counters(db: D1Database) {
  const pay = await all<{ status: PaymentStatus; sum: number; count: number }>(
    db, `SELECT status, coalesce(sum(amount), 0) AS sum, count(*) AS count FROM payments
          WHERE status IN ('pending','approved') GROUP BY status`,
  );
  const open = await first<{ n: number }>(db, `SELECT count(*) n FROM requests WHERE status IN ('open','approved')`);
  const every = await first<{ value: string }>(db, `SELECT value FROM settings WHERE key = 'refresh_minutes'`);
  const of = (s: PaymentStatus) => pay.find((p) => p.status === s) ?? { sum: 0, count: 0 };
  return {
    pending: { sum: of('pending').sum, count: of('pending').count },
    approved: { sum: of('approved').sum, count: of('approved').count },
    badges: { pending: of('pending').count, to_pay: of('approved').count, open_requests: open!.n },
    refresh_minutes: Number(every?.value) || 3,
  };
}

// What the apps ask on their refresh timer: the counters and the change
// counter. A list is reloaded only when the change counter has moved.
app.get('/badges', async (c) => {
  const k = await counters(c.env.DB);
  return c.json({ badges: k.badges, refresh_minutes: k.refresh_minutes, rev: await rev(c.env.DB) });
});

app.get('/', async (c) => {
  const from = date(c.req.query('from'), 'from', true) ?? '0000-01-01';
  const to = date(c.req.query('to'), 'to', true) ?? '9999-12-31';
  const db = c.env.DB;
  // The period's totals walk the journal: cached until the data changes.
  const period = await cached(db, `dash:${from}:${to}`, async () => {
    const receipts = await first<Dashboard['receipts']>(
      db,
      `SELECT coalesce(sum(qty * price), 0) AS sum, count(*) AS count,
              coalesce(sum(price IS NULL OR price = 0), 0) AS unpriced
         FROM receipts WHERE date BETWEEN ? AND ?`,
      from, to,
    );
    const done = await all<{ status: PaymentStatus; sum: number; count: number }>(
      db,
      `SELECT status, coalesce(sum(amount), 0) AS sum, count(*) AS count FROM payments
        WHERE (status = 'paid' AND date(paid_at, ${LOCAL}) BETWEEN ?1 AND ?2)
           OR (status = 'rejected' AND date(decided_at, ${LOCAL}) BETWEEN ?1 AND ?2)
        GROUP BY status`,
      from, to,
    );
    const objects = await all<Dashboard['objects'][number]>(
      db,
      `SELECT o.id, o.name, coalesce(sum(x.qty * x.price), 0) AS sum, count(*) AS count
         FROM receipts x LEFT JOIN objects o ON o.id = x.object_id
        WHERE x.date BETWEEN ? AND ? GROUP BY o.id ORDER BY sum DESC`,
      from, to,
    );
    return { receipts: receipts!, done, objects };
  }, { on: 'rev' });
  // Waiting and approved payments are what is outstanding now, whatever the
  // period; paid and rejected ones are counted inside the period.
  const k = await counters(db);
  const payments = { pending: k.pending, approved: k.approved, rejected: z(), paid: z() };
  for (const r of period.done) payments[r.status] = { sum: r.sum, count: r.count };
  const out: Dashboard = {
    receipts: period.receipts,
    payments,
    objects: period.objects,
    badges: k.badges,
    refresh_minutes: k.refresh_minutes,
  };
  return c.json(out);
});

// The head of the warehouse decides how often everyone's screens refresh.
app.put('/refresh', only(), async (c) => {
  const minutes = Number((await c.req.json()).minutes);
  if (!REFRESH_CHOICES.includes(minutes)) bad('invalid:minutes');
  await run(
    c.env.DB,
    `INSERT INTO settings (key, value) VALUES ('refresh_minutes', ?1) ON CONFLICT (key) DO UPDATE SET value = ?1`,
    String(minutes),
  );
  return c.json({ ok: true });
});

const z = () => ({ sum: 0, count: 0 });

export default app;
