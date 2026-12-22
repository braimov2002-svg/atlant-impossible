// What only the admin does: the team, the settings, what is connected, the log.
import { Hono } from 'hono';
import { tashkentToday } from '../../shared/dates';
import { uzText, type Lang } from '../../shared/names';
import type { Rules } from '../../shared/rounds';
import { FINAL } from '../../shared/status';
import type { Connections, Hours, LogRow, Org, Role, Settings, TeamMember } from '../../shared/types';
import { logAccess, logStmt, MAILS, needStudent } from '../access';
import { eraseStudent, makeLink } from '../accounts';
import { refreshDrafts } from '../apps';
import { adminOnly, validEmail } from '../auth';
import { canSeal } from '../crypto';
import { newRates } from '../daily';
import { all, bad, badWith, body, first, idOf, later, need, paramId, parse, stmt, text, type Bindings, type Body, type Ctx, type Env } from '../db';
import { googleBack, googleOn, googleRefuses } from '../google';
import { saveKeys, type Keys } from '../keys';
import { mailFrom, mailOn, mailVia, REFUSED, sendMail } from '../mail';
import { deliver, flushMail } from '../notices';
import { findText } from '../people';
import { pushOn } from '../push';
import { cleanRates, getSettings } from '../settings';
import { logOrUndo, pageOf, undone } from './staff';

const app = new Hono<Env>();
app.use(adminOnly);

const originOf = (c: Ctx) => new URL(c.req.url).origin;
/** For choosing a password. The admin hands it over; it works once. */
const passwordLink = async (c: Ctx, userId: number, days: number) => `${originOf(c)}/reset/${await makeLink(c.env, userId, 'reset', days * 24 * 60)}`;
const OPEN = `status NOT IN (${FINAL.map((s) => `'${s}'`).join(', ')})`;

// --- the log -------------------------------------------------------------

const PAGE = 100;

app.get('/log', async (c) => {
  const about = c.req.query('student');
  const rows = await all<Omit<LogRow, 'student'> & { student_id: number | null; student: string | null }>(
    c.env.DB,
    `SELECT l.id, l.created_at AS at, coalesce(w.name, '') AS "by", l.student_id, s.name AS student, l.action, l.ref
       FROM access_log l LEFT JOIN users w ON w.id = l.user_id LEFT JOIN users s ON s.id = l.student_id
      ${about ? 'WHERE l.student_id = ?' : ''} ORDER BY l.id DESC LIMIT ${PAGE + 1} OFFSET ?`,
    ...(about ? [idOf(about)] : []), (pageOf(c) - 1) * PAGE,
  );
  return c.json({
    rows: rows.slice(0, PAGE).map(({ student_id, student, ...r }): LogRow => ({ ...r, student: student_id ? { id: student_id, name: student ?? '' } : null })),
    more: rows.length > PAGE,
  });
});

// --- the team ------------------------------------------------------------

const teamRole = (v: unknown): Role => (v === 'staff' || v === 'admin' ? v : bad('invalid:role'));

app.get('/team', async (c) => {
  const rows = await all<Omit<TeamMember, 'active'> & { active: number }>(
    c.env.DB,
    `SELECT id, name, email, role, active, (SELECT count(*) FROM applications WHERE staff_id = users.id AND ${OPEN}) AS applications, seen_at
       FROM users WHERE role IN ('staff', 'admin') AND erased_at IS NULL ORDER BY active DESC, role, name COLLATE NOCASE, id`,
  );
  return c.json({ team: rows.map((r): TeamMember => ({ ...r, active: !!r.active })) });
});

app.post('/team', async (c) => {
  const db = c.env.DB;
  const b = await body(c);
  const name = need(b.name, 'name', 80);
  const email = validEmail(b.email);
  const role = teamRole(b.role);
  try {
    const [res] = await db.batch([
      // They begin in the language of whoever lets them in, and choose their own on the first page.
      stmt(db, 'INSERT INTO users (email, name, role, find, lang) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING', email, name, role, findText(name, email), c.get('user').lang),
      logOrUndo(c, 'role', { ref: `${name}: ${role}` }),
    ]);
    const id = res.meta.last_row_id;
    return c.json({ id, link: await passwordLink(c, id, 7) });
  } catch (err) {
    if (undone(err)) bad('email_taken', 409);
    throw err;
  }
});

