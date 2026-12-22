// "Can this student get in?" Compares what the university officially asks for with
// what the student has. It counts facts and never promises: the decision is the
// university's, and every screen that shows a verdict says so.
import type { Intake, Program, TestNeed, University } from './catalog.ts';
import { addDays, addWorkDays, daysBetween } from './dates.ts';
import { isUpper, TESTS, type Currency, type Level, type TestKey, type Text3 } from './names.ts';
import { certProblems, gradePercent, type Cert, type Profile, type School } from './profile.ts';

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
  /** Calendar days a courier needs where the university wants the papers themselves. */
  post_days: number;
}
export const DEFAULT_RULES: Rules = { near_pct: 5, safe_rate: 80, safe_count: 5, check_days: 2, portal_days: 3, post_days: 7 };

/** How many units of a currency one US dollar buys. */
export type Rates = Partial<Record<Currency, number>>;

/** `wait` – everything fits, but the doors are closed until the next intake. */
export type Verdict = 'safe' | 'good' | 'hard' | 'wait' | 'info' | 'no';
export const VERDICT_ORDER: Verdict[] = ['safe', 'good', 'hard', 'wait', 'info', 'no'];

/**
 * ok – met; near – met, but only just; ask – not to the letter, the university has to say;
 * fail – not met; info – the student has not told us; none – the university has not said.
 */
export type CheckState = 'ok' | 'near' | 'ask' | 'fail' | 'info' | 'none';
export type Check =
  /**
   * `rule`: the ordinary school certificate is not enough here (Program.school_rule).
   * `early`: only the calendar is in the way, they will have finished before one of the next starts.
   */
  | { key: 'education'; state: CheckState; need: 'school' | 'bachelor' | 'master'; rule?: Program['school_rule']; early?: true }
  /**
   * `other`: they hold a certificate of this language that the list does not name.
   * `until`: the last day of `have`, when that is before the university closes. With `fail`:
   * the score is enough, but it runs out too early.
   */
  | { key: 'language'; state: CheckState; needs: TestNeed[]; have: Cert | null; strong: boolean; free: boolean; other: boolean; until: string | null }
  | { key: 'grade'; state: CheckState; need: number | null; have: number | null }
  | { key: 'years'; state: CheckState; need: number; have: number | null }
  | { key: 'budget'; state: CheckState; need: number | null; have: number | null }
  /** The university takes women only. Not there while the student has not said whether they are one. */
  | { key: 'women'; state: CheckState }
  /** Meeting the requirements is not enough: the places are won in a contest (Program.contest). */
  | { key: 'contest'; state: CheckState }
  /** Something more to have achieved (DocNeed.earned): whether they have, only the paper will show. */
  | { key: 'earned'; state: CheckState; note: Text3 }
  /**
   * `soft`: the day is what the university recommends, later applications are looked at too.
   * `docsBy`: the day the papers themselves have to be there, where they are wanted.
   * `ask` with no `close`: nobody knows the day, and it may well have passed.
   */
  | { key: 'deadline'; state: CheckState; close: string | null; sendBy: string | null; days: number | null; soft: boolean; docsBy: string | null };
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
  // Language courses charge per 10-week term, four a year. A course shorter than a year is paid for once.
  const times = t.per === 'semester' ? 2 : t.per === 'term' ? 4 : t.per === 'total' ? 12 / Math.max(months || 12, 12) : 1;
  const usd = (n: number) => Math.round((n * times) / rate);
  return { min: usd(t.min), max: usd(t.max) };
}

/** Our own results are counted for each level by itself: a language course takes almost everybody, a master's does not. */
export const statKey = (university: number, level: Level) => `${university}:${level}` as const;

export type Rounds = Pick<Program, 'intakes'> & Partial<Pick<Program, 'docs' | 'method'>>;
/** Does the university want the papers themselves before it decides? Then they go by courier. */
export const byPost = (p: Partial<Pick<Program, 'docs' | 'method'>>) => p.method === 'post' || !!p.docs?.some((d) => d.original === true && !d.later);
const begins = (i: Pick<Intake, 'term' | 'start'>) => i.start ?? `${i.term}-01`;
/**
 * Without a closing day, or with a merely recommended one, a start is over at the latest when the papers have to
 * be there, when the answers are out, or four weeks before studies begin: a visa takes that long, and none of the
 * closing days in the catalog is later. (The server has the same rule in SQL: refreshDrafts.)
 */
