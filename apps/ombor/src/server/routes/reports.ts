import { Hono, type MiddlewareHandler } from 'hono';
import { all, bad, date, num, type Env } from '../db';

// Reports on the subcontractor and contractor stocks: incoming, outgoing and balance per object and material.
const app = new Hono<Env>();

const SECTIONS = {
  subcontractor: { mv: 'subcontractor_movements', obj: 'subcontractor_objects', firm: 'subcontractors', firmCol: 'subcontractor_id' },
  contractor: { mv: 'contractor_movements', obj: 'contractor_objects', firm: 'contractors', firmCol: 'contractor_id' },
} as const;

const viewer: MiddlewareHandler<Env> = async (c, next) => {
  const u = c.get('user');
  const ok = ['admin', 'warehouse', 'foreman', 'master', 'supply'].includes(u.role) || (u.role === 'boss' && !!u.director);
  if (!ok) bad('forbidden', 403);
  await next();
};

app.use('*', viewer);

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
  return c.json({ from, to, rows });
});

export default app;
