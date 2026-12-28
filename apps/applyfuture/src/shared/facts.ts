// The tables of the catalog, described once: which columns a row has, what may stand in them and
// which rows need what. The server cleans what comes in with it, the data desk draws its forms from
// it, and draft files (catalog/FORMAT.md) are checked with it.
import { FEE_KINDS, FEE_PER, INSTITUTION_TYPES, METHODS, ROUTE_KINDS, SOURCE_KINDS, SUBMITS, VISA_KINDS, type RequirementKind, type RouteKind } from './catalog.ts';
import { addDays, isDay, tashkentToday } from './dates.ts';
import { CITIZENSHIPS, CURRENCIES, DOC_TYPES, FIELDS, isCountry, LEVELS, SECTIONS, TEACH_LANGS, TESTS, type Section, type TestKey, type Text3 } from './names.ts';
import { SCALES, UNSEEN, type Scale } from './profile.ts';

/**
 * text – one line; long – several; words – a list of lines; text3 – in three languages, English at least;
 * number; day – 'YYYY-MM-DD'; month – 'YYYY-MM'; flag – yes or no (no where nothing is said, unless `yes`); yesno – yes, no or not said;
 * one, many – out of a list; link; marks – the lowest average on one or more scales; parts – lowest scores of the parts of a test.
 */
export type FieldKind = 'text' | 'long' | 'words' | 'text3' | 'number' | 'day' | 'month' | 'flag' | 'yesno' | 'one' | 'many' | 'link' | 'country' | 'marks' | 'parts';
export interface FieldSpec {
  kind: FieldKind;
  of?: readonly string[];
  must?: true;
  min?: number;
  max?: number;
  /** Of a flag: it holds unless somebody says no. */
  yes?: true;
}
export interface TableSpec {
  /** What a row belongs to. */
  parent: 'institution' | 'program' | 'country';
  fields: Record<string, FieldSpec>;
  /** What else a row has, by its `kind`. Where the table has no column of that name it is kept in the column `value`. */
  kinds?: Record<string, Record<string, FieldSpec>>;
  /** Can a row hold for one start only? `must`: it always does. */
  term?: 'may' | 'must';
  /** Can a row hold for the citizens of one country only? */
  citizenship?: true;
}
const keys = (o: object) => Object.keys(o);
const one = (of: readonly string[], must?: true): FieldSpec => ({ kind: 'one', of, ...(must ? { must } : {}) });
const many = (of: readonly string[], must?: true): FieldSpec => ({ kind: 'many', of, ...(must ? { must } : {}) });
const number = (min: number, max: number, must?: true): FieldSpec => ({ kind: 'number', min, max, ...(must ? { must } : {}) });
const day: FieldSpec = { kind: 'day' };
const flag: FieldSpec = { kind: 'flag' };
const unlessNot: FieldSpec = { kind: 'flag', yes: true };
const lang = one(keys(TEACH_LANGS));
const place = one(['online', 'onsite']);
const exam = one(keys(TESTS), true);
/** A short word: the rows that share it are alternatives, one of them is enough. */
const group: FieldSpec = { kind: 'text', max: 24 };
/** Which certificates of a kind count: taken since a day, not older than so many months on the day of applying, or only some, which the note names. */
const LIMITS = { issued_from: day, max_months: number(1, 120), only: flag };
const MONEY = 1e10;

const REQUIREMENTS: Record<RequirementKind, Record<string, FieldSpec>> = {
  education: { need: one(['school', 'bachelor', 'master'], true), rule: one(['foundation', 'lyceum']), expected: { kind: 'yesno' } },
  grade: { on: { kind: 'marks' } },
  ordinary: {},
  years: { min: number(1, 25, true), foundation: flag },
  foreign: { parents: flag },
  funds: { amount: number(0, MONEY, true), currency: one(CURRENCIES, true) },
  age: { min: number(0, 99), max: number(0, 99) },
  gap: { max: number(0, 60, true) },
  work: { years: number(0, 60, true) },
  exam: { test: exam, min: number(0, 2000, true), issued_from: day, group },
  interview: { form: one(['interview', 'exam']), place }, contest: {}, women: {}, other: { group },
};
const ROUTES: Record<RouteKind | 'any', Record<string, FieldSpec>> = {
  certificate: { test: exam, min_total: number(0, 2000, true), sections: { kind: 'parts' }, to_start: flag, ...LIMITS },
  own_exam: { language: lang, place },
  interview: { language: lang, place },
  moi: { language: { ...lang, must: true }, only: flag },
  conditional: { language: lang, course: { kind: 'text', max: 60 }, test: one(keys(TESTS)), min_total: number(0, 2000), ...LIMITS },
  none: {},
  any: {},
};

