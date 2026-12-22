// The hourly job (cron in wrangler.jsonc): sends waiting mails, and once a day, from eight
// in the morning in Tashkent, reminds people, fetches exchange rates and cleans up.
import { tashkentToday } from '../shared/dates';
import type { Rates } from '../shared/match';
import { CURRENCIES, type Currency } from '../shared/names';
import type { NoticeKind } from '../shared/notify';
import { refreshDrafts } from './apps';
import { all, first, parse, run, stamp, stmt, type Bindings } from './db';
import { dropFiles, type FileRow } from './files';
import { flushMail } from './notices';
import { wake } from './push';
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
    await wake(env, userIds);
  }
}

export async function hourly(env: Bindings, now: Date): Promise<void> {
  const db = env.DB;
  await part('job_at', () => putSetting(db, 'job_at', stamp(now)));
  const today = tashkentToday(now);
  const morning = (now.getUTCHours() + 5) % 24 >= 8;
  // Of two runs only the one that moves the day on does its work.
  const mine =
    morning &&
    (await part('daily_on', () =>
      first(
        db,
        `INSERT INTO settings (key, value) VALUES ('daily_on', ?)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = datetime('now') WHERE settings.value < excluded.value
         RETURNING key`,
        JSON.stringify(today),
      ),
    ));
  const told = mine ? await dailyJobs(env, today, now) : [];
  // One run may make 50 queries and 50 requests; a mail takes two queries, and the day's work needs its share.
  await part('mail', () => deliverAlone(env, told, mine ? 10 : 20));
}

/** The day's work. Answers whose phones to wake, the most urgent first. */
export async function dailyJobs(env: Bindings, today: string, now: Date): Promise<number[]> {
  const db = env.DB;
  // First, because the reminders count the days to what it writes.
  const moved = await part('drafts', () => refreshDrafts(env));
  const told: number[] = [];
  for (const r of REMINDERS) told.push(...((await part(r.kind, () => remind(db, r, today, stamp(now)))) ?? []));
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
    ]),
  );
  await part('leftovers', () => leftovers(env, stamp(now)));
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

// --- reminders -----------------------------------------------------------

/** Pieces of SQL about x (the application or paper), u (who hears of it) and p (today, now). */
interface Reminder {
  kind: NoticeKind;
  params: string;
  link: string;
  /** What makes it another reminder: its subject, and the day or hour it is about. */
  once: string;
  from: string;
}

/** Gives a reminder to everybody it concerns, by the mail rule of noticeStmt; answers who got one. */
async function remind(db: D1Database, r: Reminder, today: string, now: string) {
  const rows = await all<{ user_id: number }>(
    db,
    `WITH p (today, now) AS (SELECT ?, ?)
     INSERT INTO notifications (user_id, kind, params, link, once, mail, mail_next)
     SELECT u.id, '${r.kind}', json_object(${r.params}), ${r.link}, '${r.kind}:' || ${r.once}, CASE WHEN u.mail_on = 1 AND u.email_verified = 1 THEN 1 ELSE 0 END, datetime('now')
       FROM p CROSS JOIN ${r.from}
     ON CONFLICT (once) DO NOTHING RETURNING user_id`,
    today, now,
  );
  return rows.map((row) => row.user_id);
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
const toSend = countdown('x.send_by', [1, 3, 7, 14]);
const toAnswer = countdown('x.offer_until', [1, 3, 7]);
const valid = countdown('x.expires_on', [7, 30, 90]);

const UNI = `'uni', json_extract(x.uni, '$.name')`;
const PAGE = `'/apps/' || x.id`;
const OWNER = 'JOIN users u ON u.id = x.user_id AND u.active = 1';

/** The most urgent first: that is also the order in which mails go out. */
const REMINDERS: Reminder[] = [
  {
    // Today's and tomorrow's: this runs once a day, and only an hour before would be too late.
    kind: 'interview', params: `${UNI}, 'at', x.interview_at, 'place', x.interview_place`, link: PAGE, once: `x.id || ':' || x.interview_at`,
    from: `applications x ${OWNER} WHERE x.status = 'interview' AND x.interview_at > p.now AND date(x.interview_at, '+5 hours') <= date(p.today, '+1 day') ORDER BY x.interview_at`,
  },
  {
    kind: 'offer', params: `${UNI}, 'days', ${toAnswer.left}, 'date', x.offer_until`, link: PAGE, once: `x.id || ':' || ${toAnswer.step}`,
    from: `applications x ${OWNER} WHERE x.status = 'accepted' AND ${toAnswer.soon} ORDER BY x.offer_until`,
  },
  {
    kind: 'deadline', params: `${UNI}, 'days', ${toSend.left}, 'date', x.send_by`, link: PAGE, once: `x.id || ':' || ${toSend.step}`,
    from: `applications x ${OWNER} WHERE x.status IN ('draft', 'fix') AND (x.status = 'draft' OR x.sent_at IS NULL) AND ${toSend.soon} ORDER BY x.send_by`,
  },
  {
    // A paper, its apostille and its translation run out together: one reminder for all.
    kind: 'doc_expiring', params: `'doc', x.type, 'date', x.expires_on`, link: `'/docs'`, once: `u.id || ':' || x.type || ':' || ${valid.step}`,
    from: `documents x ${OWNER} WHERE x.replaced_by IS NULL AND ${valid.soon} ORDER BY x.expires_on`,
  },
  {
    kind: 'overdue', params: `'count', count(*)`, link: `'/staff/queue'`, once: `u.id || ':' || p.today`,
    from: `applications x JOIN users u ON u.active = 1 AND (u.role = 'admin' OR (u.role = 'staff' AND u.id = x.staff_id))
            WHERE (x.status = 'submitted' AND x.check_due < p.today) OR (x.status = 'preparing' AND x.send_due < p.today) GROUP BY u.id`,
  },
];

// --- exchange rates ------------------------------------------------------

const BANK = 'https://cbu.uz/uz/arkhiv-kursov-valyut/json/';
/** A bigger change than this is a mistake in the list and not the market. */
const JUMP = 0.3;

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

async function newRates({ DB: db }: Bindings) {
  const { rates, rates_auto } = await getSettings(db);
  if (!rates_auto) return;
  const res = await fetch(BANK, { signal: AbortSignal.timeout(10_000) });
  const fresh = res.ok ? ratesFrom(await res.json(), rates) : null;
  if (!fresh) throw new Error(`no usable rates (${res.status}); the old ones stay`);
  await run(
    db,
    `INSERT INTO settings (key, value) VALUES ('rates', ?), ('rates_on', ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
    JSON.stringify(fresh.rates), JSON.stringify(fresh.on),
  );
}
