import type { MiddlewareHandler } from 'hono';
import type { Env } from './db';

/** Diesel lines of the Ombor app's subcontract warehouse: what was put into it. */
const OMBOR_DIESEL = `
  SELECT m.id, m.date, m.qty, s.name AS sub, o.name AS object
    FROM subcontractor_movements m
    JOIN subcontractor_objects o ON o.id = m.object_id
    JOIN subcontractors s ON s.id = o.subcontractor_id
   WHERE m.kind = 'in' AND m.qty > 0
     AND (m.name_lc LIKE '%диз%' OR m.name_lc LIKE '%солярк%' OR m.name_lc LIKE '%dizel%' OR m.name_lc LIKE '%diesel%')`;

type Line = { id: number; date: string; qty: number; sub: string; object: string };
const NOTE = 'Омбор · субподряд';
const EVERY_MS = 60_000;

/**
 * Makes this app hold, for every Ombor subcontract diesel line, one receipt and
 * one approved issue of the same litres (so the stock does not move), and
 * nothing for lines that are gone. Returns how many lines Ombor has.
 */
export async function syncOmbor(env: { DB: D1Database; OMBOR?: D1Database }): Promise<number> {
  if (!env.OMBOR) return 0;
  let lines: Line[];
  try {
    lines = (await env.OMBOR.prepare(OMBOR_DIESEL).all<Line>()).results;
  } catch {
    return 0; // Ombor has no subcontract warehouse (yet).
  }
  const db = env.DB;
  const fuel = await db.prepare(`SELECT id FROM products WHERE kind = 'fuel' ORDER BY active DESC, id LIMIT 1`).first<{ id: number }>();
  if (!fuel) return lines.length;

  // Objects are matched by name; one the fuel app does not know yet is added.
  const objects = new Map<string, number>();
  for (const name of new Set(lines.map((l) => l.object.trim()).filter(Boolean))) {
    const key = name.toLowerCase();
    await db.prepare('INSERT OR IGNORE INTO objects (name, name_lc) VALUES (?, ?)').bind(name, key).run();
    objects.set(key, (await db.prepare('SELECT id FROM objects WHERE name_lc = ?').bind(key).first<{ id: number }>())!.id);
  }

  const have = new Map(
    (await db.prepare(`SELECT src, date, qty, supplier FROM receipts WHERE src LIKE 'sub:%'`).all<{ src: string; date: string; qty: number; supplier: string }>())
      .results.map((r) => [r.src, r]),
  );
  const haveIssues = new Map(
    (await db.prepare(`SELECT src, date, qty, recipient, object_id FROM entries WHERE src LIKE 'sub:%'`)
      .all<{ src: string; date: string; qty: number; recipient: string; object_id: number | null }>()).results.map((e) => [e.src, e]),
  );
  const stmts: D1PreparedStatement[] = [];
  const keep = new Set<string>();
  for (const l of lines) {
    const src = `sub:${l.id}`;
    keep.add(src);
    const recipient = `${l.sub} — субподряд`;
    const objectId = objects.get(l.object.trim().toLowerCase()) ?? null;
    const r = have.get(src);
    if (!r) {
      stmts.push(db.prepare(`INSERT INTO receipts (product_id, date, qty, supplier, note, src) VALUES (?, ?, ?, ?, ?, ?)`)
        .bind(fuel.id, l.date, l.qty, l.sub, NOTE, src));
    } else if (r.date !== l.date || r.qty !== l.qty || r.supplier !== l.sub) {
      stmts.push(db.prepare('UPDATE receipts SET date = ?, qty = ?, supplier = ? WHERE src = ?').bind(l.date, l.qty, l.sub, src));
    }
    const e = haveIssues.get(src);
    if (!e) {
      stmts.push(db.prepare(
        `INSERT INTO entries (kind, product_id, date, recipient, object_id, qty, note, status, decided_at, src)
         VALUES ('issue', ?, ?, ?, ?, ?, ?, 'approved', datetime('now'), ?)`,
      ).bind(fuel.id, l.date, recipient, objectId, l.qty, NOTE, src));
    } else if (e.date !== l.date || e.qty !== l.qty || e.recipient !== recipient || e.object_id !== objectId) {
      stmts.push(db.prepare('UPDATE entries SET date = ?, qty = ?, recipient = ?, object_id = ? WHERE src = ?')
        .bind(l.date, l.qty, recipient, objectId, src));
    }
  }
  for (const src of have.keys()) if (!keep.has(src)) stmts.push(db.prepare('DELETE FROM receipts WHERE src = ?').bind(src));
  for (const src of haveIssues.keys()) if (!keep.has(src)) stmts.push(db.prepare('DELETE FROM entries WHERE src = ?').bind(src));
  if (stmts.length) await db.batch(stmts);
  return lines.length;
}

/** Brings Ombor's subcontract diesel in at most once a minute, when someone opens the app. */
export const omborLink: MiddlewareHandler<Env> = async (c, next) => {
  if (c.req.method === 'GET' && c.env.OMBOR) {
    const now = Date.now();
    const last = Number((await c.env.DB.prepare(`SELECT value FROM settings WHERE key = 'ombor_synced_at'`).first<{ value: string }>())?.value ?? 0);
    if (now - last >= EVERY_MS) {
      // Claim the turn first, so two screens opening at once do not both write.
      const claim = await c.env.DB.prepare(`UPDATE settings SET value = ? WHERE key = 'ombor_synced_at' AND value = ?`).bind(String(now), String(last)).run();
      if (claim.meta.changes) {
        try {
          await syncOmbor(c.env);
        } catch (err) {
          console.error('ombor link', err);
        }
      }
    }
  }
  await next();
};
