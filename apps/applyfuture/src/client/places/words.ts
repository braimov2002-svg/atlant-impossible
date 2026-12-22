// A programme in a few words: what a year costs, until when one may apply, what is missing.
import type { Program } from '../../shared/catalog';
import { tashkentToday } from '../../shared/dates';
import { yearlyUsd, type Check, type CheckState, type Evaluation, type Rates } from '../../shared/match';
import { useFmt, useT } from '../context';
import { places } from '../i18n/places';
import { early } from './wish';

/** A number and its word, a month and its year: not torn apart at the end of a line. */
export const whole = (s: string) => s.replaceAll(' ', '\u00a0');

/** Shorter than a year and paid for once: «a year» would be a price nobody is asked for. */
export const isShort = ({ tuition, months }: Program) => tuition?.per === 'total' && !!months && months < 12;

export function useWords(rates: Rates | undefined) {
  const t = useT(places);
  const f = useFmt();
  /** A year of tuition in dollars, to compare, and in the university's own money. */
  const price = (p: Program): { text: string; own?: string } => {
    const { tuition, months } = p;
    if (!tuition) return { text: t('no_price') };
    if (!tuition.max) return { text: t('free') };
    const own = yearlyUsd(tuition, months, { [tuition.currency]: 1 })!;
    const usd = tuition.currency === 'USD' ? null : yearlyUsd(tuition, months, rates ?? {});
    const say = (x: string) => (isShort(p) ? `${x} ${t('per_total')}` : t(own.min === own.max ? 'year' : 'year_from', { x }));
    const mine = f.money(own.min, tuition.currency);
    return usd ? { text: say(`≈\u00a0${f.money(usd.min, 'USD')}`), own: mine } : { text: say(mine) };
  };
  /** The days one may apply, and how long that is from today. */
  const door = (ev: Evaluation): { text: string; left?: string; days?: number } => {
    const c = ev.checks.find((x): x is Extract<Check, { key: 'deadline' }> => x.key === 'deadline')!;
    if (c.state !== 'fail' && early(ev)) return { text: t('too_early') };
    if (!c.close) return { text: t(c.state === 'fail' ? 'closed_no_day' : 'no_day') };
    if (c.state === 'fail') return { text: t('closed', { day: f.day(c.close) }) };
    if (c.state === 'ask') return { text: t('still_open') };
    const day = f.day(c.close);
    const { open, sure } = ev.intake!;
    if (open && open > tashkentToday()) return { text: t(sure ? 'from_until' : 'from_until_about', { from: f.day(open), day }), days: c.days! };
    // Only a day that is certain and binding can be called the last one.
    const last = sure && !c.soft && c.days! < 2;
    return { text: t(`until${c.soft ? '_soft' : ''}${sure ? '' : '_about'}`, { day }), left: whole(last ? t(c.days ? 'last_tomorrow' : 'last_today') : f.until(c.close)), days: c.days! };
  };
  /** The one thing that stands in the way: what is missing, or what makes it harder. */
  const why = (ev: Evaluation): string | undefined => {
    if (ev.verdict !== 'hard' && ev.verdict !== 'no') return undefined;
    if (ev.verdict === 'hard') {
      const has = (key: Check['key'], state: CheckState) => ev.checks.some((c) => c.key === key && c.state === state);
      if (has('deadline', 'near')) return t('why_late');
      if (has('contest', 'near')) return t('why_contest');
      if (has('earned', 'ask')) return t('why_earned');
      // A recommended day that has passed is no question; a closing day nobody knows is one.
      if (ev.checks.some((c) => c.state === 'ask' && !(c.key === 'deadline' && c.close))) return t('why_ask');
      if (has('language', 'near')) return t('why_cert');
      return t(has('grade', 'near') ? 'why_grade' : has('budget', 'near') ? 'why_budget' : 'why_soft');
    }
    if (ev.fix) return t('need_test', { test: f.result(ev.fix.test, ev.fix.min) });
    // A certificate can be earned in months; what else is missing takes longer and is said first.
    const [c] = ev.checks.filter((x) => x.state === 'fail' && x.key !== 'deadline').sort((x, y) => Number(x.key === 'language') - Number(y.key === 'language'));
    if (c?.key === 'women') return t('need_women');
    if (c?.key === 'education') return t(c.rule === 'foundation' ? 'need_foundation' : `need_${c.need}`);
    if (c?.key === 'grade') return t('need_grade', { n: f.num(c.need!, 1) });
    if (c?.key === 'years') return t('need_years', { n: c.need });
    if (c?.key !== 'language') return undefined;
    return c.needs.length ? t('need_test', { test: f.result(c.needs[0].test, c.needs[0].min) }) : t('need_cert');
  };
  return { price, door, why };
}
export type Words = ReturnType<typeof useWords>;

/** Several remarks as one line that begins like a sentence. */
export const line = (parts: (string | false | undefined)[]) => {
  const text = parts.filter(Boolean).join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};