app.patch('/team/:id', async (c) => {
  const db = c.env.DB;
  const id = paramId(c);
  const b = await body(c);
  const old = await first<{ name: string; email: string; email_verified: number; role: Role; active: number }>(
    db, 'SELECT name, email, email_verified, role, active FROM users WHERE id = ? AND erased_at IS NULL', id,
  );
  // A student joins the team only by being given a role.
  if (!old || (old.role === 'student' && b.role === undefined)) return bad('not_found', 404);
  const name = b.name === undefined ? null : need(b.name, 'name', 80);
  const role = b.role === undefined ? null : teamRole(b.role);
  const active = b.active === undefined ? null : typeof b.active === 'boolean' ? Number(b.active) : bad('invalid:active');
  const what = [
    role && role !== old.role && `${old.role} > ${role}`,
    active !== null && active !== old.active && (active ? 'on' : 'off'),
    name && name !== old.name && `name > ${name}`,
  ].filter(Boolean);
  if (!what.length) return c.json({ ok: true });
  const off = active === 0;
  const joins = old.role === 'student';
  // Anyone can sign up with any address. Until it is proven, whoever did may not be the
  // colleague the admin means: what lets them in goes, and the admin hands over a link.
  const unproven = joins && !old.email_verified;
  try {
    await db.batch([
      stmt(
        db,
        // What was not sent (NULL) stays as it is now, whoever changed it meanwhile. An admin leaves only
        // while another one can sign in; a student joins only without papers and applications.
        `UPDATE users SET name = coalesce(?1, name), find = coalesce(?2, find), role = coalesce(?3, role), active = coalesce(?4, active) WHERE id = ?5
            AND (role != 'admin' OR active = 0 OR (coalesce(?3, role) = 'admin' AND coalesce(?4, active) = 1)
                 OR EXISTS (SELECT 1 FROM users o WHERE o.role = 'admin' AND o.active = 1 AND o.id != ?5 AND (o.pass_hash IS NOT NULL OR o.google_sub IS NOT NULL)))
            AND (role != 'student'
                 OR (NOT EXISTS (SELECT 1 FROM documents WHERE user_id = ?5) AND NOT EXISTS (SELECT 1 FROM applications WHERE user_id = ?5)))`,
        name, name && findText(name, old.email), role, active, id,
      ),
      logOrUndo(c, 'role', { ref: `${old.name}: ${what.join(', ')}` }),
      // A student's session lasts far longer than one of our staff may.
      ...(off || joins ? [stmt(db, 'DELETE FROM sessions WHERE user_id = ?', id)] : []),
      ...(joins
        ? [
            stmt(db, 'UPDATE users SET manager_id = NULL WHERE id = ?', id),
            // Conversations and letters open only for a student: what is still waiting there would wait for ever.
            stmt(db, `UPDATE messages SET read_at = datetime('now') WHERE student_id = ? AND read_at IS NULL`, id),
            stmt(db, `UPDATE letters SET handled_by = ?, handled_at = datetime('now') WHERE user_id = ? AND handled_at IS NULL`, c.get('user').id, id),
          ]
        : []),
      ...(unproven
        ? [stmt(db, 'UPDATE users SET pass_hash = NULL, pass_salt = NULL WHERE id = ?', id), ...['one_time', 'push_subs'].map((t) => stmt(db, `DELETE FROM ${t} WHERE user_id = ?`, id))]
        : []),
      ...(off
        ? [
            stmt(db, `UPDATE applications SET staff_id = NULL, updated_at = datetime('now') WHERE staff_id = ? AND ${OPEN}`, id),
            stmt(db, 'UPDATE users SET manager_id = NULL WHERE manager_id = ?', id),
          ]
        : []),
    ]);
  } catch (err) {
    if (undone(err)) bad(joins ? 'has_data' : 'last_admin', 409);
    throw err;
  }
  return c.json({ ok: true, ...(unproven ? { link: await passwordLink(c, id, 7) } : {}) });
});

app.post('/reset-link/:id', async (c) => {
  const id = paramId(c);
  // One's own password is changed with the old one.
  if (id === c.get('user').id) bad('forbidden', 403);
  // No link works for an account that is switched off.
  const who = await first<{ name: string; role: Role }>(c.env.DB, 'SELECT name, role FROM users WHERE id = ? AND active = 1', id);
  if (!who) return bad('not_found', 404);
  await logAccess(c, 'reset_link', who.role === 'student' ? { student: id } : { ref: who.name });
  return c.json({ link: await passwordLink(c, id, 1) });
});

app.post('/students/:id/erase', async (c) => {
  const s = await needStudent(c, paramId(c));
  const { confirm } = await body(c);
  if (text(confirm, 200).toLowerCase() !== s.email.toLowerCase()) bad('bad_confirm');
  // Written first: it is on record also when the work stops halfway. Erasing takes the student out of the line.
  await logAccess(c, 'erase', { student: s.id });
  await eraseStudent(c.env, s.id);
  return c.json({ ok: true });
});

// --- settings ------------------------------------------------------------