export const TABLES = {
  accreditations: {
    parent: 'institution',
    fields: { body: { kind: 'text', must: true }, number: { kind: 'text' }, valid_from: day, valid_until: day },
  },
  programs: {
    parent: 'institution',
    fields: {
      code: { kind: 'text', must: true, max: 60 }, level: one(keys(LEVELS), true), name: { kind: 'text3', must: true }, teach: many(keys(TEACH_LANGS), true), fields: many(keys(FIELDS), true),
      majors: { kind: 'words' }, months: number(1, 120), method: one(METHODS), apply_url: { kind: 'link' },
    },
  },
  intakes: {
    parent: 'program', term: 'must', citizenship: true,
    fields: { opens: day, closes: day, docs_by: day, result_on: day, starts_on: day, rolling: flag, soft: flag, postmark: flag },
  },
  admission_requirements: {
    parent: 'program', term: 'may', citizenship: true,
    fields: { kind: one(keys(REQUIREMENTS), true), mandatory: unlessNot },
    kinds: REQUIREMENTS,
  },
  language_routes: {
    parent: 'program', term: 'may', citizenship: true,
    fields: { kind: one([...ROUTE_KINDS, 'any'], true) },
    kinds: ROUTES,
  },
  tuition_fees: {
    parent: 'program', term: 'may', citizenship: true,
    fields: { kind: one(FEE_KINDS, true), amount_min: number(0, MONEY), amount_max: number(0, MONEY), currency: one(CURRENCIES, true), per: one(FEE_PER, true), year: number(2020, 2040) },
  },
  scholarships: {
    parent: 'program', term: 'may', citizenship: true,
    fields: { name: { kind: 'text3', must: true }, covers: one(['full', 'part']) },
  },
  required_documents: {
    parent: 'program', term: 'may', citizenship: true,
    fields: {
      type: one(keys(DOC_TYPES), true), required: unlessNot, apostille: one(['yes', 'after']), translate: many(keys(TEACH_LANGS)), original: one(['yes', 'after']), later: flag, direct: flag,
    },
  },
  country_visa_rules: {
    parent: 'country', citizenship: true,
    fields: { kind: one(VISA_KINDS, true), levels: many(keys(LEVELS)), amount: number(0, MONEY), currency: one(CURRENCIES) },
  },
} as const satisfies Record<string, TableSpec>;
export type FactTable = keyof typeof TABLES;
export const FACT_TABLES = Object.keys(TABLES) as FactTable[];
/** Those that hang on a programme, in the order of its card. */
export const PROGRAM_TABLES = FACT_TABLES.filter((t) => TABLES[t].parent === 'program') as Exclude<FactTable, 'accreditations' | 'programs' | 'country_visa_rules'>[];

export const INSTITUTION_FIELDS: Record<string, FieldSpec> = {
  slug: { kind: 'text', must: true, max: 60 }, name: { kind: 'text', must: true, max: 160 }, name_local: { kind: 'text', max: 160 }, country: { kind: 'country', must: true },
  city: { kind: 'text', must: true, max: 80 }, kind: one(['public', 'private']), type: one(INSTITUTION_TYPES, true), website: { kind: 'link', must: true },
  aliases: { kind: 'words' }, qs_rank: number(1, 3000), qs_url: { kind: 'link' }, about: { kind: 'text3' }, submit: one(SUBMITS), demo: flag,
};
export const SOURCE_FIELDS: Record<string, FieldSpec> = { url: { kind: 'link', must: true }, title: { kind: 'text', must: true, max: 200 }, kind: one(SOURCE_KINDS, true), language: lang, seen_at: day };
/** What every fact has besides its own columns. */
export const COMMON_FIELDS: Record<string, FieldSpec> = { term: { kind: 'month' }, citizenship: { kind: 'country' }, note: { kind: 'text3' }, quote: { kind: 'long', max: 1500 }, said: unlessNot };

