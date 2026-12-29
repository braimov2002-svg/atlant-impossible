// The whole way for one person: for every level the institutions in the order in which they can be entered, and where
// something is still in the way, the steps that lead there. It only sorts what judge.ts says and never says more. What is
// missing, what the person has not told yet, what the official page does not say and what only waits for a day are
// four different things here, and none of them is ever taken for a yes.
import { isMarked, needOf, type Route } from './catalog.ts';
import { serverNow } from './dates.ts';
import { findAll, results, wishesOf, type Found } from './find.ts';
import { apart, knows, takesOwn, type Check, type Step } from './judge.ts';
import { LEVELS, TESTS, type DocType, type Level, type TeachLang, type Text3 } from './names.ts';
import type { Profile, Question } from './profile.ts';
import { placeOf } from './ranking.ts';
import { hasBachelor } from './rounds.ts';
import { fieldsOf } from './tell.ts';
import type { Catalog, CatalogUniversity } from './types.ts';

/**
 * now – they can apply today (A, and after them those with a condition: `onCondition`);
 * answers – fits by all that is known, only answers of the person are open;
 * waiting – nothing is known to be missing, but the applications are not open, or the page does not say something;
 * step – one thing is missing, and it is named; more – several are; no – not possible, and why.
 */
export const WAY_GROUPS = ['now', 'answers', 'waiting', 'step', 'more', 'no'] as const;
export type WayGroup = (typeof WAY_GROUPS)[number];

/** One programme, taken apart. The checks and steps are those of the judge. */
export interface Reading {
  /** A master's or a doctorate in the field they have studied. */
  own?: true;
  /** Every subject of it is one they want, not only some. */
  fits?: true;
  /** Taught only in languages they have said they do not know. */
  deaf?: true;
  /** It takes those who come from another university: `wanted` where that is what they are after. */
  transfer?: 'wanted' | 'other';
  found: Found;
  group: WayGroup;
  /** Questions of the questionnaire this person has not answered yet. */
  asks: Question[];
  /** Conditions of the page in words: only the person can say whether they suit them. */
  reads: Check[];
  /** What is missing and can be got, one entry for each thing to do. */
  lacks: Step[];
  /** What the official page does not say, or not of this start: only the institution can. */
  unsaid: Check[];
  /** The calendar: when it opens, or that the next days are not known yet. */
  waits: Step[];
  /** Of `no`: what cannot be met. */
  never: Check[];
  /**
   * The certificate that would settle the language, of the exam they have a result of where that will do. Beside a step it is
   * what to aim for; where an answer is still open (say, whether earlier studies were in it) it is what to do if that answer is no.
   */
  exam: Check | null;
  /** No certificate is asked for, and the page adds something to that: it may be a condition («if a professor confirms …»), so it is shown. */
  remark: Text3 | null;
}
/** One institution at one level, under the best its programmes offer. */
export interface UniversityWay {
  university: CatalogUniversity;
  group: WayGroup;
  best: Reading;
  /** Its other programmes of this level, the better ones first. */
  more: Reading[];
}

export type WayStep =
  /** A language course they can enter. `optional`: the certificate can be got without it. */
  | { kind: 'course'; lang: TeachLang; optional?: true; at: UniversityWay[] }
  | { kind: 'foundation'; at: UniversityWay[] }
  /** `check`: the exam, the score it needs (`need`, `parts`) and the one they have (`have`). */
  | { kind: 'certificate'; check: Check }
  /** Studies to finish first. */
  | { kind: 'degree'; level: Level; at: UniversityWay[] }
  /** The end of the way: nothing else is known to be missing there. */
  | { kind: 'enter'; level: Level; at: UniversityWay[] };
export interface Way {
  steps: WayStep[];
  /** How many programmes it leads to … */
  programs: number;
  /** … and of how many of them it is known only what they asked for the last time: this start may want something else. */
  last: number;
  /** It goes through the preparatory year for those whose school certificate gives no direct entry; whether theirs does, only the official database can say. */
  indirect?: true;
}

