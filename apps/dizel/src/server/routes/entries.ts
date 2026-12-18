import { Hono } from 'hono';
import type { Entry, User } from '../../shared/types';
import { can } from '../auth';
import { all, bad, date, first, id, need, num, run, text, type Env } from '../db';
import { stocks } from '../stock';
import { correctable, remove } from './corrections';

const app = new Hono<Env>();

export const ENTRY_SQL = `
  SELECT e.id, e.kind, e.product_id, p.name AS product, p.name_ru AS product_ru, p.kind AS product_kind, p.unit,
         e.date, e.machine_id, m.name AS machine, m.meter, e.driver_id, d.name AS driver, d.position,
         e.recipient, e.object_id, o.name AS object, e.meter_start, e.meter_end, e.hours, e.qty, e.note,
         e.status, e.reject_reason, e.flagged, e.created_by, cb.name AS created_by_name, e.created_at,
         db.name AS decided_by_name, e.decided_at,
         (SELECT count(*) FROM photos ph WHERE ph.target = 'entry' AND ph.target_id = e.id) AS photos
    FROM entries e
    JOIN products p ON p.id = e.product_id
    LEFT JOIN machines m ON m.id = e.machine_id
    LEFT JOIN users d ON d.id = e.driver_id
    LEFT JOIN objects o ON o.id = e.object_id
    LEFT JOIN users cb ON cb.id = e.created_by
    LEFT JOIN users db ON db.id = e.decided_by`;

export const entryById = (db: D1Database, eid: number) => first<Entry>(db, `${ENTRY_SQL} WHERE e.id = ?`, eid);

const isDriver = (u: User) => u.role === 'driver';

async function mustExist(db: D1Database, table: string, rid: number | null, field: string) {
  if (rid !== null && !(await first(db, `SELECT 1 FROM ${table} WHERE id = ?`, rid))) bad(`invalid:${field}`);
}

/** The machine's latest reading before this entry: its last end, or the reading it started with. */
async function lastReading(db: D1Database, machineId: number, before: { date: string; id?: number }) {
  const r = await first<{ v: number }>(
    db,
    `SELECT meter_end AS v FROM entries
      WHERE machine_id = ? AND meter_end IS NOT NULL AND status != 'rejected' AND id != ?
        AND date <= ? ORDER BY date DESC, id DESC LIMIT 1`,
    machineId, before.id ?? 0, before.date,
  );
  if (r) return r.v;
  return (await first<{ v: number | null }>(db, 'SELECT start_meter AS v FROM machines WHERE id = ?', machineId))?.v ?? null;
}

type Input = {
  product_id: number; date: string; machine_id: number | null; driver_id: number | null; recipient: string;
  object_id: number | null; meter_start: number | null; meter_end: number | null; hours: number | null; qty: number; note: string;
};

function read(b: any): Input {
  return {
    product_id: id(b.product_id, 'product_id')!,
    date: date(b.date, 'date')!,
    machine_id: id(b.machine_id, 'machine_id', true),
    driver_id: id(b.driver_id, 'driver_id', true),
    recipient: text(b.recipient, 120),
    object_id: id(b.object_id, 'object_id', true),
    meter_start: num(b.meter_start, 'meter_start', { optional: true }),
    meter_end: num(b.meter_end, 'meter_end', { optional: true }),
    hours: num(b.hours, 'hours', { optional: true }),
    qty: num(b.qty ?? 0, 'qty')!,
    note: text(b.note, 500),
  };
}

/** Checks who may write this and fills in who it is for. Returns the entry's kind and status. */
async function authorize(db: D1Database, u: User, x: Input) {
  await mustExist(db, 'products', x.product_id, 'product_id');
  await mustExist(db, 'objects', x.object_id, 'object_id');
  await mustExist(db, 'machines', x.machine_id, 'machine_id');
  // Hours left empty on an hour-meter machine are the meter's difference.
  if (x.hours === null && x.machine_id !== null && x.meter_start !== null && x.meter_end !== null && x.meter_end >= x.meter_start) {
    const m = await first<{ meter: string }>(db, 'SELECT meter FROM machines WHERE id = ?', x.machine_id);
    if (m?.meter === 'hours') x.hours = Math.round((x.meter_end - x.meter_start) * 100) / 100;
  }
  if (isDriver(u)) {
    x.driver_id = u.id;
    x.recipient = '';
    if (x.machine_id !== null && !(await first(db, 'SELECT 1 FROM machine_drivers WHERE machine_id = ? AND user_id = ?', x.machine_id, u.id))) {
      bad('forbidden', 403);
    }
    return { kind: 'driver' as const, status: 'pending' as const };
  }
  if (!u.caps.includes('issue')) bad('forbidden', 403);
  if (x.driver_id !== null) {
    if (!(await first(db, `SELECT 1 FROM users WHERE id = ? AND role = 'driver'`, x.driver_id))) bad('invalid:driver_id');
    // Fuel for a driver who works on machines goes to one of them, or the consumption report would miss it.
    if (x.machine_id === null && (await isFuel(db, x.product_id))
        && (await first(db, 'SELECT 1 FROM machine_drivers WHERE user_id = ?', x.driver_id))) bad('required:machine_id');
  } else if (!x.recipient) bad('required:recipient');
  if (x.qty <= 0) bad('invalid:qty');
  return { kind: 'issue' as const, status: 'approved' as const };
}

