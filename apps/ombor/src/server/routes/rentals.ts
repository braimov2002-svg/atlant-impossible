import { Hono, type Context } from 'hono';
import { only } from '../auth';
import { all, bad, first, run, text, type Env } from '../db';
import { PHOTO_MODEL } from '../photo';
import { parseReturnReadings, parseRentalReadings, rentalReadPrompt, returnReadPrompt } from '../rental_read';
import { equipmentAmount, isRentalDate, isRentalKind, toolAmount, type RentalKind } from '../../shared/rentals';

const app = new Hono<Env>();
const writers = only('warehouse', 'foreman', 'master', 'boss');
const bossOnly = only('boss');
const isMonthKey = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}$/.test(v);

/** Closed months among the given dates. A closed month refuses the change unless it is a correction with a reason. */
async function gate(c: Context<Env>, dates: (string | null | undefined)[], b: any) {
  const months = [...new Set(dates.filter((d): d is string => typeof d === 'string' && d.length >= 7).map((d) => d.slice(0, 7)))];
  let closedMonth: string | null = null;
  for (const m of months) {
    const row = await all<{ month: string }>(c.env.DB, 'SELECT month FROM rental_months WHERE month = ?', m);
    if (row.length) { closedMonth = m; break; }
  }
  if (!closedMonth) return null;
  if (b?.correction !== true) bad('month_closed', 409);
  const reason = text(b.reason, 300).trim();
  if (!reason) bad('reason_required');
  return { month: closedMonth, reason, by: c.get('user').name };
}

async function logChange(
  db: D1Database, g: { month: string; reason: string; by: string }, rentalId: number | null,
  action: string, oldData: unknown, newData: unknown,
) {
  await run(
    db,
    'INSERT INTO rental_corrections (month, rental_id, action, old_data, new_data, reason, by_user) VALUES (?, ?, ?, ?, ?, ?, ?)',
    g.month, rentalId, action, oldData ? JSON.stringify(oldData) : '', newData ? JSON.stringify(newData) : '', g.reason, g.by,
  );
}


type Row = {
  id: number; kind: RentalKind; name: string; supplier: string; unit: string; quantity: number;
  daily_price: number; days: number; price: number; hours: number; start_date: string;
  object_id: number | null; object_name: string | null; brigade: string; taken_by: string;
};
const withAmount = (r: Row) => ({
  ...r,
  amount: r.kind === 'tool' ? toolAmount(r.quantity, r.daily_price, r.days) : r.kind === 'equipment' ? equipmentAmount(r.price, r.hours) : 0,
});