export interface OpenQuestion {
  question: Question;
  /** Of the programmes where nothing is known to be missing: how many wait for this answer, at how many institutions … */
  programs: number;
  universities: number;
  /** … and where it is the only thing open. */
  alone: number;
}
/** Why a level, or a part of it, is closed: the requirement, and how many programmes it closes. */
export interface Closed {
  check: Check;
  programs: number;
}
/** How many programmes cost no more a year than the person can pay, how many do, and of how many no price is known. None is left out for it. */
export interface Budget {
  within: number;
  above: number;
  unknown: number;
}
export interface LevelWays {
  level: Level;
  /** At least one programme is not out of the question. */
  open: boolean;
  /** All six are there, each (`now`: first those without a condition) by ranking where one is known, then by the closing day. */
  groups: Record<WayGroup, UniversityWay[]>;
  universities: number;
  programs: number;
  /** Institutions of this level left out because the person wants other countries, fields or languages. */
  hidden: number;
  questions: OpenQuestion[];
  closed: Closed[];
  ways: Way[];
  /** Only where they have told what they can pay. */
  budget?: Budget;
}

// --- one programme ------------------------------------------------------------

/** The course or preparatory year of the same institution comes first (judgeAll): the degree itself cannot be applied for yet. */
const isFirst = (c: Check) => c.state === 'way' && !!c.course && c.why !== 'conditional';

export function readingOf(found: Found): Reading {
  const must = found.checks.filter((c) => !c.soft);
  const base: Reading = { found, group: 'no', asks: [], reads: [], lacks: [], unsaid: [], waits: [], never: must.filter((c) => c.state === 'never'), exam: null, remark: null };
  if (found.group === 'no') return base;
  const lacks: Step[] = must.filter(isFirst).map((c) => ({ kind: c.key === 'language' ? 'course' : 'foundation', checks: [c] }));
  // Of a and b the steps are only the papers and the application itself.
  for (const s of found.group === 'c' ? found.steps : []) {
    if (s.kind === 'wait' || s.kind === 'next_round') base.waits.push(s);
    else if (s.kind === 'tell') base.asks.push(s.question!);
    else if (s.kind === 'read') base.reads.push(...s.checks);
    else {
      // One letter to the institution may be about both.
      const missing = s.checks.filter((c) => c.state === 'lack');
      if (missing.length) lacks.push({ ...s, checks: missing });
      base.unsaid.push(...s.checks.filter((c) => c.state !== 'lack'));
    }
  }
  const lang = must.find((c) => c.key === 'language');
  const free = lang?.route === 'none' && (lang.why === 'not_asked' || lang.was === 'not_asked');
  const remark = (free && lang?.note) || null;
  // Where the page adds something, the certificate is what to do if that does not suit them.
  const exam = lang && (remark || lang.state === 'ask' || lang.state === 'lack') ? (exams(lang)[0] ?? null) : null;
  const group: WayGroup = lacks.length > 1 ? 'more' : lacks.length ? 'step' : base.waits.length || base.unsaid.length ? 'waiting' : base.asks.length || base.reads.length ? 'answers' : 'now';
  return { ...base, lacks, exam, remark, group };
}
/** Of `now`: it can be applied for, but not everything the page asks for is met without a condition. Of these nobody may say «you meet all requirements». */
export const onCondition = (r: Reading) => r.found.group === 'b' || !!r.remark;

/** The page can be relied on, or it said so of the start before this one and has not said anything of this one yet. */
const isLast = (c: Check) => !!c.doubt && !!c.proof?.term;
const isTold = (c: Check) => !c.doubt || isLast(c);
/** The certificates that would settle a requirement: first the exams they have a result of, then as the judge has them, the nearest first. A finished course is no exam one can sit. */
const exams = (c: Check): Check[] =>
  (c.ways ?? [c])
    .filter((w) => w.route === 'certificate' && w.state === 'lack' && isTold(w) && !!w.test && !TESTS[w.test].course)
    .sort((a, b) => Number(a.have === undefined) - Number(b.have === undefined));

// --- one institution ------------------------------------------------------------

