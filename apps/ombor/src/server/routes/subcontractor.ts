import { Hono, type MiddlewareHandler } from 'hono';
import type { User } from '../../shared/types';
import { all, bad, batch, date, first, lc, need, num, run, text, type Env } from '../db';

// Субподряд: алоҳида склад. Фақат субподряд ҳисобидан олинган материаллар.
const app = new Hono<Env>();
const isDirector = (u: User) => u.role === 'boss' && !!u.director;

/** Who sees the section: head of warehouse, warehouse, foreman, site chief, supply and the director. */
const viewer: MiddlewareHandler<Env> = async (c, next) => {
  const u = c.get('user');
  const ok = ['admin', 'warehouse', 'foreman', 'master', 'supply', 'pto'].includes(u.role) || isDirector(u);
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
      `SELECT object_id, name, unit, SUM(CASE WHEN kind = 'in' THEN qty ELSE -qty END) AS qty,
              SUM(CASE WHEN kind = 'in' THEN qty * price ELSE 0 END) AS sum_in
         FROM subcontractor_movements GROUP BY object_id, name_lc, unit
        HAVING qty != 0 ORDER BY object_id, name`,
    ),
  ),
);

app.get('/movements', async (c) => {
  const objectId = Number(c.req.query('object_id') ?? 0) || 0;
  const rows = await all(
    c.env.DB,
    `SELECT m.id, m.kind, m.date, m.object_id, o.name AS object, m.name, m.unit, m.qty, m.price, m.qty * m.price AS sum, m.note, u.name AS author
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

// Акт приёма-передачи: list, one act with its lines, and create/delete.
app.get('/acts', async (c) =>
  c.json(
    await all(
      c.env.DB,
      `SELECT a.id, a.number, a.date, a.object_id, o.name AS object, k.name AS subcontractor,
              (SELECT COUNT(*) FROM subcontractor_movements m WHERE m.act_id = a.id) AS lines
         FROM subcontractor_acts a
         JOIN subcontractor_objects o ON o.id = a.object_id
         JOIN subcontractors k ON k.id = o.subcontractor_id
        ORDER BY a.id DESC LIMIT 200`,
    ),
  ),
);

app.get('/acts/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const head = await first<{ id: number; number: number; date: string; object: string; subcontractor: string; note: string }>(
    c.env.DB,
    `SELECT a.id, a.number, a.date, o.name AS object, k.name AS subcontractor, a.note
       FROM subcontractor_acts a
       JOIN subcontractor_objects o ON o.id = a.object_id
       JOIN subcontractors k ON k.id = o.subcontractor_id
      WHERE a.id = ?`,
    id,
  );
  if (!head) bad('not_found', 404);
  const lines = await all(
    c.env.DB,
    `SELECT name, unit, qty, price FROM subcontractor_movements WHERE act_id = ? ORDER BY id`,
    id,
  );
  return c.json({ ...head, lines });
});

app.post('/acts', writers, async (c) => {
  const b = await c.req.json();
  const objectId = num(b.object_id, 'object', { min: 1 });
  const day = date(b.date, 'date')!;
  const items = Array.isArray(b.items) ? b.items : [];
  if (items.length === 0) bad('no_items');
  const obj = await first(c.env.DB, 'SELECT 1 FROM subcontractor_objects WHERE id = ?', objectId);
  if (!obj) bad('not_found', 404);
  const clean = items.map((it: Record<string, unknown>) => ({
    name: need(it.name, 'name', 300),
    unit: need(it.unit, 'unit', 30),
    qty: num(it.qty, 'qty', { min: 0.000001 })!,
    price: num(it.price, 'price', { min: 0, optional: true }) ?? 0,
  }));
  const next = await first<{ n: number }>(c.env.DB, 'SELECT COALESCE(MAX(number), 0) + 1 AS n FROM subcontractor_acts');
  const number = Number(next?.n ?? 1);
  const note = text(b.note, 300);
  const userId = c.get('user').id;
  // The act and its lines are written together, so a half-written act never stays.
  const actId = Number(
    (
      await run(
        c.env.DB,
        'INSERT INTO subcontractor_acts (number, date, object_id, note, user_id) VALUES (?, ?, ?, ?, ?)',
        number, day, objectId, note, userId,
      )
    ).meta.last_row_id,
  );
  await batch(
    c.env.DB,
    clean.map((it: { name: string; unit: string; qty: number; price: number }) =>
      c.env.DB.prepare(
        `INSERT INTO subcontractor_movements (object_id, kind, date, name, name_lc, unit, qty, price, note, user_id, act_id)
         VALUES (?, 'in', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(objectId, day, it.name, lc(it.name), it.unit, it.qty, it.price, `Акт №${number}`, userId, actId),
    ),
  );
  return c.json({ id: actId, number });
});