const isFuel = async (db: D1Database, productId: number) =>
  !!(await first(db, `SELECT 1 FROM products WHERE id = ? AND kind = 'fuel'`, productId));

/**
 * Fuel the driver wrote for himself on a day the warehouse also wrote fuel for him (or the other way round):
 * the same litres may be counted twice. Returns the other entries; both sides get flagged for checking.
 */
async function twiceWritten(db: D1Database, x: Input, kind: string, selfId?: number) {
  if (x.driver_id === null || x.qty <= 0 || !(await isFuel(db, x.product_id))) return [];
  return all<{ id: number }>(
    db,
    `SELECT id FROM entries WHERE driver_id = ? AND date = ? AND product_id = ? AND kind != ? AND status != 'rejected' AND qty > 0 AND id != ?`,
    x.driver_id, x.date, x.product_id, kind, selfId ?? 0,
  );
}

async function flagTwice(db: D1Database, x: Input, kind: string, selfId?: number) {
  const others = await twiceWritten(db, x, kind, selfId);
  for (const o of others) await run(db, 'UPDATE entries SET flagged = 1 WHERE id = ?', o.id);
  return others.length > 0;
}

async function flaggedFor(db: D1Database, x: Input, selfId?: number) {
  if (x.meter_start !== null && x.meter_end !== null && x.meter_end < x.meter_start) return 1;
  if (x.machine_id !== null && x.meter_start !== null) {
    const last = await lastReading(db, x.machine_id, { date: x.date, id: selfId });
    if (last !== null && x.meter_start < last) return 1;
  }
  return 0;
}

async function insert(db: D1Database, u: User, x: Input, kind: string, status: string, flagged: number) {
  const r = await run(
    db,
    `INSERT INTO entries (kind, product_id, date, machine_id, driver_id, recipient, object_id, meter_start, meter_end, hours, qty, note,
                          status, flagged, created_by, decided_by, decided_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${status === 'approved' ? "datetime('now')" : 'NULL'})`,
    kind, x.product_id, x.date, x.machine_id, x.driver_id, x.recipient, x.object_id, x.meter_start, x.meter_end, x.hours, x.qty, x.note,
    status, flagged, u.id, status === 'approved' ? u.id : null,
  );
  return r.meta.last_row_id;
}

app.post('/', async (c) => {
  const u = c.get('user');
  const x = read(await c.req.json());
  const { kind, status } = await authorize(c.env.DB, u, x);
  const flagged = (await flagTwice(c.env.DB, x, kind)) ? 1 : await flaggedFor(c.env.DB, x);
  return c.json({ id: await insert(c.env.DB, u, x, kind, status, flagged), flagged });
});

// A driver's day in one go: the fuel line with the readings, and oils or parts taken the same day.
app.post('/batch', async (c) => {
  const u = c.get('user');
  const b = await c.req.json();
  const main = read(b.main ?? {});
  const extras = (Array.isArray(b.extras) ? b.extras : []).slice(0, 30);
  const { kind, status } = await authorize(c.env.DB, u, main);
  const lines = extras.map((e: any): Input => ({
    ...main, product_id: id(e.product_id, 'product_id')!, qty: num(e.qty, 'qty', { min: 0 })!,
    meter_start: null, meter_end: null, hours: null, note: text(e.note, 500),
  }));
  for (const l of lines) await mustExist(c.env.DB, 'products', l.product_id, 'product_id');
  const flagged = (await flagTwice(c.env.DB, main, kind)) ? 1 : await flaggedFor(c.env.DB, main);
  const ids = [await insert(c.env.DB, u, main, kind, status, flagged)];
  for (const l of lines) if (l.qty > 0) ids.push(await insert(c.env.DB, u, l, kind, status, 0));
  return c.json({ ids, flagged });
});

// What the form fills in: the machine's last reading and what the warehouse already gave this driver that day.
app.get('/prefill', async (c) => {
  const u = c.get('user');
  const machineId = id(c.req.query('machine_id'), 'machine_id')!;
  const day = date(c.req.query('date'), 'date')!;
  const driverId = isDriver(u) ? u.id : id(c.req.query('driver_id'), 'driver_id', true);
  const issued = driverId
    ? await all<{ product_id: number; qty: number }>(
        c.env.DB,
        `SELECT product_id, sum(qty) AS qty FROM entries
          WHERE kind = 'issue' AND status = 'approved' AND driver_id = ? AND date = ? GROUP BY product_id ORDER BY product_id`,
        driverId, day,
      )
    : [];
  const last = await first<{ v: number }>(
    c.env.DB,
    `SELECT meter_end AS v FROM entries WHERE machine_id = ? AND meter_end IS NOT NULL AND status != 'rejected'
      ORDER BY date DESC, id DESC LIMIT 1`,
    machineId,
  );
  const start = last?.v ?? (await first<{ v: number | null }>(c.env.DB, 'SELECT start_meter AS v FROM machines WHERE id = ?', machineId))?.v ?? null;
  return c.json({ meter_start: start, issued });
});

