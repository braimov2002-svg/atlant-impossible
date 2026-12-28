// What a student tells about themselves, once. Cleaning, checking and "how full
// is it" are the same on the phone and on the server.
import { isDay, tashkentToday } from './dates.ts';
import { CERTS_MAX, CONDITIONS_MAX } from './limits.ts';
import {
  DOC_TYPES, FIELDS, isCountry, isUpper, LEVELS, SECTIONS, TEACH_LANGS, TESTS,
  type Country, type DocType, type Field, type Level, type Names, type Section, type TeachLang, type TestKey,
} from './names.ts';

/** Grade scales. Uzbek 5-point marks run 1–5, so 5 → 100 %, 4 → 75 %, 3 → 50 %. */
export const SCALES = {
  '5': { min: 1, max: 5, names: ['5 ballik', '5-балльная', '5-point'] },
  '100': { min: 0, max: 100, names: ['100 ballik (foiz)', '100-балльная (проценты)', '100-point (percent)'] },
  '4': { min: 0, max: 4, names: ['GPA 4.0', 'GPA 4.0', 'GPA 4.0'] },
  '4.3': { min: 0, max: 4.3, names: ['GPA 4.3', 'GPA 4.3', 'GPA 4.3'] },
  '4.5': { min: 0, max: 4.5, names: ['GPA 4.5', 'GPA 4.5', 'GPA 4.5'] },
  '10': { min: 0, max: 10, names: ['10 ballik', '10-балльная', '10-point'] },
  '12': { min: 1, max: 12, names: ['12 ballik', '12-балльная', '12-point'] },
  '20': { min: 0, max: 20, names: ['20 ballik', '20-балльная', '20-point'] },
} as const satisfies Record<string, { min: number; max: number; names: Names }>;
export type Scale = keyof typeof SCALES;
/** As they are offered: first those of our schools. (An object puts keys that are whole numbers in an order of its own.) */
export const SCALE_ORDER: Scale[] = ['5', '100', '4', '4.3', '4.5', '10', '12', '20'];

/** Null also for a mark the scale does not have: 87 out of 5 says nothing. */
export function gradePercent(grade: number | null | undefined, scale: Scale): number | null {
  const { min, max } = SCALES[scale];
  if (grade === null || grade === undefined || grade < min || grade > max) return null;
  return Math.round(((grade - min) / (max - min)) * 1000) / 10;
}

export interface Person {
  surname: string;
  given: string;
  /** The name in Uzbek or Russian letters, for our staff. */
  native_name: string;
  birth_date: string;
  gender: '' | 'm' | 'f';
  birth_place: string;
  passport_no: string;
  passport_issued: string;
  passport_expires: string;
  phone: string;
  telegram: string;
  region: string;
  address: string;
}
export interface Family {
  father_name: string;
  father_job: string;
  father_phone: string;
  mother_name: string;
  mother_job: string;
  mother_phone: string;
  sponsor: '' | 'parents' | 'self' | 'other';
}
export interface School {
  /** What they finished or attend; `extern`: by an exam for externs, at home or online. It matters where not every school counts. */
  kind: '' | 'school' | 'lyceum' | 'college' | 'extern';
  name: string;
  city: string;
  end_year: number | null;
  /** Years spent at school (11 in Uzbekistan). */
  years: number | null;
  finished: boolean | null;
  grade: number | null;
  scale: Scale;
}
export interface Uni {
  name: string;
  degree: '' | 'bachelor' | 'master';
  major: string;
  end_year: number | null;
  finished: boolean | null;
  grade: number | null;
  scale: Scale;
}
export interface Cert {
  test: TestKey;
  score: number;
  /** The scores of its parts, as far as they are told. */
  sections?: Partial<Record<Section, number>>;
  date: string;
  /** While its day is not told: the month or the year it was taken in, 'YYYY-MM' or 'YYYY'. */
  when?: string;
  number: string;
}
export interface Goals {
  level: '' | Level;
  countries: Country[];
  fields: Field[];
  teach: TeachLang[];
  /** Dollars a year for tuition. */
  budget: number | null;
  /** Wanted start, 'YYYY-MM'. */
  term: string;
  /** The bachelor's begun at home is to go on there: only with the level bachelor. */
  transfer?: true;
}
/** 0 – not at all, 1 – A1 … 6 – C2. */
export type SelfLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6;
/** The questions of the questionnaire that may be answered with «I don't know». */
export const QUESTIONS = ['citizenship', 'parents', 'education', 'end_year', 'grade', 'level', 'fields', 'countries', 'term', 'certs', 'levels', 'studied_in', 'interview', 'budget', 'grant', 'savings', 'ready', 'work', 'gap', 'birth'] as const;
export type Question = (typeof QUESTIONS)[number];
/** What else decides where one can go. Nothing told is not the same as «no»: then it is '' or null. */
export interface Extra {
  citizenship: Country | '';
  /** Are both parents citizens of the same country? Some universities take only those whose parents are foreigners too. */
  parents: '' | 'same' | 'other';
  /** What they say of their own languages. Their word: it is never taken for a score. */
  levels: Partial<Record<TeachLang, SelfLevel>>;
  /** The languages they would take an interview in; []: in none. */
  interview: TeachLang[] | null;
  /** The language their last studies were in. */
  studied_in: TeachLang | '';
  /** Dollars they, or their parents, can show in a bank account. */
  savings: number | null;
  grant: '' | 'must' | 'nice' | 'no';
  /** The papers they have already; []: none yet. */
  ready: DocType[] | null;
  work_years: number | null;
  /** Years they have not studied since the last school; null: as the year they finished tells. */
  gap_years: number | null;
  /** Conditions the pages put in words, and whether they suit this person; kept by the seal of the wording (sealOf in judge.ts). */
  conditions: Record<string, boolean>;
  /** Answered with «I don't know»: not asked again, and counted as not known. */
  unsure: Question[];
}
export interface Profile {
  person: Person;
  family: Family;
  school: School;
  uni: Uni | null;
  certs: Cert[];
  /** "I have no certificate yet": different from not having answered. */
  no_certs: boolean;
  goals: Goals;
  extra: Extra;
}