const ORG: Record<Exclude<keyof Org, 'hours'>, number> = { name: 60, phone: 60, telegram: 60, email: 100, address: 200 };
function cleanHours(v: unknown): Hours | null {
  if (v === null) return null;
  const { days, from, to } = section(v);
  const clock = (x: unknown): x is string => typeof x === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(x);
  if (!Array.isArray(days) || !days.length || days.some((d) => !Number.isInteger(d) || d < 1 || d > 7) || !clock(from) || !clock(to) || from >= to) return bad('invalid:hours');
  return { days: [...new Set(days as number[])].sort(), from, to };
}
const RULES: Record<keyof Rules, [min: number, max: number]> = { check_days: [0, 20], portal_days: [0, 20], post_days: [0, 30], prep_days: [0, 60] };
const section = (v: unknown): Body => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Body) : {});
/** What of `next` is not yet so in `old`: the fields of a section, or the value itself. */
const difference = (old: unknown, next: unknown) => (typeof next === 'object' ? Object.fromEntries(Object.entries(next as Body).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify((old as Body)[k]))) : next);

app.get('/settings', async (c) => c.json(await getSettings(c.env.DB)));

app.put('/settings', async (c) => {
  const db = c.env.DB;
  const b = await body(c);
  const old = await getSettings(db);
  const next: Settings = { ...old, org: { ...old.org }, rules: { ...old.rules }, rates: { ...old.rates, ...cleanNew(b.rates) } };
  const [org, rules] = [section(b.org), section(b.rules)];
  for (const k of Object.keys(ORG) as (keyof typeof ORG)[]) if (org[k] !== undefined) next.org[k] = text(org[k], ORG[k]);
  if (org.hours !== undefined) next.org.hours = cleanHours(org.hours);
  // It is the title of our messages.
  if (org.name !== undefined && !next.org.name) bad('required:name');
  if (org.telegram !== undefined) next.org.telegram = next.org.telegram.replace(/^(https?:\/\/)?(t\.me\/)?@?/i, '');
  for (const k of Object.keys(RULES) as (keyof Rules)[]) {
    const v = rules[k];
    if (v === undefined) continue;
    const [min, max] = RULES[k];
    if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) bad(`invalid:${k}`);
    next.rules[k] = v as number;
  }
  const differs = (k: keyof Settings) => JSON.stringify(next[k]) !== JSON.stringify(old[k]);
  if (differs('rates')) Object.assign(next, { rates_auto: false, rates_on: tashkentToday() });
  if (b.rates_auto !== undefined) next.rates_auto = typeof b.rates_auto === 'boolean' ? b.rates_auto : bad('invalid:rates_auto');

  const changed = (Object.keys(next) as (keyof Settings)[]).filter(differs);
  if (!changed.length) return c.json(old);
  await db.batch([
    ...changed.map((k) =>
      stmt(
        db,
        // Only what is new goes on top of what is there by now: another field may be being saved at the same moment.
        `INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = json_patch(value, ?), updated_at = datetime('now')`,
        k, JSON.stringify(next[k]), JSON.stringify(difference(old[k], next[k])),
      ),
    ),
    logStmt(c, 'settings', { ref: changed.join() }),
  ]);
  // Our own last day for sending follows from how many days we need.
  if ((['check_days', 'portal_days', 'post_days'] as const).some((k) => next.rules[k] !== old.rules[k])) {
    await later(c, refreshDrafts(c.env).then((told) => (told.length ? deliver(c, told) : null)));
  }
  // Not only tomorrow morning. Should the bank not answer now, then it is.
  if (changed.includes('rates_auto') && next.rates_auto) await newRates(c.env, true).catch(() => {});
  return c.json(await getSettings(db));
});

/** Only the rates that were sent and make sense; the rest stay as they are. */
function cleanNew(v: unknown) {
  const { USD: _, ...rates } = cleanRates(v);
  return rates;
}

// --- what is connected ---------------------------------------------------

const MB = 1024 * 1024;