const num = (v: unknown) => {
  const n = Number(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : NaN;
};

/** Parses one line of the given kind; a bad field stops with a 400. */
function parseRental(kind: RentalKind, b: Record<string, unknown>) {
  const name = text(b.name, 200);
  if (!name) bad('invalid:name');
  if (!isRentalDate(b.start_date)) bad('invalid:start_date');
  if (kind === 'issue') {
    const quantity = num(b.quantity);
    if (!Number.isFinite(quantity)) bad('invalid:quantity');
    return {
      kind, name, start_date: b.start_date as string, supplier: '', unit: text(b.unit, 20),
      quantity, daily_price: 0, days: 0, price: 0, hours: 0, object_id: null,
      brigade: text(b.brigade, 200), taken_by: text(b.taken_by, 200),
    };
  }
  const objectId = Number(b.object_id);
  if (!Number.isInteger(objectId) || objectId <= 0) bad('invalid:object');
  if (kind === 'tool') {
    const quantity = num(b.quantity);
    const daily = num(b.daily_price);
    const days = num(b.days);
    if (!Number.isFinite(quantity)) bad('invalid:quantity');
    if (!Number.isFinite(daily)) bad('invalid:daily_price');
    if (!Number.isFinite(days)) bad('invalid:days');
    return {
      kind, name, start_date: b.start_date as string, supplier: text(b.supplier, 200), unit: text(b.unit, 20),
      quantity, daily_price: daily, days, price: 0, hours: 0, object_id: objectId, brigade: '', taken_by: '',
    };
  }
  const price = num(b.price);
  const hours = num(b.hours);
  if (!Number.isFinite(price)) bad('invalid:price');
  if (!Number.isFinite(hours)) bad('invalid:hours');
  return {
    kind, name, start_date: b.start_date as string, supplier: '', unit: '', quantity: 0, daily_price: 0, days: 0,
    price, hours, object_id: objectId, brigade: '', taken_by: '',
  };
}

const MAX_PHOTO = 1_900_000; // bytes; a photo lives in a D1 row

/** Photos of one rental line (metadata only; the image comes from /rentals/photos/:id). */
app.get('/:id/photos', async (c) => {
  const photos = await all(
    c.env.DB,
    'SELECT id, name, mime, size, created_at FROM rental_photos WHERE rental_id = ? ORDER BY id',
    Number(c.req.param('id')),
  );
  return c.json({ photos });
});

app.post('/:id/photos', writers, async (c) => {
  const id = Number(c.req.param('id'));
  const r = await first<{ id: number }>(c.env.DB, 'SELECT id FROM rentals WHERE id = ?', id);
  if (!r) bad('not_found', 404);
  const b = await c.req.json();
  const m = typeof b.data === 'string' ? /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(b.data) : null;
  if (!m) bad('invalid:image');
  const bin = Uint8Array.from(atob(m![2]), (ch) => ch.charCodeAt(0));
  if (bin.length === 0 || bin.length > MAX_PHOTO) bad('photo_too_large');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bin));
  const hash = Array.from(digest, (x) => x.toString(16).padStart(2, '0')).join('');
  const dup = await first<{ id: number }>(c.env.DB, 'SELECT id FROM rental_photos WHERE rental_id = ? AND key = ?', id, hash);
  if (dup) return c.json({ id: dup.id, duplicate: true });
  const res = await c.env.DB.prepare(
    'INSERT INTO rental_photos (rental_id, name, key, mime, size, data) VALUES (?, ?, ?, ?, ?, ?)',
  ).bind(id, text(b.name, 200), hash, m![1], bin.length, bin).run();
  return c.json({ id: res.meta.last_row_id, duplicate: false });
});

/** Reads a return act photo and returns the written rows for review; nothing is saved here. */
app.post('/read', writers, async (c) => {
  const b = await c.req.json();
  const m = typeof b.data === 'string' ? /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(b.data) : null;
  if (!m) bad('invalid:image');
  const bin = Uint8Array.from(atob(m![2]), (ch) => ch.charCodeAt(0));
  if (bin.length === 0 || bin.length > MAX_PHOTO) bad('photo_too_large');
  const ai: any = await c.env.AI.run(PHOTO_MODEL as any, {
    messages: [{
      role: 'user',
      content: [
        { type: 'text', text: rentalReadPrompt() },
        { type: 'image_url', image_url: { url: b.data } },
      ],
    }],
    max_tokens: 1500,
  });
  const answer: string = typeof ai?.response === 'string' ? ai.response : '';
  const rows = parseRentalReadings(answer);
  if (rows.length === 0) bad('unreadable', 400);
  return c.json({ rows });
});

/** Reads a return act photo: the written rows, matched to tool lines by name on the client. */
app.post('/returns/read', writers, async (c) => {
  const b = await c.req.json();
  const m = typeof b.data === 'string' ? /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(b.data) : null;
  if (!m) bad('invalid:image');
  const bin = Uint8Array.from(atob(m![2]), (ch) => ch.charCodeAt(0));
  if (bin.length === 0 || bin.length > MAX_PHOTO) bad('photo_too_large');
  const ai: any = await c.env.AI.run(PHOTO_MODEL as any, {
    messages: [{ role: 'user', content: [
      { type: 'text', text: returnReadPrompt() },
      { type: 'image_url', image_url: { url: b.data } },
    ] }],
    max_tokens: 1500,
  });
  const answer: string = typeof ai?.response === 'string' ? ai.response : '';
  const rows = parseReturnReadings(answer);
  if (rows.length === 0) bad('unreadable', 400);
  return c.json({ rows });
});

