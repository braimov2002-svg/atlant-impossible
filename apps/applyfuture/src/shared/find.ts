// The search: every programme of the catalog against one person's answers, then what they want to
// see of it. Nobody comes back with nothing: where a and b are empty it says which filter keeps how
// many programmes away, and what one certificate would open.
import { applicationFee, isSolid, type Program, type RouteKind } from './catalog.ts';
import { daysBetween, serverNow, todayIn } from './dates.ts';
import { effortOf, judgeAll, type Check, type Group, type Judged } from './judge.ts';
import { FIELDS, TESTS, type Country, type DocType, type Field, type Level, type TeachLang, type TestKey } from './names.ts';
import type { Profile, Question } from './profile.ts';
import { placeOf } from './ranking.ts';
import { closeOf, inUsd, isOpen, yearlyUsd } from './rounds.ts';
import { findUniversities, type Findable } from './search.ts';
import type { Catalog, CatalogUniversity } from './types.ts';

/** One programme for one person. */
export interface Found extends Judged {
  university: CatalogUniversity;
  /** As the catalog has it, for everybody. */
  base: Program;
  /** Dollars a year; null – no confirmed price. */
  price: { min: number; max: number } | null;
  /** Dollars to apply; null – not determined. */
  fee: number | null;
  /** Applications are taken today, for whichever start. */
  open: boolean;
  /** Until the start they aim for closes, or, without one, that; null – no such day. */
  days: number | null;
  effort: number;
}

/** `here`: the papers this person has given us already. */
export function findAll(c: Pick<Catalog, 'universities' | 'countries' | 'rates' | 'rules'>, profile: Profile, now = serverNow(), here?: DocType[]): Found[] {
  const zones = new Map(c.countries.map((k) => [k.code, todayIn(k.zone, now)]));
  return c.universities.flatMap((university) => {
    const today = zones.get(university.country) ?? todayIn('Asia/Tashkent', now);
    return judgeAll(university, profile, { rates: c.rates, rules: c.rules, today, here }).map((j, nth): Found => {
      const fee = applicationFee(j.program);
      const live = j.program.intakes
        .filter((i) => isSolid(i.proof, today) && isOpen(i, today) && (i.open ? i.open <= today : !!i.rolling))
        .sort((a, b) => (closeOf(a, today) ?? '9999').localeCompare(closeOf(b, today) ?? '9999'))[0];
      const close = closeOf(j.intake ?? live, today);
      return {
        ...j, university, base: university.programs[nth], price: yearlyUsd(j.program, c.rates), fee: fee && (fee.amount === 0 ? 0 : inUsd(fee.amount, fee.currency, c.rates)),
        open: !!live, days: close && close >= today ? daysBetween(today, close) : null, effort: effortOf(j, profile),
      };
    });
  });
}

// --- what they want to see ---------------------------------------------------

export interface Filter {
  q: string;
  countries: Country[];
  city: string;
  kind: '' | 'public' | 'private';
  levels: Level[];
  fields: Field[];
  teach: TeachLang[];
  /** Ways to show the language; any of them. */
  ways: RouteKind[];
  /** What an IELTS of this score opens. */
  ielts: number | null;
  /** It can be entered without an IELTS or another English certificate. */
  no_ielts: boolean;
  interview: boolean;
  /** Dollars a year, at most. */
  price: number | null;
  /** There is a grant, or nothing to pay: either will do for whoever cannot pay. */
  grant: boolean;
  /** now – applications are taken today; month – and they close within thirty days. */
  open: '' | 'now' | 'month';
  /** The start, 'YYYY-MM'. */
  term: string;
  /** Dollars to apply, at most; 0 – nothing. */
  fee: number | null;
  /** QS world ranking, at least as good as this. */
  rank: number | null;
}
export type FilterKey = keyof Filter;
export const NO_FILTER: Filter = {
  q: '', countries: [], city: '', kind: '', levels: [], fields: [], teach: [], ways: [], ielts: null, no_ielts: false, interview: false, price: null, grant: false, open: '', term: '', fee: null, rank: null,
};
const isSet = (v: Filter[FilterKey]) => (Array.isArray(v) ? v.length > 0 : v !== '' && v !== null && v !== false);
export const activeKeys = (f: Filter) => (Object.keys(NO_FILTER) as FilterKey[]).filter((k) => isSet(f[k]));