const nth = (g: WayGroup) => WAY_GROUPS.indexOf(g);
const less = (a: number, b: number) => (a === b ? 0 : a - b);
const openOf = (r: Reading) => r.lacks.length * 100 + r.asks.length + r.reads.length + r.unsaid.length;
/** Without a condition comes before with one. */
const tied = (r: Reading) => Number(r.group === 'now' && onCondition(r));
/** Of the programmes of one institution: what stands best, in their own field first, then what closes first. */
/** `answers` and `waiting` are one here: in both nothing is known to be missing, and then what they have studied counts more. */
const tier = (r: Reading) => nth(r.group === 'waiting' ? 'answers' : r.group);
/** Those that take students of other universities first where that is wanted, else last. */
const moving = (r: Reading) => (r.transfer === 'wanted' ? -1 : r.transfer ? 1 : 0);
const betterOf = (a: Reading, b: Reading) => tier(a) - tier(b) || moving(a) - moving(b) || Number(!!b.own) - Number(!!a.own) || Number(!!b.fits) - Number(!!a.fits) || nth(a.group) - nth(b.group) || tied(a) - tied(b) || Number(!!a.deaf) - Number(!!b.deaf) || openOf(a) - openOf(b) || less(a.found.days ?? 9999, b.found.days ?? 9999) || a.found.effort - b.found.effort;

/** One entry for each institution: by group, in it without a condition first, then by ranking where one is known, then by the closing day. */
export function universityWays(list: Reading[]): UniversityWay[] {
  const by = new Map<number, UniversityWay>();
  for (const r of [...list].sort(betterOf)) {
    const { university } = r.found;
    const there = by.get(university.id);
    if (there) there.more.push(r);
    else by.set(university.id, { university, group: r.group, best: r, more: [] });
  }
  return [...by.values()].sort((a, b) =>
    nth(a.group) - nth(b.group) || tied(a.best) - tied(b.best) || less(placeOf(a.university), placeOf(b.university)) || less(a.best.found.days ?? 9999, b.best.found.days ?? 9999) || a.university.name.localeCompare(b.university.name));
}

// --- the ways in steps ------------------------------------------------------------

/** Nothing is known to be missing. */
const isClear = (r: Reading) => r.group !== 'no' && !r.lacks.length;
/** All the exams it takes are missing, and only one question is open: whether they have studied in that language. Who begins with it has not. */
const isBlind = (r: Reading) => {
  const lang = r.found.checks.find((c) => c.key === 'language');
  const open = (lang?.ways ?? []).filter((w) => w.state !== 'lack');
  return lang?.state === 'ask' && open.length < lang.ways!.length && open.every((w) => w.route === 'moi' && w.why === 'untold');
};
const enter = (level: Level, list: Reading[]): WayStep => ({ kind: 'enter', level, at: universityWays(list) });

/**
 * First the course or the preparatory year of an institution, then its own degree: the rule is that of judgeAll, for courses with open
 * answers too. Where the page takes a preparatory year of any university of the country, those of the others lead there as well.
 */
function throughOwn(level: Level, list: Reading[], prepare: Reading[]): Way[] {
  const by = new Map<number, Reading[]>();
  for (const r of list) if (r.lacks.length) by.set(r.found.university.id, [...(by.get(r.found.university.id) ?? []), r]);
  return [...by].flatMap(([id, mine]) => {
    const here = prepare.filter((x) => x.found.university.id === id);
    const near = prepare.filter((x) => x.found.university.country === mine[0].found.university.country);
    const ways = new Map<string, { steps: WayStep[]; to: Reading[] }>();
    for (const r of mine) {
      const all = r.lacks.map((s): WayStep | null => {
        const c = s.checks[0];
        const named = s.checks.every((x) => x.course && isFirst(x)) ? c.course : null;
        const first = here.filter((x) => (named ? x.found.program.code === named : true) && !apart(x.found.program, r.found.program));
        if (!s.checks.every(isTold)) return null;
        if (c.key === 'language') {
          const at = first.filter((x) => x.found.program.level === 'language' && (named || takesOwn(r.found.program, x.found.program, (route) => relied(r, route))));
          return at.length ? { kind: 'course', lang: at[0].found.program.teach.find((l) => taughtFor(r).has(l))!, at: universityWays(at) } : null;
        }
        const own = first.filter((x) => x.found.program.level === 'foundation');
        const at = !own.length && s.checks.every((x) => x.key === 'years') && isMarked(r.found.program, 'foundation') ? near.filter((x) => x.found.program.level === 'foundation') : own;
        return at.length && s.checks.every((x) => (x.key === 'education' || x.key === 'years') && (isFirst(x) || x.why === 'foundation' || x.why === 'lyceum')) ? { kind: 'foundation', at: universityWays(at) } : null;
      });
      // Whoever has finished the preparatory year here needs no further proof of the language, where its page says so.
      const settled = all.some((s) => s?.kind === 'foundation' && s.at.every((u) => u.university.id === id && [u.best, ...u.more].every((x) => isMarked(x.found.program, 'language'))));
      const steps = settled ? all.filter((s, n) => r.lacks[n].checks[0].key !== 'language') : all;
      if (steps.some((s) => !s)) continue;
      const key = (steps as WayStep[]).map((s) => ('at' in s ? `${s.kind}:${s.at.flatMap((u) => [u.best, ...u.more]).map((x) => x.found.program.code)}` : s.kind)).join('+');
      const same = ways.get(key);
      if (same) same.to.push(r);
      else ways.set(key, { steps: steps as WayStep[], to: [r] });
    }
    return [...ways.values()].map(({ steps, to }): Way => ({ steps: [...steps, enter(level, to)], programs: to.length, last: to.filter((r) => r.lacks.some((s) => s.checks.some(isLast))).length }));
  });
  /** A way to show the language that the page can be relied on for. */
  function relied(r: Reading, route: Route): boolean {
    const lang = r.found.checks.find((c) => c.key === 'language');
    return (lang?.ways ?? []).some((w) => w.route !== 'any' && w.route === route.kind && w.proof === route.proof && isTold(w));
  }
  /** The languages its proof may be in, as far as the page can be relied on. */
  function taughtFor(r: Reading): Set<string> {
    const lang = r.found.checks.find((c) => c.key === 'language');
    return new Set((lang?.ways ?? []).flatMap((w) => (w.route === 'any' || !isTold(w) ? [] : w.lang ? [w.lang] : w.test ? [TESTS[w.test].lang] : r.found.program.teach)));
  }
}

