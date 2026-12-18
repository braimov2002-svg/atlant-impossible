import { Hono } from 'hono';
import { ownOnly, type Payment, type Receipt, type RequestChange, type RequestDetail, type RequestItem, type RequestSummary, type User } from '../../shared/types';
import { only } from '../auth';
import { all, bad, batch, date, first, lc, like, need, num, refId, run, text, type Env } from '../db';
import { notify, objectName } from '../telegram';
import { filesOf } from './files';
import { PHOTO_MODEL, PHOTO_PROMPT, parsePhotoItems } from '../photo';
import { PAYMENT_SELECT } from './payments';
import { diffFields, type Changes } from '../../shared/changes';

const ITEM_FIELDS = ['name', 'unit', 'qty', 'price', 'spec', 'place', 'work', 'ordered_by', 'executor'] as const;
const HEADER_FIELDS = ['number', 'date', 'object_id', 'note'] as const;

/** Writes the history rows of one save: one row per changed line, one for the header. */
const historyRow = (db: D1Database, requestId: number, itemId: number | null, action: string, name: string, changes: Changes, userId: number) =>
  db.prepare('INSERT INTO request_changes (request_id, item_id, action, name, changes, user_id) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(requestId, itemId, action, name, JSON.stringify(changes), userId);

const app = new Hono<Env>();
const writers = only('warehouse', 'supply', 'foreman', 'master', 'mechanic', 'boss');

/** Foremen and masters may change only the requests they handed in. */
const mayChange = (user: User, r: RequestDetail) => !ownOnly(user.role) || r.created_by === user.id;

const SUMMARY = `
  SELECT r.id, r.number, r.date, r.object_id, o.name AS object, r.status, r.note,
         r.created_by, u.name AS created_by_name, u.role AS created_by_role,
         (SELECT count(*) FROM request_items i WHERE i.request_id = r.id) AS item_count,
         (SELECT count(*) FROM payments p WHERE p.request_id = r.id AND p.status = 'pending') AS pending_payments,
         (SELECT coalesce(sum(x.qty * x.price), 0) FROM receipts x JOIN request_items i ON i.id = x.request_item_id
           WHERE i.request_id = r.id) AS sum
    FROM requests r
    LEFT JOIN objects o ON o.id = r.object_id
    LEFT JOIN users u ON u.id = r.created_by`;

/**
 * received: every item has arrived in full (or the warehouse closed it);
 * approved: a payment was approved; otherwise open. A request that reached
 * "received" stays there unless it is reopened.
 */
export async function refreshStatus(db: D1Database, id: number, reopen = false) {
  const r = await first<{ status: string; items: number; missing: number; approved: number }>(
    db,
    `SELECT r.status,
            (SELECT count(*) FROM request_items i WHERE i.request_id = r.id) AS items,
            (SELECT count(*) FROM request_items i WHERE i.request_id = r.id AND i.qty >
               (SELECT coalesce(sum(x.qty), 0) FROM receipts x WHERE x.request_item_id = i.id)) AS missing,
            (SELECT count(*) FROM payments p WHERE p.request_id = r.id AND p.status IN ('approved','paid')) AS approved
       FROM requests r WHERE r.id = ?`,
    id,
  );
  if (!r || (r.status === 'received' && !reopen)) return;
  const status = r.items > 0 && r.missing === 0 ? 'received' : r.approved > 0 ? 'approved' : 'open';
  await run(db, 'UPDATE requests SET status = ? WHERE id = ?', status, id);
}

/** Next free PREFIX-NNN-MM-YYYY for the object and the month of `day`. */
export async function nextNumber(db: D1Database, objectId: number | null, day: string) {
  const o = objectId ? await first<{ prefix: string }>(db, 'SELECT prefix FROM objects WHERE id = ?', objectId) : null;
  const prefix = o?.prefix || 'АС';
  const tail = `-${day.slice(5, 7)}-${day.slice(0, 4)}`;
  const rows = await all<{ number: string }>(
    db, `SELECT number FROM requests WHERE number_lc LIKE ? ESCAPE '\\'`, `${like(prefix).slice(1, -1)}-%${tail}`,
  );
  const used = rows.map((r) => Number(r.number.slice(prefix.length + 1, -tail.length))).filter(Number.isInteger);
  return `${prefix}-${String(Math.max(0, ...used) + 1).padStart(3, '0')}${tail}`;
}

function parseItems(raw: unknown) {
  if (!Array.isArray(raw) || raw.length === 0) bad('required:items');
  return (raw as any[]).slice(0, 300).map((it) => ({
    id: Number.isInteger(it.id) ? (it.id as number) : null,
    name: need(it.name, 'item_name', 300),
    unit: text(it.unit, 30),
    qty: num(it.qty, 'qty', { min: 0 })!,
    spec: text(it.spec, 300),
    place: text(it.place, 200),
    work: text(it.work, 200),
    ordered_by: text(it.ordered_by, 100),
    executor: text(it.executor, 100),
    price: num(it.price, 'price', { optional: true }),
  }));
}

app.get('/', async (c) => {
  const q = text(c.req.query('q'), 80);
  // ?1 is the search text; an empty one matches everything.
  const where = [`(?1 = '' OR r.number_lc LIKE ?1 ESCAPE '\\' OR o.name_lc LIKE ?1 ESCAPE '\\' OR EXISTS
      (SELECT 1 FROM request_items i WHERE i.request_id = r.id AND i.name_lc LIKE ?1 ESCAPE '\\'))`];
  const p: (string | number)[] = [q ? like(q) : ''];
  const add = (sql: string, v: string | number) => { p.push(v); where.push(sql.replace('?', `?${p.length}`)); };
  const status = c.req.query('status');
  if (status === 'open' || status === 'approved' || status === 'received') add('r.status = ?', status);
  if (c.req.query('object_id')) add('r.object_id = ?', Number(c.req.query('object_id')));
  if (c.req.query('from')) add('r.date >= ?', date(c.req.query('from'), 'from')!);
  if (c.req.query('to')) add('r.date <= ?', date(c.req.query('to'), 'to')!);
  const limit = Math.min(Number(c.req.query('limit')) || 50, 200);
  const offset = Math.max(Number(c.req.query('offset')) || 0, 0);
  const w = `WHERE ${where.join(' AND ')}`;
  const from = 'FROM requests r LEFT JOIN objects o ON o.id = r.object_id';
  // First only the ids of this page, then the details (item counts, sums)
  // for those rows alone.
  const ids = await all<{ id: number }>(
    c.env.DB, `SELECT r.id ${from} ${w} ORDER BY r.date DESC, r.id DESC LIMIT ${limit} OFFSET ${offset}`, ...p,
  );
  const rows = ids.length === 0 ? [] : await all<RequestSummary>(
    c.env.DB, `${SUMMARY} WHERE r.id IN (${ids.map((r) => r.id).join(',')}) ORDER BY r.date DESC, r.id DESC`,
  );
  const total = await first<{ n: number }>(c.env.DB, `SELECT count(*) n ${from} ${w}`, ...p);
  return c.json({ rows, total: total!.n });
});

app.get('/next-number', async (c) =>
  c.json({
    number: await nextNumber(c.env.DB, Number(c.req.query('object_id')) || null, date(c.req.query('date'), 'date')!),
  }),
);

export async function detail(db: D1Database, id: number): Promise<RequestDetail | null> {
  const r = await first<RequestSummary>(db, `${SUMMARY} WHERE r.id = ?`, id);
  if (!r) return null;
  const items = await all<RequestItem>(
    db,
    `SELECT i.id, i.pos, i.name, i.unit, i.qty, i.price, i.spec, i.place, i.work, i.ordered_by, i.executor,
            (SELECT coalesce(sum(x.qty), 0) FROM receipts x WHERE x.request_item_id = i.id) AS received
       FROM request_items i WHERE i.request_id = ? ORDER BY i.pos, i.id`,
    id,
  );
  const payments = await all<Payment>(db, `${PAYMENT_SELECT} WHERE p.request_id = ? ORDER BY p.id DESC`, id);
  const receipts = await all<Receipt>(
    db,
    `SELECT x.id, x.date, x.code, x.object_id, NULL AS object, x.request_item_id, x.name, x.unit, x.qty, x.price,
            s.name AS supplier, x.buyer, x.contract_no, x.invoice_no, x.vehicle, x.vehicle_date, x.currency, x.note,
            x.spec_no, x.created_by, cu.login AS created_by_login, cu.name AS created_by_name
       FROM receipts x JOIN request_items i ON i.id = x.request_item_id LEFT JOIN suppliers s ON s.id = x.supplier_id
       LEFT JOIN users cu ON cu.id = x.created_by
      WHERE i.request_id = ? ORDER BY x.date, x.id`,
    id,
  );
  const history = await all<RequestChange>(
    db,
    `SELECT h.id, h.item_id, h.action, h.name, h.changes, h.created_at, u.login AS user_login, u.name AS user_name
       FROM request_changes h LEFT JOIN users u ON u.id = h.user_id
      WHERE h.request_id = ? ORDER BY h.id DESC LIMIT 300`,
    id,
  );
  // The form is signed by the head of the warehouse, the foreman who asked
  // and the project manager.
  const people = await first<{ warehouse: string | null; manager: string | null; author_role: string | null }>(
    db,
    `SELECT (SELECT name FROM users WHERE role = 'admin' AND active = 1 ORDER BY id LIMIT 1) AS warehouse,
            (SELECT name FROM users WHERE role = 'boss' AND active = 1 ORDER BY id LIMIT 1) AS manager,
            (SELECT role FROM users WHERE id = ?) AS author_role`,
    r.created_by,
  );
  const byForeman = people?.author_role === 'foreman' || people?.author_role === 'master' || people?.author_role === 'mechanic';
  // The "Зав Склад" box shows the head of the warehouse (the active admin) first,
  // then whoever filed the request, whatever their role.
  const author = r.created_by_name && r.created_by_name !== people?.warehouse ? r.created_by_name : '';
  const signers = {
    warehouse: [people?.warehouse, author].filter(Boolean).join(', '),
    // The person who actually ordered the material (picked in the form) signs;
    // the author's account name is only a fallback for foreman-type authors.
    foreman: items.find((i) => i.ordered_by)?.ordered_by ?? (byForeman ? r.created_by_name : '') ?? '',
    manager: people?.manager ?? '',
  };
  return { ...r, items, payments, files: await filesOf(db, id), receipts, history, signers };
}

/** Reads a photo of a supplier list into request lines; the warehouse keeper checks them before saving. */
app.post('/parse-photo', writers, async (c) => {
  const b = await c.req.json();
  const image = typeof b.image === 'string' ? b.image : '';
  const m = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.exec(image);
  if (!m) bad('invalid:image');
  if (image.length > 8_000_000) bad('too_large:image');
  const ai: any = await c.env.AI.run(PHOTO_MODEL as any, {
    messages: [{ role: 'user', content: [{ type: 'text', text: PHOTO_PROMPT }, { type: 'image_url', image_url: { url: image } }] }],
    max_tokens: 4000,
  } as any);
  const answer = String(ai?.response ?? ai?.result?.response ?? '');
  return c.json({ items: parsePhotoItems(answer) });
});

// Every change of every request, newest first: the history menu page.
app.get('/changes', async (c) =>
  c.json(
    await all<RequestChange>(
      c.env.DB,
      `SELECT h.id, h.request_id, r.number AS request_number, h.item_id, h.action, h.name, h.changes, h.created_at,
              u.login AS user_login, u.name AS user_name
         FROM request_changes h LEFT JOIN requests r ON r.id = h.request_id LEFT JOIN users u ON u.id = h.user_id
        ORDER BY h.id DESC LIMIT 300`,
    ),
  ),
);

app.get('/:id', async (c) => {
  const d = await detail(c.env.DB, Number(c.req.param('id')));
  return d ? c.json(d) : bad('not_found', 404);
});

app.post('/', writers, async (c) => {
  const b = await c.req.json();
  const day = date(b.date, 'date')!;
  const objectId = b.object_id ? Number(b.object_id) : await refId(c.env.DB, 'objects', b.object);
  if (!objectId) bad('required:object');
  const items = parseItems(b.items);
  const custom = text(b.number, 40);
  // Two people may press "save" together: on a clash take the next number.
  for (let attempt = 0; ; attempt++) {
    const number = custom || (await nextNumber(c.env.DB, objectId, day));
    try {
      const res = await run(
        c.env.DB, 'INSERT INTO requests (number, number_lc, date, object_id, note, created_by) VALUES (?, ?, ?, ?, ?, ?)',
        number, lc(number), day, objectId, text(b.note, 500), c.get('user').id,
      );
      const id = res.meta.last_row_id;
      await insertItems(c.env.DB, id, items, 1, c.get('user').id);
      const obj = await objectName(c.env.DB, objectId);
      notify(c, `Янги заявка ${number}\nОбъект: ${obj}\nКим: ${c.get('user').name}`);
      return c.json({ id, number });
    } catch (e) {
      if (!String(e).includes('UNIQUE')) throw e;
      if (custom || attempt >= 4) bad('number_taken', 409);
    }
  }
});

type Item = ReturnType<typeof parseItems>[number];
const insertItems = (db: D1Database, requestId: number, items: Item[], firstPos: number, userId: number) =>
  batch(
    db,
    items.flatMap((it, i) => [
      db.prepare(
        `INSERT INTO request_items (request_id, pos, name, name_lc, unit, qty, price, spec, place, work, ordered_by, executor, created_by, updated_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(requestId, firstPos + i, it.name, lc(it.name), it.unit, it.qty, it.price, it.spec, it.place, it.work, it.ordered_by, it.executor, userId, userId),
      historyRow(db, requestId, null, 'add', it.name, diffFields(null, it as unknown as Record<string, unknown>, ITEM_FIELDS), userId),
    ]),
  );

app.put('/:id', writers, async (c) => {
  const id = Number(c.req.param('id'));
  const b = await c.req.json();
  const old = await detail(c.env.DB, id);
  if (!old) return bad('not_found', 404);
  if (!mayChange(c.get('user'), old)) bad('forbidden', 403);
  const day = date(b.date, 'date')!;
  const number = need(b.number, 'number', 40);
  const objectId = Number(b.object_id) || bad('required:object');
  const items = parseItems(b.items);
  if (await first(c.env.DB, 'SELECT 1 FROM requests WHERE number = ? AND id != ?', number, id)) bad('number_taken', 409);
  const keep = new Set(items.map((i) => i.id).filter((x) => x !== null));
  // A line that already has receipts cannot be removed.
  if (old.items.some((i) => !keep.has(i.id) && i.received > 0)) bad('item_has_receipts', 409);
  const db = c.env.DB;
  const user = c.get('user').id;
  const known = new Set(old.items.map((i) => i.id));
  const oldById = new Map(old.items.map((i) => [i.id, i]));
  const header = diffFields(
    old as unknown as Record<string, unknown>,
    { number, date: day, object_id: objectId, note: text(b.note, 500) },
    HEADER_FIELDS,
  );
  const history: D1PreparedStatement[] = [];
  if (Object.keys(header).length > 0) history.push(historyRow(db, id, null, 'edit', number, header, user));
  for (const i of old.items.filter((i) => !keep.has(i.id))) {
    history.push(historyRow(db, id, i.id, 'delete', i.name, diffFields(i as unknown as Record<string, unknown>, null, ITEM_FIELDS), user));
  }
  const saves: D1PreparedStatement[] = [];
  items.forEach((it, idx) => {
    if (it.id !== null && known.has(it.id)) {
      const before = oldById.get(it.id)!;
      const changes = diffFields(before as unknown as Record<string, unknown>, it as unknown as Record<string, unknown>, ITEM_FIELDS);
      saves.push(
        db.prepare(
          `UPDATE request_items SET pos = ?, name = ?, name_lc = ?, unit = ?, qty = ?, price = ?, spec = ?, place = ?, work = ?,
                  ordered_by = ?, executor = ?, updated_by = ? WHERE id = ?`,
        ).bind(idx + 1, it.name, lc(it.name), it.unit, it.qty, it.price, it.spec, it.place, it.work, it.ordered_by, it.executor, user, it.id),
      );
      if (Object.keys(changes).length > 0) history.push(historyRow(db, id, it.id, 'edit', it.name, changes, user));
    } else {
      saves.push(
        db.prepare(
          `INSERT INTO request_items (request_id, pos, name, name_lc, unit, qty, price, spec, place, work, ordered_by, executor, created_by, updated_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).bind(id, idx + 1, it.name, lc(it.name), it.unit, it.qty, it.price, it.spec, it.place, it.work, it.ordered_by, it.executor, user, user),
      );
      history.push(historyRow(db, id, null, 'add', it.name, diffFields(null, it as unknown as Record<string, unknown>, ITEM_FIELDS), user));
    }
  });
  await batch(db, [
    db.prepare('UPDATE requests SET number = ?, number_lc = ?, date = ?, object_id = ?, note = ? WHERE id = ?')
      .bind(number, lc(number), day, objectId, text(b.note, 500), id),
    ...old.items.filter((i) => !keep.has(i.id)).map((i) => db.prepare('DELETE FROM request_items WHERE id = ?').bind(i.id)),
    ...saves,
    ...history,
  ]);
  await refreshStatus(db, id, old.status !== 'received');
  return c.json({ ok: true });
});

