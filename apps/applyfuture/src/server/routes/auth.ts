import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { PHONE_APP } from '../../shared/limits';
import { LANGS, type Lang } from '../../shared/names';
import { CONSENT_VERSION, type AuthState, type Role } from '../../shared/types';
import { inCare, limit, MAILS } from '../access';
import { eraseStudent, findLink, mailCheck, mailReset } from '../accounts';
import { callerKey, checkPassword, currentUser, endSession, hashPassword, justSignedIn, knownAs, LAST, otherSessions, phoneOrigin, signedIn, startSession, studentOnly, validEmail, validPassword, welcome } from '../auth';
import { canSeal, same, sha256 } from '../crypto';
import { bad, body, first, later, need, parse, run, stmt, text, type Bindings, type Body, type Ctx, type Env } from '../db';
import { exportOf } from '../export';
import { desktopLogin, googleCallback, googleOn, googleStart, phoneLogin } from '../google';
import { mailOn } from '../mail';
import { deliver, noticeStmt } from '../notices';
import { findText, freeInbox } from '../people';
import { pushOn } from '../push';
import { getSettings, putSetting } from '../settings';

const DAY = 24 * 60;

const app = new Hono<Env>();

const originOf = (c: Ctx) => new URL(c.req.url).origin;
/** '' when it is not set: a secret of nothing but spaces must not let anybody in. */
const setupCode = (env: Bindings) => text(env.SETUP_CODE);
const langOf = <T>(v: unknown, other: T) => (LANGS.includes(v as Lang) ? (v as Lang) : other);
const nameOf = (v: unknown) => need(v, 'name', 80);
const ADMIN = `SELECT 1 FROM users WHERE role = 'admin' AND active = 1`;
const hasAdmin = async (db: D1Database) => !!(await first(db, `${ADMIN} LIMIT 1`));
async function roomForMail(c: Ctx, proven = false) {
  await limit(c.env.DB, await callerKey(c, 'mails'), MAILS.mails, DAY);
  const key = proven ? 'mails:proven' : 'mails';
  await limit(c.env.DB, key, MAILS[key], DAY);
}
/** Whoever did it, the owner of the account hears of it. */
const passwordSet = (db: D1Database, id: number) => noticeStmt(db, { to: id, kind: 'password_set', params: {}, link: '/settings' });

app.get('/state', async (c) => {
  const { env } = c;
  const db = env.DB;
  const me = await currentUser(c);
  const [{ org }, more, setup] = await Promise.all([
    getSettings(db),
    me &&
      first<{ pass: number; google: number; mail_on: number; origin: string | null }>(
        db,
        `SELECT pass_hash IS NOT NULL AS pass, google_sub IS NOT NULL AS google, mail_on, (SELECT value FROM settings WHERE key = 'origin') AS origin FROM users WHERE id = ?`,
        me.id,
      ),
    !!setupCode(env) && me?.role !== 'admin' && hasAdmin(db).then((yes) => !yes),
  ]);
  // The hourly job has no request to take the address for its mails from.
  if (me?.role === 'admin' && parse(more!.origin, '') !== originOf(c)) await putSetting(db, 'origin', originOf(c));
  return c.json({
    user: me && {
      id: me.id, email: me.email, email_verified: !!me.email_verified, name: me.name, role: me.role, lang: me.lang,
      has_password: !!more!.pass, has_google: !!more!.google, consent: me.consent_version === CONSENT_VERSION, mail_on: !!more!.mail_on,
    },
    features: { google: googleOn(env), mail: mailOn(env), push: pushOn(env) ? env.VAPID_PUBLIC! : null, files: canSeal(env), setup },
    org,
    phone: phoneOrigin(c) ? PHONE_APP : undefined,
  } satisfies AuthState);
});

app.post('/register', async (c) => {
  const db = c.env.DB;
  const b = await body(c);
  if (b.consent !== true) bad('consent');
  const name = nameOf(b.name);
  const email = validEmail(b.email);
  const password = validPassword(b.password);
  const lang = langOf(b.lang, 'en');
  // A whole class signs up over one connection; a mobile operator has one address for thousands.
  await limit(db, await callerKey(c, 'register'), 60, 60);
  // An account takes room too, and whoever is new could not save anything in it.
  if ((await run(db, 'SELECT 1')).meta.size_after > LAST) bad('full', 503);
  const { hash, salt } = await hashPassword(password);
  const made = await first<{ id: number }>(
    db,
    `INSERT INTO users (email, name, find, lang, pass_hash, pass_salt, consent_at, consent_version, inbox) VALUES (?, ?, ?, ?, ?, ?, datetime('now'), ?, ?)
     ON CONFLICT (email) DO NOTHING RETURNING id`,
    email, name, findText(name, email), lang, hash, salt, CONSENT_VERSION, await freeInbox(db, name),
  );
  if (!made) return bad('email_taken', 409);
  await startSession(c, { id: made.id, role: 'student' });
  if (mailOn(c.env)) await later(c, roomForMail(c).then(() => mailCheck(c.env, originOf(c), { id: made.id, email, lang })));
  return welcome(c);
});