/** Is the certificate `x` asks for proven by a result as good as `to`? It is still to be got, so it will be new enough everywhere. */
const covers = (to: Check, x: Check) =>
  to.test === x.test && to.need! >= x.need! && Object.entries(x.parts ?? {}).every(([k, v]) => (to.parts?.[k as keyof typeof to.parts] ?? 0) >= v!);

/**
 * Exams nobody has taken yet, for somebody who begins: the exam that opens most first, and of each the lowest result that opens
 * something. One of each exam in turn, and a second one of the same language after the first of every language; what opens next to nothing last.
 */
const FEW = 2;
/** The ways through a university's own course that come before those through an exam. */
const COURSES = 5;
function inTurn<T extends { check: Check; way: Way }>(list: T[]): T[] {
  const by = new Map<string, T[]>();
  for (const x of [...list].sort((a, b) => a.check.need! - b.check.need! || a.way.programs - b.way.programs)) by.set(x.check.test!, [...(by.get(x.check.test!) ?? []), x]);
  const most = (l: T[]) => Math.max(...l.map((x) => x.way.programs));
  const seen = new Map<string, number>();
  const exams = [...by].sort(([a, x], [b, y]) => most(y) - most(x) || a.localeCompare(b)).map(([test, of]) => {
    const { lang } = TESTS[test as keyof typeof TESTS];
    const nth = lang ? (seen.get(lang) ?? 0) : 0;
    if (lang) seen.set(lang, nth + 1);
    return { of, nth };
  });
  return exams.flatMap(({ of, nth }, n) => of.map((x, turn) => ({ x, turn, nth, n }))).sort((a, b) => a.turn - b.turn || a.nth - b.nth || a.n - b.n).map(({ x }) => x);
}