export const emptyProfile = (): Profile => ({
  person: {
    surname: '', given: '', native_name: '', birth_date: '', gender: '', birth_place: '', passport_no: '',
    passport_issued: '', passport_expires: '', phone: '', telegram: '', region: '', address: '',
  },
  family: { father_name: '', father_job: '', father_phone: '', mother_name: '', mother_job: '', mother_phone: '', sponsor: '' },
  school: { kind: '', name: '', city: '', end_year: null, years: null, finished: null, grade: null, scale: '5' },
  uni: null,
  certs: [],
  no_certs: false,
  goals: { level: '', countries: [], fields: [], teach: [], budget: null, term: '' },
  extra: { citizenship: '', parents: '', levels: {}, interview: null, studied_in: '', savings: null, grant: '', ready: null, work_years: null, gap_years: null, conditions: {}, unsure: [] },
});

// --- cleaning ------------------------------------------------------------

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {});
/** Signs nobody sees: a name made of them is an empty line in every list, and some turn the words after them round. */
export const UNSEEN = /[\0-\x08\x0e-\x1f\x7f\u00ad\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
const txt = (v: unknown, max = 120) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '').replace(UNSEEN, '').replace(/\s+/g, ' ').trim().slice(0, max);
const day = (v: unknown) => (isDay(txt(v, 10)) ? txt(v, 10) : '');
const num = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = txt(v, 20).replace(/\s/g, '').replace(',', '.');
  return s !== '' && Number.isFinite(Number(s)) ? Number(s) : null;
};
const int = (v: unknown) => {
  const n = num(v);
  return n === null ? null : Math.trunc(n);
};
const oneOf = <T extends string>(v: unknown, list: readonly T[], other: T): T => (list.includes(v as T) ? (v as T) : other);
const some = <T extends string>(v: unknown, known: Record<T, unknown>): T[] =>
  Array.isArray(v) ? ([...new Set(v)].filter((x) => typeof x === 'string' && Object.hasOwn(known, x)) as T[]) : [];
const flag = (v: unknown) => (v === true || v === false ? v : null);

/** Uzbek numbers may be typed as 90 123 45 67; everything becomes +998901234567. */
export function cleanPhone(v: unknown) {
  const s = txt(v, 30);
  const digits = s.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 9 && !s.startsWith('+')) return `+998${digits}`;
  return `+${digits}`.slice(0, 20);
}

