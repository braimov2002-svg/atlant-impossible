// Signing in with Google. These addresses are opened by the browser itself, not by our
// screens, so whatever goes wrong ends on the sign-in page and never as bare JSON.
// The desktop program and the phone app send the person to their usual browser; that
// browser hands the sign-in back to them with a code only they can use.
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { LANGS, type Lang } from '../shared/names';
import { CONSENT_VERSION, type Role } from '../shared/types';
import { makeLink, takeLink } from './accounts';
import { phoneOrigin, startSession, validEmail, welcome } from './auth';
import { fromBase64Url, fromHex, randomToken, sha256, toBase64Url } from './crypto';
import { bad, body, first, parse, run, stmt, text, type Bindings, type Ctx } from './db';
import { findText } from './people';

const PATH = '/api/auth/google';

/** What the browser keeps while the person is at Google. */
interface Trip {
  state: string;
  verifier: string;
  nonce: string;
  next: string;
  lang: Lang;
  /** The challenge of the desktop program or the phone app, or ''. */
  desktop: string;
}
interface Account {
  id: number;
  role: Role;
  active: number;
  consent_version: string | null;
}

export const googleOn = (env: Bindings) => !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
/** The address to enter in Google's console. */
export const googleBack = (origin: string) => `${origin}${PATH}/callback`;

const originOf = (c: Ctx) => new URL(c.req.url).origin;
/** The cookie of a trip, with the name rule of the session (auth.ts): a trip planted by a neighbouring site would end in a stranger's account. */
const cookieOf = (c: Ctx) => {
  const secure = originOf(c).startsWith('https:');
  return [secure ? '__Host-apply_g' : 'apply_g', { path: '/', secure }] as const;
};
/** S256: base64url of the verifier's SHA-256. */
const challengeOf = async (verifier: string) => toBase64Url(fromHex(await sha256(verifier)));

/** Only a page of this site. Browsers read '/\evil.example' as '//evil.example' and drop tabs and line breaks. */
export const localPath = (v: unknown) => (typeof v === 'string' && v.length <= 300 && /^\/[^\s\\]*$/.test(v) && !v.includes('//') ? v : '/');

/** `desktop`: the program is waiting, and hears of it through the same page that would have brought it the code. */
const failed = (c: Ctx, why: 'google_denied' | 'google_failed' | 'inactive', desktop = '') => c.redirect(`/${desktop ? 'desktop-login' : 'login'}?error=${why}`);
/** The page that was asked for; a student agrees to the terms before that. */
const onwards = (u: Account, next: string) => (u.role === 'student' && u.consent_version !== CONSENT_VERSION ? `/welcome${next === '/' ? '' : `?next=${encodeURIComponent(next)}`}` : next);

export async function googleStart(c: Ctx) {
  if (!googleOn(c.env)) bad('not_found', 404);
  const { next, lang, desktop = '' } = c.req.query();
  if (desktop && !/^[\w-]{43}$/.test(desktop)) return failed(c, 'google_failed');
  const trip: Trip = {
    state: randomToken(), verifier: randomToken(), nonce: randomToken(), next: localPath(next), lang: LANGS.includes(lang as Lang) ? (lang as Lang) : 'en', desktop,
  };
  const [name, where] = cookieOf(c);
  setCookie(c, name, JSON.stringify(trip), { ...where, httpOnly: true, sameSite: 'Lax', maxAge: 600 });
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: c.env.GOOGLE_CLIENT_ID!,
    redirect_uri: googleBack(originOf(c)),
    response_type: 'code',
    scope: 'openid email profile',
    prompt: 'select_account',
    hl: trip.lang,
    state: trip.state,
    nonce: trip.nonce,
    code_challenge: await challengeOf(trip.verifier),
    code_challenge_method: 'S256',
  }).toString();
  return c.redirect(url.href);
}

const askGoogle = (fields: Record<string, string>) =>
  fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', ...fields }), signal: AbortSignal.timeout(10_000) });

/** Whether Google knows this pair: only then its answer to a made-up code is about the code. */
export async function googleRefuses(client_id: string, client_secret: string, redirect_uri: string): Promise<'client' | 'callback' | ''> {
  const { error } = (await (await askGoogle({ code: 'x', client_id, client_secret, redirect_uri })).json()) as { error?: string };
  return error === 'redirect_uri_mismatch' ? 'callback' : /client/.test(error ?? '') ? 'client' : '';
}