/** Where a certificate is all that is missing: what each result opens. The exam they have a result of comes first, the smallest step before the greater. */
function throughExams(level: Level, list: Reading[], courses: Reading[]): Way[] {
  const near = list.flatMap((r) => {
    const c = r.lacks.length === 1 ? r.lacks[0].checks[0] : null;
    const by = c && (c.key === 'language' || c.key === 'exam') && !isFirst(c) ? exams(c) : [];
    return by.length ? [{ r, by }] : [];
  });
  const each = new Map<string, Check>();
  for (const { by } of near) for (const c of by) {
    const key = JSON.stringify([c.test, c.need, c.parts ?? null]);
    const there = each.get(key);
    // The one that tells most of what they have already.
    if (!there || (there.have === undefined && c.have !== undefined)) each.set(key, c);
  }
  const ways = [...each.values()].map((check) => {
    const by = near.flatMap(({ r, by: list }) => { const x = list.filter((y) => covers(check, y)); return x.length ? [{ r, last: x.every(isLast) }] : []; });
    const to = by.map(({ r }) => r);
    const { lang } = TESTS[check.test!];
    const at = lang ? courses.filter((x) => x.found.program.teach.includes(lang) && !to.some((y) => apart(x.found.program, y.found.program))) : [];
    const course: WayStep[] = lang && at.length ? [{ kind: 'course', lang, optional: true, at: universityWays(at) }] : [];
    return { check, way: { steps: [...course, { kind: 'certificate', check }, enter(level, to)], programs: to.length, last: by.filter((x) => x.last).length } satisfies Way };
  });
  // A higher score that opens nothing more is no way of its own.
  const useful = ways.filter((a) => !ways.some((b) => b !== a && b.way.programs === a.way.programs && b.way.last <= a.way.last && covers(a.check, b.check) && !covers(b.check, a.check)));
  const again = useful.filter((x) => x.check.have !== undefined).sort((a, b) => a.check.test!.localeCompare(b.check.test!) || a.check.need! - b.check.need! || a.way.programs - b.way.programs);
  const fresh = useful.filter((x) => x.check.have === undefined);
  return [...again, ...inTurn(fresh.filter((x) => x.way.programs > FEW)), ...inTurn(fresh.filter((x) => x.way.programs <= FEW))].map((x) => x.way);
}

/**
 * The second way to studies that want direct entry, for those whose school certificate does not give it: the preparatory year of the
 * same institution first, and the certificate that one asks for. Only into the first degree: a language course is no goal of that year. Which of the two ways is theirs is left open.
 */
function throughCollege(level: Level, list: Reading[], colleges: Reading[]): Way[] {
  return colleges.filter((r) => r.group !== 'no' && r.lacks.every((s) => s.checks[0].key === 'language')).flatMap((r): Way[] => {
    const lang = r.lacks[0]?.checks[0];
    // The exam they have a result of, else the certificate of a level: the best known one.
    const tests = lang ? exams(lang) : [];
    const by = tests.find((x) => x.have !== undefined) ?? tests.find((x) => x.test!.startsWith('cefr_')) ?? tests[0];
    // Nothing else may be missing there than what that year is for.
    const to = list.filter((x) => x.group !== 'no' && x.found.university.id === r.found.university.id && isMarked(x.found.program, 'direct') && x.lacks.every((s) => s.checks[0].key === 'language'));
    if (!to.length || (lang && !by)) return [];
    return [{ steps: [...(by ? [{ kind: 'certificate' as const, check: by }] : []), { kind: 'foundation', at: universityWays([r]) }, enter(level, to)], programs: to.length, last: 0, indirect: true }];
  });
}

/** What has to be finished before a level that builds on another one. */
const BEFORE: Partial<Record<Level, 'bachelor' | 'master'>> = { master: 'bachelor', phd: 'master' };
/**
 * This person as they will be with that degree, to ask the judge the same again. Results that run out are left behind: by then
 * they no longer hold. What nobody knows yet, the average above all, stays open.
 */
const withDegree = (p: Profile, degree: 'bachelor' | 'master'): Profile => {
  const certs = p.certs.filter((c) => !TESTS[c.test].years);
  return {
    ...p, certs, no_certs: !certs.length, school: { ...p.school, finished: true }, goals: { ...p.goals, term: '' },
    uni: { name: '', degree, major: '', end_year: null, finished: true, grade: null, scale: '100' }, extra: { ...p.extra, studied_in: '', gap_years: 0 },
  };
};

// --- all of it ------------------------------------------------------------

/** The level somebody looks for, else the one that comes next, then the others from there down; those that need more last. */
function order(p: Profile): Level[] {
  const next: Level = p.uni?.degree === 'master' && p.uni.finished ? 'phd' : hasBachelor(p) || p.uni?.degree === 'bachelor' ? 'master' : 'bachelor';
  const natural: Level[] = next === 'phd' ? ['phd', 'master', 'bachelor'] : next === 'master' ? ['master', 'bachelor', 'phd'] : ['bachelor', 'master', 'phd'];
  const rest = (Object.keys(LEVELS) as Level[]).filter((l) => !natural.includes(l));
  const all: Level[] = [natural[0], ...(next === 'bachelor' ? rest : []), ...natural.slice(1), ...(next === 'bachelor' ? [] : rest)];
  const { level } = p.goals;
  return level ? [level, ...all.filter((l) => l !== level)] : all;
}

