import { HTTPException } from 'hono/http-exception';
import { ROLES, type Role, type User } from '../shared/types';

export type Env = {
  Bindings: { DB: D1Database; ASSETS: Fetcher; OMBOR?: D1Database };
  Variables: { user: User };
};

type P = string | number | null;

export const all = async <T>(db: D1Database, sql: string, ...p: P[]) =>
  (await db.prepare(sql).bind(...p).all<T>()).results;

export const first = <T>(db: D1Database, sql: string, ...p: P[]) =>
  db.prepare(sql).bind(...p).first<T>();

export const run = (db: D1Database, sql: string, ...p: P[]) => db.prepare(sql).bind(...p).run();

/** D1 allows a limited number of statements per batch; send them in chunks. */
export async function batch(db: D1Database, stmts: D1PreparedStatement[]) {
  for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
}

export const bad = (code: string, status: 400 | 401 | 403 | 404 | 409 | 429 = 400): never => {
  throw new HTTPException(status, { message: code });
};

// --- input parsing -------------------------------------------------------

export const text = (v: unknown, max = 300) =>
  (typeof v === 'string' || typeof v === 'number' ? String(v) : '').trim().replace(/\s+/g, ' ').slice(0, max);

export function need(v: unknown, field: string, max = 300) {
  const s = text(v, max);
  if (!s) bad(`required:${field}`);
  return s;
}

export function num(v: unknown, field: string, opts: { min?: number; optional?: boolean } = {}): number | null {
  if ((v === null || v === undefined || v === '') && opts.optional) return null;
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/\s/g, '').replace(',', '.'));
  if (v === null || v === undefined || v === '' || !Number.isFinite(n) || n < (opts.min ?? 0)) bad(`invalid:${field}`);
  return n;
}

export function date(v: unknown, field: string, optional = false) {
  const s = text(v, 10);
  if (!s && optional) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) bad(`invalid:${field}`);
  return s;
}

export const id = (v: unknown, field: string, optional = false): number | null => {
  if ((v === null || v === undefined || v === '') && optional) return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) bad(`invalid:${field}`);
  return n;
};

export const isRole = (v: unknown): v is Role => ROLES.includes(v as Role);

/** Lower-cases in JavaScript, which (unlike SQLite) handles Cyrillic. */
export const lc = (s: string) => s.toLowerCase();

/** A LIKE pattern for the lower-cased columns. */
export const like = (q: string) => `%${lc(q).replace(/[\\%_]/g, '\\$&')}%`;

export const setting = async (db: D1Database, key: string) =>
  (await first<{ value: string }>(db, 'SELECT value FROM settings WHERE key = ?', key))?.value ?? '';