const cleanPerson = (r: Raw): Person => ({
  surname: txt(r.surname, 60).toUpperCase(),
  given: txt(r.given, 60).toUpperCase(),
  native_name: txt(r.native_name, 120),
  birth_date: day(r.birth_date),
  gender: oneOf(r.gender, ['', 'm', 'f'] as const, ''),
  birth_place: txt(r.birth_place),
  passport_no: txt(r.passport_no, 20).toUpperCase().replace(/\s/g, ''),
  passport_issued: day(r.passport_issued),
  passport_expires: day(r.passport_expires),
  phone: cleanPhone(r.phone),
  telegram: txt(r.telegram, 40).replace(/^(https?:\/\/)?(t\.me\/)?@?/i, ''),
  region: txt(r.region, 60),
  address: txt(r.address, 200),
});
const cleanFamily = (r: Raw): Family => ({
  father_name: txt(r.father_name).toUpperCase(),
  father_job: txt(r.father_job),
  father_phone: cleanPhone(r.father_phone),
  mother_name: txt(r.mother_name).toUpperCase(),
  mother_job: txt(r.mother_job),
  mother_phone: cleanPhone(r.mother_phone),
  sponsor: oneOf(r.sponsor, ['', 'parents', 'self', 'other'] as const, ''),
});
const cleanSchool = (r: Raw): School => ({
  kind: oneOf(r.kind, ['', 'school', 'lyceum', 'college', 'extern'] as const, ''),
  name: txt(r.name, 160),
  city: txt(r.city, 80),
  end_year: int(r.end_year),
  years: int(r.years),
  finished: flag(r.finished),
  grade: num(r.grade),
  scale: oneOf(r.scale, SCALE_ORDER, '5'),
});
const cleanUni = (r: Raw): Uni => ({
  name: txt(r.name, 160),
  degree: oneOf(r.degree, ['', 'bachelor', 'master'] as const, ''),
  major: txt(r.major),
  end_year: int(r.end_year),
  finished: flag(r.finished),
  grade: num(r.grade),
  scale: oneOf(r.scale, SCALE_ORDER, '100'),
});
function cleanSections(c: Raw): Pick<Cert, 'sections'> {
  const max = TESTS[c.test as TestKey].section;
  const given = obj(c.sections);
  const list = max ? (Object.keys(SECTIONS) as Section[]).flatMap((k) => { const n = num(given[k]); return n !== null && n >= 0 && n <= max ? [[k, n] as const] : []; }) : [];
  return list.length ? { sections: Object.fromEntries(list) } : {};
}
const cleanCerts = (v: unknown): Cert[] =>
  (Array.isArray(v) ? v : [])
    .map(obj)
    .filter((c) => typeof c.test === 'string' && Object.hasOwn(TESTS, c.test) && num(c.score) !== null)
    .slice(0, CERTS_MAX)
    .map((c) => ({ test: c.test as TestKey, score: num(c.score)!, ...cleanSections(c), date: day(c.date), ...(!day(c.date) && typeof c.when === 'string' && /^(19|20)\d\d(-(0[1-9]|1[0-2]))?$/.test(c.when) ? { when: c.when } : {}), number: txt(c.number, 40) }));
const cleanGoals = (r: Raw): Goals => ({
  level: oneOf(r.level, ['', ...(Object.keys(LEVELS) as Level[])] as const, ''),
  countries: Array.isArray(r.countries) ? [...new Set(r.countries)].filter(isCountry).slice(0, 60) : [],
  fields: some<Field>(r.fields, FIELDS),
  teach: some<TeachLang>(r.teach, TEACH_LANGS),
  budget: num(r.budget) !== null && num(r.budget)! >= 0 ? num(r.budget) : null,
  term: /^20\d\d-(0[1-9]|1[0-2])$/.test(txt(r.term)) ? txt(r.term) : '',
  ...(r.transfer === true && r.level === 'bachelor' ? { transfer: true as const } : {}),
});

