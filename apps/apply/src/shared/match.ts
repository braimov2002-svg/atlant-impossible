// "Can this student get in?" Compares what the university officially asks for with
// what the student has. It counts facts and never promises: the decision is the
// university's, and every screen that shows a verdict says so.
import type { Intake, Program, TestNeed, University } from './catalog.ts';
import { addDays, addWorkDays, daysBetween } from './dates.ts';
import { TESTS, type Currency } from './names.ts';
import { gradePercent, type Cert, type Profile } from './profile.ts';

export interface Rules {
  /** A grade less than this many percent points above the minimum is "hard". */
  near_pct: number;
  /** Our own results make a university "safe" from this share of admissions … */
  safe_rate: number;
  /** … once there are at least this many answers. */
  safe_count: number;
  /** Working days our staff need to check the documents … */
  check_days: number;
  /** … and to enter the application at the university. */
  portal_days: number;
}
export const DEFAULT_RULES: Rules = { near_pct: 5, safe_rate: 80, safe_count: 5, check_days: 2, portal_days: 3 };

/** How many units of a currency one US dollar buys. */
export type Rates = Partial<Record<Currency, number>>;

export type Verdict = 'safe' | 'good' | 'hard' | 'info' | 'no';
export const VERDICT_ORDER: Verdict[] = ['safe', 'good', 'hard', 'info', 'no'];

/**
 * ok – met; near – met, but only just; fail – not met; info – the student has not
 * told us; none – the university has not said.
 */
export type CheckState = 'ok' | 'near' | 'fail' | 'info' | 'none';
export type Check =
  | { key: 'education'; state: CheckState; need: 'school' | 'bachelor' | 'master' }
  | { key: 'language'; state: CheckState; needs: TestNeed[]; have: Cert | null; strong: boolean; free: boolean }
  | { key: 'grade'; state: CheckState; need: number | null; have: number | null }
  | { key: 'years'; state: CheckState; need: number; have: number | null }
  | { key: 'budget'; state: CheckState; need: number | null; have: number | null }
  | { key: 'deadline'; state: CheckState; close: string | null; sendBy: string | null; days: number | null };
export type CheckKey = Check['key'];

export interface Evaluation {
  verdict: Verdict;
  /** Official requirements met, of those that are published. */
  met: number;
  total: number;
  checks: Check[];
  intake: Intake | null;
  sendBy: string | null;
  /** The one certificate that would open the door, when only that is missing. */
  fix: TestNeed | null;
}

/** The price of a year in dollars; null when the price or the rate is not known. */
export function yearlyUsd(t: Program['tuition'], months: number | null | undefined, rates: Rates): { min: number; max: number } | null {
  if (!t) return null;
  const rate = rates[t.currency];
  if (!rate) return null;
  // Language courses charge per 10-week term, four a year.
  const times = t.per === 'semester' ? 2 : t.per === 'term' ? 4 : t.per === 'total' ? 12 / (months || 12) : 1;
  const usd = (n: number) => Math.round((n * times) / rate);
  return { min: usd(t.min), max: usd(t.max) };
}

export const sendByOf = (close: string | null | undefined, rules: Rules) => (close ? addWorkDays(close, -(rules.check_days + rules.portal_days)) : null);

type Rounds = Pick<Program, 'intakes'>;
/** May one still apply? Without a closing day: until the studies begin. */
export const isOpen = (i: Pick<Intake, 'term' | 'close'>, today: string) => (i.close ? i.close >= today : `${i.term}-01` > today);

/**
 * A start as it stands today. Some universities take applications several times for one
 * start: then it is the nearest round our staff can still make, else one still open, else the last.
 */
export function intakeOf(program: Rounds, term: string, today: string, rules: Rules): Intake | null {
  const rounds = program.intakes.filter((i) => i.term === term).sort((a, b) => (a.close ?? '9999').localeCompare(b.close ?? '9999'));
  const open = rounds.filter((i) => isOpen(i, today));
  return open.find((i) => !i.close || sendByOf(i.close, rules)! >= today) ?? open[0] ?? rounds.at(-1) ?? null;
}
const terms = (list: Intake[]) => [...new Set(list.map((i) => i.term))].sort();
/** The starts one can still apply for, each once, the nearest first. */
export const openIntakes = (program: Rounds, today: string, rules: Rules): Intake[] =>
  terms(program.intakes.filter((i) => isOpen(i, today))).map((term) => intakeOf(program, term, today, rules)!);

/** The start to aim for: the wanted one if it is still open, else the nearest open one, else the last there was. */
export function pickIntake(program: Rounds, today: string, rules: Rules, wanted = ''): Intake | null {
  const open = openIntakes(program, today, rules);
  const last = terms(program.intakes).at(-1);
  return open.find((i) => i.term === wanted) ?? open[0] ?? (last ? intakeOf(program, last, today, rules) : null);
}

/** Certificates last a set number of years from the test day (IELTS, TOEFL, TOPIK: two). */
export const certValid = (c: Cert, today: string) => {
  const years = TESTS[c.test].years;
  return !years || !c.date || addDays(c.date, Math.round(years * 365.25)) >= today;
};

