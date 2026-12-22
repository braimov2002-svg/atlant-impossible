// The questionnaire without its looks: which question stands in which step, who is asked it at all,
// what counts as an answer, and what «I don't know» takes back.
import { openQuestions, results, wishesOf, type Found } from '../../shared/find';
import { isUpper, type TestKey } from '../../shared/names';
import type { Profile, Question } from '../../shared/profile';
import type { Changes } from '../profile/draft';

export const STEPS = {
  you: ['citizenship', 'parents', 'birth', 'education', 'end_year', 'grade'],
  goals: ['level', 'fields', 'countries', 'term'],
  languages: ['certs', 'levels', 'interview', 'studied_in'],
  money: ['budget', 'grant', 'savings'],
  papers: ['ready', 'work', 'gap'],
} as const satisfies Record<string, readonly Question[]>;
export type Step = keyof typeof STEPS;
export const ORDER = Object.keys(STEPS) as Step[];
const inStep = (s: Step): readonly Question[] => STEPS[s];
export const stepOf = (q: Question): Step => ORDER.find((s) => inStep(s).includes(q))!;

/** Only some programmes want to know these: whoever has nothing to do with them is not asked. */
export const RARE: readonly Question[] = ['parents', 'birth', 'savings'];

/** Where the last studies stand in the profile. */
export const lastOf = (p: Profile): 'school' | 'uni' => (p.uni ? 'uni' : 'school');
/** Whose average is looked at: for a master's or a PhD the one of the university, for everything else the one of the school. */
export const marksOf = (p: Profile): ('school' | 'uni')[] =>
  !p.uni ? ['school'] : isUpper(p.goals.level) ? ['uni'] : p.goals.level ? ['school'] : p.extra.unsure.includes('level') ? ['uni', 'school'] : ['uni'];

const ANSWERED: Record<Question, (p: Profile) => boolean> = {
  citizenship: (p) => !!p.extra.citizenship,
  parents: (p) => !!p.extra.parents,
  birth: (p) => !!p.person.birth_date,
  education: (p) => (p.uni ? !!p.uni.degree && p.uni.finished !== null : !!p.school.kind && p.school.finished !== null),
  end_year: (p) => p[lastOf(p)]!.end_year !== null,
  grade: (p) => marksOf(p).every((part) => p[part]!.grade !== null),
  level: (p) => !!p.goals.level,
  fields: (p) => p.goals.fields.length > 0,
  countries: (p) => p.goals.countries.length > 0,
  term: (p) => !!p.goals.term,
  certs: (p) => p.certs.length > 0 || p.no_certs,
  levels: (p) => Object.keys(p.extra.levels).length > 0,
  interview: (p) => p.extra.interview !== null,
  studied_in: (p) => !!p.extra.studied_in,
  budget: (p) => p.goals.budget !== null,
  grant: (p) => !!p.extra.grant,
  savings: (p) => p.extra.savings !== null,
  ready: (p) => p.extra.ready !== null,
  work: (p) => p.extra.work_years !== null,
  gap: (p) => p.extra.gap_years !== null,
};
export const answered = (p: Profile, q: Question) => ANSWERED[q](p);
/** Answered, or answered with «I don't know»: either way there is nothing more to ask. */
export const settled = (p: Profile, q: Question) => answered(p, q) || p.extra.unsure.includes(q);

/** The answer as if it had never been given. */
const CLEAR: Record<Question, (p: Profile) => Changes> = {
  citizenship: () => ({ extra: { citizenship: '' } }),
  parents: () => ({ extra: { parents: '' } }),
  birth: () => ({ person: { birth_date: '' } }),
  education: (p) => ({ school: { kind: '', finished: null }, ...(p.uni ? { uni: null } : {}) }),
  end_year: (p) => ({ [lastOf(p)]: { end_year: null } }),
  grade: (p) => Object.fromEntries(marksOf(p).map((part) => [part, { grade: null }])),
  level: () => ({ goals: { level: '' } }),
  fields: () => ({ goals: { fields: [] } }),
  countries: () => ({ goals: { countries: [] } }),
  term: () => ({ goals: { term: '' } }),
  certs: () => ({ certs: [], no_certs: false }),
  levels: () => ({ extra: { levels: {} } }),
  interview: () => ({ extra: { interview: null } }),
  studied_in: () => ({ extra: { studied_in: '' } }),
  budget: () => ({ goals: { budget: null } }),
  grant: () => ({ extra: { grant: '' } }),
  savings: () => ({ extra: { savings: null } }),
  ready: () => ({ extra: { ready: null } }),
  work: () => ({ extra: { work_years: null } }),
  gap: () => ({ extra: { gap_years: null } }),
};
/** «I don't know» takes the place of an answer. */
export function dunno(p: Profile, q: Question): Changes {
  const clear = CLEAR[q](p);
  return { ...clear, extra: { ...clear.extra, unsure: [...p.extra.unsure.filter((x) => x !== q), q] } };
}
/** And an answer takes the place of «I don't know». */
export const instead = (p: Profile, q: Question, change: Changes): Changes =>
  p.extra.unsure.includes(q) ? { ...change, extra: { ...change.extra, unsure: p.extra.unsure.filter((x) => x !== q) } } : change;