/** Saves returns: one row per returned batch of a tool line. */
app.post('/:id/returns', writers, async (c) => {
  const id = Number(c.req.param('id'));
  const r = await first<{ kind: string }>(c.env.DB, 'SELECT kind FROM rentals WHERE id = ?', id);
  if (!r || r.kind !== 'tool') bad('not_found', 404);
  const b = await c.req.json();
  const qty = Number(b.quantity);
  if (!Number.isFinite(qty) || qty <= 0) bad('invalid:quantity');
  if (!isRentalDate(b.return_date)) bad('invalid:return_date');
  const g = await gate(c, [b.return_date], b);
  await run(c.env.DB, 'INSERT INTO rental_returns (rental_id, quantity, return_date) VALUES (?, ?, ?)', id, qty, b.return_date);
  if (g) await logChange(c.env.DB, g, id, 'return', null, { quantity: qty, return_date: b.return_date });
  return c.json({ ok: true });
});

/**
 * Tool lines: received quantity, returned quantity, remaining quantity and the amount.
 * Each returned batch is charged from the start date to its return date; the remainder
 * is charged from the start date to today.
 */
app.get('/tools/summary', async (c) => {
  const lines = await all<{ id: number; name: string; quantity: number; daily_price: number; start_date: string; object_name: string | null }>(
    c.env.DB,
    `SELECT r.id, r.name, r.quantity, r.daily_price, r.start_date, o.name AS object_name
       FROM rentals r LEFT JOIN objects o ON o.id = r.object_id WHERE r.kind = 'tool' ORDER BY r.start_date, r.id`,
  );
  const returns = await all<{ rental_id: number; quantity: number; return_date: string }>(
    c.env.DB, 'SELECT rental_id, quantity, return_date FROM rental_returns ORDER BY return_date, id',
  );
  const today = new Date().toISOString().slice(0, 10);
  const days = (from: string, to: string) => Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 86400000));
  const rows = lines.map((l) => {
    const mine = returns.filter((x) => x.rental_id === l.id);
    const returned = mine.reduce((acc, x) => acc + x.quantity, 0);
    const remaining = Math.max(0, l.quantity - returned);
    const returnedAmount = mine.reduce((acc, x) => acc + x.quantity * l.daily_price * days(l.start_date, x.return_date), 0);
    const remainingAmount = remaining * l.daily_price * days(l.start_date, today);
    return {
      id: l.id, name: l.name, object_name: l.object_name, received: l.quantity, returned, remaining,
      daily_price: l.daily_price, start_date: l.start_date,
      amount: Math.round((returnedAmount + remainingAmount) * 100) / 100,
    };
  });
  return c.json({ rows, total: Math.round(rows.reduce((acc, r) => acc + r.amount, 0) * 100) / 100, today });
});

/** Totals by period (day, month, quarter, year) of the start date, for one section. */
app.get('/periods', async (c) => {
  const q = c.req.query('kind');
  const kind: RentalKind = isRentalKind(q) ? q : bad('invalid:kind');
  const period = c.req.query('period') ?? 'month';
  if (!['day', 'month', 'quarter', 'year'].includes(period)) bad('invalid:period');
  const rows = await all<Row>(
    c.env.DB,
    `SELECT r.id, r.kind, r.name, r.supplier, r.unit, r.quantity, r.daily_price, r.days, r.price, r.hours,
            r.start_date, r.object_id, o.name AS object_name, r.brigade, r.taken_by
       FROM rentals r LEFT JOIN objects o ON o.id = r.object_id WHERE r.kind = ?`,
    kind,
  );
  const keyOf = (d: string): string => {
    if (period === 'day') return d;
    if (period === 'month') return d.slice(0, 7);
    if (period === 'year') return d.slice(0, 4);
    const m = Number(d.slice(5, 7));
    return `${d.slice(0, 4)}-Q${Math.ceil(m / 3)}`;
  };
  const groups = new Map<string, { period: string; lines: number; hours: number; total: number }>();
  for (const r of rows.map(withAmount)) {
    const key = keyOf(r.start_date);
    const g = groups.get(key) ?? { period: key, lines: 0, hours: 0, total: 0 };
    g.lines += 1;
    g.hours = Math.round((g.hours + (kind === 'equipment' ? r.hours : 0)) * 100) / 100;
    g.total = Math.round((g.total + r.amount) * 100) / 100;
    groups.set(key, g);
  }
  const list = [...groups.values()].sort((a, b) => a.period.localeCompare(b.period));
  const total = Math.round(list.reduce((acc, g) => acc + g.total, 0) * 100) / 100;
  return c.json({ period, groups: list, total });
});

