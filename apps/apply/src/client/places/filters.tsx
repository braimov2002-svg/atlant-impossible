// What to look for: beside the list on a wide screen, in a sheet over it on a phone.
import { type Country, type Field, type Level, type TeachLang, COUNTRIES, FIELDS, TEACH_LANGS } from '../../shared/names';
import type { Catalog } from '../../shared/types';
import { useFmt, useT } from '../context';
import { places } from '../i18n/places';
import { setQuery } from '../router';
import { Choice, Flag, Icon, Select } from '../ui/kit';
import { levelsIn, type Wish } from './wish';

const PRICES = [5_000, 10_000, 20_000, 30_000];
/** Another wish: the list is read from its beginning again. */
const wishFor = (key: string, value: string | false) => setQuery({ [key]: value || null, n: null });
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export interface FiltersProps {
  wish: Wish;
  catalog: Catalog | undefined;
  /** The level the list shows when none is chosen. */
  level: Level;
  /** The student's own budget. */
  budget: number | null;
}
export function Filters({ wish, catalog, level, budget }: FiltersProps) {
  const t = useT(places);
  const f = useFmt();
  const list = catalog?.universities ?? [];
  const programs = list.flatMap((u) => u.programs);
  const countries = (Object.keys(COUNTRIES) as Country[]).filter((c) => list.some((u) => u.country === c));
  const langs = (Object.keys(TEACH_LANGS) as TeachLang[]).filter((l) => programs.some((x) => x.teach.includes(l)));
  const fields = (Object.keys(FIELDS) as Field[]).filter((k) => programs.some((x) => x.fields.includes(k)));
  const prices = [...new Set([...PRICES, ...(budget ? [budget] : []), ...(wish.budget ? [wish.budget] : [])])].sort((a, b) => a - b);
  return (
    <div className="stack g24">
      <Choice many label={t('country')} options={countries.map((c) => ({ value: c, label: <><Flag country={c} />{f.country(c)}</> }))} value={wish.countries} onChange={(v) => wishFor('country', v.join(','))} />
      <Choice label={t('level')} options={levelsIn(catalog).map((l) => ({ value: l, label: f.level(l) }))} value={wish.level || level} onChange={(l) => wishFor('level', l !== level && l)} />
      <Select label={t('budget')} empty={t('any')} options={prices.map((n) => ({ value: String(n), label: t('upto', { n: f.num(n) }) }))} value={wish.budget ? String(wish.budget) : ''} onChange={(v) => wishFor('budget', v)} />
      <Select label={t('teach')} empty={t('any')} options={langs.map((l) => ({ value: l, label: cap(f.teach(l)) }))} value={wish.teach} onChange={(v) => wishFor('teach', v)} />
      <Select label={t('field')} empty={t('any_field')} options={fields.map((k) => ({ value: k, label: f.field(k) }))} value={wish.field} onChange={(v) => wishFor('field', v)} />
    </div>
  );
}

/** What is chosen, each with its own way off. */
export function Chosen({ wish }: { wish: Wish }) {
  const t = useT(places);
  const f = useFmt();
  const chips: [key: string, label: string, left?: string][] = [
    ...wish.countries.map((c): [string, string, string] => ['country', f.country(c), wish.countries.filter((x) => x !== c).join(',')]),
    ...(wish.level ? [['level', f.level(wish.level)] as [string, string]] : []),
    ...(wish.budget ? [['budget', t('upto', { n: f.num(wish.budget) })] as [string, string]] : []),
    ...(wish.teach ? [['teach', t('teach_in', { x: f.teach(wish.teach) })] as [string, string]] : []),
    ...(wish.field ? [['field', f.field(wish.field)] as [string, string]] : []),
  ];
  return chips.map(([key, label, left]) => (
    <button key={key + label} type="button" className="pl-chip on" aria-label={t('take_off', { x: label })} onClick={() => wishFor(key, left ?? false)}>
      {label}<Icon name="x" size={16} />
    </button>
  ));
}
