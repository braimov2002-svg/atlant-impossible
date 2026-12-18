import { Hono } from 'hono';
import { consumption, timesheet, whoTook, type CalcEntry } from '../../shared/calc';
import type { Cap } from '../../shared/types';
import { can } from '../auth';
import { all, bad, date, first, setting, type Env } from '../db';
import { stocks } from '../stock';

const reports = new Hono<Env>();
reports.use(can('reports'));

/** The period asked for, never earlier than the day counting started. */
async function range(db: D1Database, q: (k: string) => string | undefined) {
  const start = await setting(db, 'start_date');
  const from = q('from') ? date(q('from'), 'from')! : start;
  const to = q('to') ? date(q('to'), 'to')! : '9999-12-31';
  return { from: from < start ? start : from, to };
}

const CALC_SQL = `SELECT e.kind, e.status, e.product_id, p.kind AS product_kind, e.driver_id, e.recipient, e.machine_id, e.object_id,
                         e.date, e.meter_start, e.meter_end, e.hours, e.qty
                    FROM entries e JOIN products p ON p.id = e.product_id WHERE e.date BETWEEN ? AND ?`;

reports.get('/who', async (c) => {
  const db = c.env.DB;
  const { from, to } = await range(db, (k) => c.req.query(k));
  const obj = Number(c.req.query('object_id')) || null;
  const rows = await all<CalcEntry>(db, `${CALC_SQL}${obj ? ' AND e.object_id = ?' : ''}`, from, to, ...(obj ? [obj] : []));
  const names = await lookups(db);
  return c.json({
    from, to,
    rows: whoTook(rows).map((r) => ({
      ...r,
      driver: r.driver_id ? names.users.get(r.driver_id)?.name ?? '' : '',
      position: r.driver_id ? names.users.get(r.driver_id)?.position ?? '' : '',
      machine: r.machine_id ? names.machines.get(r.machine_id)?.name ?? '' : '',
      product: names.products.get(r.product_id)?.name ?? '',
      product_ru: names.products.get(r.product_id)?.name_ru ?? '',
      unit: names.products.get(r.product_id)?.unit ?? '',
    })),
  });
});

reports.get('/consumption', async (c) => {
  const db = c.env.DB;
  const { from, to } = await range(db, (k) => c.req.query(k));
  const rows = await all<CalcEntry>(db, CALC_SQL, from, to);
  const names = await lookups(db);
  const machines = [...names.machines.values()];
  const fuel = consumption(rows, machines).map((r) => ({
    ...r, machine: names.machines.get(r.machine_id)?.name ?? '', plate: names.machines.get(r.machine_id)?.plate ?? '',
    meter: names.machines.get(r.machine_id)?.meter ?? 'hours',
  }));
  // Oils and parts have no norm: what each machine took.
  const other = whoTook(rows.filter((r) => r.product_kind !== 'fuel' && r.machine_id !== null))
    .map((r) => ({ machine_id: r.machine_id, machine: names.machines.get(r.machine_id!)?.name ?? '', product_id: r.product_id,
      product: names.products.get(r.product_id)?.name ?? '', product_ru: names.products.get(r.product_id)?.name_ru ?? '',
      unit: names.products.get(r.product_id)?.unit ?? '', qty: r.qty }));
  return c.json({ from, to, rows: fuel, other });
});

reports.get('/timesheet', async (c) => {
  const db = c.env.DB;
  const month = c.req.query('month') ?? '';
  if (!/^\d{4}-\d{2}$/.test(month)) bad('invalid:month');
  // Nothing dated before the day counting started.
  const start = await setting(db, 'start_date');
  const rows = await all<CalcEntry>(db, CALC_SQL, `${month}-01` < start ? start : `${month}-01`, `${month}-31`);
  const names = await lookups(db);
  const objects = await all<{ id: number; name: string }>(db, 'SELECT id, name FROM objects WHERE active = 1 ORDER BY name');
  // Which machines each driver works on, so the sheet shows the person and the machine together.
  const links = await all<{ user_id: number; name: string }>(
    db, 'SELECT md.user_id, m.name FROM machine_drivers md JOIN machines m ON m.id = md.machine_id ORDER BY m.name',
  );
  const sheet = timesheet(rows, month).map((r) => {
    const u = names.users.get(r.driver_id);
    const machines = links.filter((l) => l.user_id === r.driver_id).map((l) => l.name);
    return { ...r, name: u?.name ?? '', position: u?.position ?? '', contract: u?.contract ?? '', machines };
  });
  sheet.sort((a, b) => a.name.localeCompare(b.name));
  return c.json({ month, objects, rows: sheet });
});

async function lookups(db: D1Database) {
  const [users, machines, products] = await Promise.all([
    all<{ id: number; name: string; position: string; contract: string }>(db, 'SELECT id, name, position, contract FROM users'),
    all<{ id: number; name: string; plate: string; meter: 'hours' | 'km'; norm: number | null }>(db, 'SELECT id, name, plate, meter, norm FROM machines'),
    all<{ id: number; name: string; name_ru: string; unit: string }>(db, 'SELECT id, name, name_ru, unit FROM products'),
  ]);
  const by = <T extends { id: number }>(rows: T[]) => new Map(rows.map((r) => [r.id, r]));
  return { users: by(users), machines: by(machines), products: by(products) };
}

const OFFICE: Cap[] = ['approve', 'receipts', 'issue', 'reports'];

export const dashboard = new Hono<Env>();
dashboard.get('/', async (c) => {
  const u = c.get('user');
  if (!u.caps.some((x) => OFFICE.includes(x))) bad('forbidden', 403);
  const db = c.env.DB;
  const products = await all<{ id: number; name: string; name_ru: string; kind: string; unit: string }>(
    db, `SELECT id, name, name_ru, kind, unit FROM products WHERE active = 1 ORDER BY CASE kind WHEN 'fuel' THEN 0 WHEN 'oil' THEN 1 ELSE 2 END, id`,
  );
  const s = await stocks(db);
  const empty = { received: 0, issued: 0, diff: 0, known: null };
  const pend = await first<{ n: number; q: number }>(
    db, `SELECT count(*) AS n, coalesce(sum(e.qty), 0) AS q FROM entries e JOIN products p ON p.id = e.product_id
          WHERE e.status = 'pending' AND p.kind = 'fuel'`,
  );
  const all_pending = await first<{ n: number }>(db, `SELECT count(*) AS n FROM entries WHERE status = 'pending'`);
  const today = await first<{ q: number }>(
    db, `SELECT coalesce(sum(e.qty), 0) AS q FROM entries e JOIN products p ON p.id = e.product_id
          WHERE e.status = 'approved' AND p.kind = 'fuel' AND e.date = date('now')`,
  );
  return c.json({
    start_date: await setting(db, 'start_date'),
    // Parts are many; only those that moved are listed.
    products: products
      .filter((p) => p.kind !== 'part' || s.has(p.id))
      .map((p) => ({ ...p, stock: s.get(p.id) ?? empty })),
    pending: all_pending!.n,
    pending_fuel: pend!.q,
    today_fuel: today!.q,
  });
});

export default reports;