function language(program: Program, p: Profile, today: string): Extract<Check, { key: 'language' }> {
  const base = { key: 'language' as const, needs: program.tests, have: null, strong: false, free: false };
  const valid = p.certs.filter((c) => certValid(c, today));
  const pairs = program.tests.flatMap((need) => valid.filter((c) => c.test === need.test).map((c) => ({ need, c, over: (c.score - need.min) / TESTS[need.test].strong })));
  const best = pairs.sort((a, b) => b.over - a.over)[0];
  if (best && best.over >= 0) return { ...base, state: 'ok', have: best.c, strong: best.over >= 1 };
  if (program.tests_required === false) return { ...base, state: 'ok', free: true, strong: true };
  if (!program.tests.length) return { ...base, state: 'none' };
  if (best) return { ...base, state: 'fail', have: best.c };
  // Certificates of another kind, expired ones or an honest "not yet" are an answer; silence is not.
  return { ...base, state: p.certs.length || p.no_certs ? 'fail' : 'info' };
}

function education(program: Program, p: Profile, intake: Intake | null): Extract<Check, { key: 'education' }> {
  const need = program.level === 'master' ? 'bachelor' : program.level === 'phd' ? 'master' : 'school';
  const src = need === 'school' ? p.school : p.uni;
  const out = (state: CheckState) => ({ key: 'education' as const, need, state }) as const;
  // A degree above school also proves school.
  if (need === 'school' && p.uni?.finished) return out('ok');
  if (!src) return out(p.school.end_year !== null || p.school.finished !== null ? 'fail' : 'info');
  if (need !== 'school' && p.uni!.degree !== 'master' && p.uni!.degree !== need) return out(p.uni!.degree ? 'fail' : 'info');
  if (src.finished) return out('ok');
  if (src.end_year === null) return out('info');
  // Schools and universities in Uzbekistan finish in June.
  return out(!intake || `${src.end_year}-06` <= intake.term ? 'ok' : 'fail');
}

export function evaluate(o: {
  profile: Profile;
  program: Program;
  university: Pick<University, 'accept'>;
  rates: Rates;
  rules: Rules;
  today: string;
  stats?: { answers: number; accepted: number };
}): Evaluation {
  const { profile: p, program, rules, today } = o;
  const intake = pickIntake(program, today, rules, p.goals.term);
  const sendBy = sendByOf(intake?.close, rules);
  const upper = program.level === 'master' || program.level === 'phd';
  const checks: Check[] = [education(program, p, intake), language(program, p, today)];

  const edu = upper ? p.uni : p.school;
  const have = edu ? gradePercent(edu.grade, edu.scale) : null;
  const min = program.min_grade ?? null;
  checks.push({
    key: 'grade', need: min, have,
    state: min === null ? 'none' : have === null ? 'info' : have < min ? 'fail' : have < min + rules.near_pct ? 'near' : 'ok',
  });

  if (program.school_years) {
    const extra = p.uni?.finished ? (p.uni.degree === 'master' ? 6 : 4) : 0;
    const years = p.school.years === null ? null : p.school.years + extra;
    // School lasted 11 years in Uzbekistan. Whether 12 are meant literally only the university can say: our staff ask.
    const short = years === null ? 0 : program.school_years - years;
    checks.push({ key: 'years', need: program.school_years, have: years, state: years === null ? 'info' : short <= 0 ? 'ok' : short <= 1 ? 'near' : 'fail' });
  }

  const close = intake?.close ?? null;
  checks.push({
    key: 'deadline', close, sendBy, days: close ? daysBetween(today, close) : null,
    state: !close ? 'none' : close < today ? 'fail' : sendBy! < today ? 'near' : 'ok',
  });

  const price = yearlyUsd(program.tuition, program.months, o.rates);
  checks.push({
    key: 'budget', need: price?.min ?? null, have: p.goals.budget,
    state: price === null || p.goals.budget === null ? 'none' : price.min <= p.goals.budget ? 'ok' : 'near',
  });

  // The budget is the student's own limit, not something the university asks for.
  const official = checks.filter((c) => c.key !== 'budget' && c.state !== 'none');
  const met = official.filter((c) => c.state === 'ok' || c.state === 'near').length;
  const any = (s: CheckState) => checks.some((c) => c.state === s);
  const lang = checks[1] as Extract<Check, { key: 'language' }>;
  const rate = o.stats && o.stats.answers >= rules.safe_count && (o.stats.accepted / o.stats.answers) * 100 >= rules.safe_rate;
  const margin = lang.strong && (min === null || (have !== null && have >= min + 2 * rules.near_pct));

  const verdict: Verdict = any('fail') ? 'no' : any('info') ? 'info' : any('near') ? 'hard' : margin && (o.university.accept.high || rate) ? 'safe' : 'good';
  const fails = checks.filter((c) => c.state === 'fail');
  const fix = lang.state === 'fail' && fails.length === 1 ? (program.tests.find((t) => t.test === lang.have?.test) ?? program.tests[0] ?? null) : null;
  return { verdict, met, total: official.length, checks, intake, sendBy, fix };
}