app.delete('/acts/:id', writers, async (c) => {
  const id = Number(c.req.param('id'));
  if (!(await first(c.env.DB, 'SELECT 1 FROM subcontractor_acts WHERE id = ?', id))) bad('not_found', 404);
  await batch(c.env.DB, [
    c.env.DB.prepare('DELETE FROM subcontractor_movements WHERE act_id = ?').bind(id),
    c.env.DB.prepare('DELETE FROM subcontractor_acts WHERE id = ?').bind(id),
  ]);
  return c.json({ ok: true });
});

// Excel loading: many incoming lines of one object at once.
app.post('/bulk', writers, async (c) => {
  const b = await c.req.json();
  const objectId = num(b.object_id, 'object', { min: 1 });
  const day = date(b.date, 'date');
  const items = Array.isArray(b.items) ? b.items : [];
  if (items.length === 0 || items.length > 2000) bad('invalid:items');
  if (!(await first(c.env.DB, 'SELECT 1 FROM subcontractor_objects WHERE id = ?', objectId))) bad('not_found', 404);
  const userId = c.get('user').id;
  const rows = items.map((raw: Record<string, unknown>) => ({
    name: need(raw.name, 'name', 200),
    unit: text(raw.unit, 20) || '-',
    qty: num(raw.qty, 'qty', { min: 0 }) ?? 0,
    price: num(raw.price, 'price', { min: 0, optional: true }) ?? 0,
  }));
  if (rows.some((r: { qty: number }) => r.qty <= 0)) bad('invalid:qty');
  // The load and its lines are written together, so each load can be undone as one.
  const loadId = Number(
    (await run(c.env.DB, 'INSERT INTO subcontractor_loads (object_id, date, lines, user_id) VALUES (?, ?, ?, ?)', objectId, day, rows.length, userId))
      .meta.last_row_id,
  );
  await batch(
    c.env.DB,
    rows.map((r: { name: string; unit: string; qty: number; price: number }) =>
      c.env.DB.prepare(
        "INSERT INTO subcontractor_movements (object_id, kind, date, name, name_lc, unit, qty, price, note, user_id, load_id) VALUES (?, 'in', ?, ?, ?, ?, ?, ?, 'Excel', ?, ?)",
      ).bind(objectId, day, r.name, lc(r.name), r.unit, r.qty, r.price, userId, loadId),
    ),
  );
  return c.json({ id: loadId, count: rows.length });
});

// The Excel loads, newest first, so a wrong one can be taken back.
app.get('/loads', async (c) =>
  c.json(
    await all(
      c.env.DB,
      `SELECT l.id, l.object_id, o.name AS object, k.name AS subcontractor, l.date, l.lines, l.created_at, u.name AS author,
              (SELECT COALESCE(SUM(m.qty * m.price), 0) FROM subcontractor_movements m WHERE m.load_id = l.id) AS total
         FROM subcontractor_loads l
         JOIN subcontractor_objects o ON o.id = l.object_id
         JOIN subcontractors k ON k.id = o.subcontractor_id
         LEFT JOIN users u ON u.id = l.user_id
        ORDER BY l.id DESC LIMIT 100`,
    ),
  ),
);

