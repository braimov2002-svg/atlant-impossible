// The answer by university and by country: how many places there are for one person's level and field, and how each of
// them stands. An institution counts once, under the best its programmes can offer this person.
import { activeKeys, metBefore, NO_FILTER, onlyDays, results, type Filter, type FilterKey, type Found } from './find.ts';
import type { Country } from './names.ts';
import type { CatalogUniversity } from './types.ts';

/**
 * now – they can apply today (A); condition – possible on a condition (B); waiting – nothing but the days is missing;
 * missing – something else is, or nobody knows it; no – one requirement cannot be met.
 */
export const STANDINGS = ['now', 'condition', 'waiting', 'missing', 'no'] as const;
export type Standing = (typeof STANDINGS)[number];

/** Whoever met what the last intake asked for does not only wait for a day: nobody knows yet what the next one will want. */
export const standingOf = (x: Found): Standing =>
  x.group === 'a' ? 'now' : x.group === 'b' ? 'condition' : x.group === 'no' ? 'no' : onlyDays(x) && !metBefore(x) ? 'waiting' : 'missing';
const rank = (x: Found) => STANDINGS.indexOf(standingOf(x));
/** The first day on which applications open, where it is known. */
export const opensOn = (x: Found): string | undefined => x.steps.flatMap((s) => (s.kind === 'wait' && s.day ? [s.day] : [])).sort()[0];

export interface UniversityFound {
  university: CatalogUniversity;
  standing: Standing;
  /** The programme that stands best. */
  best: Found;
  /** Its other programmes, the better ones first. */
  more: Found[];
}

const prepares = (x: Found) => x.program.level === 'language' || x.program.level === 'foundation';
type Sought = Pick<Filter, 'levels' | 'fields'>;
/** Nothing but such courses is looked for. */
export const onlyCourses = ({ levels }: Pick<Filter, 'levels'>) => levels.length > 0 && levels.every((l) => l === 'language' || l === 'foundation');
/**
 * One entry for each institution, the best first; among equals the order of `list` stays. `f`: what is looked for. A
 * course that prepares for every field is no answer to «where can I study IT?»: unless nothing else was asked for, it
 * speaks for no institution and only stands beside the programmes of the field. `coursesOf` has the institutions left over.
 */
export function universitiesOf(list: Found[], f?: Sought): UniversityFound[] {
  const aside = (x: Found) => !!f?.fields.length && !onlyCourses(f) && prepares(x);
  const day = (x: Found) => (standingOf(x) === 'waiting' ? opensOn(x) ?? '9999' : '');
  const inRow = [...list].sort((a, b) => Number(aside(a)) - Number(aside(b)) || rank(a) - rank(b) || day(a).localeCompare(day(b)));
  const by = new Map<number, UniversityFound>();
  for (const x of inRow) {
    const there = by.get(x.university.id);
    if (there) there.more.push(x);
    else if (!aside(x)) by.set(x.university.id, { university: x.university, standing: standingOf(x), best: x, more: [] });
  }
  return [...by.values()];
}
/** Those of `list` that have nothing in the field that is looked for, only a course that prepares for studies. */
export function coursesOf(list: Found[], f: Sought): UniversityFound[] {
  const there = new Set(universitiesOf(list, f).map((u) => u.university.id));
  return universitiesOf(list.filter((x) => !there.has(x.university.id)));
}
const left = (all: Found[], f: Filter) => Object.values(results(all, f).groups).flat();
/** The institutions these filters leave. */
export const universitiesFor = (all: Found[], f: Filter) => universitiesOf(left(all, f), f);

const SOUGHT: FilterKey[] = ['q', 'countries', 'levels', 'fields'];
/** What is switched on besides the level, the field and the country. */
export const othersOf = (f: Filter) => activeKeys(f).filter((k) => !SOUGHT.includes(k));
/** Institutions with a programme of the level and the field, kept away by something else: the budget, the language, the city. */
export function hiddenOf(all: Found[], f: Filter): UniversityFound[] {
  if (!othersOf(f).length) return [];
  const there = new Set(universitiesFor(all, { ...f, q: '' }).map((u) => u.university.id));
  return universitiesFor(all, { ...NO_FILTER, countries: f.countries, levels: f.levels, fields: f.fields }).filter((u) => !there.has(u.university.id));
}
/** How many of them are not too dear as far as anybody knows: their price is not determined. */
export function unpricedOf(all: Found[], f: Filter, hidden: UniversityFound[]): number {
  if (f.price === null) return 0;
  const free = universitiesFor(all, { ...f, q: '', price: null });
  return hidden.filter((h) => free.some((u) => u.university.id === h.university.id && [u.best, ...u.more].every((x) => !x.price))).length;
}

export type Tally = Record<Standing, number>;
export function tallyOf(list: UniversityFound[]): Tally {
  const by: Tally = { now: 0, condition: 0, waiting: 0, missing: 0, no: 0 };
  for (const u of list) by[u.standing]++;
  return by;
}
export interface CountryFound { code: Country; n: number; by: Tally }
/** Each of these countries, also one that has nothing for them: where they can do most comes first. */
export function countriesOf(list: UniversityFound[], codes: Country[]): CountryFound[] {
  return codes
    .map((code): CountryFound => {
      const mine = list.filter((u) => u.university.country === code);
      return { code, n: mine.length, by: tallyOf(mine) };
    })
    .sort((a, b) => b.by.now - a.by.now || b.by.condition - a.by.condition || b.by.waiting - a.by.waiting || b.n - a.n);
}
/** The first day on which one of those that only wait opens; undefined while none is known. */
export const firstDay = (list: UniversityFound[]) => list.flatMap((u) => (u.standing === 'waiting' ? opensOn(u.best) ?? [] : [])).sort()[0];