interface Claims {
  iss: string;
  aud: string;
  exp: number;
  nonce: string;
  sub: string;
  email: string;
  email_verified: boolean | string;
  name?: string;
}
/** Who it is, from Google itself: the answer comes straight over TLS, so the signature in it adds nothing. */
async function claimsOf(c: Ctx, code: string, trip: Trip): Promise<Claims> {
  const res = await askGoogle({
    code, client_id: c.env.GOOGLE_CLIENT_ID!, client_secret: c.env.GOOGLE_CLIENT_SECRET!, redirect_uri: googleBack(originOf(c)), code_verifier: trip.verifier,
  });
  if (!res.ok) throw new Error(`token ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const { id_token } = (await res.json()) as { id_token: string };
  const p = JSON.parse(new TextDecoder().decode(fromBase64Url(id_token.split('.')[1]))) as Claims;
  const wrong = [
    !/^(https:\/\/)?accounts\.google\.com$/.test(p.iss) && 'iss',
    p.aud !== c.env.GOOGLE_CLIENT_ID && 'aud',
    !(p.exp * 1000 > Date.now()) && 'exp',
    (!p.nonce || p.nonce !== trip.nonce) && 'nonce',
    String(p.email_verified) !== 'true' && 'email_verified',
    !p.sub && 'sub',
  ].filter(Boolean);
  if (wrong.length) throw new Error(`id_token: ${wrong.join()}`);
  return p;
}

/** The account of this person: known to Google already, found by the address, or new. */
async function accountOf(env: Bindings, p: Claims, lang: Lang): Promise<Account> {
  const db = env.DB;
  const email = validEmail(p.email);
  const u = await first<Account & { email_verified: number; linked: number }>(
    db,
    `SELECT id, role, active, consent_version, email_verified, google_sub IS ?1 AS linked FROM users
      WHERE google_sub = ?1 OR email = ?2 ORDER BY google_sub IS ?1 DESC LIMIT 1`,
    p.sub, email,
  );
  if (!u) {
    const name = text(p.name, 80) || email.split('@')[0];
    const made = await first<Account>(
      db, 'INSERT INTO users (email, email_verified, google_sub, name, find, lang) VALUES (?, 1, ?, ?, ?, ?) RETURNING id, role, active, consent_version',
      email, p.sub, name, findText(name, email), lang,
    );
    return made!;
  }
  if (u.linked || !u.active) return u;
  if (u.email_verified) {
    await run(db, 'UPDATE users SET google_sub = ? WHERE id = ?', p.sub, u.id);
    return u;
  }
  // Nobody ever proved this address, so a stranger may have registered it: whatever lets
  // them in goes, and so does the consent, which was not the owner's.
  await db.batch([
    ...['sessions', 'one_time', 'push_subs'].map((t) => stmt(db, `DELETE FROM ${t} WHERE user_id = ?`, u.id)),
    stmt(
      db, 'UPDATE users SET google_sub = ?, email_verified = 1, pass_hash = NULL, pass_salt = NULL, consent_at = NULL, consent_version = NULL WHERE id = ?',
      p.sub, u.id,
    ),
  ]);
  return { ...u, consent_version: null };
}

export async function googleCallback(c: Ctx) {
  const [name, where] = cookieOf(c);
  const trip = parse<Trip | null>(getCookie(c, name), null);
  deleteCookie(c, name, where);
  const { state, code, error } = c.req.query();
  const desktop = trip?.desktop;
  if (error === 'access_denied') return failed(c, 'google_denied', desktop);
  if (!googleOn(c.env) || !trip?.state || state !== trip.state || !code) return failed(c, 'google_failed', desktop);
  try {
    const u = await accountOf(c.env, await claimsOf(c, code, trip), trip.lang);
    if (!u.active) return failed(c, 'inactive', desktop);
    if (desktop) return c.redirect(`/desktop-login?code=${await makeLink(c.env, u.id, 'desktop', 2, desktop)}`);
    await startSession(c, u);
    return c.redirect(onwards(u, localPath(trip.next)));
  } catch (err) {
    console.error('google', err);
    return failed(c, 'google_failed', desktop);
  }
}

/** The account behind a code from the browser, for whoever has the verifier that belongs to it. */
async function handedOver(db: D1Database, code: unknown, verifier: unknown): Promise<Account | null> {
  const link = await takeLink(db, 'desktop', code, await challengeOf(text(verifier)));
  return link && (await first<Account>(db, 'SELECT id, role, active, consent_version FROM users WHERE id = ? AND active = 1', link.user_id));
}

/** The desktop program's own window comes here with the code from the browser, and the verifier and the page it kept to itself. */
export async function desktopLogin(c: Ctx) {
  // Anybody can make such an address for their own account and send it around; whoever opened it
  // would put their papers there. Only the program can add a header (apps/applyfuture-desktop/main.cjs).
  if (!c.req.header('x-applyfuture-desktop')) return failed(c, 'google_failed');
  try {
    const { code, verifier, next } = c.req.query();
    const u = await handedOver(c.env.DB, code, verifier);
    if (!u) return failed(c, 'google_failed');
    await startSession(c, u);
    return c.redirect(onwards(u, localPath(next)));
  } catch (err) {
    console.error('desktop', err);
    return failed(c, 'google_failed');
  }
}

/** The phone app asks for the same with a call of its own, and is told which page comes first. */
export async function phoneLogin(c: Ctx) {
  // As above: no page may put its visitor into somebody else's account.
  if (!phoneOrigin(c)) bad('forbidden', 403);
  const { code, verifier, next } = await body(c);
  const u = await handedOver(c.env.DB, code, verifier);
  if (!u || !(await startSession(c, u))) return bad('google_failed');
  return welcome(c, { next: onwards(u, localPath(next)) });
}