export function questionsOf(list: Reading[]): OpenQuestion[] {
  const by = new Map<Question, { of: Reading[]; at: Set<number> }>();
  for (const r of list.filter(isClear)) for (const q of new Set(r.asks)) {
    const x = by.get(q) ?? { of: [], at: new Set() };
    x.of.push(r);
    x.at.add(r.found.university.id);
    by.set(q, x);
  }
  return [...by]
    .map(([question, { of, at }]): OpenQuestion => ({ question, programs: of.length, universities: at.size, alone: of.filter((r) => r.group === 'answers' && r.asks.length === 1 && !r.reads.length).length }))
    .sort((a, b) => b.programs - a.programs || b.alone - a.alone);
}

function closedOf(list: Reading[]): Closed[] {
  const by = new Map<string, Closed>();
  for (const { never } of list) for (const check of never) {
    const key = [check.key, check.why, check.degree, check.test].join();
    const there = by.get(key);
    if (there) there.programs++;
    else by.set(key, { check, programs: 1 });
  }
  return [...by.values()].sort((a, b) => b.programs - a.programs);
}

function budgetOf(list: Reading[], most: number): Budget {
  const prices = list.map((r) => r.found.price);
  const known = prices.filter((x) => x !== null);
  const within = known.filter((x) => x.min <= most).length;
  return { within, above: known.length - within, unknown: prices.length - known.length };
}

type Source = Pick<Catalog, 'universities' | 'countries' | 'rates' | 'rules'>;
/**
 * Every level the catalogue has, the most fitting first. Countries, fields and languages the person wants are kept to; a
 * budget is not, as many prices are not known: `found.price` tells. `here`: the papers this person has given us already.
 */
