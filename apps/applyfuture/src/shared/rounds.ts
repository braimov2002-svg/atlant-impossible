// The calendar of an institution: which round is open, by when things have to be ready, what a
// year costs in dollars, how long a certificate holds. Whether somebody can get in is in judge.ts.
import { isStale, tuitionOf, type Intake, type Program } from './catalog.ts';
import { addDays, addWorkDays } from './dates.ts';
import { isUpper, TESTS, type Currency, type TestKey } from './names.ts';
import type { Cert, Profile } from './profile.ts';

export interface Rules {
  /** Working days our staff need to check the documents … */
  check_days: number;
  /** … and to enter the application at the university. */
  portal_days: number;
  /** Calendar days a courier needs where the university wants the papers themselves. */
  post_days: number;
  /** With fewer days left than this, whoever does not have the papers yet will not make it. */
  prep_days: number;
}
export const DEFAULT_RULES: Rules = { check_days: 2, portal_days: 3, post_days: 7, prep_days: 14 };

/** How many units of a currency one US dollar buys. */
export type Rates = Partial<Record<Currency, number>>;

/** What a year of studies costs in dollars; null when the price or the rate is not known. */
export function yearlyUsd(p: Pick<Program, 'fees' | 'months'>, rates: Rates): { min: number; max: number } | null {
  const t = tuitionOf(p);
  const rate = t && rates[t.currency];
  if (!t || !rate) return null;
  // Language courses charge per 10-week term, four a year. A course shorter than a year is paid for once.
  const times = { semester: 2, term: 4, month: 12, year: 1, once: 1, total: 12 / Math.max(p.months || 12, 12) }[t.per];
  const usd = (n: number) => Math.round((n * times) / rate);
  return { min: usd(t.min), max: usd(t.max) };
}
/** Any amount in dollars; null when the rate is not known. */
export const inUsd = (amount: number, currency: Currency, rates: Rates) => (rates[currency] ? amount / rates[currency]! : null);

export type Rounds = Pick<Program, 'intakes'> & Partial<Pick<Program, 'docs' | 'method'>>;
/** Does the university want the papers themselves before it decides? Then they go by courier. */
export const byPost = (p: Partial<Pick<Program, 'docs' | 'method'>>) => p.method === 'post' || !!p.docs?.some((d) => d.original === true && d.required && !d.later);
const begins = (i: Pick<Intake, 'term' | 'start'>) => i.start ?? `${i.term}-01`;
/**
 * Without a closing day, or with a merely recommended one, a start is over at the latest when the papers have to
 * be there, when the answers are out, or four weeks before studies begin: a visa takes that long, and none of the
 * closing days in the catalog is later. (The server has the same rule in SQL: startsFor.)
 */
const overBy = (i: Pick<Intake, 'term' | 'docs_by' | 'result' | 'start'>) => [i.docs_by, i.result, addDays(begins(i), -28)].filter(Boolean).sort()[0]!;
/** May one still apply? For a start whose month is over nobody can, whatever its closing day says. */
export const isOpen = (i: Pick<Intake, 'term' | 'close' | 'soft' | 'docs_by' | 'result' | 'start'>, today: string) =>
  i.term >= today.slice(0, 7) && ((!!i.close && i.close >= today) || ((!i.close || !!i.soft) && overBy(i) >= today));
/** Only the month of the studies is known: the institution has not published any day of it yet. One can get ready for it, no more. */
export const isSilent = (i: Intake) => !i.rolling && ![i.open, i.close, i.docs_by, i.result, i.start].some(Boolean);
/** The day that really counts now: a recommended one that has passed no longer does. */
export const closeOf = (i: Pick<Intake, 'close' | 'soft'> | null | undefined, today: string) => (!i?.close || (i.soft && i.close < today) ? null : i.close);
/** Its days are confirmed, and somebody has looked at them lately enough: else they are told as days that may have changed. */
export const isSure = (i: Pick<Intake, 'sure' | 'proof'> | null | undefined, today: string) => !!i?.sure && !isStale(i.proof, today);
/** The last day to post the papers, where they go by post: a week before they have to be there, or the day of the postmark. */
export function postBy(program: Partial<Pick<Program, 'docs' | 'method'>>, i: Pick<Intake, 'close' | 'soft' | 'docs_by' | 'postmark'> | null | undefined, today: string, rules: Rules): string | null {
  const day = i?.docs_by ?? closeOf(i, today);
  return !day || !byPost(program) ? null : i!.postmark && i!.docs_by ? day : addDays(day, -rules.post_days);
}
/** The last day an application may leave us: the closing day, or earlier where the papers themselves have to arrive. */
export function outBy(program: Partial<Pick<Program, 'docs' | 'method'>>, i: Pick<Intake, 'close' | 'soft' | 'docs_by' | 'postmark'> | null | undefined, today: string, rules: Rules): string | null {
  const close = closeOf(i, today);
  const papers = close && postBy(program, i, today, rules);
  return papers && papers < close ? papers : close;
}
/** Our own last day for the student: from then on our staff still have the days they need. */
export function sendByOf(program: Rounds, i: Intake | null | undefined, today: string, rules: Rules): string | null {
  const out = outBy(program, i, today, rules);
  return out && addWorkDays(out, -(rules.check_days + rules.portal_days));
}

