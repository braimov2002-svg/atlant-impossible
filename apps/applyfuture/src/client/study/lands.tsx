// The answer by country: a large card for each one that is open, how many universities it has for this person and how
// they stand. The results begin with it, and a student's home page shows the same.
import type { ReactNode } from 'react';
import type { CountryInfo } from '../../shared/catalog';
import { results, type Filter, type Found } from '../../shared/find';
import type { Country } from '../../shared/names';
import { countriesOf, coursesOf, firstDay, hiddenOf, onlyCourses, othersOf, STANDINGS, tallyOf, unpricedOf, type CountryFound, type Standing, type Tally, type UniversityFound } from '../../shared/standing';
import { useApp, useFmt, useT } from '../context';
import { study } from '../i18n/study';
import { Link } from '../router';
import { small, useSay } from '../say';
import type { IconName } from '../ui/icons';
import { Btn, Flag, Icon } from '../ui/kit';
import type { Telling } from './countries';
import { filterText } from './filters';

const LOOK: Record<Standing, IconName> = { now: 'check', condition: 'plus', waiting: 'clock', missing: 'question', no: 'minus' };
/** The words always stand beside it. */
export const StandingMark = ({ s, size = 16 }: { s: Standing; size?: number }) => <span className={`st-mark ${s}`}><Icon name={LOOK[s]} size={size} /></span>;
export function useStanding() {
  const t = useT(study);
  const say = useSay();
  return (s: Standing) => (s === 'now' ? say.t('a') : s === 'condition' ? say.t('b') : s === 'no' ? say.t('no') : t(`st_${s}`));
}

/** The heading and the sentence below it: what is looked for, how many places there are, and what can be done today. */
export function useHeadline() {
  const t = useT(study);
  const { lang } = useApp();
  const { f: fmt } = useSay();
  /** So many of them: "3 tasiga", and one of them is "bittasiga". */
  const of = (n: number, end = '') => (lang !== 'uz' ? fmt.num(n) : n === 1 ? `bittasi${end}` : `${fmt.num(n)}\u00a0tasi${end}`);
  return (list: UniversityFound[], f: Pick<Filter, 'levels' | 'fields'>, place = ''): { over: string; title: string; text: string } => {
    const n = list.length;
    const k = new Set(list.map((u) => u.university.country)).size;
    // What prepares for studies prepares for every field: then its name says all there is to say.
    const fields = onlyCourses(f) ? [] : f.fields;
    const [field] = fields;
    const level = f.levels.map(fmt.level).join(', ');
    const names = fields.map((x, i) => (i || level ? small(fmt.field(x)) : fmt.field(x))).join(', ');
    const by = tallyOf(list);
    const day = firstDay(list);
    const opens = day ? ` ${t('sum_day', { day: fmt.day(day) })}` : '';
    const also = by.waiting ? ` ${t('sum_also', { x: of(by.waiting) })}` : '';
    return {
      over: place ? [level, names].filter(Boolean).join(': ') : fields.length ? level : '',
      title: place ? t('head_country', { x: place, n })
        : fields.length > 1 ? t('head_fields', { n, k })
        : field ? t('head_field', { x: lang === 'en' ? small(fmt.field(field)) : fmt.field(field), n, k })
        : level ? t('head_level', { x: level, n, k }) : t('head_all', { n, k }),
      text: by.now && by.condition ? t('sum_ab', { x: of(by.now, 'ga'), y: of(by.condition, 'ga') }) + also
        : by.now ? t('sum_a', { x: of(by.now, 'ga') }) + also
        : by.condition ? t('sum_b', { x: of(by.condition, 'ga') }) + also
        : by.waiting ? t('sum_wait', { x: of(by.waiting, 'ning') }) + opens
        : t(by.missing ? 'sum_none' : 'sum_no'),
    };
  };
}

/** "13 universities", the number large. */
function Many({ n }: { n: number }) {
  const t = useT(study);
  const text = t('n_uni', { n });
  const digits = useFmt().num(n);
  return <span className="ld-n"><b>{digits}</b> <span>{text.slice(digits.length).trim()}</span></span>;
}
/** What is not possible at all is named only where there is such a place: a zero beside it would say nothing. */
const shown = (by: Tally) => STANDINGS.filter((s) => s !== 'no' || by.no);
/** One piece for each state, as long as its share of the universities; the numbers stand below it in words. */
const Bar = ({ by }: { by: Tally }) => <span className="ld-bar" aria-hidden="true">{STANDINGS.map((s) => by[s] > 0 && <span key={s} className={s} style={{ flexGrow: by[s] }} />)}</span>;
function States({ by }: { by: Tally }) {
  const name = useStanding();
  const f = useFmt();
  return <span className="ld-states">{shown(by).map((s) => <span key={s} className={by[s] ? 'ld-state' : 'ld-state none'}><StandingMark s={s} /><b>{f.num(by[s])}</b><span>{name(s)}</span></span>)}</span>;
}

/** What somebody has chosen besides the level, the field and the country, in words. */
function useReason() {
  const t = useT(study);
  const f = useFmt();
  return (w: Filter) => othersOf(w).map((k) => filterText(k, w, t, f, f.country)).join(', ');
}
/** Universities with such a programme that something else keeps away: how many, what it is, and the way to them. */
export function Hidden({ all, f, end }: { all: Found[]; f: Filter; end: ReactNode }) {
  const t = useT(study);
  const reason = useReason();
  const hidden = hiddenOf(all, f);
  if (!hidden.length) return null;
  const unpriced = unpricedOf(all, f, hidden);
  return (
    <div className="ld-hidden">
      <p className="muted">{t('hidden', { n: hidden.length, x: reason(f) })}{unpriced > 0 && ` ${t('hidden_price', { n: unpriced })}`}</p>
      {end}
    </div>
  );
}

