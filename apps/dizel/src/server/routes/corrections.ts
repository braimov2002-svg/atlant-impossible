import { Hono } from 'hono';
import type { Correction } from '../../shared/types';
import { can } from '../auth';
import { all, bad, first, need, type Env } from '../db';

export type Target = 'entry' | 'receipt' | 'count';
const TABLE: Record<Target, string> = { entry: 'entries', receipt: 'receipts', count: 'counts' };

/** What staff may change after a record was saved, and how each value is read. */
export const FIELDS: Record<Target, string[]> = {
  entry: ['date', 'product_id', 'machine_id', 'driver_id', 'recipient', 'object_id', 'meter_start', 'meter_end', 'hours', 'qty', 'note'],
  receipt: ['date', 'product_id', 'qty', 'supplier', 'price', 'invoice', 'note'],
  count: ['date', 'product_id', 'qty', 'note'],
};
const TEXT = new Set(['recipient', 'note', 'supplier', 'invoice', 'date']);
const NULLABLE = new Set(['machine_id', 'driver_id', 'object_id', 'meter_start', 'meter_end', 'hours', 'price']);

function value(field: string, v: unknown) {
  if (TEXT.has(field)) {
    const s = String(v ?? '').trim().slice(0, 500);
    if (field === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(s)) bad('invalid:date');
    return s;
  }
  if ((v === null || v === '') && NULLABLE.has(field)) return null;
  const n = Number(String(v).replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) bad(`invalid:${field}`);
  return n;
}

/** Changes a saved record and writes who, when, why and the values before and after. */
export async function correct(db: D1Database, userId: number, target: Target, rid: number, changes: unknown, reasonIn: unknown) {
  const reason = need(reasonIn, 'reason', 500);
  const cur = await first<Record<string, unknown>>(db, `SELECT * FROM ${TABLE[target]} WHERE id = ?`, rid);
  if (!cur) bad('not_found', 404);
  const diff: Record<string, [unknown, unknown]> = {};
  for (const [k, v] of Object.entries(typeof changes === 'object' && changes ? changes : {})) {
    if (!FIELDS[target].includes(k)) continue;
    const nv = value(k, v);
    if (nv !== cur![k]) diff[k] = [cur![k], nv];
  }
  if (!Object.keys(diff).length) bad('no_changes');
  const keys = Object.keys(diff);
  await db.batch([
    db.prepare(`UPDATE ${TABLE[target]} SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`)
      .bind(...keys.map((k) => diff[k][1] as string | number | null), rid),
    db.prepare('INSERT INTO corrections (target, target_id, action, changes, reason, user_id) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(target, rid, 'edit', JSON.stringify(diff), reason, userId),
  ]);
}

/** Removes a saved record, keeping a full copy of it in the history. */
export async function remove(db: D1Database, userId: number, target: Target, rid: number, reasonIn: unknown) {
  const reason = need(reasonIn, 'reason', 500);
  const cur = await first<Record<string, unknown>>(db, `SELECT * FROM ${TABLE[target]} WHERE id = ?`, rid);
  if (!cur) bad('not_found', 404);
  const copy = Object.fromEntries(FIELDS[target].map((k) => [k, [cur![k], null]]));
  await db.batch([
    db.prepare(`DELETE FROM ${TABLE[target]} WHERE id = ?`).bind(rid),
    db.prepare(`DELETE FROM photos WHERE target = ? AND target_id = ?`).bind(target, rid),
    db.prepare('INSERT INTO corrections (target, target_id, action, changes, reason, user_id) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(target, rid, 'delete', JSON.stringify(copy), reason, userId),
  ]);
}

/** The history list. */
const app = new Hono<Env>();
app.get('/', can('corrections'), async (c) => {
  const t = c.req.query('target');
  const tid = Number(c.req.query('target_id')) || null;
  const where: string[] = [];
  const p: (string | number)[] = [];
  if (t === 'entry' || t === 'receipt' || t === 'count') where.push('k.target = ?') && p.push(t);
  if (tid) where.push('k.target_id = ?') && p.push(tid);
  const rows = await all<Omit<Correction, 'changes'> & { changes: string }>(
    c.env.DB,
    `SELECT k.id, k.target, k.target_id, k.action, k.changes, k.reason, u.name AS user, k.created_at
       FROM corrections k LEFT JOIN users u ON u.id = k.user_id
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY k.id DESC LIMIT 500`,
    ...p,
  );
  return c.json(rows.map((r) => ({ ...r, changes: JSON.parse(r.changes) })));
});
export default app;

/** Adds `PATCH /:id/correct` and staff `DELETE /:id` (with a reason) to a record's routes. */
export function correctable(app: Hono<Env>, target: Target) {
  app.patch('/:id/correct', can('corrections'), async (c) => {
    const b = await c.req.json();
    await correct(c.env.DB, c.get('user').id, target, Number(c.req.param('id')), b.changes, b.reason);
    return c.json({ ok: true });
  });
  if (target !== 'entry') {
    app.delete('/:id', can('corrections'), async (c) => {
      const b = await c.req.json().catch(() => ({}));
      await remove(c.env.DB, c.get('user').id, target, Number(c.req.param('id')), (b as any).reason);
      return c.json({ ok: true });
    });
  }
}

