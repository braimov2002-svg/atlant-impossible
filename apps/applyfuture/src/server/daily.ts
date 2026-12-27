// The job that runs every ten minutes (`hourly`; cron in wrangler.jsonc): sends waiting mails, wakes the phones that
// are left, and once a day, from eight in the morning in Tashkent, reminds people, fetches exchange rates and cleans up.
import { daysBetween, tashkentToday } from '../shared/dates';
import type { Rates } from '../shared/rounds';
import { CURRENCIES, type Currency } from '../shared/names';
import type { NoticeKind } from '../shared/notify';
import { eraseStudent } from './accounts';
import { byStudent, hasProgram, ownParam, refreshDrafts, startsFor, withUs } from './apps';
import { outdateStmts, renewLate } from './catalog';
import { all, first, parse, run, stamp, stmt, type Bindings } from './db';
import { dropFiles, type FileRow } from './files';
import { flushMail, KEEPER, noticesFor } from './notices';
import { readySql } from './profiles';
import { wake, wakeWaiting } from './push';
import { cleanRates, getSettings, putSetting } from './settings';

/** One part failing must not stop the others. */
async function part<T>(name: string, work: () => Promise<T>): Promise<T | null> {
  try {
    return await work();
  } catch (err) {
    console.error('hourly', name, err);
    return null;
  }
}

/** deliver() for work that no request started: links in mails need the address of the site, which is kept in the settings. */
export async function deliverAlone(env: Bindings, userIds: number[], mails: number) {
  const row = await first<{ value: string }>(env.DB, `SELECT value FROM settings WHERE key = 'origin'`);
  const origin = parse(row?.value, '');
  try {
    // First, because forgetting devices that are gone may use up the queries of this run,
    // and a mail that cannot be marked as sent would go out again.
    if (origin) await flushMail(env, origin, mails);
  } finally {
    // Those a run before this one had no room for, when it has nobody of its own.
    await (userIds.length ? wake(env, userIds) : wakeWaiting(env));
  }
}

export async function hourly(env: Bindings, now: Date): Promise<void> {
  const db = env.DB;
  await part('job_at', () => putSetting(db, 'job_at', stamp(now)));
  const today = tashkentToday(now);
  const hour = (now.getUTCHours() + 5) % 24;
  // Of two runs only one takes the day. It is over (daily_on) when the reminders are given: what is cut off before that is
  // taken up an hour later, but only until noon – the day's work reads the whole catalog, and D1 allows 5 million rows a day.
  const mine =
    hour >= 8 &&
    (await part('daily_try', () =>
      first(
        db,
        `INSERT INTO settings (key, value) SELECT 'daily_try', ?2 WHERE NOT EXISTS (SELECT 1 FROM settings WHERE key = 'daily_on' AND value >= ?1)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = datetime('now') WHERE settings.value <= ?3
         RETURNING key`,
        JSON.stringify(today), JSON.stringify(stamp(now)), JSON.stringify(stamp(new Date(hour < 12 ? now.getTime() - 3_600_000 : Date.parse(today)))),
      ),
    ));
  const told = mine ? await dailyJobs(env, today, now) : [];
  await part('documents', () => renewLate(db));
  // One run may make 50 queries and 50 requests; a mail takes two queries, and the day's work needs its share.
  await part('mail', () => deliverAlone(env, told, mine ? 10 : 20));
}

