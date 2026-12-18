import { Hono } from 'hono';
import type { Machine, Obj, Product, ProductKind } from '../../shared/types';
import { can } from '../auth';
import { all, bad, batch, first, lc, need, num, run, text, type Env } from '../db';

const app = new Hono<Env>();

const KINDS: ProductKind[] = ['fuel', 'oil', 'part'];
const flag = (v: unknown, cur: number) => (v === undefined ? cur : v === false || v === 0 ? 0 : 1);

/** Inserts or renames a row with a case-insensitively unique name; 409 when the name is taken. */
async function unique(db: D1Database, table: string, name: string, id?: number) {
  const hit = await first<{ id: number }>(db, `SELECT id FROM ${table} WHERE name_lc = ?`, lc(name));
  if (hit && hit.id !== id) bad('duplicate', 409);
}

// --- objects -----------------------------------------------------------------

app.get('/objects', async (c) => c.json(await all<Obj>(c.env.DB, 'SELECT id, name, active FROM objects ORDER BY active DESC, name')));

app.post('/objects', can('machines'), async (c) => {
  const name = need((await c.req.json()).name, 'name', 120);
  await unique(c.env.DB, 'objects', name);
  const r = await run(c.env.DB, 'INSERT INTO objects (name, name_lc) VALUES (?, ?)', name, lc(name));
  return c.json({ id: r.meta.last_row_id });
});

app.patch('/objects/:id', can('machines'), async (c) => {
  const oid = Number(c.req.param('id'));
  const b = await c.req.json();
  const cur = await first<Obj>(c.env.DB, 'SELECT id, name, active FROM objects WHERE id = ?', oid);
  if (!cur) bad('not_found', 404);
  const name = b.name === undefined ? cur!.name : need(b.name, 'name', 120);
  await unique(c.env.DB, 'objects', name, oid);
  await run(c.env.DB, 'UPDATE objects SET name = ?, name_lc = ?, active = ? WHERE id = ?', name, lc(name), flag(b.active, cur!.active), oid);
  return c.json({ ok: true });
});

// --- products (fuel, oils, spare parts) -----------------------------------------

app.get('/products', async (c) =>
  c.json(await all<Product>(
    c.env.DB,
    `SELECT id, name, name_ru, kind, unit, active FROM products
      ORDER BY active DESC, CASE kind WHEN 'fuel' THEN 0 WHEN 'oil' THEN 1 ELSE 2 END, id`,
  )),
);

export async function addProduct(db: D1Database, b: { name: unknown; name_ru?: unknown; kind?: unknown; unit?: unknown }) {
  const name = need(b.name, 'name', 160);
  const kind = (KINDS.includes(b.kind as ProductKind) ? b.kind : 'part') as ProductKind;
  await unique(db, 'products', name);
  const unit = text(b.unit, 20) || (kind === 'part' ? 'дона' : 'л');
  const r = await run(
    db, 'INSERT INTO products (name, name_ru, name_lc, kind, unit) VALUES (?, ?, ?, ?, ?)',
    name, text(b.name_ru, 160), lc(name), kind, unit,
  );
  return r.meta.last_row_id;
}

app.post('/products', can('products'), async (c) => c.json({ id: await addProduct(c.env.DB, await c.req.json()) }));

app.patch('/products/:id', can('products'), async (c) => {
  const pid = Number(c.req.param('id'));
  const b = await c.req.json();
  const cur = await first<Product>(c.env.DB, 'SELECT * FROM products WHERE id = ?', pid);
  if (!cur) bad('not_found', 404);
  const name = b.name === undefined ? cur!.name : need(b.name, 'name', 160);
  await unique(c.env.DB, 'products', name, pid);
  const kind = b.kind === undefined ? cur!.kind : KINDS.includes(b.kind) ? b.kind : bad('invalid:kind');
  await run(
    c.env.DB, 'UPDATE products SET name = ?, name_lc = ?, name_ru = ?, kind = ?, unit = ?, active = ? WHERE id = ?',
    name, lc(name), b.name_ru === undefined ? cur!.name_ru : text(b.name_ru, 160), kind,
    b.unit === undefined ? cur!.unit : need(b.unit, 'unit', 20), flag(b.active, cur!.active), pid,
  );
  return c.json({ ok: true });
});

// --- machines -------------------------------------------------------------------

