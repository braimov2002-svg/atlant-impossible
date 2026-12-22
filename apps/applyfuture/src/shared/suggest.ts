// From the whole catalog to "where can this student go?": every university with its
// best way in, the surest first, and what one more certificate would open.
import type { Program } from './catalog.ts';
import { evaluate, statKey, VERDICT_ORDER, yearlyUsd, type Evaluation, type Verdict } from './match.ts';
import { TESTS, type Country, type Field, type Level, type TestKey } from './names.ts';
import type { Profile } from './profile.ts';
import type { Catalog, CatalogUniversity } from './types.ts';

export interface Option {
  program: Program;
  ev: Evaluation;
  /** A year of tuition in dollars, the lowest price; null when it is not known. */
  usd: number | null;
}
export interface Match {
  university: CatalogUniversity;
  /** Its programmes at the wanted level, the best first. */
  options: Option[];
  best: Option;
}
export interface Want {
  /** 'all': every level the university has. Left out: what the student is ready for. */
  level?: Level | 'all';
  countries?: Country[];
  field?: Field;
}

/** The level a student aims for: the one they named, else the next after what they have. */
export function levelOf(p: Profile): Level {
  if (p.goals.level) return p.goals.level;
  if (p.uni?.degree === 'master') return 'phd';
  return p.uni?.degree === 'bachelor' ? 'master' : 'bachelor';
}

const rank = (v: Verdict) => VERDICT_ORDER.indexOf(v);
/** Sure enough to count on, possible, closed for now, too little known, not yet. */
const GROUP: Record<Verdict, number> = { safe: 0, good: 0, hard: 1, wait: 2, info: 3, no: 4 };
/** Compares by each number in turn; smaller goes first. */
const byAll = (a: number[], b: number[]) => {
  const i = a.findIndex((x, n) => x !== b[n]);
  return i < 0 ? 0 : a[i] - b[i];
};
/** Wishes met: field, teaching language. A wish not told is nobody's advantage. */
const fits = (x: Program, p: Profile) =>
  (p.goals.fields.length && x.fields.some((f) => p.goals.fields.includes(f)) ? 1 : 0) + (p.goals.teach.length && x.teach.some((l) => p.goals.teach.includes(l)) ? 1 : 0);
/** Open and announced, open without a date, closing before our staff can manage, closed. */
const door = (o: Option) => ({ ok: 0, none: 1, info: 1, near: 2, ask: 2, fail: 3 })[o.ev.checks.find((c) => c.key === 'deadline')!.state];
const price = (o: Option) => o.usd ?? 1e9;
/** Of those not possible yet, the one that lacks a single certificate is the closest. */
const near = (o: Option) => (o.ev.verdict === 'no' && !o.ev.fix ? 1 : 0);

export function matchAll(c: Catalog, profile: Profile, today: string, want: Want = {}): Match[] {
  const level = want.level ?? levelOf(profile);
  const out: Match[] = [];
  for (const university of c.universities) {
    if (want.countries?.length && !want.countries.includes(university.country)) continue;
    const at = (wanted: Level | 'all') => university.programs
      .filter((x) => (wanted === 'all' || x.level === wanted) && (!want.field || !x.fields.length || x.fields.includes(want.field)))
      .map((program): Option => ({
        program,
        ev: evaluate({ profile, program, university, rates: c.rates, rules: c.rules, today, stats: c.stats[statKey(university.id, program.level)] }),
        usd: yearlyUsd(program.tuition, program.months, c.rates)?.min ?? null,
      }));
    const direct = at(level);
    // Where a bachelor's is out of reach today, the university's own preparatory year may be the way into it.
    const options = [...direct, ...(level === 'bachelor' && direct.every((o) => o.ev.verdict === 'no') ? at('foundation') : [])]
      .sort((a, b) => byAll([rank(a.ev.verdict), near(a), -fits(a.program, profile), door(a), price(a)], [rank(b.ev.verdict), near(b), -fits(b.program, profile), door(b), price(b)]));
    if (options.length) out.push({ university, options, best: options[0] });
  }
  const { countries } = profile.goals;
  // The country somebody named weighs more than the step from «good» to «safe»: whoever wants Korea is not shown Arizona first.
  const order = (m: Match) => [
    GROUP[m.best.ev.verdict], near(m.best), !countries.length || countries.includes(m.university.country) ? 0 : 1, rank(m.best.ev.verdict),
    -fits(m.best.program, profile), door(m.best), m.university.accept.high ? 0 : 1, price(m.best),
  ];
  return out.sort((a, b) => byAll(order(a), order(b)) || a.university.name.localeCompare(b.university.name));
}

/** How many universities got each verdict. */
export function tally(list: Match[]): Record<Verdict, number> {
  const n = { safe: 0, good: 0, hard: 0, wait: 0, info: 0, no: 0 };
  for (const m of list) n[m.best.ev.verdict]++;
  return n;
}

export interface Unlock {
  test: TestKey;
  min: number;
  /** Universities that would become possible with this score. */
  count: number;
}
/**
 * What one certificate would open: for each test the lowest score that opens most of
 * what the test can open at all. The most useful first.
 */
export function unlocks(list: Match[]): Unlock[] {
  const by = new Map<TestKey, number[]>();
  for (const m of list) {
    if (m.best.ev.verdict !== 'no') continue;
    // The lowest score each test needs here, over the programmes that lack nothing else.
    const lowest = new Map<TestKey, number>();
    for (const o of m.options) if (o.ev.fix) for (const t of o.program.tests) lowest.set(t.test, Math.min(t.min, lowest.get(t.test) ?? Infinity));
    for (const [test, min] of lowest) by.set(test, [...(by.get(test) ?? []), min]);
  }
  const out = [...by].map(([test, mins]): Unlock => {
    const sorted = mins.sort((a, b) => a - b);
    const min = sorted[Math.ceil(sorted.length * 0.6) - 1];
    return { test, min, count: sorted.filter((x) => x <= min).length };
  });
  return out.sort((a, b) => b.count - a.count || (a.min - TESTS[a.test].min) / (TESTS[a.test].max - TESTS[a.test].min) - (b.min - TESTS[b.test].min) / (TESTS[b.test].max - TESTS[b.test].min));
}