export function entryFilter(q: (k: string) => string | undefined, u: User) {
  const where: string[] = [];
  const p: (string | number)[] = [];
  const add = (sql: string, v: string | number | null | undefined) => {
    if (v === undefined || v === null || v === '') return;
    where.push(sql);
    p.push(v);
  };
  add('e.date >= ?', q('from') && date(q('from'), 'from'));
  add('e.date <= ?', q('to') && date(q('to'), 'to'));
  add('e.status = ?', ['pending', 'approved', 'rejected'].includes(q('status') ?? '') ? q('status') : null);
  add('e.kind = ?', ['driver', 'issue'].includes(q('kind') ?? '') ? q('kind') : null);
  add('e.product_id = ?', q('product_id') && Number(q('product_id')));
  add('e.machine_id = ?', q('machine_id') && Number(q('machine_id')));
  add('e.object_id = ?', q('object_id') && Number(q('object_id')));
  add('e.driver_id = ?', isDriver(u) ? u.id : q('driver_id') && Number(q('driver_id')));
  if (q('flagged') === '1') where.push('e.flagged = 1');
  return { where: where.length ? `WHERE ${where.join(' AND ')}` : '', p };
}

app.get('/', async (c) => {
  const u = c.get('user');
  const { where, p } = entryFilter((k) => c.req.query(k), u);
  const limit = Math.min(5000, Number(c.req.query('limit')) || 300);
  return c.json(await all<Entry>(c.env.DB, `${ENTRY_SQL} ${where} ORDER BY e.date DESC, e.id DESC LIMIT ${limit}`, ...p));
});

/** A driver may change or remove his own entry while it waits for approval. */
async function ownPending(db: D1Database, u: User, eid: number) {
  const e = await entryById(db, eid);
  if (!e) bad('not_found', 404);
  if (!isDriver(u) || e!.driver_id !== u.id || e!.kind !== 'driver') bad('forbidden', 403);
  if (e!.status !== 'pending') bad('not_pending', 409);
  return e!;
}

app.patch('/:id', async (c) => {
  const u = c.get('user');
  const e = await ownPending(c.env.DB, u, Number(c.req.param('id')));
  const x = read({ ...e, ...(await c.req.json()) });
  const { kind } = await authorize(c.env.DB, u, x);
  const flagged = (await flagTwice(c.env.DB, x, kind, e.id)) ? 1 : await flaggedFor(c.env.DB, x, e.id);
  await run(
    c.env.DB,
    `UPDATE entries SET product_id = ?, date = ?, machine_id = ?, object_id = ?, meter_start = ?, meter_end = ?, hours = ?, qty = ?,
                        note = ?, flagged = ? WHERE id = ?`,
    x.product_id, x.date, x.machine_id, x.object_id, x.meter_start, x.meter_end, x.hours, x.qty, x.note, flagged, e.id,
  );
  return c.json({ ok: true, flagged });
});

app.delete('/:id', async (c) => {
  const u = c.get('user');
  const eid = Number(c.req.param('id'));
  // Staff remove with a reason, kept in the history; a driver removes his own waiting entry.
  if (!isDriver(u)) {
    if (!u.caps.includes('corrections')) bad('forbidden', 403);
    const b = await c.req.json().catch(() => ({}));
    await remove(c.env.DB, u.id, 'entry', eid, (b as any).reason);
    return c.json({ ok: true });
  }
  const e = await ownPending(c.env.DB, u, eid);
  await run(c.env.DB, 'DELETE FROM entries WHERE id = ?', e.id);
  return c.json({ ok: true });
});

app.post('/:id/approve', can('approve'), async (c) => {
  const db = c.env.DB;
  const eid = Number(c.req.param('id'));
  const res = await run(
    db, `UPDATE entries SET status = 'approved', decided_by = ?, decided_at = datetime('now') WHERE id = ? AND status = 'pending'`,
    c.get('user').id, eid,
  );
  if (!res.meta.changes) bad((await first(db, 'SELECT 1 FROM entries WHERE id = ?', eid)) ? 'not_pending' : 'not_found', 409);
  const e = await first<{ product_id: number }>(db, 'SELECT product_id FROM entries WHERE id = ?', eid);
  const s = (await stocks(db)).get(e!.product_id);
  // Approving is never blocked: fuel may have arrived before its receipt was written.
  return c.json({ ok: true, over_stock: !!s?.known && s.known.balance < 0 });
});

app.post('/:id/reject', can('approve'), async (c) => {
  const reason = need((await c.req.json().catch(() => ({})) as any).reason, 'reason', 300);
  const res = await run(
    c.env.DB,
    `UPDATE entries SET status = 'rejected', reject_reason = ?, decided_by = ?, decided_at = datetime('now') WHERE id = ? AND status = 'pending'`,
    reason, c.get('user').id, Number(c.req.param('id')),
  );
  if (!res.meta.changes) bad('not_pending', 409);
  return c.json({ ok: true });
});

correctable(app, 'entry');

export default app;