export const spec = (table: FactTable): TableSpec => TABLES[table];
/** Every field a row of this kind has, without the common ones. */
export function fieldsOf(table: FactTable, kind?: unknown): Record<string, FieldSpec> {
  const t = spec(table);
  return { ...t.fields, ...(typeof kind === 'string' ? t.kinds?.[kind] : {}) };
}
/** Columns the kinds of a table share: the rest of what they have goes into `value`. */
const COLUMNS: Partial<Record<FactTable, readonly string[]>> = { language_routes: ['test', 'min_total', 'sections', 'language'] };
export const isInside = (table: FactTable, field: string) => !(field in spec(table).fields) && !(field in COMMON_FIELDS) && !COLUMNS[table]?.includes(field);
/** The columns of a table that hold JSON. */
const JSON_KINDS: readonly FieldKind[] = ['text3', 'many', 'words', 'marks', 'parts'];
/** The columns of a table in the database, in the order they are written. */
export const columnsOf = (table: FactTable): string[] => [
  ...keys(spec(table).fields), ...(COLUMNS[table] ?? []), ...(spec(table).kinds ? ['value'] : []),
  ...(spec(table).term ? ['term'] : []), ...(spec(table).citizenship ? ['citizenship'] : []), 'note', 'quote', 'said',
];

// --- cleaning --------------------------------------------------------------

export type Raw = Record<string, unknown>;
export type Value = string | number | boolean | string[] | Text3 | Record<string, number> | null;
export type FactRow = Record<string, Value>;
/** What nobody can have typed: half of an emoji, and signs nobody sees. They come along from a page, and the name is not found any more. */
const STRAY = new RegExp(`[\\ud800-\\udfff]|${UNSEEN.source}`, 'gu');
/** At most so many signs, not ending inside an emoji or in a gap: cleaned once more it is the same. */
const cut = (s: string, max: number) => s.trim().slice(0, max).replace(/[\ud800-\udbff]$/, '').trim();
const line = (v: unknown, max: number) => cut((typeof v === 'string' || typeof v === 'number' ? String(v) : '').replace(STRAY, '').replace(/\s+/g, ' '), max);
const isAddress = (s: string) => {
  try {
    return !!new URL(s);
  } catch {
    return false;
  }
};
const isObject = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);
const isEmpty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length) || (isObject(v) && !Object.keys(v).length);
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** The value of one field, or `undefined` where it is no such value. Empty becomes null. */
function cleanValue(v: unknown, f: FieldSpec, row: Raw): Value | undefined {
  if (f.kind === 'flag') return v === undefined || v === null || v === '' ? !!f.yes : v === 0 || v === 1 ? !!v : typeof v === 'boolean' ? v : undefined;
  if (isEmpty(v)) return null;
  switch (f.kind) {
    case 'text': return typeof v === 'string' || typeof v === 'number' ? line(v, f.max ?? 200) || null : undefined;
    case 'long': return typeof v === 'string' ? cut(v.replace(/\r\n?|\v|\f/g, '\n').replace(STRAY, ''), f.max ?? 2000) || null : undefined;
    case 'words': {
      if (!Array.isArray(v)) return undefined;
      const list = [...new Set(v.map((x) => line(x, 160)).filter(Boolean))].slice(0, 200);
      return list.length ? list : null;
    }
    case 'text3': {
      if (!isObject(v)) return undefined;
      const [en, uz, ru] = (['en', 'uz', 'ru'] as const).map((l) => line(v[l], 1500));
      return en || uz || ru ? { uz: uz || en || ru, ...(ru ? { ru } : {}), ...(en ? { en } : {}) } : null;
    }
    case 'number': return isNumber(v) && v >= (f.min ?? -Infinity) && v <= (f.max ?? Infinity) ? v : undefined;
    case 'day': return typeof v === 'string' && isDay(v) ? v : undefined;
    case 'month': return typeof v === 'string' && /^20\d\d-(0[1-9]|1[0-2])$/.test(v) ? v : undefined;
    case 'yesno': return typeof v === 'boolean' ? v : undefined;
    case 'one': return typeof v === 'string' && f.of!.includes(v) ? v : undefined;
    case 'many': return Array.isArray(v) && v.every((x) => f.of!.includes(x as string)) ? [...new Set(v as string[])] : undefined;
    case 'link': {
      const s = line(v, 501);
      // Cut off, it would lead somewhere else.
      return s.length <= 500 && /^https?:\/\/[^\s/]+\.[^\s/]+\S*$/.test(s) && isAddress(s) ? s : undefined;
    }
    // Not any two letters: a rule for the citizens of "UK" would hold for nobody.
    case 'country': return CITIZENSHIPS.includes(v as string) ? (v as string) : undefined;
    case 'marks': {
      if (!isObject(v)) return undefined;
      const list = Object.entries(v);
      return list.every(([k, n]) => Object.hasOwn(SCALES, k) && isNumber(n) && n >= SCALES[k as Scale].min && n <= SCALES[k as Scale].max) ? (Object.fromEntries(list) as Record<string, number>) : undefined;
    }
    case 'parts': {
      const max = typeof row.test === 'string' && Object.hasOwn(TESTS, row.test) ? TESTS[row.test as TestKey].section : undefined;
      if (!isObject(v) || !max) return undefined;
      const list = Object.entries(v).filter(([, n]) => n !== null && n !== '');
      return list.every(([k, n]) => Object.hasOwn(SECTIONS, k as Section) && isNumber(n) && n >= 0 && n <= max) ? (Object.fromEntries(list) as Record<string, number>) : undefined;
    }
  }
}

