// Telling people: one row per notification, shown in the app, and from it a push
// and a mail. Texts are made when they are read, in the reader's own language.
import { tashkentToday } from '../shared/dates';
import type { Lang } from '../shared/names';
import { noticeText, type NoticeKind, type NoticeParams } from '../shared/notify';
import type { Role } from '../shared/types';
import { countStmt } from './access';
import { all, later, parse, run, stamp, stmt, type Bindings, type Ctx, type P } from './db';
import { withKeys } from './keys';
import { FULL, mailOn, REFUSED, sendMail } from './mail';
import { wake } from './push';

export interface NewNotice {
  to: number;
  kind: NoticeKind;
  params: NoticeParams;
  /** Page of the app it opens: '/apps/12'. */
  link: string;
  /** Also by mail, if the person wants mails and the address is proven. Default: yes. */
  mail?: boolean;
  /** Give it only once, ever: 'deadline:12:7'. */
  once?: string;
  /** Only when the statement before it in the batch changed a row. */
  ifChanged?: boolean;
}

/** mail, mail_next, push: by mail to whoever wants that and has a proven address, and on their devices (`wake`). */
const ways = (mail = true) =>
  `${mail ? 'CASE WHEN u.mail_on = 1 AND u.email_verified = 1 THEN 1 ELSE 0 END' : '0'}, datetime('now'), EXISTS (SELECT 1 FROM push_subs ps WHERE ps.user_id = u.id)`;

/**
 * The INSERT for a notification, to put in the same batch as the change it tells about:
 * either both happen or neither. Afterwards call `deliver(c, ids)`.
 */
export const noticeStmt = (db: D1Database, n: NewNotice) =>
  stmt(
    db,
    `INSERT INTO notifications (user_id, kind, params, link, once, mail, mail_next, push)
     SELECT u.id, ?, ?, ?, ?, ${ways(n.mail)}
       FROM users u WHERE u.id = ? AND u.active = 1${n.ifChanged ? ' AND changes() = 1' : ''}
     ON CONFLICT (once) DO NOTHING`,
    n.kind, JSON.stringify(n.params), n.link, n.once ?? null, n.to,
  );

/** The same for everybody a query finds, each time only once. All pieces are SQL; `u` is who hears of it, and a word that is NULL is left out. Answers their ids. */
export const noticesFor = (db: D1Database, n: { kind: NoticeKind; params: string; link: string; once: string; from: string }, ...values: P[]) =>
  stmt(
    db,
    `INSERT INTO notifications (user_id, kind, params, link, once, mail, mail_next, push)
     SELECT u.id, '${n.kind}', json_patch('{}', json_object(${n.params})), ${n.link}, '${n.kind}:' || ${n.once}, ${ways()}
       FROM ${n.from}
     ON CONFLICT (once) DO NOTHING RETURNING user_id`,
    ...values,
  );

const ofUs = (id: string) => `(SELECT id FROM users WHERE id = ${id} AND active = 1 AND role IN ('staff', 'admin'))`;
/** For `noticesFor`: `u` is who of the staff hears about application `x` of student `o`, chosen as in `staffFor`. */
export const KEEPER = `u.active = 1 AND u.role IN ('staff', 'admin') AND u.id = coalesce(${ofUs('x.staff_id')}, ${ofUs('o.manager_id')}, CASE u.role WHEN 'admin' THEN u.id END)`;

/** After the answer has gone out: wakes the phones and sends the waiting mails. */
export const deliver = (c: Ctx, userIds: number[]) =>
  later(c, withKeys(c.env).then((env) => Promise.all([wake(env, userIds), flushMail(env, new URL(c.req.url).origin, 5)])));

/** Notification rows with delivery, when there is no other change to batch with. */
export async function tell(c: Ctx, notices: NewNotice[]) {
  if (!notices.length) return;
  await c.env.DB.batch(notices.map((n) => noticeStmt(c.env.DB, n)));
  await deliver(c, notices.map((n) => n.to));
}

/**
 * Of the hundred mails a day that are free (see MAILS). Any stranger can cause mails to our staff, who see everything in the
 * app as well: all of them together get twenty, so that the news about applications still reach the students.
 */
const TO_STAFF = { key: 'mails:staff', max: 20 };

const OPEN: Record<Lang, string> = { uz: 'Ilovada ochish', ru: 'Открыть в приложении', en: 'Open in the app' };

