// Calendar days are 'YYYY-MM-DD' strings. "Today" is the date in Tashkent
// (UTC+5, no summer time) for everyone, on the server and on the screens.

/** How far the clock of this device is from the server's: told by every answer (client/api.ts). A phone set a day wrong must not count the days left wrong. */
let off = 0;
export const setClock = (ms: number) => void (off = Math.abs(ms) > 60_000 ? ms : 0);
export const serverNow = () => new Date(Date.now() + off);

export const tashkentToday = (now = serverNow()) => new Date(now.getTime() + 5 * 3600_000).toISOString().slice(0, 10);
/** The day in Tashkent of a server timestamp. */
export const dayOf = (at: string) => tashkentToday(new Date(`${at.replace(' ', 'T')}Z`));

const ms = (day: string) => Date.parse(`${day.slice(0, 10)}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const DAY = 86400_000;

export const isDay = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(ms(v)) && iso(ms(v)) === v;

export const addDays = (day: string, n: number) => iso(ms(day) + n * DAY);

/** The same day `n` months later, or the last day of that month where it has no such day. */
export function addMonths(day: string, n: number) {
  const d = new Date(ms(day));
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n + 1, 0));
  return iso(Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), Math.min(d.getUTCDate(), last.getUTCDate())));
}
const zones = new Map<string, Intl.DateTimeFormat>();
/** Today in a time zone ('Asia/Seoul'): there a closing day ends. A zone nobody knows counts as Tashkent. */
export function todayIn(zone: string, now = serverNow()) {
  try {
    if (!zones.has(zone)) zones.set(zone, new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }));
    return zones.get(zone)!.format(now);
  } catch {
    return tashkentToday(now);
  }
}

/** Whole days from one day to another; negative when `to` is earlier. */
export const daysBetween = (from: string, to: string) => Math.round((ms(to) - ms(from)) / DAY);

/** Holidays of Uzbekistan that fall on the same day every year. The two Hayits move, and nobody can tell them years ahead. */
const HOLIDAYS = ['01-01', '03-08', '03-21', '05-09', '09-01', '10-01', '12-08'];

/** `n` working days (Monday to Friday, without holidays) after `day`; before it when `n` is negative. */
export function addWorkDays(day: string, n: number) {
  let t = ms(day);
  for (let left = Math.abs(n); left > 0; ) {
    t += n < 0 ? -DAY : DAY;
    const wd = new Date(t).getUTCDay();
    if (wd !== 0 && wd !== 6 && !HOLIDAYS.includes(iso(t).slice(5))) left--;
  }
  return iso(t);
}