/** `problems`: which fields are wrong, as 'closes:invalid', 'closes:order', 'name:required'. */
export interface Cleaned {
  row: FactRow;
  problems: string[];
}
function cleanFields(fields: Record<string, FieldSpec>, input: Raw, needed: boolean): Cleaned {
  const row: FactRow = {};
  const problems: string[] = [];
  for (const [k, f] of Object.entries(fields)) {
    const v = cleanValue(input[k], f, input);
    if (v === undefined) problems.push(`${k}:invalid`);
    else if (v === null && f.must && needed) problems.push(`${k}:required`);
    row[k] = v ?? null;
  }
  return { row, problems };
}
const strange = (input: Raw, known: Record<string, unknown>, also: string[] = []) => Object.keys(input).filter((k) => !(k in known) && !also.includes(k)).map((k) => `${k}:unknown`);

/** One fact, whoever wrote it. `strict`: a field nobody knows is a mistake too (in draft files). */
export function cleanFact(table: FactTable, raw: unknown, strict = false): Cleaned {
  const input = isObject(raw) ? raw : {};
  const t = spec(table);
  const said = cleanValue(input.said, unlessNot, input) === true;
  const own = fieldsOf(table, input.kind);
  // What the page does not say has nothing but its kind.
  const { row, problems } = cleanFields(own, input, said);
  if (!said) for (const k of ['kind', 'code', 'type', 'body'] as const) if (own[k]?.must && row[k] === null) problems.push(`${k}:required`);
  const { row: common, problems: more } = cleanFields(COMMON_FIELDS, input, false);
  const out: FactRow = { ...row, ...common, said };
  if (!t.term) delete out.term;
  if (!t.citizenship) delete out.citizenship;
  if (t.term) out.term ??= '';
  if (t.citizenship) out.citizenship ??= '';
  out.quote ??= '';
  const found = [...problems, ...more.filter((x) => (t.term || !x.startsWith('term')) && (t.citizenship || !x.startsWith('citizenship')))];
  if (t.term === 'must' && !out.term) found.push('term:required');
  if (strict) found.push(...strange(input, { ...own, ...COMMON_FIELDS }, ['source']));
  return { row: out, problems: [...found, ...(said ? sense(table, out) : [])] };
}