/** The question that a typed field answers. */
export const QUESTION_AT: Readonly<Record<string, Question>> = {
  'school.end_year': 'end_year', 'uni.end_year': 'end_year', 'school.grade': 'grade', 'uni.grade': 'grade', 'person.birth_date': 'birth', 'goals.budget': 'budget', 'extra.savings': 'savings',
};

// --- what the programmes want to know ----------------------------------------

export interface Asked {
  /** Answers that are missing, and for how many programmes. */
  open: ReadonlyMap<Question, number>;
  /** How many programmes want to know the years spent at school. */
  years: number;
  /** How many programmes have a minimum for each part of an exam. */
  parts: ReadonlyMap<TestKey, number>;
}
export const NOTHING: Asked = { open: new Map(), years: 0, parts: new Map() };
/** Of the programmes that match the wishes: what the others ask is of no concern. */
export function askedBy(all: Found[], p: Profile): Asked {
  const { a, b, c } = results(all, wishesOf(p)).groups;
  const list = [...a, ...b, ...c];
  const parts = new Map<TestKey, number>();
  for (const x of list) for (const test of new Set(x.program.routes.flatMap((r) => (r.test && r.sections ? [r.test] : [])))) parts.set(test, (parts.get(test) ?? 0) + 1);
  return {
    open: new Map(openQuestions(list).map(({ question, count }) => [question, count])),
    years: list.filter((x) => x.checks.some((k) => k.key === 'years' && k.question)).length,
    parts,
  };
}

/** The questions of a step for this person. `seen`: asked on this visit, they do not vanish with their answer. */
export function questionsOf(step: Step, p: Profile, asked: Asked, seen: ReadonlySet<Question> = new Set()): Question[] {
  return inStep(step).filter((q) => {
    if (seen.has(q)) return true;
    // What was asked once can be changed here. A day of birth may come from the passport: nobody has asked for it then.
    if (RARE.includes(q)) return asked.open.has(q) || (q !== 'birth' && settled(p, q));
    // Whoever still studies has no break behind them.
    return q !== 'gap' || p[lastOf(p)]!.finished !== false || answered(p, 'gap');
  });
}
/** What would still tell more, the answers most programmes wait for first. «I don't know» has been said once and is not asked again. */
export const stillOpen = (p: Profile, asked: Asked) => [...asked.open].filter(([q]) => !p.extra.unsure.includes(q)).map(([question, count]) => ({ question, count }));
/** Every question has its answer, and no programme wants to know more about it (the parts of a certificate, the years at school). */
export const isDone = (step: Step, p: Profile, asked: Asked, seen?: ReadonlySet<Question>) => {
  const more = new Set(stillOpen(p, asked).map((x) => x.question));
  return questionsOf(step, p, asked, seen).every((q) => settled(p, q) && !more.has(q));
};

export function questionIn(query: URLSearchParams): Question | null {
  const q = query.get('q') as Question | null;
  return q && Object.hasOwn(ANSWERED, q) ? q : null;
}
/** The step the address names, or the one of its question. */
export function stepIn(query: URLSearchParams): Step | null {
  const q = questionIn(query);
  return q ? stepOf(q) : ORDER.find((s) => s === query.get('step')) ?? null;
}
/** Where to begin without one: where the last visit ended. */
export const beginAt = (p: Profile, asked: Asked = NOTHING): Step => ORDER.find((s) => !isDone(s, p, asked)) ?? ORDER[0];