/** The day's work. Answers whose phones to wake, the most urgent first. */
export async function dailyJobs(env: Bindings, today: string, now: Date): Promise<number[]> {
  const db = env.DB;
  // Who may still be shown comes first, then the drafts that depend on it, then the reminders that count the days to those.
  const shown = await part('catalog', () => db.batch(outdateStmts(db)));
  const moved = await part('drafts', () => refreshDrafts(env));
  let done = !!shown && !!moved;
  // All in one question, because a run has few of them; should one be broken, each on its own.
  let told = await remind(db, REMINDERS, today, stamp(now)).catch(() => null);
  if (!told) {
    told = [];
    for (const r of REMINDERS) {
      const some = await part(r.kind, () => remind(db, [r], today, stamp(now)));
      told.push(...(some ?? []));
      done &&= !!some;
    }
  }
  if (done) await part('daily_on', () => putSetting(db, 'daily_on', today));
  await part('rates', () => newRates(env));
  await part('cleaning', () =>
    db.batch([
      stmt(db, 'DELETE FROM sessions WHERE expires_at <= ?', stamp(now)),
      stmt(db, 'DELETE FROM one_time WHERE expires_at <= ?', stamp(now)),
      stmt(db, 'DELETE FROM attempts WHERE until <= ?', stamp(now)),
      stmt(db, `DELETE FROM notifications WHERE read_at IS NOT NULL AND created_at < datetime(?, '-180 days')`, stamp(now)),
      // Mails wait here even while no mail service is connected: the first ones after that would be weeks old.
      stmt(db, `UPDATE notifications SET mail = 0 WHERE mail = 1 AND created_at < datetime('now', '-2 days')`),
      // A letter whose text never came: see leftovers.
      stmt(db, `DELETE FROM letters WHERE body = '' AND created_at < datetime(?, '-1 day')`, stamp(now)),
      // Older versions no application was sent with. From the oldest on: the one before it would become the current paper.
      stmt(
        db,
        `DELETE FROM documents WHERE (SELECT n.created_at FROM documents n WHERE n.id = documents.replaced_by) < datetime(?, '-30 days')
            AND NOT EXISTS (SELECT 1 FROM documents o WHERE o.replaced_by = documents.id) AND NOT EXISTS (SELECT 1 FROM application_docs x WHERE x.document_id = documents.id)`,
        stamp(now),
      ),
    ]),
  );
  await part('leftovers', () => leftovers(env, stamp(now)));
  await part('erased', () => eraseAgain(env));
  return [...new Set([...told, ...(moved ?? [])])];
}

/** Files that belong to no paper and no letter: a run that is cut off in the middle cannot tidy up after itself. */
async function leftovers(env: Bindings, now: string) {
  await dropFiles(env, await all<Pick<FileRow, 'id' | 'parts' | 'store'>>(
    env.DB,
    `SELECT id, parts, store FROM files
      WHERE created_at < datetime(?, '-1 day') AND id NOT IN (SELECT file_id FROM documents UNION ALL SELECT file_id FROM letter_files) LIMIT 300`,
    now,
  ));
}

/** Something still on its way while a student was erased may have come in after it. */
async function eraseAgain(env: Bindings) {
  const has = (t: string, k = 'user_id') => `EXISTS (SELECT 1 FROM ${t} WHERE ${k} = u.id)`;
  // Reports have no index by student: one list of them for all.
  const late = [has('files'), has('documents'), has('letters'), has('messages', 'student_id'), has('requests'), has('push_subs'), has('favorites'), has('country_watch'), 'u.id IN (SELECT user_id FROM reports)', `u.id IN (SELECT user_id FROM applications WHERE status = 'draft')`];
  const u = await first<{ id: number }>(env.DB, `SELECT id FROM users u WHERE erased_at IS NOT NULL AND (${late.join(' OR ')}) LIMIT 1`);
  if (u) await eraseStudent(env, u.id);
}

// --- reminders -----------------------------------------------------------

/** Pieces of SQL about x (the application or paper), u (who hears of it) and p (today, now). */
interface Piece {
  params: string;
  link: string;
  /** What makes it another reminder: its subject, and the day or hour it is about. */
  once: string;
  from: string;
}
interface Reminder extends Piece {
  kind: NoticeKind;
  /** What whoever keeps the application hears about it. */
  keeper?: Piece;
}

/** Gives reminders to everybody they concern; answers who got one. */
async function remind(db: D1Database, list: Reminder[], today: string, now: string) {
  const told = await db.batch<{ user_id: number }>(
    list.flatMap((r) => [r, ...(r.keeper ? [r.keeper] : [])].map((x) => noticesFor(db, { ...x, kind: r.kind, from: `(SELECT ?1 AS today, ?2 AS now) p CROSS JOIN ${x.from}` }, today, now))),
  );
  return told.flatMap((r) => r.results.map((row) => row.user_id));
}

/**
 * A last day and the steps before it at which people hear of it. A step is still due when
 * its day was missed: with 5 days left the reminder of the 7th day is given, if it never was.
 */
