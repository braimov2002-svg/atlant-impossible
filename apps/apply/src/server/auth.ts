// Passwords, sessions and the guards in front of the routes.
import type { MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { CONSENT_VERSION, type Role } from '../shared/types';
import { fromHex, randomToken, sha256, toHex } from './crypto';
import { bad, first, run, stmt, type Ctx, type Env, type User } from './db';

const COOKIE = 'apply_s';
/** Days a session lasts after its last use: students stay signed in, staff see other people's papers. */
const DAYS = { student: 90, staff: 14, admin: 14 } as const satisfies Record<Role, number>;
const ROUNDS = 100_000; // the most Workers allow for PBKDF2

export async function hashPassword(password: string, saltHex?: string) {
  const salt = saltHex ? fromHex(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS }, key, 256);
  return { hash: toHex(new Uint8Array(bits)), salt: toHex(salt) };
}

/** Takes the same time whether the account has a password, or exists, or not. */
export async function checkPassword(password: unknown, hash: string | null | undefined, salt: string | null | undefined) {
  const got = (await hashPassword(typeof password === 'string' ? password.slice(0, 200) : '', salt || '00'.repeat(16))).hash;
  const want = hash || '0'.repeat(64);
  let diff = got.length ^ want.length;
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ want.charCodeAt(i % want.length);
  return diff === 0 && !!hash && !!salt;
}

export function validPassword(p: unknown): string {
  if (typeof p !== 'string' || p.length < 8 || p.length > 200) bad('password_short');
  return p as string;
}

/** Lower case, trimmed; refuses what cannot be an address. */
export function validEmail(v: unknown): string {
  const s = typeof v === 'string' ? v.trim().toLowerCase() : '';
  if (!s) bad('required:email');
  if (s.length > 200 || !/^[^\s@<>()",;:\\]+@[^\s@<>()",;:\\]+\.[^\s@<>()",;:\\.]{2,}$/.test(s)) bad('invalid:email');
  return s;
}

const cookie = (c: Ctx, days: number) =>
  ({ httpOnly: true, sameSite: 'Lax', secure: new URL(c.req.url).protocol === 'https:', path: '/', maxAge: days * 86400 }) as const;

export async function startSession(c: Ctx, user: { id: number; role: Role }) {
  const token = randomToken();
  const days = DAYS[user.role];
  const db = c.env.DB;
  await db.batch([
    stmt(db, `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, datetime('now', '+${days} days'))`, await sha256(token), user.id),
    stmt(db, `DELETE FROM sessions WHERE expires_at < datetime('now')`),
    stmt(db, `UPDATE users SET seen_at = datetime('now') WHERE id = ?`, user.id),
  ]);
  setCookie(c, COOKIE, token, cookie(c, days));
}

export async function endSession(c: Ctx) {
  const token = getCookie(c, COOKIE);
  if (token) await run(c.env.DB, 'DELETE FROM sessions WHERE token_hash = ?', await sha256(token));
  deleteCookie(c, COOKIE, { path: '/' });
}

/** Signs the person out everywhere else: the session making this request stays. For a batch. */
export async function otherSessions(c: Ctx, userId: number): Promise<D1PreparedStatement> {
  const token = getCookie(c, COOKIE);
  return stmt(c.env.DB, 'DELETE FROM sessions WHERE user_id = ? AND token_hash != ?', userId, token ? await sha256(token) : '');
}
export const endOtherSessions = async (c: Ctx, userId: number) => void (await (await otherSessions(c, userId)).run());

export async function currentUser(c: Ctx): Promise<User | null> {
  const token = getCookie(c, COOKIE);
  if (!token) return null;
  const hash = await sha256(token);
  const row = await first<User & { stale: number }>(
    c.env.DB,
    `SELECT u.id, u.email, u.email_verified, u.name, u.role, u.lang, u.consent_version, (s.renewed_at < datetime('now', '-1 day')) AS stale
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > datetime('now') AND u.active = 1`,
    hash,
  );
  if (!row) return null;
  const { stale, ...user } = row;
  if (stale) {
    const days = DAYS[user.role];
    await c.env.DB.batch([
      stmt(c.env.DB, `UPDATE sessions SET expires_at = datetime('now', '+${days} days'), renewed_at = datetime('now') WHERE token_hash = ?`, hash),
      stmt(c.env.DB, `UPDATE users SET seen_at = datetime('now') WHERE id = ?`, user.id),
    ]);
    setCookie(c, COOKIE, token, cookie(c, days));
  }
  return user;
}

/** Every call after this needs a signed-in, active user. */
export const signedIn: MiddlewareHandler<Env> = async (c, next) => {
  const user = await currentUser(c);
  if (!user) bad('unauthorized', 401);
  c.set('user', user!);
  await next();
};

/** A student must have agreed to the current privacy text before anything is stored. */
export const agreed: MiddlewareHandler<Env> = async (c, next) => {
  const me = c.get('user');
  if (me.role === 'student' && me.consent_version !== CONSENT_VERSION) bad('consent', 403);
  await next();
};

export const only =
  (...roles: Role[]): MiddlewareHandler<Env> =>
  async (c, next) => {
    if (!roles.includes(c.get('user').role)) bad('forbidden', 403);
    await next();
  };
export const staffOnly = only('staff', 'admin');
export const adminOnly = only('admin');
export const studentOnly = only('student');

/** Browsers send Origin on writes; a write started from another site is refused. */
export const sameOrigin: MiddlewareHandler<Env> = async (c, next) => {
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
    const origin = c.req.header('origin');
    if (origin && (origin === 'null' || new URL(origin).host !== new URL(c.req.url).host)) bad('forbidden', 403);
    if (!origin && c.req.header('sec-fetch-site') === 'cross-site') bad('forbidden', 403);
  }
  await next();
};

/** One home has one IPv4 address but endless IPv6 ones: of those only the first half counts. */
export function placeOf(ip: string) {
  if (!ip.includes(':')) return ip;
  if (ip.includes('.')) return ip.slice(ip.lastIndexOf(':') + 1);
  const [head, tail] = ip.toLowerCase().split('::').map((s) => (s ? s.split(':') : []));
  const all = tail ? [...head, ...Array<string>(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail] : head;
  return all.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':');
}
/** Who is asking, for counting tries: never stored in readable form. */
export const callerKey = async (c: Ctx, what: string) => `${what}:${(await sha256(placeOf(c.req.header('cf-connecting-ip') ?? 'local'))).slice(0, 32)}`;
