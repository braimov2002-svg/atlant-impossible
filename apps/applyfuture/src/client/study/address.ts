// What stands in the address of the results: every filter under its own name, the open group, the order. So «back»,
// a reload and a link sent to somebody show the same. As long as nobody has changed anything, the wishes from the
// questionnaire are the filters and the address says nothing about them; after the first change it says everything.
import { ROUTE_KINDS, type RouteKind } from '../../shared/catalog';
import { activeKeys, NO_FILTER, unlocks, type Filter, type FilterKey, type Found } from '../../shared/find';
import type { Group } from '../../shared/judge';
import { placeOf } from '../../shared/ranking';
import type { UniversityFound } from '../../shared/standing';
import { FIELDS, LEVELS, TEACH_LANGS, TESTS, type Country, type Field, type Level, type TeachLang, type TestKey } from '../../shared/names';

export const GROUPS = ['a', 'b', 'c', 'no'] as const satisfies readonly Group[];
export const SORTS = ['date', 'price', 'rank'] as const;
export type Sort = (typeof SORTS)[number];
/** How many lines are shown at first, and with each «show more». */
export const PART = 30;

/** One result: only what it alone would open. `min` null – any score of that test. */
export interface Key { test: TestKey; min: number | null }
export interface View {
  f: Filter;
  /** Only the institutions with a star. */
  saved: boolean;
  unlock: Key | null;
  /** Nothing was changed yet: these are the wishes from the questionnaire. */
  wishes: boolean;
  /** '' – the first one that has something. */
  group: Group | '';
  /** '' – the best first. */
  sort: Sort | '';
  /** How many lines are shown. */
  n: number;
}
/** What decides which programmes there are; the rest only says how they are shown. */
export type Wanted = Pick<View, 'f' | 'saved' | 'unlock'>;

const several = <T extends string>(raw: string | null, among: Record<string, unknown>) =>
  [...new Set((raw ?? '').split(/[\s,]+/))].filter((x) => Object.hasOwn(among, x)) as T[];
const one = <T extends string>(raw: string | null, among: readonly T[]): T | '' => among.find((x) => x === raw) ?? '';
const number = (raw: string | null, min: number, max: number) => (raw !== null && /^\d{1,7}(\.\d)?$/.test(raw) && Number(raw) >= min && Number(raw) <= max ? Number(raw) : null);
const words = (raw: string | null) => (raw ?? '').slice(0, 100);
const ways = Object.fromEntries(ROUTE_KINDS.map((k) => [k, k]));

/** Whatever somebody has put into the address: what nobody understands is left out. */
const READ: { [K in FilterKey]: (get: (name: string) => string | null) => Filter[K] } = {
  q: (get) => words(get('q')),
  // Links to one country say `country`.
  countries: (get) => [...new Set(`${get('countries') ?? ''} ${get('country') ?? ''}`.toUpperCase().split(/[\s,]+/))].filter((x) => /^[A-Z]{2}$/.test(x)) as Country[],
  city: (get) => words(get('city')),
  kind: (get) => one(get('kind'), ['public', 'private']),
  levels: (get) => several<Level>(get('levels'), LEVELS),
  fields: (get) => several<Field>(get('fields'), FIELDS),
  teach: (get) => several<TeachLang>(get('teach'), TEACH_LANGS),
  ways: (get) => several<RouteKind>(get('ways'), ways),
  ielts: (get) => number(get('ielts'), 1, 9),
  no_ielts: (get) => get('no_ielts') === '1',
  interview: (get) => get('interview') === '1',
  price: (get) => number(get('price'), 1, 9_999_999),
  grant: (get) => get('grant') === '1',
  open: (get) => (get('open') === '1' ? 'now' : one(get('open'), ['now', 'month'])),
  term: (get) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(get('term') ?? '') ? get('term')! : ''),
  fee: (get) => number(get('fee'), 0, 99_999),
  rank: (get) => number(get('rank'), 1, 99_999),
};
const KEYS = Object.keys(NO_FILTER) as FilterKey[];
/** Any of them, and the address speaks for itself. */
const OWN = [...KEYS, 'country', 'saved', 'unlock', 'all'];

const keyOf = (raw: string | null): Key | null => {
  const [test, min = null] = (raw ?? '').split('-');
  return Object.hasOwn(TESTS, test) ? { test: test as TestKey, min: number(min, 0, 9999) } : null;
};

export function viewOf(query: URLSearchParams, wishes: Filter): View {
  const own = OWN.some((k) => query.has(k));
  const get = (name: string) => query.get(name);
  return {
    f: own ? (Object.fromEntries(KEYS.map((k) => [k, READ[k](get)])) as unknown as Filter) : wishes,
    saved: get('saved') === '1', unlock: keyOf(get('unlock')), wishes: !own,
    group: one(get('group'), GROUPS), sort: one(get('sort'), SORTS), n: Math.max(PART, number(get('n'), 1, 99_999) ?? 0),
  };
}