function countdown(day: string, steps: number[]) {
  const left = `CAST(julianday(${day}) - julianday(p.today) AS INTEGER)`;
  return {
    left,
    soon: `${day} BETWEEN p.today AND date(p.today, '+${Math.max(...steps)} days')`,
    step: `${day} || ':' || CASE ${steps.map((s) => `WHEN ${left} <= ${s} THEN ${s}`).join(' ')} END`,
  };
}
/** Our own last day, and after it the one of the university. */
const LAST = `CASE WHEN x.send_by < p.today THEN x.close_on ELSE x.send_by END`;
const toSend = countdown(`(${LAST})`, [1, 3, 7, 14]);
const toAnswer = countdown('x.offer_until', [1, 3, 7]);
const toHandIn = countdown('x.close_on', [0, 1, 3]);
const toSubmit = countdown('x.close_on', [0, 1, 3, 7, 14]);
const toStart = countdown(`(x.term || '-01')`, [45, 60, 90, 120]);
const valid = countdown('x.expires_on', [7, 30, 90]);

const UNI = `'uni', json_extract(x.uni, '$.name')`;
const ABOUT = `'about', CASE x.close_sure WHEN 0 THEN 1 END`;
/** The student deals with the university themselves: they hear of it in other words, and once we have checked it nobody of us does. */
const own = byStudent('x');
const HAND = ownParam('x');
const PAGE = `'/apps/' || x.id`;
const OWNER = 'JOIN users u ON u.id = x.user_id AND u.active = 1';
/** The same reminder for whoever keeps the application, with the name of the student. */
const keeper = (params: string, once: string, where: string): Piece => ({
  params: `${params}, 'student', o.name`, link: `'/staff/queue/' || x.id`, once: `x.id || ':' || ${once} || ':' || u.id`,
  from: `applications x JOIN users o ON o.id = x.user_id AND o.active = 1 JOIN users u ON ${KEEPER} WHERE ${where}`,
});

/** When the application came back to the student, or the offer came, and how many days ago that is. */
const ASKED = `(SELECT max(e.created_at) FROM events e WHERE e.application_id = x.id AND e.kind = 'status')`;
const waited = `CAST(julianday(p.today) - julianday(date(${ASKED}, '+5 hours')) AS INTEGER)`;
const asked = `${ASKED} || ':' || CASE WHEN ${waited} >= 14 THEN 14 WHEN ${waited} >= 7 THEN 7 ELSE 3 END`;
/** When the university should have answered. */
const ANSWER = `coalesce(x.expected_on, date(x.sent_at, '+60 days'))`;
const silent = `x.status IN ('sent', 'mailed', 'review', 'interview', 'waitlist') AND ${ANSWER} < p.today AND ${ANSWER} >= date(p.today, '-60 days') AND NOT (x.status = 'interview' AND x.interview_at > p.now)`;
/** The last day has passed and the university never had it. */
const missed = `x.sent_at IS NULL AND x.close_on < p.today AND x.close_on >= date(p.today, '-14 days')`;
/** The programme of the application is in the catalog today (as `p`, which hides the one of today and now: there ?1 is the day). */
const listed = (what = '1') =>
  `EXISTS (SELECT 1 FROM institutions n, json_each(n.data, '$.programs') p WHERE n.id = x.university_id AND n.active = 1 AND json_extract(p.value, '$.code') = x.program_code AND ${what})`;
/** Its university is only not shown for a while. */
const hidden = `EXISTS (SELECT 1 FROM institutions n WHERE n.id = x.university_id AND n.active = 0 AND ${hasProgram('n', 'x')})`;
const { stands, goes, twin } = startsFor('x');

