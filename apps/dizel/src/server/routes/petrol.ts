import { Hono, type MiddlewareHandler } from 'hono';
import type { Cap } from '../../shared/types';
import { all, bad, date, first, id, lc, need, num, run, text, type Env } from '../db';

/**
 * Petrol for personal cars, bought with fuel cards. Kept apart from the diesel
 * stock: nothing here touches receipts, entries or the tank balance. Every car has
 * a monthly limit in litres (200 unless set otherwise) that starts again each month.
 */
const app = new Hono<Env>();

const any =
  (...caps: Cap[]): MiddlewareHandler<Env> =>
  async (c, next) => {
    if (!caps.some((k) => c.get('user').caps.includes(k))) bad('forbidden', 403);
    await next();
  };
const sees = any('issue', 'approve', 'reports');
const writes = any('issue');
const manages = any('issue', 'machines');

const today = () => new Date().toISOString().slice(0, 10);
const monthOf = (v: unknown) => {
  const s = text(v, 7);
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(s) ? s : today().slice(0, 7);
};
const round2 = (n: number) => Math.round(n * 100) / 100;

export interface CarRow {
  id: number; name: string; plate: string; owner: string; card: string; month_limit: number; active: number;
  used: number; left: number; last_date: string | null; last_qty: number | null;
}

async function cars(db: D1Database, month: string) {
  const rows = await all<CarRow>(
    db,
    `SELECT c.id, c.name, c.plate, c.owner, c.card, c.month_limit, c.active,
            COALESCE((SELECT SUM(qty) FROM petrol p WHERE p.car_id = c.id AND substr(p.date, 1, 7) = ?), 0) AS used,
            (SELECT date FROM petrol p WHERE p.car_id = c.id ORDER BY date DESC, id DESC LIMIT 1) AS last_date,
            (SELECT qty FROM petrol p WHERE p.car_id = c.id ORDER BY date DESC, id DESC LIMIT 1) AS last_qty
       FROM cars c ORDER BY c.active DESC, c.name`,
    month,
  );
  return rows.map((r) => ({ ...r, used: round2(r.used), left: round2(r.month_limit - r.used) }));
}

app.get('/cars', sees, async (c) => c.json(await cars(c.env.DB, monthOf(c.req.query('month')))));

const limitOf = (v: unknown, cur = 200) => (v === undefined || v === null || v === '' ? cur : num(v, 'month_limit')!);

app.post('/cars', manages, async (c) => {
  const b = await c.req.json();
  const name = need(b.name, 'name', 120);
  const plate = text(b.plate, 30);
  if (plate && (await first(c.env.DB, 'SELECT id FROM cars WHERE lower(plate) = ?', lc(plate)))) bad('duplicate', 409);
  const r = await run(
    c.env.DB, 'INSERT INTO cars (name, plate, owner, card, month_limit) VALUES (?, ?, ?, ?, ?)',
    name, plate, text(b.owner, 120), text(b.card, 40), limitOf(b.month_limit),
  );
  return c.json({ id: r.meta.last_row_id });
});

app.patch('/cars/:id', manages, async (c) => {
  const cid = Number(c.req.param('id'));
  const b = await c.req.json();
  const cur = await first<CarRow>(c.env.DB, 'SELECT * FROM cars WHERE id = ?', cid);
  if (!cur) bad('not_found', 404);
  const plate = b.plate === undefined ? cur!.plate : text(b.plate, 30);
  const hit = plate ? await first<{ id: number }>(c.env.DB, 'SELECT id FROM cars WHERE lower(plate) = ?', lc(plate)) : null;
  if (hit && hit.id !== cid) bad('duplicate', 409);
  await run(
    c.env.DB, 'UPDATE cars SET name = ?, plate = ?, owner = ?, card = ?, month_limit = ?, active = ? WHERE id = ?',
    b.name === undefined ? cur!.name : need(b.name, 'name', 120), plate,
    b.owner === undefined ? cur!.owner : text(b.owner, 120),
    b.card === undefined ? cur!.card : text(b.card, 40),
    limitOf(b.month_limit, cur!.month_limit),
    b.active === undefined ? cur!.active : b.active === false || b.active === 0 ? 0 : 1, cid,
  );
  return c.json({ ok: true });
});

app.get('/petrol', sees, async (c) => {
  const month = monthOf(c.req.query('month'));
  const car = c.req.query('car');
  return c.json(await all(
    c.env.DB,
    `SELECT p.id, p.car_id, p.date, p.qty, p.note, c.name AS car, c.plate, c.owner, u.name AS by
       FROM petrol p JOIN cars c ON c.id = p.car_id LEFT JOIN users u ON u.id = p.created_by
      WHERE substr(p.date, 1, 7) = ? AND (? = 0 OR p.car_id = ?)
      ORDER BY p.date DESC, p.id DESC`,
    month, Number(car) || 0, Number(car) || 0,
  ));
});

app.post('/petrol', writes, async (c) => {
  const b = await c.req.json();
  const carId = id(b.car_id, 'car_id')!;
  const d = date(b.date ?? today(), 'date')!;
  const qty = num(b.qty, 'qty')!;
  if (qty <= 0) bad('invalid:qty');
  const car = await first<{ month_limit: number; active: number }>(c.env.DB, 'SELECT month_limit, active FROM cars WHERE id = ?', carId);
  if (!car || !car.active) bad('invalid:car_id');
  const r = await run(
    c.env.DB, 'INSERT INTO petrol (car_id, date, qty, note, created_by) VALUES (?, ?, ?, ?, ?)',
    carId, d, qty, text(b.note, 300), c.get('user').id,
  );
  const used = await first<{ s: number }>(
    c.env.DB, 'SELECT COALESCE(SUM(qty), 0) AS s FROM petrol WHERE car_id = ? AND substr(date, 1, 7) = ?', carId, d.slice(0, 7),
  );
  return c.json({ id: r.meta.last_row_id, used: round2(used!.s), left: round2(car!.month_limit - used!.s), over: used!.s > car!.month_limit });
});

app.delete('/petrol/:id', any('corrections'), async (c) => {
  const r = await run(c.env.DB, 'DELETE FROM petrol WHERE id = ?', Number(c.req.param('id')));
  if (!r.meta.changes) bad('not_found', 404);
  return c.json({ ok: true });
});

export default app;
