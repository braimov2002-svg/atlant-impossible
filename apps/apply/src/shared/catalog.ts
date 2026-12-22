// The university catalog: one document per university, the same shape in the
// repository (catalog/**.json), in the database and in the admin's editor.
// catalog/FORMAT.md explains every field for the people (and agents) who fill it in.
import {
  COUNTRIES, CURRENCIES, DOC_TYPES, FIELDS, LEVELS, TEACH_LANGS, TESTS,
  type Country, type Currency, type DocType, type Field, type Level, type TeachLang, type TestKey, type Text3,
} from './names.ts';
import { SCALES, type Scale } from './profile.ts';

export interface Source {
  url: string;
  title: string;
  /** The university's (or a government's) own page, not someone else's summary. */
  official: boolean;
}

export interface TestNeed {
  test: TestKey;
  min: number;
}

export interface DocNeed {
  type: DocType;
  required: boolean;
  /** The scan must carry an apostille (or consular legalisation): true – to apply; 'after' – only once they are admitted. */
  apostille?: boolean | 'after';
  /** Translation needed into any ONE of these languages. */
  translate?: TeachLang[];
  /** The paper itself goes to the university by post: true – with the application; 'after' – once they are admitted, a scan is enough until then. */
  original?: boolean | 'after';
  /** Not needed to submit; asked for later (by `docs_by` of the intake). */
  later?: boolean;
  /** Whoever writes it sends it to the university themselves: there is nothing to upload, and the note says who and how. */
  direct?: true;
  /** Nothing one can fetch, but something to have achieved: another exam, years of work. The answer to "can I get in?" names it too, in the words of `note`. */
  earned?: true;
  note?: Text3;
}

export interface Intake {
  /** Start of studies, 'YYYY-MM'. */
  term: string;
  open?: string | null;
  close?: string | null;
  /** Papers must reach the university by this day. */
  docs_by?: string | null;
  result?: string | null;
  start?: string | null;
  /** false: worked out from last year's calendar, shown as "approximately". */
  sure: boolean;
  /** `close` is the day the university recommends (priority date); it looks at later applications too. */
  soft?: boolean;
}

export interface Program {
  code: string;
  level: Level;
  name: Text3;
  teach: TeachLang[];
  fields: Field[];
  majors?: string[];
  tuition?: { min: number; max: number; currency: Currency; per: 'semester' | 'year' | 'term' | 'total'; year?: number } | null;
  months?: number | null;
  fee?: { amount: number; currency: Currency } | null;
  /** Lowest average grade, as 0–100 %. Only when the university publishes one. */
  min_grade?: number | null;
  /** The scale the university itself names it on («75 % of 100», «4.5 of 5», «3.0 of 4»): marks on that scale are compared to the letter. */
  min_scale?: Scale;
  /** Any ONE of these is enough. */
  tests: TestNeed[];
  /** true: a certificate is a must, also when `tests` is empty because no score is published; false: one can apply without; null: not stated. */
  tests_required: boolean | null;
  /** The certificate must not run out before studies begin. Left out: it is enough on the day of applying. */
  tests_to_start?: boolean;
  tests_note?: Text3 | null;
  /** Years of schooling the applicant must have behind them (e.g. 12 for Italy). */
  school_years?: number | null;
  /**
   * What the Uzbek school certificate opens here. 'foundation' – not enough by itself: a preparatory
   * year or some time at a university comes first; 'lyceum' – the diploma of a lyceum or college is
   * enough, an ordinary certificate is not. Left out: no such rule is published.
   */
  school_rule?: 'foundation' | 'lyceum';
  /** Whoever meets the requirements is not yet in: the source speaks of a contest, a nomination or a few places. */
  contest?: true;
  /** Money to show in a bank account. */
  funds?: { amount: number; currency: Currency } | null;
  docs: DocNeed[];
  intakes: Intake[];
  /** Weeks from applying to the answer, when no result day is announced. */
  result_weeks?: number | null;
  method: 'portal' | 'national' | 'email' | 'post' | '';
  apply_url?: string | null;
  interview: 'yes' | 'maybe' | 'no' | '';
  scholarship?: Text3 | null;
  notes?: Text3 | null;
  /** Where the numbers above come from. */
  confidence: 'official' | 'secondary';
}

export const FLAGS = ['ieqas_degree', 'ieqas_language', 'visa_restricted', 'women_only'] as const;
export type Flag = (typeof FLAGS)[number];

