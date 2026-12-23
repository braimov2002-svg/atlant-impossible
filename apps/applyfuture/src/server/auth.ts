// Passwords, sessions and the guards in front of the routes.
import type { MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { passwordProblem } from '../shared/limits';
import { CONSENT_VERSION, type Role } from '../shared/types';
import { countStmt, lookedAfter } from './access';
import { canSeal, fromHex, openText, randomToken, sealText, sha256, toHex } from './crypto';
import { bad, first, run, stmt, type Ctx, type Env, type User } from './db';

const secure = (c: Ctx) => new URL(c.req.url).protocol === 'https:';
/** __Host-: another site under the same domain cannot plant one of its own. Browsers take such a name only over https. */
const nameFor = (c: Ctx) => (secure(c) ? '__Host-apply_s' : 'apply_s');

/**
 * The phone app (apps/applyfuture-mobile) has its screens inside; for them this server is another site. It shows the key of
 * its session in a header. Cookies count for nothing in its calls: no page that looks like it can use somebody's session.
 */
const PHONE = ['https://localhost', 'capacitor://localhost'];
/** The origin of the phone app's screens when they are asking, null for everybody else. */
export function phoneOrigin(c: Ctx): string | null {
  const origin = c.req.header('origin');
  if (!origin || origin === new URL(c.req.url).origin) return null;
  // Without https there are only our own computers and tests.
  return PHONE.includes(origin) || (!secure(c) && /^http:\/\/localhost(:\d+)?$/.test(origin)) ? origin : null;
}
const tokenOf = (c: Ctx) => (phoneOrigin(c) ? /^Bearer ([\w-]+)$/.exec(c.req.header('authorization') ?? '')?.[1] : getCookie(c, nameFor(c)));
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

/** What people who guess try first, besides what `passwordProblem` finds. */
const COMMON = new Set(
  `password password1 password12 password123 passw0rd p@ssw0rd qwertyui qwerty12 qwerty123 qwerty1234 qwertyuiop 1q2w3e4r 1q2w3e4r5t 1qaz2wsx q1w2e3r4 q1w2e3r4t5 zaq12wsx
   abcd1234 abc12345 abcdefgh a1234567 a12345678 a123456789 asdfghjk asdfghjkl zxcvbnm1 iloveyou sunshine princess princess1 football baseball superman starwars trustno1
   welcome1 letmein1 dragon123 monkey123 master123 michael1 jennifer computer internet whatever samsung1 changeme admin123 admin1234 administrator
   parol123 parol1234 parol12345 parol2026 parol2027 salom123 salom1234 uzbekistan uzbekistan1 uzbekiston toshkent toshkent1 tashkent samarqand samarkand andijon1 namangan fargona1 buxoro123
   muhammad muhammad1 mustafo1 student1 student123 talaba123 korea123 atlant123 atlantapply applyfuture applyfuture1`.split(/\s+/),
);
export function validPassword(p: unknown): string {
  if (typeof p !== 'string') return bad('password_short');
  const wrong = passwordProblem(p) ?? (COMMON.has(p.toLowerCase()) ? 'password_common' : null);
  return wrong ? bad(wrong) : p;
}

/** Lower case, trimmed; refuses what cannot be an address. */
export function validEmail(v: unknown): string {
  const s = typeof v === 'string' ? v.trim().toLowerCase() : '';
  if (!s) bad('required:email');
  if (s.length > 200 || !/^[^\s@<>()",;:\\]+@[^\s@<>()",;:\\]+\.[^\s@<>()",;:\\.]{2,}$/.test(s)) bad('invalid:email');
  return s;
}

const cookie = (c: Ctx, days: number) =>
  ({ httpOnly: true, sameSite: 'Lax', secure: secure(c), path: '/', maxAge: days * 86400 }) as const;

/**
 * Signs the person in, if the account is still what it was when it was looked at a moment ago
 * (with `pass`: if that is still its password). Answers whether it was.
 */
export async function startSession(c: Ctx, user: { id: number; role: Role }, pass?: string): Promise<boolean> {
  const token = randomToken();
  const days = DAYS[user.role];
  const db = c.env.DB;
  const [made] = await db.batch([
    stmt(
      db,
      `INSERT INTO sessions (token_hash, user_id, expires_at) SELECT ?1, id, datetime('now', '+${days} days') FROM users
        WHERE id = ?2 AND role = ?3 AND active = 1 AND (?4 IS NULL OR pass_hash = ?4)`,
      await sha256(token), user.id, user.role, pass ?? null,
    ),
    stmt(db, `UPDATE users SET seen_at = datetime('now') WHERE id = ?`, user.id),
  ]);
  if (!made.meta.changes) return false;
  const mark = canSeal(c.env) ? await sealText(c.env, `${user.id}:${randomToken(8)}`, 'known') : undefined;
  if (phoneOrigin(c)) {
    c.set('pass', { key: token, mark });
  } else {
    setCookie(c, nameFor(c), token, cookie(c, days));
    if (mark) setCookie(c, knownFor(c), mark, cookie(c, 365));
  }
  return true;
}
/** What signing in answers. A browser has its cookie; the phone app keeps the key itself, in the phone's own safe. */
export const welcome = (c: Ctx, more: Record<string, unknown> = {}) => c.json({ ok: true, ...more, ...c.get('pass') });

const knownFor = (c: Ctx) => (secure(c) ? '__Host-apply_k' : 'apply_k');
/**
 * The own counter of a browser that has been in this account before; null for any other. The mark stays after
 * signing out: whoever guesses the password elsewhere cannot keep the owner out here.
 */
export async function knownAs(c: Ctx, userId: number): Promise<string | null> {
  const mark = phoneOrigin(c) ? c.req.header('x-applyfuture-mark') : getCookie(c, knownFor(c));
  const name = mark && canSeal(c.env) ? await openText(c.env, mark, 'known').catch(() => '') : '';
  return name.startsWith(`${userId}:`) ? `try:known:${name}` : null;
}

export async function endSession(c: Ctx, erased = false) {
  const token = tokenOf(c);
  if (token) await run(c.env.DB, 'DELETE FROM sessions WHERE token_hash = ?', await sha256(token));
  if (phoneOrigin(c)) return;
  for (const name of [nameFor(c), ...(erased ? [knownFor(c)] : [])]) deleteCookie(c, name, { path: '/', secure: secure(c) });
}

/** Signs the person out everywhere else: the session making this request stays. For a batch. */
export async function otherSessions(c: Ctx, userId: number): Promise<D1PreparedStatement> {
  return stmt(c.env.DB, 'DELETE FROM sessions WHERE user_id = ? AND token_hash != ?', userId, await sha256(tokenOf(c) ?? ''));
}

/** Signed in within the last quarter of an hour. Whoever only found the phone open has not. */
export const justSignedIn = async (c: Ctx) =>
  !!(await first(c.env.DB, `SELECT 1 FROM sessions WHERE token_hash = ? AND created_at > datetime('now', '-15 minutes')`, await sha256(tokenOf(c) ?? '')));

export async function currentUser(c: Ctx): Promise<User | null> {
  const token = tokenOf(c);
  if (!token) return null;
  const hash = await sha256(token);
  const { results, meta } = await stmt(
    c.env.DB,
    `SELECT u.id, u.email, u.email_verified, u.name, u.role, u.lang, u.consent_version, (s.renewed_at < datetime('now', '-1 day')) AS stale
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > datetime('now') AND u.active = 1`,
    hash,
  ).all<User & { stale: number }>();
  const row = results.at(0);
  if (!row) return null;
  c.set('size', meta.size_after);
  const { stale, ...user } = row;
  if (stale) {
    const days = DAYS[user.role];
    await c.env.DB.batch([
      stmt(c.env.DB, `UPDATE sessions SET expires_at = datetime('now', '+${days} days'), renewed_at = datetime('now') WHERE token_hash = ?`, hash),
      stmt(c.env.DB, `UPDATE users SET seen_at = datetime('now') WHERE id = ?`, user.id),
    ]);
    if (!phoneOrigin(c)) setCookie(c, nameFor(c), token, cookie(c, days));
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

/**
 * The free database holds 500 MB. Once it is full not even a session can be written: nobody signs in any more. Files stop
 * at 420 (files.ts); at 460 so does whoever our staff do not look after. The rest is for signing in and for the work.
 */
export const LAST = 460 * 1024 * 1024;
/** A student must have agreed to the current privacy text before anything is stored. */
export const agreed: MiddlewareHandler<Env> = async (c, next) => {
  const me = c.get('user');
  if (me.role === 'student') {
    if (me.consent_version !== CONSENT_VERSION) bad('consent', 403);
    if (c.get('size') > LAST && !['GET', 'HEAD', 'DELETE'].includes(c.req.method) && !(await lookedAfter(c))) bad('full', 503);
  }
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
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD' && !phoneOrigin(c)) {
    const origin = c.req.header('origin');
    if (origin && (!URL.canParse(origin) || new URL(origin).host !== new URL(c.req.url).host)) bad('forbidden', 403);
    if (!origin && c.req.header('sec-fetch-site') === 'cross-site') bad('forbidden', 403);
  }
  await next();
};

/** Lets the screens of the phone app read the answers. No cookie goes with their calls, and none is taken from them. */
export const phoneApp: MiddlewareHandler<Env> = async (c, next) => {
  const origin = phoneOrigin(c);
  if (!origin) return next();
  if (c.req.method === 'OPTIONS') {
    return c.body(null, 204, {
      'access-control-allow-origin': origin,
      'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE',
      'access-control-allow-headers': 'authorization, content-type, range, x-name, x-size, x-applyfuture-mark',
      'access-control-max-age': '7200',
      vary: 'origin',
    });
  }
  await next();
  c.res.headers.set('access-control-allow-origin', origin);
  c.res.headers.set('access-control-expose-headers', 'content-range, content-disposition, date');
  c.res.headers.append('vary', 'origin');
};

/** One home has one IPv4 address but endless IPv6 ones: of those only the first half counts. */
export function placeOf(ip: string) {
  if (!ip.includes(':')) return ip;
  if (ip.includes('.')) return ip.slice(ip.lastIndexOf(':') + 1);
  const [head, tail] = ip.toLowerCase().split('::').map((s) => (s ? s.split(':') : []));
  const all = tail ? [...head, ...Array<string>(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail] : head;
  return all.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':');
}
/** Who is asking (and, with `about`, for what), for counting tries: never stored in readable form. */
export const callerKey = async (c: Ctx, what: string, about = '') => `${what}:${(await sha256(`${placeOf(c.req.header('cf-connecting-ip') ?? 'local')} ${about}`)).slice(0, 32)}`;

/**
 * What students write, besides files: 5 MB a day from one connection, each piece counted as one KB at least. That is enough
 * for a whole school; a stranger with a hundred accounts must not fill the database. Whoever our staff look after goes on.
 */
export async function share(c: Ctx, words: string) {
  const kb = Math.ceil(new TextEncoder().encode(words).length / 1024) || 1;
  const row = await countStmt(c.env.DB, await callerKey(c, 'words'), 24 * 60, kb).first<{ n: number }>();
  if (row!.n > 5_000 && !(await lookedAfter(c))) bad('day_full', 429);
}
