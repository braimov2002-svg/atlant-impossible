// What several routes do with accounts: links that work once, the mails that carry
// them, and removing a student for good.
import { uzText, type Lang } from '../shared/names';
import { FINAL } from '../shared/status';
import { randomToken, sha256 } from './crypto';
import { all, first, stmt, type Bindings } from './db';
import { dropFiles, type FileRow } from './files';
import { sendMail } from './mail';

type LinkKind = 'reset' | 'verify' | 'desktop';

/**
 * Makes a link that works once and answers its token; only the hash of it is stored.
 * Older links of this kind for this person stop working.
 */
export async function makeLink(env: Bindings, userId: number, kind: LinkKind, minutes: number, data = ''): Promise<string> {
  const db = env.DB;
  const token = randomToken();
  await db.batch([
    stmt(db, `DELETE FROM one_time WHERE (user_id = ? AND kind = ?) OR expires_at <= datetime('now')`, userId, kind),
    stmt(
      db, `INSERT INTO one_time (token_hash, kind, user_id, data, expires_at) VALUES (?, ?, ?, ?, datetime('now', '+' || ? || ' minutes'))`,
      await sha256(token), kind, userId, data, minutes,
    ),
  ]);
  return token;
}

/**
 * A link that still works. What it is for happens in one batch with
 * `DELETE FROM one_time WHERE token_hash = ?`: should that fail, it can be opened again.
 */
export const findLink = async (db: D1Database, kind: LinkKind, token: unknown) =>
  first<{ token_hash: string; user_id: number; data: string }>(
    db, `SELECT token_hash, user_id, data FROM one_time WHERE token_hash = ? AND kind = ? AND expires_at > datetime('now')`,
    await sha256(typeof token === 'string' ? token : ''), kind,
  );

/** Uses a link up. Null: unknown, too old, used before, or not made for this `data`. */
export async function takeLink(db: D1Database, kind: LinkKind, token: unknown, data: string | null = null) {
  return first<{ user_id: number; data: string }>(
    db,
    `DELETE FROM one_time WHERE token_hash = ?1 AND kind = ?2 AND data = coalesce(?3, data) AND expires_at > datetime('now') RETURNING user_id, data`,
    await sha256(typeof token === 'string' ? token : ''), kind, data,
  );
}

// --- mails ---------------------------------------------------------------

// Whoever typed the address may not be its owner, so nothing they typed stands in these mails.
interface Words {
  subject: string;
  lines: string[];
  button: string;
}
const CHECK: Record<Lang, Words> = {
  uz: {
    subject: 'Email manzilingizni tasdiqlang',
    lines: [
      'Tugmani bosing: shunda bu manzil sizniki ekanini bilamiz va arizangiz haqidagi xabarlarni shu yerga yuboramiz. Havola 24 soat ishlaydi.',
      "Agar ro'yxatdan o'tmagan bo'lsangiz, bu xatga e'tibor bermang.",
    ],
    button: 'Manzilni tasdiqlash',
  },
  ru: {
    subject: 'Подтвердите адрес почты',
    lines: [
      'Нажмите кнопку: так мы узнаем, что адрес ваш, и будем присылать сюда новости о ваших заявках. Ссылка действует 24 часа.',
      'Если вы не регистрировались, не обращайте внимания на это письмо.',
    ],
    button: 'Подтвердить адрес',
  },
  en: {
    subject: 'Confirm your e-mail address',
    lines: [
      'Press the button so that we know the address is yours and can send news about your applications here. The link works for 24 hours.',
      'If you did not sign up, please ignore this message.',
    ],
    button: 'Confirm the address',
  },
};
const RESET: Record<Lang, Words> = {
  uz: {
    subject: "Yangi parol qo'yish",
    lines: ['Tugmani bosing va yangi parol kiriting. Havola bir soat ichida, faqat bir marta ishlaydi.', "Agar buni siz so'ramagan bo'lsangiz, hech narsa qilmang: parolingiz o'zgarmaydi."],
    button: "Yangi parol qo'yish",
  },
  ru: {
    subject: 'Новый пароль',
    lines: ['Нажмите кнопку и введите новый пароль. Ссылка действует один час и срабатывает один раз.', 'Если вы этого не просили, ничего не делайте: пароль останется прежним.'],
    button: 'Задать новый пароль',
  },
  en: {
    subject: 'Set a new password',
    lines: ['Press the button and enter a new password. The link works once, within one hour.', 'If you did not ask for this, do nothing: your password stays the same.'],
    button: 'Set a new password',
  },
};