export async function machinesList(db: D1Database, onlyDriver?: number) {
  const rows = await all<Omit<Machine, 'drivers'>>(
    db,
    `SELECT id, name, plate, meter, norm, start_meter, active FROM machines
      ${onlyDriver ? 'WHERE active = 1 AND id IN (SELECT machine_id FROM machine_drivers WHERE user_id = ?)' : ''}
      ORDER BY active DESC, name`,
    ...(onlyDriver ? [onlyDriver] : []),
  );
  const links = await all<{ machine_id: number; id: number; name: string }>(
    db, 'SELECT md.machine_id, u.id, u.name FROM machine_drivers md JOIN users u ON u.id = md.user_id ORDER BY u.name',
  );
  return rows.map((m): Machine => ({
    ...m, drivers: links.filter((l) => l.machine_id === m.id).map(({ id, name }) => ({ id, name })),
  }));
}

// Drivers to choose from when the warehouse writes who took fuel: everyone but drivers may see them.
app.get('/drivers', async (c) => {
  if (c.get('user').role === 'driver') bad('forbidden', 403);
  const db = c.env.DB;
  const people = await all<{ id: number; name: string; position: string }>(
    db, `SELECT id, name, position FROM users WHERE role = 'driver' AND active = 1 ORDER BY name`,
  );
  const links = await all<{ user_id: number; id: number; name: string; meter: 'hours' | 'km' }>(
    db, `SELECT md.user_id, m.id, m.name, m.meter FROM machine_drivers md JOIN machines m ON m.id = md.machine_id WHERE m.active = 1 ORDER BY m.name`,
  );
  return c.json(people.map((p) => ({ ...p, machines: links.filter((l) => l.user_id === p.id).map(({ id, name, meter }) => ({ id, name, meter })) })));
});

app.get('/machines', async (c) => {
  const u = c.get('user');
  return c.json(await machinesList(c.env.DB, u.role === 'driver' ? u.id : undefined));
});

async function setDrivers(db: D1Database, mid: number, ids: unknown) {
  if (!Array.isArray(ids)) return;
  const list = [...new Set(ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  await batch(db, [
    db.prepare('DELETE FROM machine_drivers WHERE machine_id = ?').bind(mid),
    ...list.map((u) => db.prepare(
      `INSERT OR IGNORE INTO machine_drivers (machine_id, user_id) SELECT ?, id FROM users WHERE id = ? AND role = 'driver'`,
    ).bind(mid, u)),
  ]);
}

const meterOf = (v: unknown, cur: 'hours' | 'km' = 'hours') =>
  v === undefined ? cur : v === 'hours' || v === 'km' ? v : bad('invalid:meter');

app.post('/machines', can('machines'), async (c) => {
  const b = await c.req.json();
  const name = need(b.name, 'name', 120);
  await unique(c.env.DB, 'machines', name);
  const r = await run(
    c.env.DB, 'INSERT INTO machines (name, name_lc, plate, meter, norm, start_meter) VALUES (?, ?, ?, ?, ?, ?)',
    name, lc(name), text(b.plate, 30), meterOf(b.meter), num(b.norm, 'norm', { optional: true }),
    num(b.start_meter, 'start_meter', { optional: true }),
  );
  await setDrivers(c.env.DB, r.meta.last_row_id, b.driver_ids);
  return c.json({ id: r.meta.last_row_id });
});

app.patch('/machines/:id', can('machines'), async (c) => {
  const mid = Number(c.req.param('id'));
  const b = await c.req.json();
  const cur = await first<Omit<Machine, 'drivers'>>(c.env.DB, 'SELECT * FROM machines WHERE id = ?', mid);
  if (!cur) bad('not_found', 404);
  const name = b.name === undefined ? cur!.name : need(b.name, 'name', 120);
  await unique(c.env.DB, 'machines', name, mid);
  await run(
    c.env.DB,
    'UPDATE machines SET name = ?, name_lc = ?, plate = ?, meter = ?, norm = ?, start_meter = ?, active = ? WHERE id = ?',
    name, lc(name), b.plate === undefined ? cur!.plate : text(b.plate, 30), meterOf(b.meter, cur!.meter),
    b.norm === undefined ? cur!.norm : num(b.norm, 'norm', { optional: true }),
    b.start_meter === undefined ? cur!.start_meter : num(b.start_meter, 'start_meter', { optional: true }),
    flag(b.active, cur!.active), mid,
  );
  await setDrivers(c.env.DB, mid, b.driver_ids);
  return c.json({ ok: true });
});

export default app;
