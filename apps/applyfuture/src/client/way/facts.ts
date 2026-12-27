// What is known of a person as short pieces that can be taken away one by one, what a new text changes in their
// answers, and what a certificate or diploma says. No looks here: the words are in words.ts.
import { tashkentToday, isDay } from '../../shared/dates';
import type { Country, Field, Section, TeachLang, TestKey } from '../../shared/names';
import { TEACH_LANGS } from '../../shared/names';
import { certProblems, type Cert, type Profile, type Question } from '../../shared/profile';
import { tell, type Fact } from '../../shared/tell';
import type { Answers } from '../guest';

/** One thing the person has told: `ask` is the question that corrects it (none: it can only be taken away), `cut` the answers without it. */
export type Chip = { key: string; ask: Question | null; cut: Answers } & (
  | { is: 'education' | 'no_certs' | 'level' | 'citizenship' | 'parents' | 'birth' | 'budget' | 'savings' | 'grant' | 'studied_in' | 'interview' | 'work' | 'gap' | 'term' }
  | { is: 'end_year' | 'grade'; part: 'school' | 'uni' }
  | { is: 'cert'; cert: Cert }
  | { is: 'speaks'; lang: TeachLang }
  | { is: 'teach'; lang: TeachLang }
  | { is: 'field'; field: Field }
  | { is: 'country'; country: Country });

/** Everything told, what weighs most first. «I don't know» is no piece: there is nothing in it to correct. */
export function chipsOf(p: Profile): Chip[] {
  const { goals, extra, school, uni } = p;
  const out: Chip[] = [];
  const add = (yes: unknown, chip: Chip) => void (yes && out.push(chip));
  add(uni || school.finished !== null || school.kind, { key: 'education', is: 'education', ask: 'education', cut: { school: { kind: '', finished: null, years: null }, uni: null } });
  for (const cert of p.certs) add(true, { key: `cert ${cert.test}`, is: 'cert', cert, ask: 'certs', cut: { certs: p.certs.filter((c) => c !== cert) } });
  add(p.no_certs, { key: 'no_certs', is: 'no_certs', ask: 'certs', cut: { no_certs: false } });
  add(goals.level, { key: 'level', is: 'level', ask: 'level', cut: { goals: { level: '' } } });
  for (const field of goals.fields) add(true, { key: `field ${field}`, is: 'field', field, ask: 'fields', cut: { goals: { fields: goals.fields.filter((x) => x !== field) } } });
  for (const country of goals.countries) add(true, { key: `country ${country}`, is: 'country', country, ask: 'countries', cut: { goals: { countries: goals.countries.filter((x) => x !== country) } } });
  for (const lang of goals.teach) add(true, { key: `teach ${lang}`, is: 'teach', lang, ask: null, cut: { goals: { teach: goals.teach.filter((x) => x !== lang) } } });
  for (const lang of Object.keys(TEACH_LANGS) as TeachLang[]) {
    if (extra.levels[lang] === undefined) continue;
    const { [lang]: _, ...levels } = extra.levels;
    add(true, { key: `speaks ${lang}`, is: 'speaks', lang, ask: 'levels', cut: { extra: { levels } } });
  }
  for (const part of ['uni', 'school'] as const) {
    const x = p[part];
    add(x && x.grade !== null, { key: `grade ${part}`, is: 'grade', part, ask: 'grade', cut: { [part]: { grade: null } } });
    // Of somebody with a degree nobody asks when school was over.
    add(x && x.end_year !== null && (part === 'uni' || !uni), { key: `year ${part}`, is: 'end_year', part, ask: 'end_year', cut: { [part]: { end_year: null } } });
  }
  add(extra.citizenship, { key: 'citizenship', is: 'citizenship', ask: 'citizenship', cut: { extra: { citizenship: '' } } });
  add(goals.budget !== null, { key: 'budget', is: 'budget', ask: 'budget', cut: { goals: { budget: null } } });
  add(extra.savings !== null, { key: 'savings', is: 'savings', ask: 'savings', cut: { extra: { savings: null } } });
  add(extra.grant, { key: 'grant', is: 'grant', ask: 'grant', cut: { extra: { grant: '' } } });
  add(extra.studied_in, { key: 'studied_in', is: 'studied_in', ask: 'studied_in', cut: { extra: { studied_in: '' } } });
  add(extra.interview, { key: 'interview', is: 'interview', ask: 'interview', cut: { extra: { interview: null } } });
  add(goals.term, { key: 'term', is: 'term', ask: 'term', cut: { goals: { term: '' } } });
  add(extra.work_years !== null, { key: 'work', is: 'work', ask: 'work', cut: { extra: { work_years: null } } });
  add(extra.gap_years !== null, { key: 'gap', is: 'gap', ask: 'gap', cut: { extra: { gap_years: null } } });
  add(p.person.birth_date, { key: 'birth', is: 'birth', ask: 'birth', cut: { person: { birth_date: '' } } });
  add(extra.parents, { key: 'parents', is: 'parents', ask: 'parents', cut: { extra: { parents: '' } } });
  return out;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Only what is different, as the answers that lead from one to the other. */
export function changeOf(before: Profile, after: Profile): Answers {
  const part = <T extends object>(a: T | null, b: T): Partial<T> | undefined => {
    const news = Object.entries(b).filter(([k, v]) => !same(v, a?.[k as keyof T]));
    return news.length ? (Object.fromEntries(news) as Partial<T>) : undefined;
  };
  const out: Answers = {
    goals: part(before.goals, after.goals), extra: part(before.extra, after.extra), school: part(before.school, after.school),
    uni: after.uni ? part(before.uni, after.uni) : before.uni ? null : undefined,
    certs: same(before.certs, after.certs) ? undefined : after.certs, no_certs: before.no_certs === after.no_certs ? undefined : after.no_certs,
    person: before.person.birth_date === after.person.birth_date ? undefined : { birth_date: after.person.birth_date },
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined));
}