/** The most urgent first: that is also the order in which mails go out. */
const REMINDERS: Reminder[] = [
  {
    // Today's and tomorrow's: this runs once a day, and only an hour before would be too late.
    kind: 'interview', params: `${UNI}, 'at', x.interview_at, 'place', x.interview_place`, link: PAGE, once: `x.id || ':' || x.interview_at`,
    from: `applications x ${OWNER} WHERE x.status = 'interview' AND x.interview_at > p.now AND date(x.interview_at, '+5 hours') <= date(p.today, '+1 day') ORDER BY x.interview_at`,
  },
  {
    kind: 'offer', params: `${UNI}, 'days', ${toAnswer.left}, 'date', x.offer_until, ${HAND}`, link: PAGE, once: `x.id || ':' || ${toAnswer.step}`,
    from: `applications x ${OWNER} WHERE x.status = 'accepted' AND ${toAnswer.soon} ORDER BY x.offer_until`,
    keeper: keeper(`${UNI}, 'days', ${toAnswer.left}, 'date', x.offer_until`, toAnswer.step, `x.status = 'accepted' AND NOT ${own} AND ${toAnswer.soon} ORDER BY x.offer_until`),
  },
  {
    // Not every university names a last day.
    kind: 'unanswered', params: `${UNI}, 'days', ${waited}, ${HAND}`, link: PAGE, once: `x.id || ':' || ${asked}`,
    from: `applications x ${OWNER} WHERE x.status = 'accepted' AND x.offer_until IS NULL AND ${waited} BETWEEN 3 AND 60`,
    keeper: keeper(`${UNI}, 'days', ${waited}`, asked, `x.status = 'accepted' AND NOT ${own} AND x.offer_until IS NULL AND ${waited} BETWEEN 3 AND 60`),
  },
  {
    // It lies with us while the last day of the university comes near.
    kind: 'closing', ...keeper(`${UNI}, 'date', x.close_on, ${ABOUT}, ${HAND}`, toHandIn.step, `${withUs('x')} AND x.sent_at IS NULL AND ${toHandIn.soon} ORDER BY x.close_on`),
  },
  {
    // It is checked, and the student submits it themselves; in the last days they need not wait for our check (`cannotWait`).
    kind: 'submit', params: `${UNI}, 'days', ${toSubmit.left}, 'date', x.close_on, ${ABOUT}, ${HAND}, 'status', CASE x.status WHEN 'submitted' THEN x.status END`, link: PAGE, once: `x.id || ':' || ${toSubmit.step}`,
    from: `applications x ${OWNER} WHERE x.sent_at IS NULL AND ${own} AND ((x.status = 'preparing' AND ${toSubmit.soon}) OR (x.status = 'submitted' AND ${toHandIn.soon})) ORDER BY x.close_on`,
  },
  {
    kind: 'deadline', params: `${UNI}, 'days', ${toSend.left}, 'date', ${LAST}, 'late', CASE WHEN x.send_by < p.today THEN 1 END, ${ABOUT}, ${HAND}`, link: PAGE, once: `x.id || ':' || ${toSend.step}`,
    // Not for a draft that cannot be sent: its start comes before the student has finished school or university.
    from: `applications x ${OWNER} LEFT JOIN profiles s ON s.user_id = x.user_id
            WHERE ((x.status = 'draft' AND x.term >= ${readySql(`json_extract(x.program, '$.level')`)}) OR (x.status = 'fix' AND x.sent_at IS NULL)) AND ${toSend.soon} ORDER BY ${LAST}`,
  },
  {
    // What was asked for and has not come. Close to the last day the reminder above says it. What the university asks for goes to whoever has applied there.
    kind: 'waiting', params: `${UNI}, 'days', ${waited}, 'own', CASE WHEN x.sent_at IS NOT NULL AND ${own} THEN 1 END`, link: PAGE, once: `x.id || ':' || ${asked}`,
    from: `applications x ${OWNER} WHERE x.status = 'fix' AND ${waited} BETWEEN 3 AND 30 AND (x.sent_at IS NOT NULL OR x.send_by IS NULL OR x.send_by > date(p.today, '+14 days'))`,
    keeper: keeper(`${UNI}, 'days', ${waited}`, asked, `x.status = 'fix' AND ${waited} BETWEEN 7 AND 30 AND (CASE WHEN x.sent_at IS NOT NULL THEN NOT ${own} ELSE x.close_on IS NULL OR x.close_on >= p.today END)`),
  },
  {
    // Drafts with another start to go to have gone there already, or go tomorrow (refreshDrafts).
    kind: 'closed', params: `${UNI}, 'date', x.close_on, 'status', x.status, ${ABOUT}, ${HAND}`, link: PAGE, once: `x.id || ':' || x.close_on`,
    from: `applications x ${OWNER} LEFT JOIN profiles s ON s.user_id = x.user_id WHERE (x.status IN ('draft', 'fix') OR (x.status IN ('submitted', 'preparing') AND ${own})) AND ${missed} AND NOT (x.status = 'draft' AND NOT ${twin} AND ${listed(goes)})`,
    keeper: keeper(`${UNI}, 'date', x.close_on, 'status', x.status, ${ABOUT}, ${HAND}`, 'x.close_on', `(x.status = 'fix' OR ${withUs('x')}) AND ${missed}`),
  },
  {
    // A start whose last day nobody has announced: nothing above speaks of it.
    kind: 'no_day', params: `${UNI}, 'term', x.term`, link: PAGE, once: `x.id || ':' || ${toStart.step}`,
    from: `applications x ${OWNER} LEFT JOIN profiles s ON s.user_id = x.user_id WHERE x.status = 'draft' AND x.close_on IS NULL AND ${toStart.soon} AND ${listed(stands)}`,
  },
  {
    kind: 'gone', params: `${UNI}, 'hidden', CASE WHEN ${hidden} THEN 1 END`, link: PAGE, once: `x.id || CASE WHEN ${hidden} THEN ':hidden' ELSE '' END`,
    from: `applications x ${OWNER} WHERE x.status = 'draft' AND NOT ${listed()}`,
  },
  {
    // A paper, its apostille and its translation run out together: one reminder for all.
    kind: 'doc_expiring', params: `'doc', x.type, 'date', x.expires_on`, link: `'/docs?doc=' || x.id`, once: `u.id || ':' || x.type || ':' || ${valid.step}`,
    from: `documents x ${OWNER} WHERE x.replaced_by IS NULL AND ${valid.soon} ORDER BY x.expires_on, x.part != 'main', x.id`,
  },
  {
    // The day the university named, or two months: after that whoever has applied there has to ask it.
    kind: 'no_answer', params: `${UNI}, 'date', ${ANSWER}, ${HAND}`, link: PAGE, once: `x.id || ':' || ${ANSWER}`,
    from: `applications x ${OWNER} WHERE ${silent} AND ${own}`,
    keeper: keeper(`${UNI}, 'date', ${ANSWER}`, ANSWER, `${silent} AND NOT ${own}`),
  },
  {
    kind: 'overdue', params: `'count', count(*)`, link: `'/staff/queue'`, once: `u.id || ':' || p.today`,
    from: `applications x JOIN users u ON u.active = 1 AND (u.role = 'admin' OR (u.role = 'staff' AND u.id = x.staff_id))
            WHERE (x.status = 'submitted' AND x.check_due < p.today) OR (x.status = 'preparing' AND x.send_due < p.today) GROUP BY u.id`,
  },
];