/** What each field allows by itself but does not go together. */
function sense(table: FactTable, r: FactRow): string[] {
  const out: string[] = [];
  const order = (a: string, b: string) => { if (r[a] && r[b] && r[a]! > r[b]!) out.push(`${b}:order`); };
  const test = (key: string) => {
    const t = TESTS[r.test as TestKey];
    const n = r[key] as number | null;
    if (t && n !== null && (n < t.min || n > t.max || Math.abs(((n - t.min) / t.step) - Math.round((n - t.min) / t.step)) > 1e-6)) out.push(`${key}:score`);
  };
  switch (table) {
    case 'accreditations': order('valid_from', 'valid_until'); break;
    case 'programs': if (r.code && !/^[a-z0-9][a-z0-9-]*$/.test(r.code as string)) out.push('code:invalid'); break;
    case 'intakes':
      order('opens', 'closes'); order('closes', 'result_on');
      if (r.closes && r.term && (r.closes as string).slice(0, 7) > (r.term as string) && !r.rolling) out.push('closes:order');
      if (!r.opens && !r.closes && !r.rolling) out.push('closes:required');
      if (r.postmark && !r.docs_by) out.push('docs_by:required');
      if (r.starts_on && r.term && Math.abs(Number((r.starts_on as string).slice(0, 4)) * 12 + Number((r.starts_on as string).slice(5, 7)) - Number((r.term as string).slice(0, 4)) * 12 - Number((r.term as string).slice(5))) > 1) out.push('starts_on:order');
      break;
    case 'admission_requirements':
      if (r.kind === 'exam') test('min');
      if (r.kind === 'age' && r.min === null && r.max === null) out.push('min:required');
      if (r.kind === 'age' && r.min !== null && r.max !== null && r.min! > r.max!) out.push('max:order');
      if (r.kind === 'other' && !r.note) out.push('note:required');
      if (r.group && !/^[a-z0-9][a-z0-9-]*$/.test(r.group as string)) out.push('group:invalid');
      break;
    case 'language_routes':
      if (r.kind === 'any') out.push('kind:invalid');
      if (r.kind === 'certificate' || (r.kind === 'conditional' && r.test)) test('min_total');
      if (r.kind === 'conditional' && !!r.test !== (r.min_total !== null)) out.push('min_total:required');
      if (!r.test && (r.issued_from || r.max_months || (r.only && r.kind !== 'moi'))) out.push('test:required');
      if (r.only && !r.note) out.push('note:required');
      break;
    case 'tuition_fees':
      if (r.amount_min === null) out.push('amount_min:required');
      if (r.amount_max !== null && r.amount_min !== null && r.amount_max! < r.amount_min!) out.push('amount_max:order');
      break;
    case 'country_visa_rules': if (r.amount !== null && !r.currency) out.push('currency:required'); break;
  }
  return out;
}
export const cleanInstitution = (raw: unknown, strict = false): Cleaned => {
  const input = isObject(raw) ? raw : {};
  const { row, problems } = cleanFields(INSTITUTION_FIELDS, input, true);
  if (row.slug && !/^[a-z0-9][a-z0-9-]*$/.test(row.slug as string)) problems.push('slug:invalid');
  // Like every number that decides something, a rank comes with the page it stands on.
  if (row.qs_rank && !row.qs_url) problems.push('qs_url:required');
  row.submit ??= 'portal';
  if (row.submit === 'api') problems.push('submit:later');
  row.name_local ??= '';
  row.kind ??= '';
  row.aliases ??= [];
  return { row, problems: strict ? [...problems, ...strange(input, INSTITUTION_FIELDS, ['sources', 'accreditations', 'programs', 'source'])] : problems };
};
export const cleanSource = (raw: unknown): Cleaned => cleanFields(SOURCE_FIELDS, isObject(raw) ? raw : {}, true);
/** Why nothing can be confirmed from a page of this kind; null – it can. That a place is recognised is said by the register, not by the place itself. */
export const lacksProof = (table: FactTable, kind: string | null): 'source' | 'register' | null =>
  !kind || kind === 'other' ? 'source' : table === 'accreditations' && kind !== 'register' ? 'register' : null;

// --- the database and back ---------------------------------------------------

