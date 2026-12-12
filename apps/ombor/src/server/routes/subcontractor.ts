import { Hono, type MiddlewareHandler } from 'hono';
import type { User } from '../../shared/types';
import { all, bad, date, first, lc, need, num, run, text, type Env } from '../db';

// Субподряд: алоҳида склад. Фақат субподряд ҳисобидан олинган материаллар.
const app = new Hono<Env>();
const isDirector = (u: User) => u.role === 'boss' && !!u.director;

/** Who sees the section: head of warehouse, warehouse, foreman, site chief, supply and the director. */
const viewer: MiddlewareHandler<Env> = async (c, next) => {
  const u = c.get('user');
  const ok = ['admin', 'warehouse', 'foreman', 'master', 'supply'].includes(u.role) || isDirector(u);
  if (!ok) bad('forbidden', 403);
  await next();
};

/** Who enters materials: head of warehouse, warehouse and the director. */
const writers: MiddlewareHandler<Env> = async (c, next) => {
  const u = c.get('user');
  if (!(u.role === 'admin' || u.role === 'warehouse' || isDirector(u))) bad('forbidden', 403);
  await next();
};

app.use('*', viewer);

app.get('/subcontractors', async (c) => c.json(await all(c.env.DB, 'SELECT id, name FROM subcontractors WHERE active = 1 ORDER BY name')));

app.post('/subcontractors', writers, async (c) => {
  const b = await c.req.json();
  const name = need(b.name, 'name', 200);
  if (await first(c.env.DB, 'SELECT 1 FROM subcontractors WHERE name_lc = ?', lc(name))) bad('name_taken', 409);
  const res = await run(c.env.DB, 'INSERT INTO subcontractors (name, name_lc) VALUES (?, ?)', name, lc(name));
  return c.json({ id: res.meta.last_row_id });
});

app.get('/objects', async (c) =>
  c.json(
    await all(
      c.env.DB,
      `SELECT o.id, o.name, o.subcontractor_id, k.name AS subcontractor
         FROM subcontractor_objects o JOIN subcontractors k ON k.id = o.subcontractor_id
        WHERE o.active = 1 ORDER BY k.name, o.name`,
    ),
  ),
);

app.post('/objects', writers, async (c) => {
  const b = await c.req.json();
  const subcontractorId = num(b.subcontractor_id, 'subcontractor', { min: 1 });
  const name = need(b.name, 'name', 200);
  if (!(await first(c.env.DB, 'SELECT 1 FROM subcontractors WHERE id = ?', subcontractorId))) bad('not_found', 404);
  if (await first(c.env.DB, 'SELECT 1 FROM subcontractor_objects WHERE name_lc = ?', lc(name))) bad('name_taken', 409);
  const res = await run(
    c.env.DB, 'INSERT INTO subcontractor_objects (subcontractor_id, name, name_lc) VALUES (?, ?, ?)', subcontractorId, name, lc(name),
  );
  return c.json({ id: res.meta.last_row_id });
});

// What is left on the subcontractor's own stock, per object, material and unit.
app.get('/stock', async (c) =>
  c.json(
    await all(
      c.env.DB,
      `SELECT object_id, name, unit, SUM(CASE WHEN kind = 'in' THEN qty ELSE -qty END) AS qty
         FROM subcontractor_movements GROUP BY object_id, name_lc, unit
        HAVING qty != 0 ORDER BY object_id, name`,
    ),
  ),
);

app.get('/movements', async (c) => {
  const objectId = Number(c.req.query('object_id') ?? 0) || 0;
  const rows = await all(
    c.env.DB,
    `SELECT m.id, m.kind, m.date, m.object_id, o.name AS object, m.name, m.unit, m.qty, m.price, m.note, u.name AS author
       FROM subcontractor_movements m
       JOIN subcontractor_objects o ON o.id = m.object_id
       JOIN users u ON u.id = m.user_id
      WHERE (? = 0 OR m.object_id = ?)
      ORDER BY m.id DESC LIMIT 200`,
    objectId,
    objectId,
  );
  return c.json(rows);
});

app.post('/movements', writers, async (c) => {
  const b = await c.req.json();
  const objectId = num(b.object_id, 'object', { min: 1 });
  if (b.kind !== 'in' && b.kind !== 'out') bad('invalid:kind');
  const kind = b.kind as 'in' | 'out';
  const day = date(b.date, 'date');
  const name = need(b.name, 'name', 200);
  const unit = need(b.unit, 'unit', 20);
  const qty = num(b.qty, 'qty', { min: 0 }) ?? 0;
  if (qty <= 0) bad('invalid:qty');
  const price = num(b.price, 'price', { min: 0, optional: true }) ?? 0;
  const note = text(b.note, 300);
  if (!(await first(c.env.DB, 'SELECT 1 FROM subcontractor_objects WHERE id = ?', objectId))) bad('not_found', 404);
  if (kind === 'out') {
    // Expense can only take what the subcontractor's own stock holds.
    const s = await first<{ qty: number }>(
      c.env.DB,
      `SELECT COALESCE(SUM(CASE WHEN kind = 'in' THEN qty ELSE -qty END), 0) AS qty
         FROM subcontractor_movements WHERE object_id = ? AND name_lc = ? AND unit = ?`,
      objectId, lc(name), unit,
    );
    if ((s?.qty ?? 0) < qty) bad('not_enough', 409);
  }
  const res = await run(
    c.env.DB,
    'INSERT INTO subcontractor_movements (object_id, kind, date, name, name_lc, unit, qty, price, note, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    objectId, kind, day, name, lc(name), unit, qty, price, note, c.get('user').id,
  );
  return c.json({ id: res.meta.last_row_id });
});

export default app;