app.get('/photos/:pid', async (c) => {
  const row = await first<{ mime: string; data: ArrayBuffer }>(
    c.env.DB, 'SELECT mime, data FROM rental_photos WHERE id = ?', Number(c.req.param('pid')),
  );
  if (!row || !row!.data) bad('not_found', 404);
  return new Response(row!.data, { headers: { 'content-type': row!.mime, 'cache-control': 'private, max-age=3600' } });
});

app.delete('/photos/:pid', writers, async (c) => {
  const res = await run(c.env.DB, 'DELETE FROM rental_photos WHERE id = ?', Number(c.req.param('pid')));
  if (!res.meta.changes) bad('not_found', 404);
  return c.json({ ok: true });
});

app.get('/', async (c) => {
  const q = c.req.query('kind');
  const kind: RentalKind = isRentalKind(q) ? q : bad('invalid:kind');
  const rows = await all<Row>(
    c.env.DB,
    `SELECT r.id, r.kind, r.name, r.supplier, r.unit, r.quantity, r.daily_price, r.days, r.price, r.hours,
            r.start_date, r.object_id, o.name AS object_name, r.brigade, r.taken_by
       FROM rentals r LEFT JOIN objects o ON o.id = r.object_id
      WHERE r.kind = ? ORDER BY r.start_date DESC, r.id DESC`,
    kind,
  );
  const list = rows.map(withAmount);
  const total = list.reduce((acc, r) => acc + r.amount, 0);
  return c.json({ rows: list, total: Math.round(total * 100) / 100 });
});

/** Report: per object, which equipment or tools it uses, and what they come to. */
app.get('/report', async (c) => {
  const q = c.req.query('kind');
  const kind: RentalKind = isRentalKind(q) ? q : bad('invalid:kind');
  const rows = await all<Row>(
    c.env.DB,
    `SELECT r.id, r.kind, r.name, r.supplier, r.unit, r.quantity, r.daily_price, r.days, r.price, r.hours,
            r.start_date, r.object_id, o.name AS object_name
       FROM rentals r LEFT JOIN objects o ON o.id = r.object_id
      WHERE r.kind = ? ORDER BY o.name, r.start_date, r.id`,
    kind,
  );
  const byObject = new Map<string, { object: string; lines: ReturnType<typeof withAmount>[]; total: number }>();
  for (const r of rows.map(withAmount)) {
    const key = r.object_name ?? '—';
    const g = byObject.get(key) ?? { object: key, lines: [], total: 0 };
    g.lines.push(r);
    g.total = Math.round((g.total + r.amount) * 100) / 100;
    byObject.set(key, g);
  }
  const groups = [...byObject.values()];
  const total = Math.round(groups.reduce((acc, g) => acc + g.total, 0) * 100) / 100;
  return c.json({ groups, total });
});