/** The values of `columnsOf(table)`, as the database keeps them. */
export function toColumns(table: FactTable, row: FactRow): (string | number | null)[] {
  const own = fieldsOf(table, row.kind);
  const inside = Object.fromEntries(Object.entries(row).filter(([k, v]) => isInside(table, k) && v !== null && !(v === false && own[k]?.kind === 'flag')));
  const plain = (v: Value | undefined): string | number | null => (v === undefined || v === null ? null : typeof v === 'boolean' ? Number(v) : typeof v === 'object' ? JSON.stringify(v) : v);
  return columnsOf(table).map((k) => (k === 'value' ? JSON.stringify(inside) : plain(row[k])));
}
/** A row of the database with its JSON read and its own fields in place. */
export function fromColumns(table: FactTable, r: Record<string, unknown>): FactRow {
  const read = (v: unknown) => (typeof v === 'string' && v ? (JSON.parse(v) as Value) : null);
  const inside = spec(table).kinds ? ((read(r.value) as unknown as FactRow | null) ?? {}) : {};
  const out: FactRow = {};
  for (const [k, f] of Object.entries({ ...fieldsOf(table, r.kind), ...COMMON_FIELDS })) {
    if ((k === 'term' && !spec(table).term) || (k === 'citizenship' && !spec(table).citizenship)) continue;
    const v = isInside(table, k) ? inside[k] : JSON_KINDS.includes(f.kind) ? read(r[k]) : (r[k] as Value | undefined);
    out[k] = f.kind === 'flag' ? !!v : (v ?? null);
  }
  return out;
}

/** What a row is about: another row of the same is its newer version, not a further one. The results of scripts/auto-check.mjs name a row by it. */
export function topicOf(table: FactTable, r: FactRow): string {
  const words = (v: unknown) => (v as { en?: string; uz: string } | null)?.en ?? (v as { uz: string } | null)?.uz ?? '';
  const own: Partial<Record<FactTable, unknown[]>> = {
    accreditations: [r.body], programs: [r.code], admission_requirements: [r.kind, r.kind === 'exam' ? r.test : '', r.kind === 'other' ? words(r.note) : r.kind === 'interview' && r.form === 'exam' ? 'exam' : ''], language_routes: [r.kind, r.test, r.language],
    tuition_fees: [r.kind], scholarships: [words(r.name)], required_documents: [r.type, r.type === 'other' ? words(r.note) : ''],
    country_visa_rules: [r.kind, [...((r.levels as string[] | null) ?? [])].sort().join(), r.kind === 'document' || r.kind === 'other' ? words(r.note) : ''],
  };
  return JSON.stringify([...(own[table] ?? []), r.term ?? '', r.citizenship ?? '']);
}
/** Everything a row says, without the words it quotes. */
export const says = (table: FactTable, r: FactRow) => {
  const at = columnsOf(table).indexOf('quote');
  return JSON.stringify(toColumns(table, r).filter((_, n) => n !== at));
};

// --- draft files ---------------------------------------------------------------

