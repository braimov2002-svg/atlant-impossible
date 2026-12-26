import { Hono } from 'hono';
import { only } from '../auth';
import { all, bad, run, text, type Env } from '../db';
import { isRentalDate, rentalAmount } from '../../shared/rentals';

const app = new Hono<Env>();
const writers = only('warehouse', 'foreman', 'master', 'boss');

type Row = { id: number; name: string; price: number; start_date: string; hours: number; created_at: string };
const withAmount = (r: Row) => ({ ...r, amount: rentalAmount(r.price, r.hours) });

/** Parses the fields of one rental line; throws a 400 on a bad field. */
function parseRental(b: Record<string, unknown>) {
  const name = text(b.name, 200);
  if (!name) bad('invalid:name');
  if (!isRentalDate(b.start_date)) bad('invalid:start_date');
  const price = Number(String(b.price ?? '').replace(',', '.'));
  if (!Number.isFinite(price) || price < 0) bad('invalid:price');
  const hours = Number(String(b.hours ?? '').replace(',', '.'));
  if (!Number.isFinite(hours) || hours < 0) bad('invalid:hours');
  return { name, price, start_date: b.start_date as string, hours };
}

app.get('/', async (c) => {
  const rows = await all<Row>(c.env.DB, 'SELECT id, name, price, start_date, hours, created_at FROM rentals ORDER BY start_date DESC, id DESC');
  const list = rows.map(withAmount);
  const total = list.reduce((acc, r) => acc + r.amount, 0);
  return c.json({ rows: list, total: Math.round(total * 100) / 100 });
});

app.post('/', writers, async (c) => {
  const f = parseRental(await c.req.json());
  const res = await run(
    c.env.DB,
    'INSERT INTO rentals (name, price, start_date, hours, created_by) VALUES (?, ?, ?, ?, ?)',
    f.name, f.price, f.start_date, f.hours, c.get('user').id,
  );
  return c.json({ id: res.meta.last_row_id });
});

app.put('/:id', writers, async (c) => {
  const id = Number(c.req.param('id'));
  const f = parseRental(await c.req.json());
  const res = await run(
    c.env.DB,
    'UPDATE rentals SET name = ?, price = ?, start_date = ?, hours = ? WHERE id = ?',
    f.name, f.price, f.start_date, f.hours, id,
  );
  if (!res.meta.changes) bad('not_found', 404);
  return c.json({ ok: true });
});

app.delete('/:id', writers, async (c) => {
  const id = Number(c.req.param('id'));
  const res = await run(c.env.DB, 'DELETE FROM rentals WHERE id = ?', id);
  if (!res.meta.changes) bad('not_found', 404);
  return c.json({ ok: true });
});

export default app;
