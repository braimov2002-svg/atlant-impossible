// The filters: beside the list on a computer, in a sheet on a phone. And what each of them is called where it
// stands above the list to be taken off again.
import { useMemo, useState, type ReactNode } from 'react';
import type { Country } from '../../shared/names';
import { activeKeys, NO_FILTER, type Filter, type FilterKey, type Found } from '../../shared/find';
import { useApp, useFmt, useT, type Fmt } from '../context';
import type { Tr } from '../i18n';
import { study } from '../i18n/study';
import { Choice, Fold, Icon, Select, Tick } from '../ui/kit';
import { facetsOf, type Wanted } from './address';

export type Change = (next: Partial<Wanted>) => void;
export type NameOf = (code: Country) => string;
type T = Tr<typeof study>;

/** One filter in a few words: "South Korea, Italy", "Up to $6,000 a year". */
export function filterText(key: FilterKey, f: Filter, t: T, fmt: Fmt, nameOf: NameOf): string {
  const some = (names: string[]) => (names.length > 2 ? `${names.slice(0, 2).join(', ')} ${t('and_more', { n: names.length - 2 })}` : names.join(', '));
  switch (key) {
    case 'q': return f.q.trim();
    case 'countries': return some(f.countries.map(nameOf));
    case 'city': return f.city;
    case 'kind': return t(f.kind === 'private' ? 'private_chip' : 'public_chip');
    case 'levels': return some(f.levels.map(fmt.level));
    case 'fields': return some(f.fields.map(fmt.field));
    case 'teach': return t('taught', { x: some(f.teach.map(fmt.teach)) });
    case 'ways': return some(f.ways.map((w) => t(`w_${w}`)));
    case 'ielts': return t('ielts_ok', { x: fmt.result('ielts', f.ielts!) });
    case 'price': return t('price_upto', { x: fmt.money(f.price!, 'USD') });
    case 'open': return t(f.open === 'month' ? 'open_month_chip' : 'open_now_chip');
    case 'term': return t('starts', { x: fmt.term(f.term) });
    case 'fee': return f.fee ? t('fee_chip', { x: fmt.money(f.fee, 'USD') }) : t('fee_none_chip');
    case 'rank': return t('rank_chip', { n: f.rank! });
    default: return t(key); // no_ielts, interview, grant
  }
}
/** "IELTS 6.0", or only "IELTS" where any score of it is meant. */
export const keyText = ({ test, min }: NonNullable<Wanted['unlock']>, fmt: Fmt) => (min === null ? fmt.test(test) : fmt.result(test, min));

/** What is switched on now, each with a button that takes it off. The search has its own, in the field itself. */
export function Active({ w, wishes, change, nameOf, children }: { w: Wanted; /** They are still those from the questionnaire. */ wishes: boolean; change: Change; nameOf: NameOf; /** What else can be done with them. */ children?: ReactNode }) {
  const t = useT(study);
  const fmt = useFmt();
  const chips: { id: string; text: string; off: Partial<Wanted> }[] = [
    ...(w.unlock ? [{ id: 'unlock', text: t('unlock_chip', { x: keyText(w.unlock, fmt) }), off: { unlock: null } }] : []),
    ...(w.saved ? [{ id: 'saved', text: t('only_saved'), off: { saved: false } }] : []),
    ...activeKeys(w.f).filter((k) => k !== 'q').map((k) => ({ id: k, text: filterText(k, w.f, t, fmt, nameOf), off: { f: without(w.f, k) } })),
  ];
  if (!chips.length && !children) return null;
  return (
    <div className="rs-active">
      <div className="split">
        <span className="small muted">{t(!chips.length ? 'no_filters' : wishes ? 'from_answers' : 'filters')}</span>
        {children && <div className="cluster">{children}</div>}
      </div>
      {chips.length > 0 && (
        <ul className="rs-chips" aria-label={t('filters')}>
          {chips.map(({ id, text, off }) => <li key={id}><button type="button" className="rs-chip" aria-label={t('take_off', { x: text })} onClick={() => change(off)}>{text}<Icon name="x" size={16} /></button></li>)}
        </ul>
      )}
    </div>
  );
}

export const without = (f: Filter, key: FilterKey): Filter => ({ ...f, [key]: NO_FILTER[key] });

const PRICES = [2000, 3000, 4000, 5000, 6000, 8000, 10_000, 15_000, 20_000];
const SCORES = [4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5];
const FEES = [0, 50, 100, 150];
const RANKS = [100, 300, 500, 1000];
/** What somebody has written themselves (their budget) is one of the choices as well. */
const steps = (list: number[], own: number | null) => (own === null || list.includes(own) ? list : [...list, own].sort((a, b) => a - b));