export interface Draft {
  institution: FactRow;
  /** By the short names the facts of the file use. */
  sources: Record<string, FactRow>;
  accreditations: DraftFact[];
  programs: (DraftFact & { facts: Record<(typeof PROGRAM_TABLES)[number], DraftFact[]> })[];
}
export interface DraftFact {
  row: FactRow;
  source: string;
}
/** What the readers of both kinds of file need: `problems` grows as they go along. */
function reader(raw: unknown) {
  const problems: string[] = [];
  const input = isObject(raw) ? raw : {};
  if (!isObject(raw)) problems.push('file:invalid');
  const say = (at: string, list: string[]) => problems.push(...list.map((x) => (at ? `${at}.${x}` : x)));
  const sources: Record<string, FactRow> = {};
  const readSources = () => {
    for (const [k, v] of Object.entries(isObject(input.sources) ? input.sources : {})) {
      const s = cleanSource(v);
      // Today there may be tomorrow here. Nobody has read a page later than that: what our staff correct meanwhile would count as older.
      const ahead = (s.row.seen_at as string) > addDays(tashkentToday(), 1);
      say(`sources.${k}`, [...s.problems, ...(!s.row.seen_at ? ['seen_at:required'] : ahead ? ['seen_at:invalid'] : [])]);
      sources[k] = s.row;
    }
    return sources;
  };
  const list = (v: unknown, at: string): unknown[] => {
    if (v === undefined || Array.isArray(v)) return v ?? [];
    problems.push(`${at}:invalid`);
    return [];
  };
  const fact = (table: FactTable, v: unknown, at: string, also: string[] = []): DraftFact => {
    const x = isObject(v) ? Object.fromEntries(Object.entries(v).filter(([k]) => !also.includes(k))) : v;
    const c = cleanFact(table, x, true);
    say(at, c.problems);
    const source = isObject(v) && typeof v.source === 'string' ? v.source : '';
    if (!Object.hasOwn(sources, source)) problems.push(`${at}.source:${source ? 'unknown' : 'required'}`);
    // null is no oversight: so the catalog itself writes down what our staff have entered without the words.
    if (c.row.said && !c.row.quote && !(isObject(v) && v.quote === null)) problems.push(`${at}.quote:required`);
    return { row: c.row, source };
  };
  return { input, problems, say, readSources, list, fact };
}
/**
 * Reads one file of catalog/drafts: what somebody, or a machine, has found on the official pages.
 * Each fact names its source and quotes it; nothing in it counts before a moderator has compared it.
 */
export function readDraft(raw: unknown): { draft: Draft; problems: string[] } {
  const { input, problems, say, readSources, list, fact } = reader(raw);
  const inst = cleanInstitution(input, true);
  say('', inst.problems);
  const sources = readSources();
  const accreditations = list(input.accreditations, 'accreditations').map((x, n) => fact('accreditations', x, `accreditations.${n}`));
  const seen = new Set<string>();
  const programs = list(input.programs, 'programs').map((x, n) => {
    const at = `programs.${n}`;
    const p = fact('programs', x, at, PROGRAM_TABLES);
    const code = p.row.code as string;
    if (code && seen.has(code)) problems.push(`${at}.code:twice`);
    seen.add(code);
    const facts = Object.fromEntries(PROGRAM_TABLES.map((t) => [t, list(isObject(x) ? x[t] : undefined, `${at}.${t}`).map((f, i) => fact(t, f, `${at}.${t}.${i}`))])) as Record<(typeof PROGRAM_TABLES)[number], DraftFact[]>;
    if (!facts.language_routes.length) problems.push(`${at}.language_routes:required`);
    return { ...p, facts };
  });
  // One without a proof of recognition comes in like any other draft: the desk says what it lacks, and nobody can publish it.
  if (!programs.length) problems.push('programs:required');
  return { draft: { institution: inst.row, sources, accreditations, programs }, problems };
}

/** A country's own file (country.json): its official list of institutions, and what it asks for a visa. */
export interface CountryDraft {
  country: string;
  list: { name: string; url: string; count: number } | null;
  sources: Record<string, FactRow>;
  rules: DraftFact[];
}
export const isCountryDraft = (raw: unknown) => isObject(raw) && !('programs' in raw) && 'country_visa_rules' in raw;
const LIST: Record<string, FieldSpec> = { name: { kind: 'text', must: true }, url: { kind: 'link', must: true }, count: { ...number(1, 99_999, true) } };
export function readCountryDraft(raw: unknown): { draft: CountryDraft; problems: string[] } {
  const { input, problems, say, readSources, list, fact } = reader(raw);
  if (!isCountry(input.country)) problems.push('country:invalid');
  problems.push(...strange(input, { country: 1, list: 1, sources: 1, country_visa_rules: 1 }));
  const sources = readSources();
  const l = isEmpty(input.list) ? null : cleanFields(LIST, isObject(input.list) ? input.list : {}, true);
  if (l) say('list', [...l.problems, ...strange(input.list as Raw, LIST)]);
  const rules = list(input.country_visa_rules, 'country_visa_rules').map((x, n) => fact('country_visa_rules', x, `country_visa_rules.${n}`));
  return { draft: { country: isCountry(input.country) ? (input.country as string) : '', list: l && !l.problems.length ? (l.row as unknown as CountryDraft['list']) : null, sources, rules }, problems };
}