const written = (v: Filter[FilterKey]) => (Array.isArray(v) ? v.join(' ') : v === true ? '1' : v === false || v === null ? '' : String(v));
/** What `setQuery` has to change for these filters. That all wishes were taken off has to be said as well, or they would be back after a reload. */
export function addressOf({ f, saved, unlock }: Wanted, wishes: Filter): Record<string, string | null> {
  const same = !saved && !unlock && KEYS.every((k) => written(f[k]) === written(wishes[k]));
  const bare = !activeKeys(f).length && !saved && !unlock;
  return {
    ...Object.fromEntries(KEYS.map((k) => [k, same ? null : written(f[k]) || null])),
    country: null, saved: saved ? '1' : null, unlock: unlock && `${unlock.test}${unlock.min === null ? '' : `-${unlock.min}`}`, all: bare && !same ? '1' : null, n: null,
  };
}
/** The same as a link, to be pressed or opened in another window: a country is a page of its own, and «back» leaves it. */
export function hrefOf(w: Wanted, wishes: Filter, sort: Sort | '' = '', page = '/study'): string {
  const q = String(new URLSearchParams(Object.entries<string | null>({ ...addressOf(w, wishes), sort }).flatMap(([k, v]) => (v ? [[k, v]] : []))));
  return q ? `${page}?${q}` : page;
}
/** Still the wishes from the questionnaire, whichever country is open. */
export const isWished = (f: Filter, wishes: Filter) => KEYS.every((k) => k === 'countries' || k === 'q' || written(f[k]) === written(wishes[k]));

// --- the list ----------------------------------------------------------------

/** What has none comes last. */
const BY: Record<Sort, (x: Found) => number> = { date: (x) => x.days ?? 1e9, price: (x) => x.price?.min ?? 1e9, rank: (x) => Math.min(placeOf(x.university), 1e9) };
/** On top of the order they come in, which goes on among equals. */
export const inOrder = (list: Found[], sort: Sort | '') => (sort ? [...list].sort((a, b) => BY[sort](a) - BY[sort](b)) : list);

/** Institutions go by the programme that stands in their line; one that is not open yet does not close soon. */
const OWN_BY: typeof BY = { ...BY, date: (x) => (x.checks.some((c) => c.key === 'window' && c.why === 'open') ? x.days ?? 1e6 : 1e9) };
export const universitiesIn = (list: UniversityFound[], sort: Sort | '') => (sort ? [...list].sort((a, b) => OWN_BY[sort](a.best) - OWN_BY[sort](b.best)) : list);

/** What a result alone would open, counted as `unlocks` counts it. */
export const opensWith = (list: Found[], key: Key) => list.filter((x) => unlocks([x]).some((u) => u.test === key.test && (key.min === null || u.min <= key.min)));

/** What there is to choose from; what is chosen stands there even if no programme has it. */
export interface Facets {
  countries: Country[];
  /** Of the chosen countries. */
  cities: string[];
  levels: Level[];
  fields: Field[];
  teach: TeachLang[];
  ways: RouteKind[];
  terms: string[];
}
export function facetsOf(all: Found[], f: Filter): Facets {
  const [levels, fields, teach, kinds] = [new Set(f.levels), new Set(f.fields), new Map(f.teach.map((l) => [l, 0])), new Set(f.ways)];
  const [countries, cities, terms] = [new Set(f.countries), new Set(f.city ? [f.city] : []), new Set(f.term ? [f.term] : [])];
  for (const { university: u, program: p } of all) {
    countries.add(u.country);
    if (!f.countries.length || f.countries.includes(u.country)) cities.add(u.city);
    levels.add(p.level);
    for (const x of p.fields) fields.add(x);
    for (const l of p.teach) teach.set(l, (teach.get(l) ?? 0) + 1);
    for (const r of p.routes) if (r.kind !== 'any') kinds.add(r.kind);
    for (const i of p.intakes) if (i.term) terms.add(i.term);
  }
  const inRow = <T extends string>(names: readonly string[], have: Set<T>) => names.filter((x) => have.has(x as T)) as T[];
  return {
    countries: [...countries], cities: [...cities].filter(Boolean).sort((a, b) => a.localeCompare(b)), levels: inRow(Object.keys(LEVELS), levels), fields: inRow(Object.keys(FIELDS), fields),
    teach: [...teach].sort((a, b) => b[1] - a[1]).map(([l]) => l), ways: inRow(ROUTE_KINDS, kinds), terms: [...terms].sort(),
  };
}