/** 0 or more, with an end to it; null for anything else. */
const upTo = (v: unknown, max: number) => {
  const n = num(v);
  return n !== null && n >= 0 && n <= max ? n : null;
};
const cleanExtra = (r: Raw): Extra => ({
  citizenship: isCountry(r.citizenship) ? r.citizenship : '',
  parents: oneOf(r.parents, ['', 'same', 'other'] as const, ''),
  levels: Object.fromEntries(Object.entries(obj(r.levels)).filter(([k, v]) => Object.hasOwn(TEACH_LANGS, k) && Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 6)) as Extra['levels'],
  interview: Array.isArray(r.interview) ? some<TeachLang>(r.interview, TEACH_LANGS) : null,
  studied_in: oneOf(r.studied_in, ['', ...(Object.keys(TEACH_LANGS) as TeachLang[])] as const, ''),
  savings: upTo(r.savings, 1e8),
  grant: oneOf(r.grant, ['', 'must', 'nice', 'no'] as const, ''),
  ready: Array.isArray(r.ready) ? some<DocType>(r.ready, DOC_TYPES) : null,
  work_years: upTo(r.work_years, 60),
  gap_years: upTo(r.gap_years, 60),
  conditions: Object.fromEntries(Object.entries(obj(r.conditions)).filter(([k, v]) => /^[0-9a-z]{4,12}$/.test(k) && typeof v === 'boolean').slice(-CONDITIONS_MAX)) as Extra['conditions'],
  unsure: Array.isArray(r.unsure) ? QUESTIONS.filter((q) => (r.unsure as unknown[]).includes(q)) : [],
});

/** Takes any input, returns a proper profile: `base` with the given sections changed. */
export function cleanProfile(input: unknown, base: Profile = emptyProfile()): Profile {
  const r = obj(input);
  const over = (key: keyof Profile) => ({ ...(base[key] as object), ...obj(r[key]) });
  return {
    person: r.person === undefined ? base.person : cleanPerson(over('person')),
    family: r.family === undefined ? base.family : cleanFamily(over('family')),
    school: r.school === undefined ? base.school : cleanSchool(over('school')),
    uni: r.uni === undefined ? base.uni : r.uni === null ? null : cleanUni({ ...(base.uni ?? {}), ...obj(r.uni) }),
    certs: r.certs === undefined ? base.certs : cleanCerts(r.certs),
    no_certs: r.certs !== undefined && cleanCerts(r.certs).length > 0 ? false : r.no_certs === undefined ? base.no_certs : r.no_certs === true,
    goals: r.goals === undefined ? base.goals : cleanGoals(over('goals')),
    extra: r.extra === undefined ? base.extra : cleanExtra(over('extra')),
  };
}

/** The facts about a person that stand differently now, by their paths; what they merely wish for is left out. */
export function changedFields(was: Profile, now: Profile): string[] {
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const parts = (['person', 'family', 'school', 'uni'] as const).flatMap((part) => {
    const [a, b] = [was[part], now[part]] as (Raw | null)[];
    if (!a || !b) return same(a, b) ? [] : [`${part}.name`];
    return Object.keys(b).filter((k) => !same(a[k], b[k])).map((k) => `${part}.${k}`);
  });
  return same(was.certs, now.certs) ? parts : [...parts, 'certs'];
}

// --- checking ------------------------------------------------------------