/** What somebody has answered, as filters to begin with; they can take each one off. */
export const wishesOf = (p: Profile): Filter => ({
  ...NO_FILTER, countries: p.goals.countries, levels: p.goals.level ? [p.goals.level] : [], fields: p.goals.fields, teach: p.goals.teach, price: p.goals.budget, grant: p.extra.grant === 'must',
});

const ways = (x: Found) => x.program.routes.map((r) => r.kind);
const english = (test: TestKey | undefined) => !!test && TESTS[test].lang === 'en';
/** What a programme is found by: its institution, what it is called itself, and its subjects. */
const known = new WeakMap<Program, Findable>();
function wordsFor({ university: u, base }: Found): Findable {
  let hit = known.get(base);
  if (!hit) known.set(base, (hit = { ...u, aliases: [...u.aliases, ...Object.values(base.name), ...base.fields.flatMap((f) => FIELDS[f])] }));
  return hit;
}
let asked: { all: Found[]; q: string; found: Set<Findable> } | undefined;
/** `relax` asks the same for every filter: the last answer is kept. */
const foundBy = (all: Found[], q: string) => (asked?.all === all && asked.q === q ? asked : (asked = { all, q, found: new Set(findUniversities(q, all.map(wordsFor))) })).found;

const RULES: { [K in FilterKey]: (x: Found, v: Filter[K], found: Set<Findable> | null) => boolean } = {
  q: (x, _, found) => !found || found.has(wordsFor(x)),
  countries: (x, v) => v.includes(x.university.country),
  city: (x, v) => x.university.city === v,
  kind: (x, v) => x.university.kind === v,
  levels: (x, v) => v.includes(x.program.level),
  // What prepares for studies prepares for every subject.
  fields: (x, v) => x.program.level === 'language' || x.program.level === 'foundation' || x.program.fields.some((f) => v.includes(f)),
  teach: (x, v) => x.program.teach.some((l) => v.includes(l)),
  ways: (x, v) => ways(x).some((k) => k !== 'any' && v.includes(k)),
  ielts: (x, v) => x.program.routes.some((r) => r.kind === 'none' || (r.test === 'ielts' && r.min !== undefined && r.min <= v!)),
  no_ielts: (x) => x.program.routes.some((r) => r.kind !== 'any' && !english(r.test)),
  interview: (x) => ways(x).includes('interview'),
  price: (x, v) => x.price !== null && x.price.min <= v!,
  grant: (x) => x.program.grants.length > 0 || x.price?.max === 0,
  open: (x, v) => x.open && (v === 'now' || (x.days !== null && x.days <= 30)),
  term: (x, v) => x.program.intakes.some((i) => i.term === v),
  fee: (x, v) => x.fee !== null && x.fee <= v!,
  rank: (x, v) => placeOf(x.university) <= v!,
};

/** Those a filter lets through; `without` leaves one of its conditions aside. */
function through(all: Found[], f: Filter, without?: FilterKey): Found[] {
  const on = activeKeys(f).filter((k) => k !== without);
  const found = on.includes('q') ? foundBy(all, f.q) : null;
  return all.filter((x) => on.every((k) => (RULES[k] as (x: Found, v: unknown, found: Set<Findable> | null) => boolean)(x, f[k], found)));
}

export interface Results {
  groups: Record<Group, Found[]>;
  total: number;
}
/** a and b: what closes first, then the cheaper. c: the shortest way first. */
export function results(all: Found[], f: Filter): Results {
  const list = through(all, f);
  const soon = (x: Found) => x.days ?? 9999;
  const cheap = (x: Found) => x.price?.min ?? 1e9;
  const by = (g: Group) => list.filter((x) => x.group === g).sort((a, b) => (g === 'c' ? a.effort - b.effort : 0) || soon(a) - soon(b) || cheap(a) - cheap(b) || a.university.name.localeCompare(b.university.name));
  return { groups: { a: by('a'), b: by('b'), c: by('c'), no: by('no') }, total: list.length };
}