const overBy = (i: Pick<Intake, 'term' | 'docs_by' | 'result' | 'start'>) => [i.docs_by, i.result, addDays(begins(i), -28)].filter(Boolean).sort()[0]!;
/** May one still apply? */
export const isOpen = (i: Pick<Intake, 'term' | 'close' | 'soft' | 'docs_by' | 'result' | 'start'>, today: string) => (!!i.close && i.close >= today) || ((!i.close || !!i.soft) && overBy(i) >= today);
/** The day that really counts now: a recommended one that has passed no longer does. */
export const closeOf = (i: Pick<Intake, 'close' | 'soft'> | null | undefined, today: string) => (!i?.close || (i.soft && i.close < today) ? null : i.close);
/** The last day an application may leave us: the closing day, or earlier where the papers themselves have to arrive. */
export function outBy(program: Partial<Pick<Program, 'docs' | 'method'>>, i: Pick<Intake, 'close' | 'soft' | 'docs_by'> | null | undefined, today: string, rules: Rules): string | null {
  const close = closeOf(i, today);
  if (!close || !byPost(program)) return close;
  const papers = addDays(i!.docs_by ?? close, -rules.post_days);
  return papers < close ? papers : close;
}
/** Our own last day for the student: from then on our staff still have the days they need. */
export function sendByOf(program: Rounds, i: Intake | null | undefined, today: string, rules: Rules): string | null {
  const out = outBy(program, i, today, rules);
  return out && addWorkDays(out, -(rules.check_days + rules.portal_days));
}

/**
 * A start as it stands today. Some universities take applications several times for one
 * start: then it is the nearest round our staff can still make, else one still open, else the last.
 */
