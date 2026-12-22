// One university while it is being edited: what will be saved, and what the parts of the form share.
import { createContext, useContext } from 'react';
import { FLAGS, type DocNeed, type Intake, type Program, type Source, type University } from '../../../shared/catalog';
import { tashkentToday } from '../../../shared/dates';
import { COUNTRIES, LEVELS, TEACH_LANGS, type Country, type Currency, type Level, type TeachLang, type Text3 } from '../../../shared/names';
import type { Problem } from './say';

// --- something new -------------------------------------------------------

export const newUniversity = (name = '', country = ''): University => ({
  slug: slugOf(name), name, country: (Object.hasOwn(COUNTRIES, country) ? country : '') as Country, city: '', kind: '', website: '', aliases: [], about: { uz: '' }, accept: { high: false },
  sources: [], checked_at: tashkentToday(), programs: [],
});
/** Its level and where its numbers come from have to be chosen: nothing is taken for granted. */
export const newProgram = (): Program => ({
  code: '', level: '' as Level, name: { uz: '' }, teach: [], fields: [], tests: [], tests_required: null, docs: [], intakes: [], method: '', interview: '', confidence: '' as Program['confidence'],
});

const EMPTY = /\b(the|of|and|for|university|universit(at|a|e|y)|college)\b/g;
/** 'Kaunas University of Technology' → 'kaunas-technology' */
export function slugOf(name: string) {
  const plain = name.normalize('NFD').replace(/[\u0300-\u036f'’.]/g, '').toLowerCase();
  const slug = (s: string) => s.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60).replace(/-$/, '');
  return slug(plain.replace(EMPTY, ' ')) || slug(plain);
}

/** What the programmes of the catalog are usually called, in three languages. */
export function nameFor(level: Level | '', lang?: TeachLang): Text3 {
  if (!level) return { uz: '' };
  const [uz, ru, en] = LEVELS[level].map((x) => x.replace(/ \([^P].*\)$/, ''));
  if (!lang || level === 'foundation') return { uz, ru, en };
  const [u, r, e] = TEACH_LANGS[lang];
  if (level === 'language') return { uz: `${u[0].toUpperCase()}${u.slice(1)} tili kursi`, ru: `Курс ${r.replace(/ий$/, 'ого')} языка`, en: `${e} language course` };
  return { uz: `${uz}, ${u} tilida`, ru: `${ru} на ${r.replace(/ий$/, 'ом')} языке`, en: `${en}, ${e} track` };
}

const MONEY: Partial<Record<Country, Currency>> = { KR: 'KRW', GB: 'GBP', PL: 'PLN', HU: 'HUF', CZ: 'CZK', CA: 'CAD', SE: 'SEK', CH: 'CHF', TR: 'TRY', JP: 'JPY', CN: 'CNY', MY: 'MYR' };
/** What a price there is most likely in; it can be changed next to it. */
export const moneyOf = (c: Country): Currency => MONEY[c] ?? (COUNTRIES[c]?.region === 'europe' ? 'EUR' : 'USD');
const SPOKEN: Partial<Record<Country, TeachLang>> = {
  KR: 'ko', LV: 'lv', LT: 'lt', EE: 'et', PL: 'pl', HU: 'hu', CZ: 'cs', SK: 'sk', IT: 'it', DE: 'de', AT: 'de', FR: 'fr', ES: 'es', PT: 'pt', NL: 'nl', CH: 'de', MX: 'es', BR: 'pt', AR: 'es', TR: 'tr', JP: 'ja', CN: 'zh',
};
export const spokenIn = (c: Country) => SPOKEN[c];

// --- as it will be saved -------------------------------------------------

/** Every field of the format is named below, also the ones that may be left out: what is forgotten there would be lost with the next saving. */
type Whole<T> = { [K in keyof Required<T>]: T[K] };

const words = (x: Text3 | null | undefined): Text3 | null => {
  const [uz, ru, en] = [x?.uz, x?.ru, x?.en].map((s) => (s ?? '').trim());
  return uz || ru || en ? { uz, ...(ru && { ru }), ...(en && { en }) } : null;
};
type Sum = NonNullable<Program['fee']>;
type Price = NonNullable<Program['tuition']>;
/** An amount without a number is no amount, whatever currency stands beside it. */
const money = (x: Sum | null | undefined): Whole<Sum> | null => (x && x.amount !== null ? { amount: x.amount, currency: x.currency } : null);
const price = (x: Program['tuition']): Whole<Price> | null =>
  x && (x.min !== null || x.max !== null) ? { min: x.min, max: x.max ?? x.min, currency: x.currency, per: x.per, year: x.year || undefined } : null;

const paper = (d: DocNeed): Whole<DocNeed> => {
  // Of what somebody else sends, nobody asks the student in what form.
  const form: Partial<DocNeed> = d.direct ? {} : d;
  return {
    type: d.type, required: d.required, apostille: form.apostille || undefined, translate: form.translate?.length ? form.translate : undefined, original: form.original || undefined,
    later: d.later || undefined, direct: d.direct || undefined, earned: d.earned || undefined, note: words(d.note) ?? undefined,
  };
};
const intake = (n: Intake): Whole<Intake> => ({
  term: n.term, open: n.open || null, close: n.close || null, docs_by: n.docs_by || null, result: n.result || null, start: n.start || null, sure: n.sure, soft: n.soft || undefined,
});
const program = (p: Program): Whole<Program> => {
  const grade = p.min_grade ?? null;
  return {
    code: p.code, level: p.level, name: words(p.name) ?? { uz: '' }, teach: p.teach, fields: p.fields, majors: p.majors?.length ? p.majors : undefined,
    tuition: price(p.tuition), months: p.months ?? null, fee: money(p.fee), min_grade: grade, min_scale: grade === null ? undefined : p.min_scale,
    tests: p.tests, tests_required: p.tests_required, tests_to_start: p.tests_to_start || undefined, tests_note: words(p.tests_note),
    school_years: p.school_years ?? null, school_rule: p.school_rule, contest: p.contest || undefined, funds: money(p.funds),
    docs: p.docs.map(paper), intakes: p.intakes.map(intake), result_weeks: p.result_weeks ?? null, method: p.method, apply_url: p.apply_url?.trim() || null, interview: p.interview,
    scholarship: words(p.scholarship), notes: words(p.notes), confidence: p.confidence,
  };
};
/** Nobody has to think of a code: 'bachelor-en', 'language', and 'bachelor-en-2' where that one is taken. */
function coded(list: Program[]) {
  const taken = new Set(list.map((p) => p.code));
  return list.map((p) => {
    if (p.code) return p;
    const base = [p.level || 'program', p.level !== 'language' && p.level !== 'foundation' && p.teach[0]].filter(Boolean).join('-');
    let code = base;
    for (let n = 2; taken.has(code); n++) code = `${base}-${n}`;
    taken.add(code);
    return { ...p, code };
  });
}
const accept = (x: University['accept']): Whole<University['accept']> => ({ high: x.high, note: words(x.note) ?? undefined });
const source = (s: Source): Whole<Source> => ({ url: s.url.trim(), title: s.title.trim(), official: s.official });
/** Spaces and empty fields taken out, and always in the same order: two of these can be compared as text. Lists keep their length, so that a problem leads to its line. */
export const tidy: (u: University) => University = (u): Whole<University> => {
  const flags = FLAGS.filter((x) => u.flags?.includes(x));
  return {
    slug: u.slug, name: u.name.trim(), name_local: u.name_local?.trim() || undefined, country: u.country, city: u.city.trim(), kind: u.kind, website: u.website.trim(),
    aliases: [...new Set(u.aliases.map((x) => x.trim()).filter(Boolean))], qs_rank: u.qs_rank ?? null, about: words(u.about) ?? { uz: '' },
    accept: accept(u.accept), flags: flags.length ? flags : undefined, sources: u.sources.map(source), checked_at: u.checked_at, checked_by: u.checked_by, programs: coded(u.programs).map(program),
  };
};
/** What is `undefined` is not in the text, and so neither here nor on the server. */
export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// --- what the parts of the form share ------------------------------------

/** 'general', 'sources' or the place of a programme in the list. */
export type Part = 'general' | 'sources' | number;
export interface Draft {
  u: University;
  /** Not in the list yet. */
  fresh: boolean;
  set: (change: (u: University) => University) => void;
  problems: Problem[];
  /** What is wrong at `path`, once the field was left or saving was tried. */
  errorAt: (path: string) => string | undefined;
  left: (path: string) => void;
  /** Something typed that the draft cannot hold (half a date): it stops the saving until it is whole or gone. */
  hold: (path: string, why: Held | null) => void;
  /** Sections and lines of lists that stand open. */
  open: string[];
  flip: (id: string, on?: boolean) => void;
  /** A line was taken out of the list at `path`, or changed its place: what is known about its lines no longer fits. */
  cut: (path: string) => void;
}
export type Held = 'e_half' | 'e_scale';
export const DraftCtx = createContext<Draft>(null as never);
export const useDraft = () => useContext(DraftCtx);

/** Programme `i` of the draft and the way to change it. */
export function useProgram(i: number) {
  const { u, set } = useDraft();
  const put = (x: Partial<Program>) => set((d) => ({ ...d, programs: d.programs.map((p, k) => (k === i ? { ...p, ...x } : p)) }));
  return { p: u.programs[i], put, at: `programs[${i}]` };
}