/**
 * A start as it stands today. Some universities take applications several times for one
 * start: then it is the nearest round our staff can still make, one that takes applications today before
 * one that is yet to open; else one still open, else the last.
 */
export function intakeOf(program: Rounds, term: string, today: string, rules: Rules): Intake | null {
  const rounds = program.intakes.filter((i) => i.term === term).sort((a, b) => (a.close ?? '9999').localeCompare(b.close ?? '9999'));
  const open = rounds.filter((i) => isOpen(i, today));
  const made = open.filter((i) => !i.close || (sendByOf(program, i, today, rules) ?? '') >= today);
  return made.find((i) => (i.open ? i.open <= today : i.rolling)) ?? made[0] ?? open[0] ?? rounds.at(-1) ?? null;
}
const terms = (list: Intake[]) => [...new Set(list.map((i) => i.term))].sort();
/** The starts one can still apply for, each once, the nearest first. */
export const openIntakes = (program: Rounds, today: string, rules: Rules): Intake[] =>
  terms(program.intakes.filter((i) => isOpen(i, today))).map((term) => intakeOf(program, term, today, rules)!);

const monthNo = (term: string) => Number(term.slice(0, 4)) * 12 + Number(term.slice(5, 7));
/**
 * The start to aim for among the open ones: from the month `from` on, the closest to the wanted
 * one, or else the first our staff can still make. When all are closed, the last there was.
 */
export function pickIntake(program: Rounds, today: string, rules: Rules, wanted = '', from = ''): Intake | null {
  const open = openIntakes(program, today, rules);
  const last = terms(program.intakes).at(-1);
  if (!open.length) return last ? intakeOf(program, last, today, rules) : null;
  const later = open.filter((i) => i.term >= from);
  const list = later.length ? later : open;
  const away = (i: Intake) => Math.abs(monthNo(i.term) - monthNo(wanted));
  if (wanted) return list.reduce((best, i) => (away(i) < away(best) ? i : best));
  return list.find((i) => (sendByOf(program, i, today, rules) ?? today) >= today) ?? list[0];
}
type Studies = Pick<Profile, 'goals' | 'school' | 'uni'>;
/** Schools and universities in Uzbekistan finish in June: the first month one can begin elsewhere. */
const doneBy = (year: number) => `${year}-07`;
/** Whoever studies for a master's has the bachelor's behind them. */
export const hasBachelor = (p: Pick<Profile, 'uni'>) => !!p.uni && (p.uni.degree === 'master' || (p.uni.degree === 'bachelor' && !!p.uni.finished));
/** The first month this student can begin: not before finishing what the programme builds on. '' – any. */
export function readyFrom(program: Pick<Program, 'level'>, p: Pick<Profile, 'school' | 'uni'>): string {
  const upper = isUpper(program.level);
  const has = program.level === 'master' ? hasBachelor(p) : !upper && p.uni?.finished;
  const src = has ? null : upper ? p.uni : p.school;
  return src && !src.finished && src.end_year ? doneBy(src.end_year) : '';
}
/** The start this student should aim for. */
export const aimFor = (program: Pick<Program, 'level'> & Rounds, p: Studies, today: string, rules: Rules): Intake | null =>
  pickIntake(program, today, rules, p.goals.term, readyFrom(program, p));

/** The last day of a certificate: they hold for a set number of years from the test day (IELTS, TOEFL, TOPIK: two). null: no end, or no day told. */
export const certEnds = (c: Pick<Cert, 'test' | 'date'>) => {
  const { years } = TESTS[c.test];
  return years && c.date ? addDays(c.date, Math.floor(years * 365.25)) : null;
};
export const certValid = (c: Pick<Cert, 'test' | 'date'>, day: string) => (certEnds(c) ?? day) >= day;

/** The lowest scores of each exam at CEFR B1, B2, C1 and C2, as its makers publish them; for TOPIK the levels commonly set beside these. */
const CEFR_FROM: Partial<Record<TestKey, readonly [number, number, number, number]>> = {
  ielts: [4, 5.5, 7, 8.5], toefl: [42, 72, 95, 114], duolingo: [60, 100, 130, 155], pte: [43, 59, 76, 85], toeic: [550, 785, 945, 999], testdaf: [3, 3, 5, 9], topik: [3, 4, 5, 6],
};
/** 3 – B1, 4 – B2, 5 – C1, 6 – C2; lower ones as they are; 0 – not to be compared. */
export const cefrOf = (test: TestKey, score: number) => {
  if (test.startsWith('cefr_')) return score;
  const from = CEFR_FROM[TESTS[test].course ? 'topik' : test];
  return from ? 2 + from.filter((x) => score >= x).length : 0;
};