export function intakeOf(program: Rounds, term: string, today: string, rules: Rules): Intake | null {
  const rounds = program.intakes.filter((i) => i.term === term).sort((a, b) => (a.close ?? '9999').localeCompare(b.close ?? '9999'));
  const open = rounds.filter((i) => isOpen(i, today));
  return open.find((i) => !i.close || (sendByOf(program, i, today, rules) ?? '') >= today) ?? open[0] ?? rounds.at(-1) ?? null;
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
const cefrOf = (test: TestKey, score: number) => {
  if (test.startsWith('cefr_')) return score;
  const from = CEFR_FROM[test];
  return from ? 2 + from.filter((x) => score >= x).length : 0;
};

function language(program: Program, p: Profile, intake: Intake | null, today: string, rules: Rules): Extract<Check, { key: 'language' }> {
  const base = { key: 'language' as const, needs: program.tests, have: null, strong: false, free: false, other: false, until: null };
  // A score no exam gives, or a test day still to come, tells us nothing.
  const certs = p.certs.filter((c) => !Object.keys(certProblems(c, today)).length);
  // Nobody applies before the doors open; some universities want it to hold until studies begin.
  const from = intake?.open && intake.open > today ? intake.open : today;
  const start = intake ? `${intake.term}-01` : '';
  const valid = certs.filter((c) => certValid(c, program.tests_to_start && start > from ? start : from));
  // By then the application has passed through our hands, and by then the university stops taking
  // them: a certificate that runs out before is good only for whoever hurries.
  const through = addWorkDays(from, rules.check_days + rules.portal_days);
  const close = closeOf(intake, today);
  const held = (c: Cert) => {
    const ends = certEnds(c);
    return { have: c, late: !!ends && (ends < through || (!!close && ends < close)), until: ends && ends < (close ?? start) ? ends : null };
  };
  const pairs = program.tests.flatMap((need) => valid.filter((c) => c.test === need.test).map((c) => ({ need, c, over: (c.score - need.min) / TESTS[need.test].strong })));
  const best = pairs.sort((a, b) => b.over - a.over)[0];
  // Of two that are enough, the one that does not run out on the way.
  const good = pairs.filter((x) => x.over >= 0).map((x) => ({ ...held(x.c), strong: x.over >= 1 })).sort((a, b) => Number(a.late) - Number(b.late))[0];
  if (good && !good.late) return { ...base, state: 'ok', have: good.have, strong: good.strong, until: good.until };
  // Free to apply is not free to begin: a degree course that lists exams then tests the language itself or wants a
  // language course first. Only a language course does not mind.
  const free = program.tests_required === false;
  if (free && (program.level === 'language' || !program.tests.length)) return { ...base, state: 'ok', free, strong: program.level === 'language' };
  if (good) return { ...base, state: 'near', have: good.have, strong: good.strong, until: good.until };
  if (free) return { ...base, state: 'ask', free };
  if (!program.tests.length) {
    // No score is published. B2 in the language it is taught in is all one can have; less, or another language, is a question for the university.
    if (program.level === 'language' || valid.some((c) => program.teach.some((l) => l === TESTS[c.test].lang) && cefrOf(c.test, c.score) >= 4)) return { ...base, state: 'none' };
    if (!certs.length && !p.no_certs) return { ...base, state: 'info' };
    // Without any it is a question too, unless a certificate is a must: then nothing can be sent.
    if (!program.tests_required || valid.some((c) => TESTS[c.test].lang)) return { ...base, state: 'ask' };
    const lapsed = certs.find((c) => TESTS[c.test].lang);
    return { ...base, state: 'fail', ...(lapsed ? { have: lapsed, until: certEnds(lapsed) } : {}) };
  }
  // Published lists are seldom complete: another exam of the same language and level is a question, not a refusal.
  const others = valid.filter((c) => !program.tests.some((need) => need.test === c.test)).flatMap((c) =>
    program.tests
      .filter((need) => TESTS[need.test].lang && TESTS[need.test].lang === TESTS[c.test].lang)
      .map((need) => ({ need, c, over: cefrOf(need.test, need.min) && cefrOf(c.test, c.score) ? cefrOf(c.test, c.score) - cefrOf(need.test, need.min) : -1 })),
  );
  const other = others.sort((a, b) => b.over - a.over)[0];
  if (other?.over >= 0) {
    const { late, have, until } = held(other.c);
    // C1 in any exam proves the B2 that a list writes as plain «B2».
    return { ...base, state: other.over === 0 || !other.need.test.startsWith('cefr_') ? 'ask' : late ? 'near' : 'ok', have, until, other: true };
  }
  const lapsed = certs.find((c) => !valid.includes(c) && program.tests.some((need) => need.test === c.test && c.score >= need.min));
  if (lapsed) return { ...base, state: 'fail', have: lapsed, until: certEnds(lapsed) };
  if (best) return { ...base, state: 'fail', have: best.c };
  // Certificates of another kind, expired ones or an honest "not yet" are an answer; silence is not.
  return { ...base, state: certs.length || p.no_certs ? 'fail' : 'info' };
}

function education(program: Program, p: Profile, intake: Intake | null, today: string): Extract<Check, { key: 'education' }> {
  const need = program.level === 'master' ? 'bachelor' : program.level === 'phd' ? 'master' : 'school';
  const src = need === 'school' ? p.school : p.uni;
  const rule = need === 'school' ? program.school_rule : undefined;
  const out = (state: CheckState) => ({ key: 'education' as const, need, state, ...(rule ? { rule } : {}) }) as const;
  // A degree above school also proves school.
  if (need === 'school' && p.uni?.finished) return out('ok');
  // Some time at a university may replace the preparatory year; without it the certificate does not open this door.
  const told = p.school.end_year !== null || p.school.finished !== null;
  if (rule === 'foundation' && (told || p.uni)) return out(p.uni ? 'ask' : 'fail');
  // Whoever is heading for a master's has not told us of their university yet; whoever wants a bachelor's has none.
  if (!src) return out(told && p.goals.level && !isUpper(p.goals.level) ? 'fail' : 'info');
  if (need !== 'school' && p.uni!.degree !== 'master' && p.uni!.degree !== need) return out(p.uni!.degree ? 'fail' : 'info');
  if (need === 'bachelor' && hasBachelor(p)) return out('ok');
  const fine = rule === 'lyceum' ? 'ask' : 'ok';
  if (src.finished) return out(fine);
  if (src.end_year === null) return out('info');
  // The next summer in which people finish. Where no start is announced, there will be one after it.
  const summer = Number(today.slice(0, 4)) + (today.slice(5) > '06-30' ? 1 : 0);
  if (doneBy(src.end_year) <= (intake?.term ?? `${summer}-12`)) return out(fine);
  return { ...out('fail'), ...(src.end_year <= summer + 1 ? { early: true as const } : {}) };
}

/**
 * The average against the published minimum. On the scale the university itself names, a miss is
 * a miss. Between two scales everyone converts a little differently: there a near miss is a
 * question. (4 of 5 is 75 % when marks run from 1, and 80 % when one simply divides.)
 */
function gradeState(e: Pick<School, 'grade' | 'scale'> | null, program: Program, have: number | null, rules: Rules): CheckState {
  const min = program.min_grade ?? null;
  if (min === null) return 'none';
  if (have === null) return 'info';
  if (have >= min) return have < min + rules.near_pct ? 'near' : 'ok';
  if (e!.scale === program.min_scale) return 'fail';
  const best = e!.scale === '5' ? e!.grade! * 20 : have;
  return best >= min - rules.near_pct ? 'ask' : 'fail';
}

export function evaluate(o: {
  profile: Profile;
  program: Program;
  university: Pick<University, 'accept' | 'flags'>;
  rates: Rates;
  rules: Rules;
  today: string;
  stats?: { answers: number; accepted: number };
}): Evaluation {
  const { profile: p, program, rules, today } = o;
  const intake = aimFor(program, p, today, rules);
  const upper = isUpper(program.level);
  const school = education(program, p, intake, today);
  const lang = language(program, p, intake, today, rules);
  const checks: Check[] = [];
  // What nobody can change is said first.
  if (o.university.flags?.includes('women_only') && p.person.gender) checks.push({ key: 'women', state: p.person.gender === 'f' ? 'ok' : 'fail' });
  checks.push(school, lang);

  const edu = upper ? p.uni : p.school;
  const have = edu ? gradePercent(edu.grade, edu.scale) : null;
  const min = program.min_grade ?? null;
  checks.push({ key: 'grade', need: min, have, state: gradeState(edu, program, have, rules) });

  if (program.school_years) {
    const extra = p.uni?.degree === 'master' ? (p.uni.finished ? 6 : 4) : p.uni?.finished ? 4 : 0;
    // School lasted 11 years in Uzbekistan: so it did for whoever tells of their school, but not how long it took.
    const told = p.school.years ?? (p.school.finished !== null || p.school.end_year !== null ? 11 : null);
    const years = told === null ? null : told + extra;
    // Whether 12 are meant literally only the university can say: our staff ask.
    const short = years === null ? 0 : program.school_years - years;
    checks.push({ key: 'years', need: program.school_years, have: years, state: years === null ? 'info' : short <= 0 ? 'ok' : short <= 1 ? 'ask' : 'fail' });
  }

  if (program.contest) checks.push({ key: 'contest', state: 'near' });
  const earned = program.docs.find((d) => d.earned);
  if (earned) checks.push({ key: 'earned', state: 'ask', note: earned.note! });

  const close = intake?.close ?? null;
  const soft = !!intake?.soft;
  const sendBy = sendByOf(program, intake, today, rules);
  const closed = !!intake && !isOpen(intake, today);
  // Of the closing days we know half lie four months or more before studies begin, for language courses two: from then on nobody can say that an unknown one is still ahead.
  const late = !!intake && daysBetween(today, begins(intake)) < (program.level === 'language' ? 60 : 120);
  checks.push({
    key: 'deadline', close, sendBy, soft, days: close ? daysBetween(today, close) : null, docsBy: (byPost(program) && intake?.docs_by) || null,
    state: closed ? 'fail' : !close ? (late ? 'ask' : 'none') : close < today ? 'ask' : sendBy! < today ? 'near' : 'ok',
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
  const rate = o.stats && o.stats.answers >= rules.safe_count && o.stats.accepted * 100 >= o.stats.answers * rules.safe_rate;
  const margin = lang.strong && (min === null || (have !== null && have >= min + 2 * rules.near_pct));

  // A closed intake, or one that begins before school is over, is no judgement about the student: there will be another.
  const lacks = checks.filter((c) => c.state === 'fail' && c.key !== 'deadline' && !(c.key === 'education' && c.early));
  // What a university says of its admission rate is about bachelor's students.
  const easy = (!upper && o.university.accept.high) || rate;
  const verdict: Verdict =
    lacks.length ? 'no' : any('info') ? 'info' : closed || school.early ? 'wait' : any('near') || any('ask') ? 'hard' : margin && easy ? 'safe' : 'good';
  const fix = lang.state === 'fail' && lacks.length === 1 ? (program.tests.find((t) => t.test === lang.have?.test) ?? program.tests[0] ?? null) : null;
  return { verdict, met, total: official.length, checks, intake, sendBy, fix };
}