export function Filters({ w, all, change, saved, nameOf }: { w: Wanted; all: Found[]; change: Change; /** How many are kept; null: this person keeps none. */ saved: number | null; nameOf: NameOf }) {
  const t = useT(study);
  const fmt = useFmt();
  const { lang } = useApp();
  const { f } = w;
  const there = useMemo(() => facetsOf(all, f), [all, f]);
  const set = (some: Partial<Filter>) => change({ f: { ...f, ...some } });
  const number = (key: 'price' | 'ielts' | 'fee' | 'rank', list: number[], label: string, text: (n: number) => string, hint?: string) => (
    <Select label={label} hint={hint} empty={t('any')} value={f[key] === null ? '' : String(f[key])} onChange={(v) => set({ [key]: v === '' ? null : Number(v) })} options={steps(list, f[key]).map((n) => ({ value: String(n), label: text(n) }))} />
  );
  // Whoever has chosen some sees them; the fold then stays as it was left.
  const [fields] = useState(f.fields.length > 0);
  const countries = [...there.countries].sort((a, b) => nameOf(a).localeCompare(nameOf(b), lang));
  return (
    <div className="rs-filters">
      <Choice
        many label={t('country')} value={f.countries} options={countries.map((c) => ({ value: c, label: nameOf(c) }))}
        // A city of a country that is no longer chosen would leave nothing.
        onChange={(list) => set({ countries: list, city: list.length && !all.some((x) => x.university.city === f.city && list.includes(x.university.country)) ? '' : f.city })}
      />
      {(there.cities.length > 1 || f.city) && <Select label={t('city')} empty={t('city_any')} value={f.city} onChange={(city) => set({ city })} options={there.cities.map((c) => ({ value: c, label: c }))} />}
      <Choice many label={t('level')} value={f.levels} options={there.levels.map((l) => ({ value: l, label: fmt.level(l) }))} onChange={(levels) => set({ levels })} />
      <Fold open={fields} title={<>{t('field')}{f.fields.length > 0 && <span className="rs-n">{f.fields.length}</span>}</>}>
        <Choice many hideLabel label={t('field')} value={f.fields} options={there.fields.map((x) => ({ value: x, label: fmt.field(x) }))} onChange={(list) => set({ fields: list })} />
      </Fold>
      <div className="stack g4">
        {number('price', PRICES, t('price'), (n) => t('upto', { x: fmt.money(n, 'USD') }))}
        <Tick checked={f.grant} onChange={(grant) => set({ grant })}>{t('grant')}</Tick>
      </div>
      <Choice many label={t('teach')} value={f.teach} options={there.teach.map((l) => ({ value: l, label: fmt.upper(fmt.teach(l)) }))} onChange={(teach) => set({ teach })} />
      <Choice many label={t('ways')} value={f.ways} options={there.ways.map((x) => ({ value: x, label: t(`w_${x}`) }))} onChange={(ways) => set({ ways })} />
      <div className="stack g4">
        {number('ielts', SCORES, t('ielts'), (n) => fmt.result('ielts', n), t('ielts_hint'))}
        <Tick checked={f.no_ielts} onChange={(no_ielts) => set({ no_ielts })} hint={t('no_ielts_hint')}>{t('no_ielts')}</Tick>
        <Tick checked={f.interview} onChange={(interview) => set({ interview })}>{t('interview')}</Tick>
      </div>
      <Choice label={t('dates')} value={f.open || 'any'} options={[{ value: 'any', label: t('any') }, { value: 'now', label: t('open_now') }, { value: 'month', label: t('open_month') }]} onChange={(v) => set({ open: v === 'any' ? '' : v })} />
      {(there.terms.length > 1 || f.term) && <Select label={t('term')} empty={t('any')} value={f.term} onChange={(term) => set({ term })} options={there.terms.map((x) => ({ value: x, label: fmt.upper(fmt.term(x)) }))} />}
      <Choice label={t('kind')} value={f.kind || 'any'} options={[{ value: 'any', label: t('any') }, { value: 'public', label: t('public') }, { value: 'private', label: t('private') }]} onChange={(v) => set({ kind: v === 'any' ? '' : v })} />
      {number('rank', RANKS, t('rank'), (n) => t('rank_top', { n }))}
      {number('fee', FEES, t('fee'), (n) => (n ? t('upto', { x: fmt.money(n, 'USD') }) : t('fee_none')))}
      {(saved || w.saved) && <Tick checked={w.saved} onChange={(on) => change({ saved: on })}>{t('only_saved')}{saved ? <span className="rs-n">{saved}</span> : null}</Tick>}
    </div>
  );
}