interface Addressee {
  id: number;
  email: string;
  lang: Lang;
}
async function mailLink(env: Bindings, to: Addressee, words: Record<Lang, Words>, url: string) {
  const w = words[to.lang];
  const say = to.lang === 'uz' ? uzText : (s: string) => s;
  await sendMail(env, { to: to.email, subject: say(w.subject), lines: w.lines.map(say), button: { label: say(w.button), url }, lang: to.lang });
}

/** The mail that proves the address: the link remembers which one it was sent to. */
export const mailCheck = async (env: Bindings, origin: string, to: Addressee) =>
  mailLink(env, to, CHECK, `${origin}/verify/${await makeLink(env, to.id, 'verify', 24 * 60, to.email)}`);

/** The mail for a forgotten password. 'mail': whoever has the link also has the mailbox. */
export const mailReset = async (env: Bindings, origin: string, to: Addressee) =>
  mailLink(env, to, RESET, `${origin}/reset/${await makeLink(env, to.id, 'reset', 60, 'mail')}`);

// --- removing a student --------------------------------------------------

/**
 * Removes a student for good: files, documents, profile, letters, conversation and the
 * account itself. Applications stay as numbers for our statistics, without a word about
 * the person; the log keeps who of our staff did something, but not about whom.
 */
export async function eraseStudent(env: Bindings, userId: number): Promise<void> {
  const db = env.DB;
  // Files first: should this stop halfway, the account is still there and it can be done again.
  await dropFiles(env, await all<Pick<FileRow, 'id' | 'parts' | 'store'>>(db, 'SELECT id, parts, store FROM files WHERE user_id = ?', userId));

  const open = `user_id = ? AND status NOT IN (${FINAL.map((s) => `'${s}'`).join()})`;
  // An admission stays an admission in our numbers: such an offer is declined, not withdrawn.
  const closed = `CASE status WHEN 'accepted' THEN 'declined' ELSE 'withdrawn' END`;
  await db.batch([
    stmt(db, `INSERT INTO events (application_id, kind, status) SELECT id, 'status', ${closed} FROM applications WHERE ${open}`, userId),
    stmt(db, `UPDATE applications SET status = ${closed}, updated_at = datetime('now') WHERE ${open}`, userId),
    stmt(
      db,
      `UPDATE applications SET major = '', needs = NULL, snapshot = NULL, portal_url = '', portal_login = '', portal_secret = NULL,
              app_number = '', courier = '', tracking = '', student_note = '', interview_place = ''
        WHERE user_id = ?`,
      userId,
    ),
    stmt(db, `UPDATE events SET note = '' WHERE application_id IN (SELECT id FROM applications WHERE user_id = ?)`, userId),
    // Their own notifications, and what our staff were told about them: the link says about whom.
    // Not so with a report, which is known by its words and its moment. Nor with a request, and since then that may have
    // been taken back and the student renamed: of those only the ones that came with somebody else's request stay.
    stmt(
      db,
      `DELETE FROM notifications WHERE user_id = ?1 OR (user_id IN (SELECT id FROM users WHERE role IN ('staff', 'admin')) AND (
         link IN (?2, ?3) OR link IN (SELECT '/staff/queue/' || id FROM applications WHERE user_id = ?1)
         OR (link = '/staff/data/reports' AND EXISTS (SELECT 1 FROM reports r WHERE r.user_id = ?1
           AND instr(r.text, json_extract(params, '$.text')) = 1 AND notifications.created_at BETWEEN r.created_at AND datetime(r.created_at, '2 seconds')))
         OR (link = '/staff/requests' AND (json_extract(params, '$.name'), created_at) NOT IN (
           SELECT name, datetime(created_at, late.value || ' seconds') FROM requests, json_each('[0, 1, 2]') AS late WHERE user_id <> ?1))))`,
      userId, `/staff/students/${userId}`, `/staff/messages?student=${userId}`,
    ),
    stmt(db, 'DELETE FROM messages WHERE student_id = ?', userId),
    ...['documents', 'files', 'profiles', 'push_subs', 'favorites', 'country_watch', 'requests', 'reports', 'letters', 'sessions', 'one_time'].map((t) => stmt(db, `DELETE FROM ${t} WHERE user_id = ?`, userId)),
    stmt(db, `UPDATE access_log SET student_id = NULL, ref = '' WHERE student_id = ?`, userId),
    stmt(
      db,
      `UPDATE users SET email = 'erased-' || id || '@invalid', email_verified = 0, google_sub = NULL, name = '', find = '', pass_hash = NULL, pass_salt = NULL,
              active = 0, mail_on = 0, manager_id = NULL, inbox = NULL, erased_at = datetime('now')
        WHERE id = ?`,
      userId,
    ),
  ]);
}
