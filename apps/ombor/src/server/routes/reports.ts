import { Hono, type MiddlewareHandler } from 'hono';
import { all, bad, date, first, num, type Env } from '../db';
import { concreteRows } from './concrete';

// Reports on the subcontractor and contractor stocks: incoming, outgoing and balance per object and material.
const app = new Hono<Env>();

const SECTIONS = {
  subcontractor: { mv: 'subcontractor_movements', obj: 'subcontractor_objects', firm: 'subcontractors', firmCol: 'subcontractor_id' },
  contractor: { mv: 'contractor_movements', obj: 'contractor_objects', firm: 'contractors', firmCol: 'contractor_id' },
} as const;

const viewer: MiddlewareHandler<Env> = async (c, next) => {
  const u = c.get('user');
  const ok = ['admin', 'warehouse', 'foreman', 'master', 'supply', 'pto'].includes(u.role) || (u.role === 'boss' && !!u.director);
  if (!ok) bad('forbidden', 403);
  await next();
};

app.use('*', viewer);

// Incoming goods of one object for a period: the contract, supplier, buyer and the request behind each line.
app.get('/object', async (c) => {
  const to = date(c.req.query('to') || new Date().toISOString().slice(0, 10), 'to')!;
  const from = date(c.req.query('from') || `${to.slice(0, 8)}01`, 'from')!;
  if (from > to) bad('invalid:period');
  const objectId = num(c.req.query('object_id') || 0, 'object', { min: 1 })!;
  const obj = await first<{ name: string }>(c.env.DB, 'SELECT name FROM objects WHERE id = ?', objectId);
  if (!obj) return bad('not_found', 404);
  const rows = await all(
    c.env.DB,
    `SELECT x.date, x.name, x.unit, x.qty, x.price, x.qty * COALESCE(x.price, 0) AS sum,
            x.contract_no, s.name AS supplier, x.buyer, w.name AS received_by, i.ordered_by,
            r.number AS request_number, r.date AS request_date, r.created_at AS request_created_at, u.name AS requested_by
       FROM receipts x
       LEFT JOIN users w ON w.id = x.created_by
       LEFT JOIN suppliers s ON s.id = x.supplier_id
       LEFT JOIN request_items i ON i.id = x.request_item_id
       LEFT JOIN requests r ON r.id = i.request_id
       LEFT JOIN users u ON u.id = r.created_by
      WHERE x.object_id = ? AND x.date BETWEEN ? AND ?
      ORDER BY x.date, x.id`,
    objectId, from, to,
  );
  const people = await first<{ warehouse: string | null; manager: string | null }>(
    c.env.DB,
    `SELECT (SELECT name FROM users WHERE role = 'admin' AND active = 1 ORDER BY id LIMIT 1) AS warehouse,
            (SELECT name FROM users WHERE role = 'boss' AND active = 1 ORDER BY id LIMIT 1) AS manager`,
  );
  const concrete = await concreteRows(c.env.DB, from, to, objectId, null);
  return c.json({ object: obj.name, from, to, head_warehouse: people?.warehouse ?? '', manager: people?.manager ?? '', rows, concrete });
});

app.get('/:section', async (c) => {
  const cfg = SECTIONS[c.req.param('section') as keyof typeof SECTIONS];
  if (!cfg) bad('not_found', 404);
  const today = new Date().toISOString().slice(0, 10);
  const to = date(c.req.query('to') || today, 'to')!;
  const from = date(c.req.query('from') || `${to.slice(0, 8)}01`, 'from')!;
  if (from > to) bad('invalid:period');
  const objectId = num(c.req.query('object_id') || 0, 'object', { min: 0, optional: true }) ?? 0;
  const rows = await all(
    c.env.DB,
    `SELECT m.object_id, o.name AS object, f.name AS firm, m.name, m.unit,
            SUM(CASE WHEN m.kind = 'in' AND m.date BETWEEN ? AND ? THEN m.qty ELSE 0 END) AS incoming,
            SUM(CASE WHEN m.kind = 'out' AND m.date BETWEEN ? AND ? THEN m.qty ELSE 0 END) AS outgoing,
            SUM(CASE WHEN m.kind = 'in' THEN m.qty ELSE -m.qty END) AS balance,
            SUM(CASE WHEN m.kind = 'in' AND m.date BETWEEN ? AND ? THEN m.qty * m.price ELSE 0 END) AS sum_in
       FROM ${cfg.mv} m
       JOIN ${cfg.obj} o ON o.id = m.object_id
       JOIN ${cfg.firm} f ON f.id = o.${cfg.firmCol}
      WHERE m.date <= ? AND (? = 0 OR m.object_id = ?)
      GROUP BY m.object_id, m.name_lc, m.unit
     HAVING incoming != 0 OR outgoing != 0 OR balance != 0
      ORDER BY o.name, m.name`,
    from, to, from, to, from, to, to, objectId, objectId,
  );
  // Concrete given to this section's firms shows as material rows in m³, priced by the grade's price (with VAT).
  const kind = c.req.param('section') === 'contractor' ? 'contractor' : 'subcontractor';
  const conc = await concreteRows(c.env.DB, from, to, objectId, kind);
  const grouped = new Map<string, { object_id: number; object: string; firm: string; name: string; unit: string; incoming: number; outgoing: number; balance: number; sum_in: number }>();
  for (const x of conc) {
    const key = [x.object_id, x.firm, x.grade].join('|');
    const g = grouped.get(key) ?? { object_id: x.object_id ?? 0, object: x.object ?? '', firm: x.firm ?? '', name: x.grade, unit: 'м³', incoming: 0, outgoing: 0, balance: 0, sum_in: 0 };
    g.incoming += x.qty;
    g.balance += x.qty;
    g.sum_in += x.qty * x.price;
    grouped.set(key, g);
  }
  return c.json({ from, to, rows: [...rows, ...grouped.values()] });
});

export default app;