app.post('/login', async (c) => {
  const db = c.env.DB;
  const b = await body(c);
  const email = validEmail(b.email);
  const u = await first<{ id: number; role: Role; active: number; pass_hash: string | null; pass_salt: string | null }>(
    db, 'SELECT id, role, active, pass_hash, pass_salt FROM users WHERE email = ?', email,
  );
  // Browsers that have been in this account before are counted by themselves: whatever strangers do, the owner gets in there.
  const known = u && (await knownAs(c, u.id));
  if (!known) await limit(db, await callerKey(c, 'login'), 60, 15);
  // A try counts before the password is looked at, and whether there is such an account or not. Five
  // wrong ones close the door only here: the owner, somewhere else, still gets in. Guessing from
  // many places at once has its end as well.
  const here = known ?? (await callerKey(c, 'try', email));
  await limit(db, here, 5, 5, { code: 'locked' });
  await limit(db, `tries:${known ? 'known:' : ''}${(await sha256(email)).slice(0, 32)}`, 100, 60);
  const right = await checkPassword(b.password, u?.pass_hash, u?.pass_salt);
  if (!u || !right) {
    if (u && u.role !== 'student') await later(c, run(db, `INSERT INTO access_log (user_id, action) VALUES (?, 'login_failed')`, u.id));
    return bad('bad_login', 401);
  }
  // Told only to whoever knows the password: they would look for a mistake in it otherwise.
  if (!u.active) return bad('inactive', 403);
  // Changed since it was read, perhaps to keep this very person out: the old password opens nothing any more.
  if (!(await startSession(c, u, u.pass_hash!))) return bad('bad_login', 401);
  await run(db, 'DELETE FROM attempts WHERE key = ?', here);
  return welcome(c);
});

app.post('/logout', async (c) => {
  await endSession(c);
  return c.json({ ok: true });
});

/** The owner of a new installation makes the first admin with the code that only they know. */
app.post('/setup', async (c) => {
  const db = c.env.DB;
  const code = setupCode(c.env);
  if (!code) bad('setup_off', 403);
  if (await hasAdmin(db)) bad('already_setup', 409);
  const b = await body(c);
  const name = nameOf(b.name);
  const email = validEmail(b.email);
  const password = validPassword(b.password);
  await limit(db, await callerKey(c, 'setup'), 5, 60);
  if (!(await same(text(b.code), code))) bad('bad_code', 403);
  // Papers and applications belong to a student; under an admin nobody could open them.
  if (await first(db, 'SELECT 1 FROM users u WHERE u.email = ? AND (EXISTS (SELECT 1 FROM documents WHERE user_id = u.id) OR EXISTS (SELECT 1 FROM applications WHERE user_id = u.id))', email)) bad('has_data', 409);

  const { hash, salt } = await hashPassword(password);
  const [made] = await db.batch<{ id: number }>([
    // One statement decides, so that two at the same moment do not make two admins.
    stmt(
      db,
      `INSERT INTO users (email, name, find, role, lang, pass_hash, pass_salt, email_verified, consent_at, consent_version)
       SELECT ?, ?, ?, 'admin', ?, ?, ?, 1, datetime('now'), ? WHERE NOT EXISTS (${ADMIN})
       ON CONFLICT (email) DO UPDATE SET name = excluded.name, find = excluded.find, role = 'admin', lang = excluded.lang, pass_hash = excluded.pass_hash, pass_salt = excluded.pass_salt,
         email_verified = 1, consent_at = excluded.consent_at, consent_version = excluded.consent_version, active = 1
       RETURNING id`,
      email, name, findText(name, email), langOf(b.lang, 'en'), hash, salt, CONSENT_VERSION,
    ),
    // Only when it was this call that won: the hash is new and nobody else's.
    ...['DELETE FROM sessions WHERE user_id', 'DELETE FROM one_time WHERE user_id', 'DELETE FROM push_subs WHERE user_id', `UPDATE messages SET read_at = datetime('now') WHERE read_at IS NULL AND student_id`].map(
      (sql) => stmt(db, `${sql} = (SELECT id FROM users WHERE email = ? AND pass_hash = ?)`, email, hash),
    ),
  ]);
  const admin = made.results.at(0);
  if (!admin) return bad('already_setup', 409);
  await putSetting(db, 'origin', originOf(c));
  await startSession(c, { id: admin.id, role: 'admin' });
  return welcome(c);
});