export type ProblemCode = 'latin' | 'passport' | 'birth' | 'phone' | 'grade' | 'score' | 'toefl' | 'future' | 'year' | 'order' | 'expired';
const LATIN = /^[A-Z][A-Z '`‘’ʻʼ.-]*$/;
export const hasCyrillic = (s: string) => /[Ѐ-ӿ]/.test(s);

/** A certificate nobody can hold: a score its exam does not give, or a test day still to come. */
export function certProblems(c: Pick<Cert, 'test' | 'score' | 'date'>, today: string): { score?: 'score' | 'toefl'; date?: 'future' } {
  const t = TESTS[c.test];
  const steps = (c.score - t.min) / t.step;
  // Since January 2026 TOEFL reports are marked from 1 to 6, with the points out of 120 beside it: universities still ask for the points.
  const band = c.test === 'toefl' && c.score > 0 && c.score <= 6;
  return {
    ...(band ? { score: 'toefl' as const } : c.score < t.min || c.score > t.max || Math.abs(steps - Math.round(steps)) > 1e-6 ? { score: 'score' as const } : {}),
    ...(c.date && c.date > today ? { date: 'future' as const } : {}),
  };
}

/** What is typed wrong, by field: { 'person.passport_no': 'passport' }. Empty fields are not wrong. */
export function profileProblems(p: Profile, today = tashkentToday()): Record<string, ProblemCode> {
  const out: Record<string, ProblemCode> = {};
  const { person: a, school, uni } = p;
  const year = Number(today.slice(0, 4));
  for (const k of ['surname', 'given'] as const) if (a[k] && !LATIN.test(a[k])) out[`person.${k}`] = 'latin';
  // Parents stand in the forms as in their passports too. A dash for somebody who is not there is fine.
  for (const k of ['father_name', 'mother_name'] as const) if (hasCyrillic(p.family[k])) out[`family.${k}`] = 'latin';
  if (a.passport_no && !/^[A-Z]{2}\d{7}$/.test(a.passport_no)) out['person.passport_no'] = 'passport';
  if (a.birth_date) {
    const age = year - Number(a.birth_date.slice(0, 4));
    if (age < 14 || age > 80) out['person.birth_date'] = 'birth';
  }
  if (a.passport_expires && a.passport_expires < today) out['person.passport_expires'] = 'expired';
  if (a.passport_issued && a.passport_expires && a.passport_expires <= a.passport_issued) out['person.passport_expires'] = 'order';
  const phones = { 'person.phone': a.phone, 'family.father_phone': p.family.father_phone, 'family.mother_phone': p.family.mother_phone };
  for (const [k, v] of Object.entries(phones)) if (v && !(v.startsWith('+998') ? /^\+998\d{9}$/ : /^\+\d{8,15}$/).test(v)) out[k] = 'phone';
  for (const [key, e] of [['school', school], ['uni', uni]] as const) {
    if (!e) continue;
    const s = SCALES[e.scale];
    if (e.grade !== null && (e.grade < s.min || e.grade > s.max)) out[`${key}.grade`] = 'grade';
    if (e.end_year === null) continue;
    // Finished in a year that has not come yet, or still studying after the last one.
    const no = e.finished ? e.end_year > year : e.finished === false && e.end_year < year;
    if (no || e.end_year < 1970 || e.end_year > year + 8) out[`${key}.end_year`] = 'year';
  }
  if (school.years !== null && (school.years < 8 || school.years > 14)) out['school.years'] = 'year';
  p.certs.forEach((c, i) => {
    for (const [field, code] of Object.entries(certProblems(c, today))) out[`certs.${i}.${field}`] = code;
  });
  return out;
}

// --- how full it is ------------------------------------------------------

const BASIC = [
  'person.surname', 'person.given', 'person.birth_date', 'person.gender', 'extra.citizenship', 'person.passport_no', 'person.passport_expires', 'person.phone', 'person.address',
  'school.name', 'school.end_year', 'school.grade',
] as const;
/** Korean forms and the visa ask for both parents. */
const PARENTS = ['family.father_name', 'family.mother_name'] as const;
const UNI = ['uni.name', 'uni.degree', 'uni.end_year', 'uni.grade'] as const;

const filled = (p: Profile, path: string) => {
  const [section, key] = path.split('.');
  const v = (p as unknown as Record<string, Raw | null>)[section]?.[key];
  return v !== '' && v !== null && v !== undefined;
};

/** Typed so that it cannot be right. The number of a passport or a phone may simply be a foreign one: our staff look at those. */
const wrongIn = (p: Profile, today: string) =>
  Object.entries(profileProblems(p, today)).filter(([, code]) => code !== 'passport' && code !== 'phone').map(([path]) => (path.startsWith('certs.') ? 'certs' : path));
const isParent = (path: string) => (PARENTS as readonly string[]).includes(path);

/** What still has to be filled in, or put right, for one application. */
export function missingFor(p: Profile, to: { level: Level; country: string }, today = tashkentToday()): string[] {
  const need: string[] = [...BASIC, ...(to.country === 'KR' ? PARENTS : []), ...(isUpper(to.level) ? UNI : [])];
  const wrong = wrongIn(p, today).filter((path) => !isParent(path) || need.includes(path));
  return [...new Set([...need.filter((path) => !filled(p, path)), ...wrong])];
}

/** The whole profile, whatever the goal is. A wish may stay open: «I don't mind» is an answer too. */
export function completeness(p: Profile): { percent: number; missing: string[] } {
  const need: string[] = [...BASIC, ...(p.goals.countries.includes('KR') ? PARENTS : []), 'goals.level', ...(isUpper(p.goals.level) ? UNI : [])];
  const missing = need.filter((path) => !filled(p, path) && !(path === 'goals.level' && p.extra.unsure.includes('level')));
  if (!p.certs.length && !p.no_certs) missing.push('certs');
  if (!p.goals.countries.length && !p.extra.unsure.includes('countries')) missing.push('goals.countries');
  const total = need.length + 2;
  return { percent: Math.round(((total - missing.length) / total) * 100), missing };
}