// --- papers -----------------------------------------------------------------

/** What a paper seems to say. `unsure`: a letter or number of it could not be made out, or it can be read in two ways. */
export interface PaperFact { fact: Fact; unsure: boolean }

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** Only days whose month is beyond doubt: written in letters, or with the year first. 05/07 may be either. */
function dayIn(s: string): string {
  const words = /(\d{1,2})[\s/.-]*([A-Za-z]{3})[a-z]*[\s/.,-]*(\d{4})/.exec(s);
  const turned = /([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/.exec(s);
  const iso = /(\d{4})[-./](\d{1,2})[-./](\d{1,2})/.exec(s);
  const [y, m, d] = words ? [words[3], MONTHS.indexOf(words[2].toLowerCase()) + 1, words[1]] : turned ? [turned[3], MONTHS.indexOf(turned[1].toLowerCase()) + 1, turned[2]] : iso ? [iso[1], Number(iso[2]), iso[3]] : ['', 0, ''];
  const day = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return isDay(day) ? day : '';
}
const DATE = String.raw`(\d{1,2}[\s/.-]*[A-Za-z]{3,9}[\s/.,-]*\d{4}|[A-Za-z]{3,9}\.?\s+\d{1,2},?\s+\d{4}|\d{4}[-./]\d{1,2}[-./]\d{1,2})`;
const PARTS: [Section, string][] = [['listening', 'listening'], ['reading', 'reading'], ['writing', 'writing'], ['speaking', 'speaking']];

/** The reports of the exams most people have name their numbers: they are taken by these names, never by their place. */
function reportIn(text: string): { cert: Cert; seen: string; /** The name of the exam could not be read: only its form tells it. */ byForm: boolean } | null {
  const one = (re: RegExp) => re.exec(text)?.[1] ?? '';
  let test: TestKey;
  let score: string;
  let day: string;
  const named = /\bIELTS\b|International English Language Testing System/i.test(text);
  // On a photo the name is often a picture that cannot be read. No other exam calls its result an overall band score.
  const byForm = !named && !/\bTOEFL\b|\bTOPIK\b/i.test(text) && /overall\s+band\s+score/i.test(text) && PARTS.every(([, name]) => new RegExp(`\\b${name}\\b`, 'i').test(text));
  if (named || byForm) {
    [test, score] = ['ielts', one(/overall(?:\s+band)?(?:\s+score)?[\s:]*(\d(?:[.,]\d)?)(?!\d)/i)];
    // «Date of birth» stands on the same page.
    day = one(new RegExp(String.raw`(?:test\s+)?date(?!\s+of\s+birth)[\s:]*${DATE}`, 'i'));
  } else if (/\bTOEFL\b/i.test(text)) {
    [test, score] = ['toefl', one(/total(?:\s+score)?[\s:]*(\d{2,3})(?!\d)/i)];
    day = one(new RegExp(String.raw`test\s+date[\s:]*${DATE}`, 'i'));
  } else if (/\bTOPIK\b|Test of Proficiency in Korean|한국어능력시험/i.test(text)) {
    [test, score] = ['topik', one(/(?:^|[^\d])([1-6])\s*급/) || one(/(?:level|grade)[\s:]*([1-6])(?!\d)/i)];
    day = one(new RegExp(String.raw`test\s+date[\s:]*${DATE}`, 'i'));
  } else return null;
  if (!score) return null;
  const sections = Object.fromEntries(PARTS.flatMap(([k, name]) => {
    const n = one(new RegExp(String.raw`\b${name}[\s:]*(\d{1,3}(?:[.,]\d)?)(?!\d)`, 'i'));
    return n && test !== 'topik' ? [[k, Number(n.replace(',', '.'))]] : [];
  }));
  const cert: Cert = { test, score: Number(score.replace(',', '.')), date: dayIn(day), number: '', ...(Object.keys(sections).length === 4 ? { sections } : {}) };
  const wrong = certProblems(cert, tashkentToday());
  if (wrong.score) return null;
  return { byForm, cert: { ...cert, date: wrong.date ? '' : cert.date }, seen: [score, day, ...Object.values(sections).map(String)].join(' ') };
}

/**
 * What a certificate, diploma or transcript says of the person who holds it. It is only ever shown to be confirmed.
 * A paper wishes for nothing: what it names is what they have.
 */
export function paperFacts(text: string, doubtful: readonly string[] = []): PaperFact[] {
  const flat = text.replace(/\t/g, '  ');
  const numbers = doubtful.flatMap((w) => w.match(/\d+/g) ?? []);
  const blurred = (s: string) => (s.match(/\d+/g) ?? []).some((n) => numbers.includes(n));
  const report = reportIn(flat);
  const out: PaperFact[] = report ? [{ fact: { at: 'certs', value: report.cert }, unsure: report.byForm || blurred(report.seen) }] : [];
  const { found, asks } = tell(flat);
  const degree = /\b(diplom|диплом|diploma|transcript|bachelor of|master of)/i.test(flat);
  const take = (fact: Fact, from: string, unsure: boolean) => {
    if (fact.at.startsWith('goals.') || fact.at === 'no_certs' || fact.at === 'extra.unsure' || (report && fact.at === 'certs')) return;
    if (fact.at === 'certs' ? out.some((x) => x.fact.at === 'certs' && x.fact.value.test === fact.value.test) : out.some((x) => x.fact.at === fact.at)) return;
    out.push({ fact, unsure: unsure || blurred(from) });
  };
  for (const { from, implied, ...fact } of found) if (!implied) take(fact as Fact, from.text, false);
  for (const a of asks) {
    const said = a.options.filter((o) => !o.at.startsWith('goals.') && !(degree && o.at === 'school.grade'));
    // One reading is left: it may be right, and the person says so. Of several none is.
    if (said.length === 1) take(said[0], a.from.text, a.why !== 'have_or_want' && a.why !== 'which_school');
  }
  // A diploma is given for studies that are over; a transcript may come in the middle of them.
  if (/\b(diplom|диплом|diploma)/i.test(flat) && out.some((x) => x.fact.at === 'uni.degree')) take({ at: 'uni.finished', value: true }, '', false);
  return out;
}