export interface LandsProps {
  /** What `list` was chosen from, and by what: a country without a number says why. */
  all: Found[];
  f: Filter;
  list: UniversityFound[];
  /** The open countries to be shown. */
  countries: CountryInfo[];
  to: (code: Country) => string;
  /** The same with nothing but the level and the field. */
  bare: (code: Country) => string;
  /** Those that could not be read: nothing is known about them now. */
  unread: Country[];
  onRetry?: () => void;
  /** A country was pressed. */
  onOpen?: () => void;
  /** The bell for those whose universities are still being checked. */
  telling?: Telling;
  /** In a narrow column: a line for each, with the best it has. */
  brief?: boolean;
}
export function Lands({ all, f: w, list, countries, to, bare, unread, onRetry, onOpen, telling, brief }: LandsProps) {
  const t = useT(study);
  const name = useStanding();
  const f = useFmt();
  const there = countries.filter((k) => k.entered);
  const by = countriesOf(list, there.map((k) => k.code));
  const nameOf = (code: Country) => f.text(countries.find((k) => k.code === code)?.name) || f.country(code);
  const reason = useReason();
  /** No number: that it could not be read, or that something else was chosen, is not the same as «there is none». */
  const why = (code: Country, head: ReactNode): ReactNode => {
    const here: Filter = { ...w, q: '', countries: [code] };
    const card = (text: string, end?: ReactNode) => <div className="ld empty">{head}<span className="muted">{text}</span>{end}</div>;
    if (unread.includes(code)) return card(t('land_failed'), onRetry && <Btn size="s" kind="line" icon="arrow-clockwise" onClick={onRetry}>{t('retry')}</Btn>);
    const hidden = hiddenOf(all, here).length;
    if (hidden) return card(t('land_hidden', { n: hidden, x: reason(here) }), <Btn size="s" kind="line" to={bare(code)} onClick={onOpen} aria-label={`${t('show_hidden')}: ${nameOf(code)}`}>{t('show_hidden')}</Btn>);
    const courses = coursesOf(Object.values(results(all, here).groups).flat(), here).length;
    if (courses) return card(t('land_courses', { n: courses }), <Btn size="s" kind="line" to={to(code)} onClick={onOpen} aria-label={`${t('show')}: ${nameOf(code)}`}>{t('show')}</Btn>);
    return card(t('land_none'));
  };
  const card = ({ code, n, by }: CountryFound): ReactNode => {
    const best = STANDINGS.find((s) => by[s]);
    const head = <span className="ld-head"><Flag country={code} /><b className="ld-name">{nameOf(code)}</b>{n > 0 && <Icon name="caret-right" size={20} />}</span>;
    if (!best) return why(code, head);
    if (brief) return <Link className="ld" to={to(code)} onClick={onOpen}>{head}<Many n={n} /><span className="ld-state"><StandingMark s={best} /><b>{f.num(by[best])}</b><span>{name(best)}</span></span></Link>;
    return <Link className="ld" to={to(code)} onClick={onOpen}>{head}<Many n={n} /><Bar by={by} /><States by={by} /></Link>;
  };
  return (
    <ul className={`lds${brief ? ' brief' : ''}`} aria-label={t('by_country')}>
      {by.map((k) => <li key={k.code} data-land={k.code}>{card(k)}</li>)}
      {countries.filter((k) => !k.entered).map((k) => {
        const on = !!telling?.has(k.code);
        return (
          <li key={k.code} data-land={k.code}>
            <div className="ld empty">
              <span className="ld-head"><Flag country={k.code} /><b className="ld-name">{nameOf(k.code)}</b></span>
              <span className="muted">{t('land_checking')}</span>
              {telling?.able && <Btn size="s" kind={on ? 'soft' : 'line'} icon={on ? 'bell/fill' : 'bell'} aria-label={t(on ? 'told_x' : 'tell_x', { x: nameOf(k.code) })} onClick={() => telling.flip(k)}>{t(on ? 'telling' : 'tell')}</Btn>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** One country is open: how its universities stand, in large numbers. */
export function Stand({ list }: { list: UniversityFound[] }) {
  const name = useStanding();
  const f = useFmt();
  const by = tallyOf(list);
  return (
    <ul className="ld-stand">
      {shown(by).map((s) => <li key={s} className={by[s] ? s : 'none'}><StandingMark s={s} size={18} /><b>{f.num(by[s])}</b><span>{name(s)}</span></li>)}
    </ul>
  );
}
/** The way from one country to another. */
export function OtherLands({ list, countries, to, onOpen }: Pick<LandsProps, 'list' | 'countries' | 'to' | 'onOpen'>) {
  const t = useT(study);
  const f = useFmt();
  const some = countriesOf(list, countries.map((k) => k.code)).filter((k) => k.n);
  if (!some.length) return null;
  return (
    <nav className="ld-others" aria-label={t('other_countries')}>
      <span className="small muted">{t('other_countries')}</span>
      <ul>
        {some.map(({ code, n }) => <li key={code}><Link to={to(code)} onClick={onOpen}><Flag country={code} />{f.text(countries.find((k) => k.code === code)?.name) || f.country(code)}<b>{f.num(n)}</b></Link></li>)}
      </ul>
    </nav>
  );
}