// --- exchange rates ------------------------------------------------------

const BANK = 'https://cbu.uz/uz/arkhiv-kursov-valyut/json/';
/** A bigger change than this is a mistake in the list and not the market, unless it lasts longer than a week. */
const JUMP = 0.3;
const WEEK = 7;

/**
 * The Central Bank's list (soums per so many units) as units per dollar; null when the
 * dollar itself cannot be right. One wrong currency only keeps its old rate.
 */
export function ratesFrom(list: unknown, old: Rates): { rates: Rates; on: string } | null {
  const rows = new Map((Array.isArray(list) ? list : []).map((r) => [r?.Ccy, r]));
  const soums = (c: Currency) => Number(rows.get(c)?.Rate) / Number(rows.get(c)?.Nominal);
  const sound = (c: Currency, rate: number) => Number.isFinite(rate) && rate > 0 && (!old[c] || Math.abs(rate / old[c] - 1) <= JUMP);
  const usd = soums('USD');
  const [, d, m, y] = /^(\d\d)\.(\d\d)\.(\d{4})$/.exec(rows.get('USD')?.Date) ?? [];
  if (!y || !sound('UZS', usd)) return null;
  const rates: Rates = { ...old };
  for (const c of CURRENCIES) {
    const rate = c === 'UZS' ? usd : usd / soums(c);
    if (sound(c, rate)) rates[c] = Number(rate.toPrecision(6));
  }
  return { rates: cleanRates(rates), on: `${y}-${m}-${d}` };
}

/** `first`: what stands there was typed by hand, perhaps wrongly, and says nothing about the bank's list. Somebody waits for it on a page then. */
export async function newRates({ DB: db }: Bindings, first = false) {
  const { rates, rates_on, rates_auto } = await getSettings(db);
  if (!rates_auto) return;
  const old: Rates = first || daysBetween(rates_on, tashkentToday()) > WEEK ? {} : rates;
  const res = await fetch(BANK, { signal: AbortSignal.timeout(first ? 5_000 : 10_000) });
  const fresh = res.ok ? ratesFrom(await res.json(), old) : null;
  if (!fresh) throw new Error(`no usable rates (${res.status}); the old ones stay`);
  await run(
    db,
    // Unless the admin has just set them by hand.
    `INSERT INTO settings (key, value)
     SELECT r.key, r.value FROM (SELECT 'rates' AS key, ? AS value UNION ALL SELECT 'rates_on', ?) r WHERE NOT EXISTS (SELECT 1 FROM settings WHERE key = 'rates_auto' AND value = 'false')
     ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
    JSON.stringify({ ...rates, ...fresh.rates }), JSON.stringify(fresh.on),
  );
}
