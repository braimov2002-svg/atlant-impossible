import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { isDay } from '../shared/dates';
import type { Lang } from '../shared/names';
import { UNSEEN } from '../shared/profile';
import type { Role } from '../shared/types';

export type Bindings = {
  DB: D1Database;
  ASSETS: Fetcher;
  /** Documents go here instead of the database once R2 is switched on. */
  FILES?: R2Bucket;
  /** Cloudflare's own mail sending (needs a domain in the account). */
  EMAIL?: SendEmail;
  /** 32 random bytes in base64: every document and personal detail is encrypted with it. */
  FILE_KEY?: string;
  /** Lets the owner create the first admin; ignored once there is one. */
  SETUP_CODE?: string;
  VAPID_PUBLIC?: string;
  VAPID_PRIVATE?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  RESEND_API_KEY?: string;
  /** 'ApplyFuture <xabar@domen.uz>' */
  MAIL_FROM?: string;
  /** Without a domain: a Gmail address and an "app password" for it (see gmail.ts). */
  GMAIL_USER?: string;
  GMAIL_PASSWORD?: string;
  /** Mail to <anything>@INBOX_DOMAIN arrives in src/server/inbox.ts. */
  INBOX_DOMAIN?: string;
};
/** The signed-in person, as every route sees them. */
export interface User {
  id: number;
  email: string;
  email_verified: number;
  name: string;
  role: Role;
  lang: Lang;
  consent_version: string | null;
}
/** size: how large the database was when the person was looked up. pass: what the phone app is given to keep when somebody signs in there. */
export type Env = { Bindings: Bindings; Variables: { user: User; size: number; pass?: { key: string; mark?: string } } };
export type Ctx = Context<Env>;

export type P = string | number | null;

export const all = async <T>(db: D1Database, sql: string, ...p: P[]) =>
  (await db.prepare(sql).bind(...p).all<T>()).results;

export const first = <T>(db: D1Database, sql: string, ...p: P[]) => db.prepare(sql).bind(...p).first<T>();

export const run = (db: D1Database, sql: string, ...p: P[]) => db.prepare(sql).bind(...p).run();

export const stmt = (db: D1Database, sql: string, ...p: P[]) => db.prepare(sql).bind(...p);

/** Stops the request with a code the screens have a sentence for (src/client/i18n/errors.ts). */
export const bad = (code: string, status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 503 = 400): never => {
  throw new HTTPException(status, { message: code });
};
/** The same with facts for the screen: { error: 'blocked', blocks: [...] }. */
export const badWith = (code: string, status: 400 | 409, more: Record<string, unknown>): never => {
  throw new HTTPException(status, { message: code, res: Response.json({ error: code, ...more }, { status }) });
};

/**
 * Work that may go on after the answer is sent (push, mail). Where there is no
 * request to outlive (tests), it is simply waited for.
 */
export async function later(c: Ctx, work: Promise<unknown>) {
  const safe = work.catch((err) => console.error('later', err));
  let ctx: { waitUntil(p: Promise<unknown>): void } | null = null;
  try {
    ctx = c.executionCtx;
  } catch {
    // no context outside a Worker
  }
  if (ctx) ctx.waitUntil(safe);
  else await safe;
}

// --- input ---------------------------------------------------------------

export type Body = Record<string, unknown>;
/** The JSON object sent by the client; anything else is refused. */
export async function body(c: Ctx): Promise<Body> {
  const b = await c.req.json().catch(() => null);
  if (!b || typeof b !== 'object' || Array.isArray(b)) bad('bad_json');
  return b as Body;
}

/**
 * Sent once more because no answer came: `tried` tells how many seconds ago it was sent first (useAction in client/data.ts).
 * The moment for datetime('now', ?) since when it may have arrived all the same; a minute more, for lines as slow as that.
 */
export const triedSince = (b: Body) => (typeof b.tried === 'number' && b.tried >= 0 ? `-${Math.ceil(b.tried) + 60} seconds` : null);

/** The beginning of a text, never ending in half an emoji. */
export const cut = (s: string, max: number) => s.slice(0, max).replace(/[\ud800-\udbff]$/, '');

/** Only gaps, joiners and signs without a shape: whoever reads it sees an empty line, so it is one. */
const seen = (s: string) => (/[^\s\p{Default_Ignorable_Code_Point}\u2800]/u.test(s) ? s : '');

export const text = (v: unknown, max = 300) =>
  seen(cut((typeof v === 'string' || typeof v === 'number' ? String(v) : '').replace(UNSEEN, '').trim().replace(/\s+/g, ' '), max));

/** Text that keeps its line breaks (messages, notes). */
export const longText = (v: unknown, max = 4000) =>
  seen(cut((typeof v === 'string' ? v : '').replace(UNSEEN, '').replace(/\r\n?/g, '\n').replace(/[^\S\n]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim(), max));

export function need(v: unknown, field: string, max = 300) {
  const s = text(v, max);
  if (!s) bad(`required:${field}`);
  return s;
}

/** A day, or null when it is empty. */
export function day(v: unknown, field: string): string | null {
  const s = text(v, 10);
  if (!s) return null;
  if (!isDay(s)) bad(`invalid:${field}`);
  return s;
}

export const idOf = (v: unknown): number => {
  const n = typeof v === 'string' || typeof v === 'number' ? Number(v) : 0;
  if (!Number.isInteger(n) || n <= 0) bad('not_found', 404);
  return n;
};
/** The number in the address, like /documents/:id. */
export const paramId = (c: Ctx, name = 'id') => idOf(c.req.param(name));

/** A link that is safe to show as a link: http(s) only. */
export function link(v: unknown, field: string): string {
  const s = text(v, 500);
  if (!s) return '';
  try {
    if (/^https?:$/.test(new URL(s).protocol)) return s;
  } catch {
    // falls through
  }
  return bad(`invalid:${field}`);
}

export const parse = <T>(json: string | null | undefined, other: T): T => {
  if (!json) return other;
  try {
    return JSON.parse(json) as T;
  } catch {
    return other;
  }
};

/** 'YYYY-MM-DD HH:MM:SS' as SQLite's datetime('now') writes it. */
export const stamp = (at = new Date()) => at.toISOString().slice(0, 19).replace('T', ' ');