app.post('/', writers, async (c) => {
  const b = await c.req.json();
  if (!isRentalKind(b.kind)) bad('invalid:kind');
  const f = parseRental(b.kind, b);
  if (f.object_id !== null) {
    const obj = await c.env.DB.prepare('SELECT id FROM objects WHERE id = ?').bind(f.object_id).first();
    if (!obj) bad('invalid:object');
  }
  const g = await gate(c, [f.start_date], b);
  const res = await run(
    c.env.DB,
    `INSERT INTO rentals (kind, name, supplier, unit, quantity, daily_price, days, price, hours, start_date, object_id, brigade, taken_by, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    f.kind, f.name, f.supplier, f.unit, f.quantity, f.daily_price, f.days, f.price, f.hours, f.start_date, f.object_id,
    f.brigade, f.taken_by, c.get('user').id,
  );
  if (g) await logChange(c.env.DB, g, Number(res.meta.last_row_id), 'create', null, f);
  return c.json({ id: res.meta.last_row_id });
});

/** Correction of one line: the same fields as when it was added, checked the same way. */
app.put('/:id', writers, async (c) => {
  const id = Number(c.req.param('id'));
  const cur = await first<{ kind: RentalKind }>(c.env.DB, 'SELECT kind FROM rentals WHERE id = ?', id);
  if (!cur) bad('not_found', 404);
  const b = await c.req.json();
  const f = parseRental(cur!.kind, { ...b, kind: cur!.kind });
  if (f.object_id !== null) {
    const obj = await c.env.DB.prepare('SELECT id FROM objects WHERE id = ?').bind(f.object_id).first();
    if (!obj) bad('invalid:object');
  }
  const before = await first<Record<string, unknown>>(c.env.DB, 'SELECT * FROM rentals WHERE id = ?', id);
  const g = await gate(c, [String(before?.start_date ?? ''), f.start_date], b);
  await run(
    c.env.DB,
    `UPDATE rentals SET name = ?, supplier = ?, unit = ?, quantity = ?, daily_price = ?, days = ?, price = ?, hours = ?,
            start_date = ?, object_id = ?, brigade = ?, taken_by = ? WHERE id = ?`,
    f.name, f.supplier, f.unit, f.quantity, f.daily_price, f.days, f.price, f.hours,
    f.start_date, f.object_id, f.brigade, f.taken_by, id,
  );
  if (g) await logChange(c.env.DB, g, id, 'edit', before, f);
  return c.json({ ok: true });
});

app.delete('/:id', writers, async (c) => {
  const id = Number(c.req.param('id'));
  const b = await c.req.json().catch(() => ({}));
  const before = await first<Record<string, unknown>>(c.env.DB, 'SELECT * FROM rentals WHERE id = ?', id);
  if (!before) bad('not_found', 404);
  const g = await gate(c, [String(before!.start_date ?? '')], b);
  const res = await run(c.env.DB, 'DELETE FROM rentals WHERE id = ?', id);
  if (!res.meta.changes) bad('not_found', 404);
  if (g) await logChange(c.env.DB, g, id, 'delete', before, null);
  return c.json({ ok: true });
});

/** Month status and its logged corrections. */
app.get('/month-status', async (c) => {
  const month = c.req.query('month') ?? '';
  if (!isMonthKey(month)) bad('invalid:month');
  const closed = (await all<{ month: string }>(c.env.DB, 'SELECT month FROM rental_months WHERE month = ?', month)).length > 0;
  const rows = await all<Record<string, unknown>>(
    c.env.DB,
    'SELECT id, rental_id, action, old_data, new_data, reason, by_user, at FROM rental_corrections WHERE month = ? ORDER BY id DESC',
    month,
  );
  return c.json({ closed, rows });
});

/** Closes a rental month: its lines and returns change only as logged corrections. */
app.post('/month-close', writers, async (c) => {
  const b = await c.req.json();
  if (!isMonthKey(b.month)) bad('invalid:month');
  await run(c.env.DB, 'INSERT OR IGNORE INTO rental_months (month, closed_by) VALUES (?, ?)', b.month, c.get('user').name);
  return c.json({ ok: true });
});

/** Reopens a closed rental month (boss only). */
app.post('/month-open', bossOnly, async (c) => {
  const b = await c.req.json();
  if (!isMonthKey(b.month)) bad('invalid:month');
  await run(c.env.DB, 'DELETE FROM rental_months WHERE month = ?', b.month);
  return c.json({ ok: true });
});

export default app;