// --- one's own account ---------------------------------------------------

/** ?1 the new name or NULL, ?2 its search text; the phone digits behind the address stay. */
const SET_NAME = `name = coalesce(?1, name), find = coalesce(?2 || substr(find, instr(find, email) + length(email)), find)`;
const named = (v: unknown, email: string): [string | null, string | null] => {
  if (v === undefined) return [null, null];
  const name = nameOf(v);
  return [name, findText(name, email)];
};

app.post('/consent', signedIn, async (c) => {
  const me = c.get('user');
  const b = (await c.req.json().catch(() => null)) as Body | null;
  const [name, find] = named(b?.name, me.email);
  await run(
    c.env.DB,
    // Whoever came through Google gets the mail address for letters here, once the name is confirmed.
    `UPDATE users SET ${SET_NAME}, consent_at = datetime('now'), consent_version = ?3, inbox = coalesce(inbox, CASE role WHEN 'student' THEN ?4 END) WHERE id = ?5 AND active = 1`,
    name, find, CONSENT_VERSION, await freeInbox(c.env.DB, name ?? me.name), me.id,
  );
  return c.json({ ok: true });
});

/** The hash of the account's password, which must have been typed right; null when it has none and the person has just come through Google. */
async function confirmPassword(c: Ctx, typed: unknown): Promise<string | null> {
  const db = c.env.DB;
  const { id } = c.get('user');
  const u = await first<{ pass_hash: string | null; pass_salt: string | null }>(db, 'SELECT pass_hash, pass_salt FROM users WHERE id = ?', id);
  if (!u?.pass_hash) return (await justSignedIn(c)) ? null : bad('sign_in_again', 403);
  // Somebody else's open session is no place to guess the password.
  await limit(db, `pass:${id}`, 10, 15);
  if (!(await checkPassword(typed, u.pass_hash, u.pass_salt))) bad('bad_current');
  return u.pass_hash;
}

app.post('/me', signedIn, async (c) => {
  const db = c.env.DB;
  const me = c.get('user');
  const b = await body(c);
  const [name, find] = named(b.name, me.email);
  let fresh: { hash: string; salt: string; old: string | null } | null = null;
  if (b.password !== undefined) {
    const password = validPassword(b.password);
    const old = await confirmPassword(c, b.current);
    fresh = { ...(await hashPassword(password)), old };
  }
  try {
    await db.batch([
      stmt(
        db,
        // Somebody else changed the password meanwhile: lang becomes NULL, which the table refuses, and the whole batch is undone.
        `UPDATE users SET ${SET_NAME}, lang = CASE WHEN ?5 IS NULL OR pass_hash IS ?7 THEN coalesce(?3, lang) END, mail_on = coalesce(?4, mail_on),
           pass_hash = coalesce(?5, pass_hash), pass_salt = coalesce(?6, pass_salt) WHERE id = ?8 AND active = 1`,
        name, find, langOf(b.lang, null), typeof b.mail_on === 'boolean' ? Number(b.mail_on) : null, fresh?.hash ?? null, fresh?.salt ?? null, fresh?.old ?? null, me.id,
      ),
      // Everybody else is out; a link for a new password that is still on its way would undo this one.
      ...(fresh ? [await otherSessions(c, me.id), stmt(db, `DELETE FROM one_time WHERE user_id = ? AND kind = 'reset'`, me.id), passwordSet(db, me.id)] : []),
    ]);
  } catch (err) {
    if (/NOT NULL constraint failed: users\.lang/.test(String(err))) bad('bad_current');
    throw err;
  }
  if (fresh) await deliver(c, [me.id]);
  return c.json({ ok: true });
});

app.get('/export', signedIn, studentOnly, async (c) => {
  const me = c.get('user');
  await limit(c.env.DB, `export:${me.id}`, 10, 60);
  return c.json(await exportOf(c.env, me));
});

app.post('/delete', signedIn, studentOnly, async (c) => {
  const me = c.get('user');
  const b = await body(c);
  if (!(await confirmPassword(c, b.password)) && text(b.confirm).toLowerCase() !== me.email) bad('bad_confirm');
  await eraseStudent(c.env, me.id);
  await endSession(c, true);
  return c.json({ ok: true });
});

// --- a forgotten password, and proving the address -----------------------