// Removing a request with payments or receipts is for administrators.
app.delete('/:id', writers, async (c) => {
  const id = Number(c.req.param('id'));
  const d = await detail(c.env.DB, id);
  if (!d) return bad('not_found', 404);
  if (!mayChange(c.get('user'), d)) bad('forbidden', 403);
  const used = d.payments.length > 0 || d.items.some((i) => i.received > 0);
  if (used && c.get('user').role !== 'admin') bad('request_in_use', 409);
  await run(c.env.DB, 'DELETE FROM file_parts WHERE file_id IN (SELECT id FROM files WHERE request_id = ?)', id);
  await run(c.env.DB, 'DELETE FROM request_changes WHERE request_id = ?', id);
  await run(c.env.DB, 'DELETE FROM requests WHERE id = ?', id);
  notify(c, `Заявка ${d.number} ўчирилди\nКим: ${c.get('user').name}`);
  return c.json({ ok: true });
});

// Goods arrived: every line becomes a row in the receipts journal.
app.post('/:id/receive', only('warehouse'), async (c) => {
  const id = Number(c.req.param('id'));
  const b = await c.req.json();
  const d = await detail(c.env.DB, id);
  if (!d) return bad('not_found', 404);
  const day = date(b.date, 'date')!;
  const supplier = text(b.supplier, 200);
  const supplierId = await refId(c.env.DB, 'suppliers', supplier);
  const byId = new Map(d.items.map((i) => [i.id, i]));
  const lines = (Array.isArray(b.lines) ? (b.lines as any[]) : [])
    .map((l) => ({
      item: byId.get(Number(l.item_id)), qty: num(l.qty, 'qty', { optional: true }), price: num(l.price, 'price', { optional: true }),
      large: l.large ? 1 : 0,
    }))
    .filter((l) => l.qty !== null && l.qty > 0);
  if (lines.length === 0) bad('required:lines');
  if (lines.some((l) => !l.item)) bad('invalid:item');
  const db = c.env.DB;
  const user = c.get('user').id;
  await batch(
    db,
    lines.flatMap((l) => [
      db.prepare(
        `INSERT INTO receipts (search, date, code, object_id, request_item_id, name, unit, qty, price, supplier_id,
                               buyer, contract_no, invoice_no, vehicle, vehicle_date, note, created_by, large, spec_no)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        lc(`${l.item!.name} ${d.number} ${supplier}`), day, d.number, d.object_id, l.item!.id, l.item!.name, l.item!.unit, l.qty, l.price, supplierId,
        l.item!.executor, text(b.contract_no, 100), text(b.invoice_no, 100), text(b.vehicle, 100),
        date(b.vehicle_date, 'vehicle_date', true), text(b.note, 300), user, l.large, text(b.spec_no, 60),
      ),
      historyRow(db, id, l.item!.id, 'receive', l.item!.name, { qty: [null, l.qty] }, user),
    ]),
  );
  await refreshStatus(db, id);
  const sum = lines.reduce((a, l) => a + (l.qty ?? 0) * (l.price ?? 0), 0);
  const obj = await objectName(db, d.object_id);
  notify(c, `Приход: заявка ${d.number}\nОбъект: ${obj}\nПоставщик: ${supplier || '—'}\nПозиций: ${lines.length}\nСумма: ${Math.round(sum)}\nКим: ${c.get('user').name}`);
  return c.json({ ok: true, created: lines.length });
});

// Close a request that will not be delivered in full, or reopen it.
app.post('/:id/close', only('warehouse'), async (c) => {
  const res = await run(c.env.DB, `UPDATE requests SET status = 'received' WHERE id = ?`, Number(c.req.param('id')));
  return res.meta.changes ? c.json({ ok: true }) : bad('not_found', 404);
});

app.post('/:id/reopen', only('warehouse'), async (c) => {
  await run(c.env.DB, `UPDATE requests SET status = 'open' WHERE id = ?`, Number(c.req.param('id')));
  await refreshStatus(c.env.DB, Number(c.req.param('id')), true);
  return c.json({ ok: true });
});

export default app;