/**
 * Sends waiting mails, at most `max` at a time. A refused one is tried again after
 * 10 minutes, an hour and six hours, then marked as failed (the admin sees how many).
 */
export async function flushMail(env: Bindings, origin: string, max = 20): Promise<number> {
  if (!mailOn(env)) return 0;
  const db = env.DB;
  // Taking them first, so that two flushes at once do not send the same mail twice.
  const rows = await all<{ id: number; user_id: number; kind: NoticeKind; params: string; link: string; mail_tries: number }>(
    db,
    `UPDATE notifications SET mail_tries = mail_tries + 1,
            mail_next = datetime('now', CASE mail_tries WHEN 0 THEN '+10 minutes' WHEN 1 THEN '+1 hour' ELSE '+6 hours' END)
      WHERE id IN (SELECT id FROM notifications WHERE mail = 1 AND mail_next <= datetime('now') ORDER BY id LIMIT ?)
      RETURNING id, user_id, kind, params, link, mail_tries`,
    max,
  );
  let sent = 0;
  for (const r of rows) {
    const [u] = await all<{ email: string; lang: Lang; mail_on: number; role: Role; had: number | null }>(
      db, `SELECT email, lang, mail_on, role, (SELECT n FROM attempts WHERE key = ? AND until > datetime('now')) AS had FROM users WHERE id = ? AND active = 1 AND email_verified = 1`, TO_STAFF.key, r.user_id,
    );
    // That somebody has set a new password is always told.
    const counted = u?.role !== 'student' && r.kind !== 'password_set';
    if (!u?.mail_on || (counted && (u.had ?? 0) >= TO_STAFF.max)) {
      await run(db, 'UPDATE notifications SET mail = 0 WHERE id = ?', r.id);
      continue;
    }
    try {
      const { title, body } = noticeText(r.kind, parse<NoticeParams>(r.params, {}), u.lang);
      await sendMail(env, { to: u.email, subject: title, lines: [body], button: { label: OPEN[u.lang], url: origin + r.link }, lang: u.lang });
      // Together, because a run has few queries.
      await db.batch([stmt(db, 'UPDATE notifications SET mail = 2 WHERE id = ?', r.id), ...(counted ? [countStmt(db, TO_STAFF.key, 24 * 60)] : [])]);
      sent++;
    } catch (err) {
      console.error('mail', err);
      // The others would fare no better: they wait, and what was not tried costs them none of their tries.
      const wait = async (from: number) =>
        run(db, 'UPDATE notifications SET mail_tries = mail_tries - 1 WHERE mail = 1 AND id IN (SELECT value FROM json_each(?))', JSON.stringify(rows.slice(from).map((x) => x.id)));
      if (FULL.test(String(err))) {
        // No fault of this mail either.
        await wait(rows.indexOf(r));
        break;
      }
      if (r.mail_tries >= 4) await run(db, 'UPDATE notifications SET mail = 3 WHERE id = ?', r.id);
      if (REFUSED.test(String(err))) {
        await wait(rows.indexOf(r) + 1);
        await sayRefused(db);
        break;
      }
    }
  }
  return sent;
}

/** The admins connect the mail again; until then everybody else counts on it. Once a day. */
async function sayRefused(db: D1Database) {
  const admins = await all<{ id: number }>(db, `SELECT id FROM users WHERE role = 'admin' AND active = 1`);
  const once = `mail_refused:${tashkentToday()}`;
  if (admins.length) await db.batch(admins.map((a) => noticeStmt(db, { to: a.id, kind: 'mail_refused', params: {}, link: '/staff/office', mail: false, once: `${once}:${a.id}` })));
}

/** Who of the staff hears about a student: the keeper, else the student's manager, else the admins. */
export async function staffFor(db: D1Database, studentId: number, keeperId: number | null = null): Promise<number[]> {
  const rows = await all<{ id: number; rank: number }>(
    db,
    `SELECT id, CASE WHEN id = ?1 THEN 0 WHEN id = (SELECT manager_id FROM users WHERE id = ?2) THEN 1 ELSE 2 END AS rank
       FROM users
      WHERE active = 1 AND role IN ('staff', 'admin')
        AND (role = 'admin' OR id = ?1 OR id = (SELECT manager_id FROM users WHERE id = ?2))
      ORDER BY rank, id`,
    keeperId ?? 0, studentId,
  );
  const best = rows[0]?.rank;
  return rows.filter((r) => r.rank === best).map((r) => r.id);
}

export { stamp };