async function sendReset(c: Ctx, email: string) {
  const { env } = c;
  const u = await first<{ id: number; email: string; lang: Lang; proven: number; ours: number }>(
    env.DB, `SELECT u.id, u.email, u.lang, u.email_verified AS proven, ${inCare('u')} AS ours FROM users u WHERE u.email = ? AND u.active = 1`, email,
  );
  if (!u) return;
  try {
    await limit(env.DB, `reset-mail:${u.id}`, 3, 60);
    // Strangers can use up the mails of a day; those of our staff and of whom they look after are counted for each account.
    if (u.ours) await limit(env.DB, `reset-mails:${u.id}`, 5, DAY);
    else await roomForMail(c, !!u.proven);
  } catch (err) {
    // Enough of them for this hour; the person asking is not told.
    if (err instanceof HTTPException) return;
    throw err;
  }
  await mailReset(env, originOf(c), u);
}

app.post('/forgot', async (c) => {
  if (!mailOn(c.env)) bad('mail_off', 409);
  const email = validEmail((await body(c)).email);
  await limit(c.env.DB, await callerKey(c, 'forgot'), 5, 60);
  // Only after the answer: neither its words nor its time tell whether there is such an account.
  await later(c, sendReset(c, email));
  return c.json({ ok: true });
});

/** Before a password is thought up: is the link still good, and whose account is it? */
app.post('/reset/check', async (c) => {
  const link = await findLink(c.env.DB, 'reset', (await body(c)).token);
  const u = link && (await first<{ email: string }>(c.env.DB, 'SELECT email FROM users WHERE id = ? AND active = 1', link.user_id));
  return u ? c.json({ email: u.email }) : bad('link_expired');
});

app.post('/reset', async (c) => {
  const db = c.env.DB;
  const b = await body(c);
  const password = validPassword(b.password);
  const link = await findLink(db, 'reset', b.token);
  if (!link) return bad('link_expired');
  const { hash, salt } = await hashPassword(password);
  const old = await first(db, 'SELECT 1 FROM users WHERE id = ? AND (pass_hash IS NOT NULL OR google_sub IS NOT NULL)', link.user_id);
  const [, done] = await db.batch<{ id: number; role: Role }>([
    // Of two at once only one still finds the link.
    stmt(db, 'DELETE FROM one_time WHERE token_hash = ?', link.token_hash),
    stmt(
      db,
      // The first proof that the address is theirs: a stranger may have signed up with it, and the consent was not the owner's then.
      `UPDATE users SET pass_hash = ?1, pass_salt = ?2, email_verified = max(email_verified, ?3),
         consent_at = CASE WHEN ?3 <= email_verified THEN consent_at END, consent_version = CASE WHEN ?3 <= email_verified THEN consent_version END
        WHERE id = ?4 AND active = 1 AND changes() = 1 RETURNING id, role`,
      hash, salt, link.data === 'mail' ? 1 : 0, link.user_id,
    ),
    // Every device is out, and none is woken any more until somebody signs in on it again.
    ...['sessions', 'push_subs'].map((t) => stmt(db, `DELETE FROM ${t} WHERE user_id = ? AND EXISTS (SELECT 1 FROM users WHERE id = ? AND pass_hash = ?)`, link.user_id, link.user_id, hash)),
  ]);
  const u = done.results.at(0);
  if (!u) return bad('link_expired');
  await startSession(c, u);
  // The administrator gave this link out: somebody else may have opened it. A new colleague's first password is no news to them.
  if (link.data !== 'mail' && old) {
    await passwordSet(db, u.id).run();
    await deliver(c, [u.id]);
  }
  return welcome(c);
});

app.post('/verify/send', signedIn, async (c) => {
  if (!mailOn(c.env)) bad('mail_off', 409);
  const me = c.get('user');
  if (me.email_verified) return c.json({ ok: true });
  await limit(c.env.DB, `verify:${me.id}`, 5, 60);
  await roomForMail(c);
  try {
    await mailCheck(c.env, originOf(c), me);
  } catch (err) {
    // The person is waiting for this mail: better the truth than silence.
    console.error('mail', err);
    bad('mail_failed', 503);
  }
  return c.json({ ok: true });
});

/** Only for whoever is signed in to that very account: a stranger may have signed up with the address, and its owner must not prove it for them. */
app.post('/verify', signedIn, async (c) => {
  const db = c.env.DB;
  const link = await findLink(db, 'verify', (await body(c)).token);
  if (!link) return bad('link_expired');
  if (link.user_id !== c.get('user').id) bad('other_account', 403);
  const [done] = await db.batch([
    // The address it was sent to must still be the one of the account.
    stmt(db, 'UPDATE users SET email_verified = 1 WHERE id = ? AND email = ? AND active = 1', link.user_id, link.data),
    stmt(db, 'DELETE FROM one_time WHERE token_hash = ?', link.token_hash),
  ]);
  if (!done.meta.changes) bad('link_expired');
  return c.json({ ok: true });
});

app.get('/google/start', googleStart);
app.get('/google/callback', googleCallback);
app.get('/desktop', desktopLogin);
app.post('/phone', phoneLogin);

export default app;