export interface Relaxed {
  key: FilterKey;
  /** How many more there would be of each. */
  a: number;
  b: number;
  c: number;
}
/** Which filter keeps how many programmes away; the one that helps most comes first. */
export function relax(all: Found[], f: Filter): Relaxed[] {
  const have = new Set(through(all, f));
  return activeKeys(f)
    .map((key): Relaxed => {
      const more = through(all, f, key).filter((x) => !have.has(x));
      const n = (g: Group) => more.filter((x) => x.group === g).length;
      return { key, a: n('a'), b: n('b'), c: n('c') };
    })
    .filter((r) => r.a + r.b + r.c > 0)
    .sort((x, y) => y.a + y.b - (x.a + x.b) || y.c - x.c);
}

export interface Unlock {
  test: TestKey;
  min: number;
  /** How many programmes of group c this result alone would bring to a or b. */
  count: number;
}
/** Where nothing but the certificate is missing: what each result would open. */
export function unlocks(list: Found[]): Unlock[] {
  const need = new Map<TestKey, number[]>();
  for (const x of list) {
    if (x.group !== 'c' || x.steps.length !== 1 || x.steps[0].kind !== 'certificate' || x.steps[0].checks[0].key !== 'language') continue;
    const lang = x.checks.find((c) => c.key === 'language')!;
    const own = new Map<TestKey, number>();
    // Parts have scores of their own there: the total alone would not be enough.
    for (const w of lang.ways ?? []) if (w.test && w.route === 'certificate' && w.state === 'lack' && !w.doubt && !w.parts) own.set(w.test, Math.min(own.get(w.test) ?? Infinity, w.need!));
    for (const [test, min] of own) need.set(test, [...(need.get(test) ?? []), min]);
  }
  return [...need]
    .flatMap(([test, mins]) => [...new Set(mins)].map((min) => ({ test, min, count: mins.filter((m) => m <= min).length })))
    .sort((a, b) => b.count - a.count || a.min - b.min);
}

/** Everything it asks for is there: only its intake is not open, or its days are not known yet. */
export const onlyDays = (x: Found): boolean => x.steps.every((s) => s.kind === 'wait' || s.kind === 'next_round');
/** Where none of these takes applications for the start in question: how many wait for nothing else, and the first day that is known. */
export function ripe(list: Found[]): { n: number; day?: string } | null {
  const some = list.some((x) => x.checks.some((c) => c.key === 'window' && c.state === 'met')) ? [] : list.filter(onlyDays);
  return some.length ? { n: some.length, day: some.flatMap((x) => x.steps.flatMap((s) => s.day ?? [])).sort()[0] } : null;
}

/** The answers that are missing, and for how many programmes each one matters. */
export function openQuestions(list: Found[]): { question: Question; count: number }[] {
  const n = new Map<Question, number>();
  for (const x of list) for (const s of x.steps) if (s.question) n.set(s.question, (n.get(s.question) ?? 0) + 1);
  return [...n].map(([question, count]) => ({ question, count })).sort((a, b) => b.count - a.count);
}

/** Where an institution has a condition of its own that only they can answer, on the page of the programme; the shortest way first. */
export const conditional = (list: Found[]): Found[] =>
  list.filter((x) => x.group === 'c' && x.steps.some((s) => s.kind === 'read' && s.checks.some((c) => c.why === 'note'))).sort((a, b) => a.steps.length - b.steps.length);

/** What speaks for it: the requirements that are met, the ones that say most first. */
export const reasons = (j: Judged): Check[] =>
  j.checks.filter((c) => !c.soft && (c.state === 'met' || c.state === 'way') && ['language', 'grade', 'education', 'funds', 'exam', 'ahead', 'window'].includes(c.key) && c.why !== 'after_course');
export const lacking = (j: Judged): Check[] => j.checks.filter((c) => !c.soft && c.state !== 'met' && c.state !== 'way');
/** The intake before this one, where this person met all it asked for and only the next is still to be published; '' otherwise. */
export function metBefore(j: Judged): string {
  const open = lacking(j).filter((c) => c.key !== 'window');
  return open.every((c) => c.why === 'last') ? (open.map((c) => c.proof!.term!).sort().at(-1) ?? '') : '';
}