app.get('/connections', async (c) => {
  const { env } = c;
  const r2 = !!env.FILES;
  const res = await stmt(
    env.DB,
    `SELECT (SELECT coalesce(sum(size), 0) FROM files WHERE store = 'r2') AS r2,
            (SELECT count(*) FROM notifications WHERE mail = 1) AS queued, (SELECT count(*) FROM notifications WHERE mail = 3) AS failed,
            (SELECT count(*) FROM push_subs) AS devices, (SELECT value FROM settings WHERE key = 'job_at') AS job_at,
            EXISTS (SELECT 1 FROM settings WHERE key = 'keys:mail') AS own_mail, EXISTS (SELECT 1 FROM settings WHERE key = 'keys:google') AS own_google,
            EXISTS (SELECT 1 FROM attempts a JOIN json_each(?) m ON m.key = a.key WHERE a.n >= m.value AND a.until >= datetime('now')) AS full`,
    JSON.stringify(MAILS),
  ).all<{ r2: number; queued: number; failed: number; devices: number; job_at: string | null; own_mail: number; own_google: number; full: number }>();
  const now = res.results[0];
  return c.json({
    // In D1 everything shares the one limit; the database tells its own size.
    files: { on: canSeal(env), store: r2 ? 'r2' : 'd1', used_mb: Math.round(((r2 ? now.r2 : res.meta.size_after) / MB) * 10) / 10, limit_mb: r2 ? 10 * 1024 : 500 },
    google: { on: googleOn(env), own: !!now.own_google, callback: googleBack(originOf(c)) },
    mail: { on: mailOn(env), own: !!now.own_mail, via: mailVia(env), from: mailFrom(env), queued: now.queued, failed: now.failed, full: !!now.full },
    inbox: { on: !!env.INBOX_DOMAIN, domain: env.INBOX_DOMAIN ?? '' },
    push: { on: pushOn(env), devices: now.devices },
    job_at: parse<string | null>(now.job_at, null),
  } satisfies Connections);
});

const TEST_MAIL: Record<Lang, { subject: string; line: string }> = {
  uz: { subject: 'Sinov xati', line: uzText('Pochta ulangan. Talabalar va xodimlarga bildirishnomalar shu manzildan boradi.') },
  ru: { subject: 'Проверочное письмо', line: 'Почта подключена. Уведомления студентам и сотрудникам будут приходить с этого адреса.' },
  en: { subject: 'Test message', line: 'Mail is connected. Notifications to students and staff will come from this address.' },
};
async function testMail(c: Ctx, env: Bindings) {
  const me = c.get('user');
  const { subject, line } = TEST_MAIL[me.lang];
  try {
    await sendMail(env, { to: me.email, subject, lines: [line], lang: me.lang });
  } catch (err) {
    const detail = String((err as Error)?.message ?? err).slice(0, 300);
    badWith(REFUSED.test(detail) ? 'mail_refused' : 'mail_failed', 400, { detail });
  }
}
app.post('/mail-test', async (c) => {
  if (!mailOn(c.env)) bad('mail_off', 409);
  await testMail(c, c.env);
  return c.json({ ok: true });
});

const NO_MAIL: Partial<Bindings> = { EMAIL: undefined, MAIL_FROM: undefined, RESEND_API_KEY: undefined, GMAIL_USER: undefined, GMAIL_PASSWORD: undefined };

/** Kept only when the test mail has gone out: { user, password } of a Gmail account, or { key, from } of Resend. */
app.put('/connections/mail', async (c) => {
  const b = await body(c);
  let keys: Keys;
  if (b.key === undefined) {
    // Google shows it in groups of four letters, and a phone begins with a capital one.
    const password = text(b.password, 60).replace(/\s/g, '').toLowerCase();
    keys = { GMAIL_USER: validEmail(b.user), GMAIL_PASSWORD: password };
    if (!/^[a-z]{16}$/.test(password)) bad('invalid:gmail_password');
  } else {
    keys = { RESEND_API_KEY: text(b.key, 200), MAIL_FROM: `ApplyFuture <${validEmail(b.from)}>` };
    if (!/^re_\w+$/.test(keys.RESEND_API_KEY!)) bad('invalid:mail_key');
  }
  const env = { ...c.env, ...NO_MAIL, ...keys };
  await testMail(c, env);
  await saveKeys(c.env, 'keys:mail', keys);
  await c.env.DB.batch([
    logStmt(c, 'settings', { ref: 'mail' }),
    // What could not go out in the last two days (older news is no news) goes now.
    stmt(c.env.DB, `UPDATE notifications SET mail = 1, mail_tries = 0, mail_next = datetime('now') WHERE mail IN (1, 3) AND created_at >= datetime('now', '-2 days')`),
  ]);
  await later(c, flushMail(env, originOf(c)));
  return c.json({ ok: true });
});

/** Kept only when Google knows this pair and the way back to us: { id, secret }. */
app.put('/connections/google', async (c) => {
  const b = await body(c);
  const [id, secret] = [need(b.id, 'google_id', 200), need(b.secret, 'google_secret', 200)];
  if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(id)) bad('invalid:google_id');
  const why = await googleRefuses(id, secret, googleBack(originOf(c)));
  if (why === 'callback') bad('google_callback');
  if (why) bad('google_client');
  await saveKeys(c.env, 'keys:google', { GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret });
  await logAccess(c, 'settings', { ref: 'google' });
  return c.json({ ok: true });
});

for (const what of ['mail', 'google'] as const) {
  app.delete(`/connections/${what}`, async (c) => {
    await saveKeys(c.env, `keys:${what}`, null);
    await logAccess(c, 'settings', { ref: what });
    return c.json({ ok: true });
  });
}

export default app;
