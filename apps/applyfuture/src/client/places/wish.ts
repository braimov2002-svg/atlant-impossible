// What somebody looks for. It lives in the address, so that back, reload and a link
// sent to a friend all show the same list.
import type { Program } from '../../shared/catalog';
import { FIELDS, LEVELS, COUNTRIES, TEACH_LANGS, TESTS, type Country, type Field, type Level, type TeachLang, type TestKey } from '../../shared/names';
import { yearlyUsd, type Evaluation } from '../../shared/match';
import type { Match, Unlock } from '../../shared/suggest';
import type { Catalog } from '../../shared/types';

export interface Wish {
  q: string;
  /** Empty: the level this person is ready for. */
  level: Level | '';
  countries: Country[];
  field: Field | '';
  teach: TeachLang | '';
  /** Dollars a year at most; 0 – any price. */
  budget: number;
  open: boolean;
  saved: boolean;
  sort: '' | 'price' | 'date';
  unlock: TestKey | '';
  /** How many lines are shown. */
  shown: number;
}
export const PART = 30;

const one = <T extends string>(v: string | null, known: Record<T, unknown>): T | '' => (v && Object.hasOwn(known, v) ? (v as T) : '');
const count = (v: string | null) => Math.max(0, Math.trunc(Number(v)) || 0);
export function wishOf(query: URLSearchParams): Wish {
  const get = (k: string) => query.get(k);
  return {
    q: get('q') ?? '',
    level: one(get('level'), LEVELS),
    countries: (get('country') ?? '').split(',').filter((c): c is Country => !!one(c, COUNTRIES)),
    field: one(get('field'), FIELDS),
    teach: one(get('teach'), TEACH_LANGS),
    budget: count(get('budget')),
    open: get('open') === '1',
    saved: get('saved') === '1',
    sort: one(get('sort'), { price: 1, date: 1 }),
    unlock: one(get('unlock'), TESTS),
    shown: Math.max(PART, count(get('n'))),
  };
}
/** What a press on «clear» takes off; the words typed, the order and the two switches over the list stay. */
export const NO_FILTER = { level: null, country: null, field: null, teach: null, budget: null, unlock: null, n: null };

/** The levels there is anything at, from a language course to a PhD. */
export const levelsIn = (c: Catalog | undefined) => (Object.keys(LEVELS) as Level[]).filter((l) => c?.universities.some((u) => u.programs.some((x) => x.level === l)));

/** matchAll chooses by level, country and field itself; language and price are left to this. */
export function narrow(c: Catalog, { teach, budget }: Pick<Wish, 'teach' | 'budget'>): Catalog {
  if (!teach && !budget) return c;
  const usd = (p: Program) => yearlyUsd(p.tuition, p.months, c.rates)?.min ?? Infinity;
  const fits = (p: Program) => (!teach || p.teach.includes(teach)) && (!budget || usd(p) <= budget);
  return { ...c, universities: c.universities.map((u) => ({ ...u, programs: u.programs.filter(fits) })).filter((u) => u.programs.length) };
}

export const CAN = ['safe', 'good', 'hard'];
export const canApply = (m: Match) => CAN.includes(m.best.ev.verdict);
/** Studies begin before this student has finished school or university: open to others, but not to them. */
export const early = (ev: Evaluation) => ev.checks.some((c) => c.key === 'education' && c.early);
/** Nothing to be sent before the next intake. */
export const shut = (ev: Evaluation) => early(ev) || ev.checks.some((c) => c.key === 'deadline' && c.state === 'fail');

/** The programmes a certificate would open, counted as unlocks() of shared/suggest.ts does. */
const opened = (m: Match, u: Unlock) =>
  (m.best.ev.verdict === 'no' ? m.options.filter((o) => o.ev.fix && o.program.tests.some((t) => t.test === u.test && t.min <= u.min)) : []);
export const opens = (m: Match, u: Unlock) => opened(m, u).length > 0;
export const opensLater = (m: Match, u: Unlock) => opens(m, u) && opened(m, u).every((o) => shut(o.ev));

/** The day the doors close; closed ones and those without a day come last. */
const closes = ({ best: { ev } }: Match) => (ev.intake?.close && ev.checks.some((c) => c.key === 'deadline' && (c.state === 'ok' || c.state === 'near')) ? ev.intake.close : '9999');
export function sorted(list: Match[], by: Wish['sort']): Match[] {
  if (by === 'price') return [...list].sort((a, b) => (a.best.usd ?? 1e9) - (b.best.usd ?? 1e9));
  if (by === 'date') return [...list].sort((a, b) => closes(a).localeCompare(closes(b)));
  return list;
}