export function waysFor(c: Source, profile: Profile, now = serverNow(), here?: DocType[]): LevelWays[] {
  const wish = { ...wishesOf(profile), levels: [], price: null, grant: false };
  const wanted = (all: Found[], by = wish) => new Set(Object.values(results(all, by).groups).flat());
  const found = findAll(c, profile, now, here);
  // What prepares for studies is taken in the language one needs, whatever language the studies are wanted in.
  const prepares = (x: Found) => x.program.level === 'language' || x.program.level === 'foundation';
  const mine = new Set([...wanted(found)].concat(wish.teach.length ? [...wanted(found.filter(prepares), { ...wish, teach: [] })] : []));
  const studied = profile.uni?.major ? fieldsOf(profile.uni.major) : [];
  const own = (x: Found) => (x.program.level === 'master' || x.program.level === 'phd') && x.program.fields.some((f) => studied.includes(f));
  const { fields, transfer } = profile.goals;
  // Who comes from another university is meant by the programme itself, also where the page has told the years only for the start before.
  const all = found.filter((x) => mine.has(x)).map((x): Reading => ({
    ...readingOf(x), ...(own(x) && { own: true }), ...(x.program.fields.length && x.program.fields.every((f) => fields.includes(f)) && { fits: true }),
    ...(x.program.teach.length && x.program.teach.every((l) => knows(profile, l) === 0) && { deaf: true }), ...(isMarked(x.base, 'transfer') && { transfer: transfer ? 'wanted' : 'other' }),
  }));
  // A course is taken in the language one needs, whatever language the studies are wanted in.
  const near = found.filter((x) => !profile.goals.countries.length || profile.goals.countries.includes(x.university.country)).map(readingOf).filter(isClear);
  const courses = near.filter((r) => r.found.program.level === 'language' && !isBlind(r));
  const prepare = near.filter((r) => prepares(r.found) && !isBlind(r));
  const indirect = found.filter((x) => x.program.level === 'foundation' && isMarked(x.program, 'indirect')).map(readingOf);
  const of = (level: Level) => all.filter((r) => r.found.program.level === level);

  // A better result of the exam they have taken already is the shortest of all.
  const direct = (level: Level, list: Reading[]) => {
    const by = throughExams(level, list, courses);
    const again = by.filter((w) => w.steps.some((s) => s.kind === 'certificate' && s.check.have !== undefined));
    // Each course is a way of its own, and there are more with every university: an exam opens many programmes at once and may not end up below them all.
    const own = throughOwn(level, list, prepare);
    return [...again, ...own.slice(0, COURSES), ...by.filter((w) => !again.includes(w)), ...own.slice(COURSES), ...(level !== 'bachelor' || profile.uni?.finished ? [] : throughCollege(level, list, indirect))];
  };
  /** Closed for want of a degree: the way through that degree, each step with programmes of the catalogue. */
  function throughDegree(level: Level, list: Reading[]): Way[] {
    const before = BEFORE[level];
    const shut = new Set(list.filter((r) => r.never.length && r.never.every((x) => x.why === 'degree_first')).map((r) => r.found.base));
    if (!before || !shut.size) return [];
    const nearest = (l: Reading[]) => (l.some(isClear) ? l.filter(isClear) : l.filter((r) => r.group === 'step'));
    const studying = profile.uni?.degree === before;
    let first: WayStep[] = [];
    if (!studying) {
      const start = nearest(of(before));
      const lower = BEFORE[before];
      if (start.length) first = [{ kind: 'degree', level: before, at: universityWays(start) }];
      else if (lower) {
        const [base, then] = [nearest(of(lower)), nearest(later(before, lower, of(before)))];
        if (base.length && then.length) first = [{ kind: 'degree', level: lower, at: universityWays(base) }, { kind: 'degree', level: before, at: universityWays(then) }];
      }
      if (!first.length) return [];
    }
    const after = later(level, before, list).filter((r) => shut.has(r.found.base));
    const clear = after.filter(isClear);
    // Of each exam only the result that opens most: it is years away, and the smaller steps will be shown then.
    const most = new Map<string, Way>();
    for (const way of throughExams(level, after, [])) {
      const { test } = (way.steps.find((s) => s.kind === 'certificate') as { check: Check }).check;
      if (!most.has(test!) || most.get(test!)!.programs < way.programs) most.set(test!, way);
    }
    return [...(clear.length ? [{ steps: [enter(level, clear)], programs: clear.length, last: 0 }] : []), ...[...most.values()].sort((a, b) => b.programs - a.programs)].map((w) => ({ ...w, steps: [...first, ...w.steps] }));
  }
  /** The programmes of a level as they would stand with that degree. */
  function later(level: Level, degree: 'bachelor' | 'master', list: Reading[]): Reading[] {
    const there = new Set(list.map((r) => r.found.base));
    const universities = c.universities.map((u) => ({ ...u, programs: u.programs.filter((x) => there.has(x)) })).filter((u) => u.programs.length);
    // Nobody knows how old they will be: where there is a highest age, no way is promised.
    return findAll({ ...c, universities }, withDegree(profile, degree), now, here).filter((x) => x.program.level === level && needOf(x.program, 'age')?.value?.max === undefined).map(readingOf);
  }

  return order(profile).flatMap((level): LevelWays[] => {
    const list = of(level);
    const everywhere = new Set(found.filter((x) => x.program.level === level).map((x) => x.university.id));
    if (!everywhere.size) return [];
    const groups = Object.fromEntries(WAY_GROUPS.map((g) => [g, [] as UniversityWay[]])) as LevelWays['groups'];
    const universities = universityWays(list);
    for (const u of universities) groups[u.group].push(u);
    return [{
      level, open: list.some((r) => r.group !== 'no'), groups, universities: universities.length, programs: list.length, hidden: everywhere.size - universities.length,
      questions: questionsOf(list), closed: closedOf(list), ways: [...direct(level, list), ...throughDegree(level, list)], ...(profile.goals.budget !== null && { budget: budgetOf(list, profile.goals.budget) }),
    }];
  });
}

/** The few questions that decide most at the level shown, or at several: not those answered with «I don't know». */
export function decisive(levels: LevelWays[], profile: Profile, most = 3): OpenQuestion[] {
  const all = levels.flatMap((l) => Object.values(l.groups).flat()).flatMap((u) => [u.best, ...u.more]);
  // One no answer to which can take a programme away comes last, however many wait for it: with foreign parents one writes a letter, no more.
  const idle = (q: OpenQuestion) => Number(q.question === 'parents');
  return questionsOf(all).filter((q) => !profile.extra.unsure.includes(q.question)).sort((a, b) => idle(a) - idle(b)).slice(0, most);
}
