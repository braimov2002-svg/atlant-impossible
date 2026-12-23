import { addDays, serverNow } from '../../shared/dates';
import type { Hours } from '../../shared/types';

/** By the clock of Tashkent: until when our staff are at work now, or on which day they are next. */
export function atWork({ days, from, to }: Hours, now = +serverNow()): { until: string } | { day: string; from: string } | null {
  const [today, time] = new Date(now + 5 * 3600_000).toISOString().split(/T|:\d\d\.\d+Z/);
  const works = (day: string) => days.includes(new Date(day).getUTCDay() || 7);
  const plain = (clock: string) => clock.replace(/^0/, '');
  if (works(today) && time >= from && time < to) return { until: plain(to) };
  const day = Array.from({ length: 8 }, (_, n) => addDays(today, n)).find((d, n) => works(d) && (n > 0 || time < from));
  return day ? { day, from: plain(from) } : null;
}