// Takes one Excel load back. Refused when the stock it brought has already been spent.
app.delete('/loads/:id', writers, async (c) => {
  const id = Number(c.req.param('id'));
  if (!(await first(c.env.DB, 'SELECT 1 FROM subcontractor_loads WHERE id = ?', id))) bad('not_found', 404);
  const lines = await all<{ object_id: number; name_lc: string; unit: string; qty: number }>(
    c.env.DB,
    `SELECT object_id, name_lc, unit, SUM(qty) AS qty FROM subcontractor_movements WHERE load_id = ? GROUP BY object_id, name_lc, unit`,
    id,
  );
  for (const l of lines) {
    const s = await first<{ qty: number }>(
      c.env.DB,
      `SELECT COALESCE(SUM(CASE WHEN kind = 'in' THEN qty ELSE -qty END), 0) AS qty
         FROM subcontractor_movements WHERE object_id = ? AND name_lc = ? AND unit = ?`,
      l.object_id, l.name_lc, l.unit,
    );
    if ((s?.qty ?? 0) - Number(l.qty) < -1e-9) bad('not_enough', 409);
  }
  await batch(c.env.DB, [
    c.env.DB.prepare('DELETE FROM subcontractor_movements WHERE load_id = ?').bind(id),
    c.env.DB.prepare('DELETE FROM subcontractor_loads WHERE id = ?').bind(id),
  ]);
  return c.json({ ok: true });
});

// Takes one incoming line back (e.g. an old Excel line made before loads were recorded). Refused if the stock is already spent.
app.delete('/movements/:id', writers, async (c) => {
  const id = Number(c.req.param('id'));
  const row = await first<{ object_id: number; name_lc: string; unit: string; qty: number; kind: string }>(
    c.env.DB, 'SELECT object_id, name_lc, unit, qty, kind FROM subcontractor_movements WHERE id = ?', id,
  );
  if (!row) return bad('not_found', 404);
  if (row.kind !== 'in') return bad('invalid:kind');
  const s = await first<{ qty: number }>(
    c.env.DB,
    `SELECT COALESCE(SUM(CASE WHEN kind = 'in' THEN qty ELSE -qty END), 0) AS qty
       FROM subcontractor_movements WHERE object_id = ? AND name_lc = ? AND unit = ?`,
    row.object_id, row.name_lc, row.unit,
  );
  if ((s?.qty ?? 0) - Number(row.qty) < -1e-9) return bad('not_enough', 409);
  await run(c.env.DB, 'DELETE FROM subcontractor_movements WHERE id = ?', id);
  return c.json({ ok: true });
});

// Takes back every Excel incoming line of one object, and its loads, in one go. Refused if the stock is already spent.
app.delete('/excel', writers, async (c) => {
  const objectId = num(c.req.query('object_id'), 'object', { min: 1 });
  if (!(await first(c.env.DB, 'SELECT 1 FROM subcontractor_objects WHERE id = ?', objectId))) return bad('not_found', 404);
  const lines = await all<{ name_lc: string; unit: string; qty: number }>(
    c.env.DB,
    `SELECT name_lc, unit, SUM(qty) AS qty FROM subcontractor_movements
      WHERE object_id = ? AND kind = 'in' AND note = 'Excel' GROUP BY name_lc, unit`,
    objectId,
  );
  for (const l of lines) {
    const s = await first<{ qty: number }>(
      c.env.DB,
      `SELECT COALESCE(SUM(CASE WHEN kind = 'in' THEN qty ELSE -qty END), 0) AS qty
         FROM subcontractor_movements WHERE object_id = ? AND name_lc = ? AND unit = ?`,
      objectId, l.name_lc, l.unit,
    );
    if ((s?.qty ?? 0) - Number(l.qty) < -1e-9) return bad('not_enough', 409);
  }
  await batch(c.env.DB, [
    c.env.DB.prepare("DELETE FROM subcontractor_movements WHERE object_id = ? AND kind = 'in' AND note = 'Excel'").bind(objectId),
    c.env.DB.prepare('DELETE FROM subcontractor_loads WHERE object_id = ?').bind(objectId),
  ]);
  return c.json({ removed: lines.length });
});

export default app;