export interface University {
  slug: string;
  name: string;
  name_local?: string;
  country: Country;
  city: string;
  kind: 'public' | 'private' | '';
  website: string;
  /** Other spellings people type: 'vusong', 'сеул', 'snu'. */
  aliases: string[];
  qs_rank?: number | null;
  about: Text3;
  /** High admission rate, only with a source or from our own results. */
  accept: { high: boolean; note?: Text3 | null };
  flags?: Flag[];
  sources: Source[];
  /** The day the numbers were last compared with the sources … */
  checked_at: string;
  /** … by one of our staff; without it they were only collected from the official pages. */
  checked_by?: 'staff';
  programs: Program[];
}

// --- checking ------------------------------------------------------------

const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);
const isUrl = (v: unknown) => typeof v === 'string' && /^https?:\/\/[^\s]+\.[^\s]+$/.test(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const has = (o: object, k: unknown) => typeof k === 'string' && Object.hasOwn(o, k);

/** The list of problems in one university document; empty when it is fine. */
export function checkUniversity(input: unknown): string[] {
  const err: string[] = [];
  const u = input as any;
  if (!u || typeof u !== 'object' || Array.isArray(u)) return ['not an object'];
  const add = (path: string, what: string) => void err.push(`${path}: ${what}`);
  const str = (path: string, v: unknown, max: number, optional = false) => {
    if (v === undefined || v === null || v === '') return optional ? undefined : add(path, 'missing');
    if (typeof v !== 'string') return add(path, 'must be text');
    if (v.length > max) add(path, `longer than ${max}`);
  };
  const t3 = (path: string, v: any, max: number, optional = false) => {
    if (v === undefined || v === null) return optional ? undefined : add(path, 'missing');
    if (typeof v !== 'object') return add(path, 'must be {uz, ru, en}');
    for (const k of Object.keys(v)) if (!['uz', 'ru', 'en'].includes(k)) add(`${path}.${k}`, 'unknown language');
    str(`${path}.uz`, v.uz, max);
    for (const k of ['ru', 'en']) str(`${path}.${k}`, v[k], max, true);
  };
  const keys = (path: string, v: object, known: string[]) => {
    for (const k of Object.keys(v)) if (!known.includes(k)) add(`${path}${k}`, 'unknown field');
  };
  const money = (path: string, v: any) => {
    if (v === undefined || v === null) return;
    if (!isNum(v.amount) || v.amount < 0) add(`${path}.amount`, 'must be a number');
    if (!CURRENCIES.includes(v.currency)) add(`${path}.currency`, `unknown currency ${v.currency}`);
  };

  keys('', u, ['slug', 'name', 'name_local', 'country', 'city', 'kind', 'website', 'aliases', 'qs_rank', 'about', 'accept', 'flags', 'sources', 'checked_at', 'checked_by', 'programs']);
  if (typeof u.slug !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(u.slug) || u.slug.length > 60) add('slug', 'must be like "woosong"');
  str('name', u.name, 120);
  str('name_local', u.name_local, 120, true);
  if (!has(COUNTRIES, u.country)) add('country', `unknown country ${u.country}`);
  str('city', u.city, 60);
  if (!['public', 'private', ''].includes(u.kind)) add('kind', 'public, private or empty');
  if (!isUrl(u.website)) add('website', 'must be a link');
  if (!Array.isArray(u.aliases) || u.aliases.some((a: unknown) => typeof a !== 'string' || !a || a.length > 60)) add('aliases', 'must be a list of short texts');
  if (u.qs_rank != null && (!Number.isInteger(u.qs_rank) || u.qs_rank < 1 || u.qs_rank > 2000)) add('qs_rank', 'must be a whole number');
  t3('about', u.about, 400);
  if (!u.accept || typeof u.accept.high !== 'boolean') add('accept.high', 'must be true or false');
  else t3('accept.note', u.accept.note, 300, true);
  if (u.flags !== undefined && (!Array.isArray(u.flags) || u.flags.some((f: any) => !FLAGS.includes(f)))) add('flags', `only ${FLAGS.join(', ')}`);
  if (!Array.isArray(u.sources) || !u.sources.length) add('sources', 'at least one source');
  else
    u.sources.forEach((s: any, i: number) => {
      if (!isUrl(s?.url)) add(`sources[${i}].url`, 'must be a link');
      str(`sources[${i}].title`, s?.title, 200);
      if (typeof s?.official !== 'boolean') add(`sources[${i}].official`, 'must be true or false');
    });
  if (!isDate(u.checked_at)) add('checked_at', 'must be YYYY-MM-DD');
  if (u.checked_by !== undefined && u.checked_by !== 'staff') add('checked_by', '"staff" or nothing');

  if (!Array.isArray(u.programs)) {
    add('programs', 'must be a list');
    return err;
  }
  // Nobody could apply there, and its page would be empty.
  if (!u.programs.length) add('programs', 'at least one');
  const codes = new Set<string>();
  u.programs.forEach((p: any, i: number) => {
    const at = `programs[${i}]`;
    if (!p || typeof p !== 'object') return add(at, 'not an object');
    keys(`${at}.`, p, [
      'code', 'level', 'name', 'teach', 'fields', 'majors', 'tuition', 'months', 'fee', 'min_grade', 'min_scale', 'tests', 'tests_required', 'tests_to_start', 'tests_note',
      'school_years', 'school_rule', 'contest', 'funds', 'docs', 'intakes', 'result_weeks', 'method', 'apply_url', 'interview', 'scholarship', 'notes', 'confidence',
    ]);
    if (typeof p.code !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.code) || p.code.length > 60) add(`${at}.code`, 'must be like "bachelor-en"');
    else if (codes.has(p.code)) add(`${at}.code`, `"${p.code}" is used twice`);
    codes.add(p.code);
    if (!has(LEVELS, p.level)) add(`${at}.level`, `unknown level ${p.level}`);
    t3(`${at}.name`, p.name, 120);
    if (!Array.isArray(p.teach) || !p.teach.length || p.teach.some((l: any) => !has(TEACH_LANGS, l))) add(`${at}.teach`, 'language codes, at least one');
    if (!Array.isArray(p.fields) || p.fields.some((f: any) => !has(FIELDS, f))) add(`${at}.fields`, 'unknown field of study');
    else if (!p.fields.length && p.level !== 'language' && p.level !== 'foundation') add(`${at}.fields`, 'at least one');
    if (p.majors !== undefined && (!Array.isArray(p.majors) || p.majors.length > 80 || p.majors.some((m: any) => typeof m !== 'string' || !m || m.length > 120))) add(`${at}.majors`, 'up to 80 short names');
    if (p.tuition != null) {
      const { min, max, currency, per, year } = p.tuition;
      if (!isNum(min) || !isNum(max) || min < 0 || max < min) add(`${at}.tuition`, 'min and max must be numbers, max not below min');
      if (!CURRENCIES.includes(currency)) add(`${at}.tuition.currency`, `unknown currency ${currency}`);
      if (!['semester', 'year', 'term', 'total'].includes(per)) add(`${at}.tuition.per`, 'semester, year, term or total');
      if (year != null && (!Number.isInteger(year) || year < 2020 || year > 2035)) add(`${at}.tuition.year`, 'must be a year');
    }
    if (p.months != null && (!isNum(p.months) || p.months <= 0 || p.months > 96)) add(`${at}.months`, '1–96');
    money(`${at}.fee`, p.fee);
    money(`${at}.funds`, p.funds);
    if (p.min_grade != null && (!isNum(p.min_grade) || p.min_grade < 0 || p.min_grade > 100)) add(`${at}.min_grade`, 'percent, 0–100');
    if (p.min_scale !== undefined && (!has(SCALES, p.min_scale) || p.min_grade == null)) add(`${at}.min_scale`, `${Object.keys(SCALES).join(', ')}, and only together with min_grade`);
    if (!Array.isArray(p.tests)) add(`${at}.tests`, 'must be a list');
    else
      p.tests.forEach((t: any, j: number) => {
        if (!has(TESTS, t?.test)) return add(`${at}.tests[${j}].test`, `unknown test ${t?.test}`);
        const T = TESTS[t.test as TestKey];
        if (!isNum(t.min) || t.min < T.min || t.min > T.max) add(`${at}.tests[${j}].min`, `${T.min}–${T.max}`);
      });
    if (![true, false, null].includes(p.tests_required)) add(`${at}.tests_required`, 'true, false or null');
    if (p.tests_required === true && !p.tests?.length && !p.tests_note) add(`${at}.tests`, 'a certificate is required: list the exams, or say in tests_note what is known');
    if (p.tests_to_start !== undefined && typeof p.tests_to_start !== 'boolean') add(`${at}.tests_to_start`, 'must be true or false');
    t3(`${at}.tests_note`, p.tests_note, 400, true);
    if (p.school_years != null && (!Number.isInteger(p.school_years) || p.school_years < 9 || p.school_years > 18)) add(`${at}.school_years`, '9–18');
    if (p.school_rule !== undefined && !['foundation', 'lyceum'].includes(p.school_rule)) add(`${at}.school_rule`, 'foundation, lyceum or nothing');
    if (p.contest !== undefined && p.contest !== true) add(`${at}.contest`, 'true or nothing');
    if (!Array.isArray(p.docs)) add(`${at}.docs`, 'must be a list');
    else {
      const seen = new Set<string>();
      p.docs.forEach((d: any, j: number) => {
        const dp = `${at}.docs[${j}]`;
        if (!has(DOC_TYPES, d?.type)) return add(`${dp}.type`, `unknown document ${d?.type}`);
        keys(`${dp}.`, d, ['type', 'required', 'apostille', 'translate', 'original', 'later', 'direct', 'earned', 'note']);
        if (d.type !== 'other' && d.type !== 'recommendation' && seen.has(d.type)) add(`${dp}.type`, `"${d.type}" is listed twice`);
        seen.add(d.type);
        if (typeof d.required !== 'boolean') add(`${dp}.required`, 'must be true or false');
        for (const k of ['apostille', 'original', 'later']) if (d[k] !== undefined && typeof d[k] !== 'boolean' && !(k !== 'later' && d[k] === 'after')) add(`${dp}.${k}`, k === 'later' ? 'must be true or false' : 'true, false or "after"');
        if (d.direct !== undefined && (d.direct !== true || !d.note || d.apostille || d.translate || d.original)) add(`${dp}.direct`, 'true, with a note that says who sends it, and without an apostille, a translation or an original');
        if (d.earned !== undefined && (d.earned !== true || !d.note)) add(`${dp}.earned`, 'true or nothing, and the note says what it is');
        if (d.translate !== undefined && (!Array.isArray(d.translate) || !d.translate.length || d.translate.some((l: any) => !has(TEACH_LANGS, l)))) add(`${dp}.translate`, 'list of language codes');
        if ((d.apostille || d.translate) && !DOC_TYPES[d.type as DocType].parts) add(`${dp}`, `${d.type} cannot have an apostille or a translation here; say it in the note`);
        t3(`${dp}.note`, d.note, 300, true);
      });
    }
    if (!Array.isArray(p.intakes)) add(`${at}.intakes`, 'must be a list');
    else
      p.intakes.forEach((n: any, j: number) => {
        const ip = `${at}.intakes[${j}]`;
        keys(`${ip}.`, n ?? {}, ['term', 'open', 'close', 'docs_by', 'result', 'start', 'sure', 'soft']);
        if (typeof n?.term !== 'string' || !/^20\d\d-(0[1-9]|1[0-2])$/.test(n.term)) add(`${ip}.term`, 'must be YYYY-MM');
        for (const k of ['open', 'close', 'docs_by', 'result', 'start']) if (n?.[k] != null && !isDate(n[k])) add(`${ip}.${k}`, 'must be YYYY-MM-DD');
        if (typeof n?.sure !== 'boolean') add(`${ip}.sure`, 'must be true or false');
        if (n?.soft !== undefined && typeof n.soft !== 'boolean') add(`${ip}.soft`, 'must be true or false');
        if (n?.soft && !n.close) add(`${ip}.soft`, 'needs a closing day');
        if (n?.open && n?.close && n.open > n.close) add(ip, 'opens after it closes');
        if (n?.close && n?.result && n.result < n.close) add(ip, 'result comes before the closing day');
        if (n?.close && n?.start && n.start < n.close) add(ip, 'studies start before the closing day');
      });
    if (p.result_weeks != null && (!isNum(p.result_weeks) || p.result_weeks <= 0 || p.result_weeks > 52)) add(`${at}.result_weeks`, '1–52');
    if (!['portal', 'national', 'email', 'post', ''].includes(p.method)) add(`${at}.method`, 'portal, national, email, post or empty');
    if (p.apply_url != null && !isUrl(p.apply_url)) add(`${at}.apply_url`, 'must be a link');
    if (!['yes', 'maybe', 'no', ''].includes(p.interview)) add(`${at}.interview`, 'yes, maybe, no or empty');
    t3(`${at}.scholarship`, p.scholarship, 500, true);
    t3(`${at}.notes`, p.notes, 600, true);
    if (!['official', 'secondary'].includes(p.confidence)) add(`${at}.confidence`, 'official or secondary');
    if (p.confidence === 'official' && Array.isArray(u.sources) && !u.sources.some((s: any) => s?.official)) add(`${at}.confidence`, 'official needs an official source');
  });
  return err;
}
