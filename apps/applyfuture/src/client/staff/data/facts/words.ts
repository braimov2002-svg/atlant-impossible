// Rows of facts in words, for our staff: what a row says, its fields one by one, what changes from one
// version to the next, what is wrong with it, and how it stands. What students are asked for is said with
// the sentences they read themselves (say.ts).
import { useMemo } from 'react';
import { addMonths, tashkentToday } from '../../../../shared/dates';
import { COMMON_FIELDS, fieldsOf, INSTITUTION_FIELDS, SOURCE_FIELDS, spec, TABLES, type FactRow, type FactTable, type FieldSpec, type Raw, type Value } from '../../../../shared/facts';
import type { Check } from '../../../../shared/judge';
import { CURRENCIES, LANGS, TESTS, type Currency, type DocType, type Field, type Lang, type Level, type Section, type TeachLang, type TestKey, type Text3 } from '../../../../shared/names';
import { SCALE_ORDER } from '../../../../shared/profile';
import type { DataFact, FactsDone } from '../../../../shared/types';
import { useApp } from '../../../context';
import { translator, type Params } from '../../../i18n';
import { common } from '../../../i18n/common';
import { data } from '../../../i18n/data';
import { judge } from '../../../i18n/judge';
import { makeSay } from '../../../say';
import type { IconName } from '../../../ui/icons';
import type { Tone } from '../../../ui/kit';

export interface Words {
  /** The table it is of, for lists in which they are mixed: "Fee". */
  about: string;
  /** "Tuition", "IELTS 5.5 or higher", "Applications for March 2027" */
  name: string;
  /** "4,300,000 – 5,100,000 KRW a semester (2027)", "the page does not say"; '' where the name says it all. */
  value: string;
  /** What else has to be compared, by name: the majors of a programme. */
  more: [label: string, value: string][];
  /** Whom it does not hold for: "Only for studies from March 2027, only for citizens of Uzbekistan". */
  scope: string;
  note: string;
  /** "No translation: Russian" */
  lacks: string;
  unsaid: boolean;
}
/** What the words have to know besides the row itself. */
export interface Around {
  country?: string;
  /** The programmes of the institution by their codes: a language course is one of them. */
  courses?: Record<string, string>;
}
export interface Change {
  key: string;
  label: string;
  was: string;
  now: string;
}
export interface Standing {
  text: string;
  detail: string;
  tone: Tone;
  icon: IconName;
}
/** Tables with fields of ours that are no facts: they stand in the log and have forms too. */
export type AnyTable = FactTable | 'institutions' | 'sources' | 'countries';
export type Refusal = FactsDone['refused'][number]['why'] | 'no_source' | 'over' | 'past';
/** From then on a fact waits among those that grow old; a start that had no days yet is looked at again sooner (server/catalog.ts). */
const OLD_MONTHS = 5;
const NO_DAYS_MONTHS = 1;
const EXTRA = Object.keys(COMMON_FIELDS);

/** By the names they have in the log (server/routes/data.ts). */
const COUNTRY_FIELDS: Record<string, FieldSpec> = {
  name_en: { kind: 'text' }, name_uz: { kind: 'text' }, name_ru: { kind: 'text' }, currency: { kind: 'one', of: CURRENCIES }, time_zone: { kind: 'text' }, wave: { kind: 'number' },
  state: { kind: 'one', of: ['soon', 'open', 'hidden'] }, list_name: { kind: 'text' }, list_url: { kind: 'link' }, list_count: { kind: 'number' },
};
const OURS = { institutions: INSTITUTION_FIELDS, sources: SOURCE_FIELDS, countries: COUNTRY_FIELDS };
const isFact = (table: AnyTable): table is FactTable => table in TABLES;

export const specOf = (table: AnyTable, kind?: unknown): Record<string, FieldSpec> =>
  !isFact(table) ? OURS[table] : { ...fieldsOf(table, kind), ...COMMON_FIELDS, ...(spec(table).term === 'must' ? { term: { ...COMMON_FIELDS.term, must: true } } : {}) };
/** The fields a row of this table is told apart by, whether the page says the rest or not. */
export const IDENTITY = ['kind', 'type', 'code', 'body', 'term', 'citizenship'] as const;
/** The text in this language, '' where nobody has written one: the catalog then repeats another language as the Uzbek. */
const own = (v: Text3 | null | undefined, l: Lang) => (l === 'uz' && (v?.uz === v?.en || v?.uz === v?.ru) ? '' : (v?.[l] ?? ''));
type Dated = Pick<DataFact, 'state' | 'checked_at'> & Partial<Pick<DataFact, 'table' | 'row'>>;
const hasNoDays = (x: Dated) => x.table === 'intakes' && x.state === 'unknown';
/** A recognition has a last day of its own; with it the institution is gone for students. */
const endOf = (x: Dated, today: string) => {
  const last = x.table === 'accreditations' && x.state === 'confirmed' ? (x.row?.valid_until as string | null | undefined) : null;
  return last && last < addMonths(today, 1) ? last : null;
};
/** What it was said for has begun: no page can say again that it still holds. */
export const isOver = ({ row }: Pick<DataFact, 'row'>, today = tashkentToday()) => !!row.term && (row.term as string) < today.slice(0, 7);
export const isOld = (x: Dated, today = tashkentToday()) =>
  x.state === 'outdated' || (x.state !== 'draft' && !!x.checked_at && addMonths(x.checked_at, hasNoDays(x) ? NO_DAYS_MONTHS : OLD_MONTHS) < today) || !!endOf(x, today);

export function makeWords(lang: Lang) {
  const say = makeSay(lang);
  const { f } = say;
  // In this order: "no" is a letter's word in judge.ts.
  const t = translator<typeof data & typeof common & typeof judge>(lang, data, common, judge);
  /** The first of these keys there are words for, or ''. */
  const word = (keys: string[], params?: Params) => {
    const key = keys.find((k) => Object.hasOwn(data, k));
    return key ? t(key as keyof typeof data, params) : '';
  };
  const list = (items: string[], last?: 'w_or' | 'w_and') => (last && items.length > 1 ? `${items.slice(0, -1).join(', ')} ${t(last)} ${items.at(-1)}` : items.join(', '));
  /** "Bachelor's" → "bachelor's", but never "phD". */
  const small = (s: string) => (s && !/^\S+\p{Lu}/u.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
  const need = (c: Partial<Check>, country = '') => say.need({ state: 'met', why: 'fine', proof: null, ...c } as Check, undefined, country);
  const texts = (v: Value | undefined) => (typeof v === 'string' ? (JSON.parse(v) as Text3) : (v as Text3 | null | undefined));

  /** Days of one row as they are read one after the other: the year stands where it is first named, and again where it changes. */
  const calendar = () => {
    let year = '';
    const short = (d: string) => f.term(d).replace(/[\s\u00a0]\d{4}$/, '').replace(/^\d{4}.yil[\s\u00a0]/, '');
    const at = (d: string) => {
      const text = d.slice(0, 4) === year ? short(d) : f.term(d);
      year = d.slice(0, 4);
      return text;
    };
    const range = (a: string, b: string) => {
      year = b.slice(0, 4);
      const [from, to] = a.slice(0, 4) !== year ? [f.term(a), f.term(b)] : lang === 'uz' ? [f.term(a), short(b)] : [short(a), f.term(b)];
      return `${from}\u00a0– ${to}`;
    };
    return { at, range };
  };

  // --- one field ------------------------------------------------------------

  const keysOf = (at: 'f' | 'h', table: AnyTable, k: string, kind?: unknown) => [`${at}_${table}.${String(kind ?? '')}.${k}`, `${at}_${table}.${k}`, `${at}_${k}`];
  const field = (table: AnyTable, k: string, kind?: unknown) => word(keysOf('f', table, k, kind)) || k;
  const hint = (table: AnyTable, k: string, kind?: unknown) => word(keysOf('h', table, k, kind)) || undefined;
  /** What one of the listed values is called. */
  function option(table: AnyTable, k: string, v: string): string {
    switch (k) {
      case 'level': case 'levels': return f.level(v as Level);
      case 'teach': case 'translate': case 'language': return f.teach(v as TeachLang);
      case 'fields': return f.field(v as Field);
      case 'test': return f.test(v as TestKey);
      case 'currency': return v;
      case 'type': return table === 'required_documents' ? f.doc(v as DocType) : word([`v_type.${v}`]);
      default: return word([`k_${table}.${v}`, `v_${k}.${v}`]) || v;
    }
  }
  const marks = (v: Record<string, number>) => SCALE_ORDER.filter((s) => v[s] !== undefined).map((s) => f.mark(v[s], s));
  const score = (test: unknown, n: number) => (typeof test === 'string' && Object.hasOwn(TESTS, test) ? f.score(test as TestKey, n) : f.num(n, 1));
  /** The value of one field; '' where there is none. */
  function value(table: AnyTable, k: string, row: FactRow | Raw): string {
    const v = row[k] as Value | undefined;
    const s = specOf(table, row.kind)[k];
    if (k === 'on' && row.said !== false && (!v || !Object.keys(v).length)) return say.t('n_grade_none');
    if (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)) return s?.kind === 'yesno' ? t('v_unsaid') : s?.kind === 'one' ? word([`v_${k}.`]) : '';
    switch (s?.kind) {
      case 'text3': return f.text(texts(v));
      case 'words': case 'many': return (typeof v === 'string' ? (JSON.parse(v) as string[]) : (v as string[])).map((x) => (s.kind === 'many' ? option(table, k, x) : x)).join(', ');
      case 'day': case 'month': return f.term(v as string);
      case 'flag': case 'yesno': return t(v ? 'yes' : 'no');
      case 'one': return option(table, k, v as string);
      case 'country': return f.country(v as string);
      case 'marks': return list(marks(v as Record<string, number>), 'w_or');
      case 'parts': return Object.entries(v as Record<string, number>).map(([x, n]) => `${small(f.section(x as Section))} ${score(row.test, n)}`).join(', ');
      case 'number': return k === 'min_total' || (k === 'min' && row.kind === 'exam') ? score(row.test, v as number) : k === 'year' ? String(v) : f.num(v as number, 2);
      default: return String(v);
    }
  }

  // --- a row ----------------------------------------------------------------

  /** What it is about, where the page is silent on the rest. */
  function topic(table: FactTable, r: FactRow): string {
    switch (table) {
      case 'accreditations': return r.body as string;
      case 'programs': return f.text(r.name as Text3) || (r.code as string);
      case 'intakes': return f.upper(t('w_applications', { term: f.term(r.term as string) }));
      case 'language_routes': return t('k_language_routes.any');
      case 'scholarships': return f.text(r.name as Text3) || t('scholarships');
      case 'required_documents': return f.doc(r.type as DocType);
      default: return option(table, 'kind', r.kind as string);
    }
  }
  function requirement(r: FactRow, country: string): string {
    const n = (k: string) => (r[k] as number | null) ?? undefined;
    switch (r.kind) {
      case 'education': return need({ key: 'education', degree: r.need as Check['degree'], why: (r.rule as Check['why'] | null) ?? 'fine' });
      case 'grade': {
        const on = marks((r.on ?? {}) as Record<string, number>);
        return on.length ? t('n_grade', { x: list(on, 'w_or') }) : t('n_grade_none');
      }
      case 'ordinary': return need({ key: 'ordinary' });
      case 'years': return need({ key: 'years', need: n('min') });
      case 'foreign': return country ? need({ key: 'foreign', why: r.parents ? 'parents' : 'fine' }, country) : t(r.parents ? 'w_foreign_parents' : 'w_foreign');
      case 'funds': return need({ key: 'funds', need: n('amount'), currency: r.currency as Currency });
      case 'age': return need({ key: 'age', need: n('min'), most: n('max') });
      case 'gap': return need({ key: 'gap', most: n('max') });
      case 'work': return need({ key: 'work', need: n('years') });
      case 'exam': return need({ key: 'exam', test: r.test as TestKey, need: n('min'), since: (r.issued_from as string | null) ?? undefined });
      case 'interview': return r.form === 'exam' ? need({ key: 'ahead', form: 'own_exam', place: (r.place as Check['place'] | null) ?? undefined }) : t('w_interview') + (r.place ? `, ${t(r.place as 'online')}` : '');
      case 'contest': return t('w_contest');
      default: return option('admission_requirements', 'kind', r.kind as string);
    }
  }
  function route(r: FactRow): string {
    const lacksLang = !r.language && ['own_exam', 'interview', 'conditional'].includes(r.kind as string) && !(r.kind === 'conditional' && r.test);
    if (lacksLang) return option('language_routes', 'kind', r.kind as string) + (r.place ? `, ${t(r.place as 'online')}` : '');
    return say.way({
      route: r.kind as Check['route'], test: (r.test as TestKey | null) ?? undefined, need: (r.min_total as number | null) ?? undefined, parts: (r.sections as Check['parts'] | null) ?? undefined,
      lang: (r.language as TeachLang | null) ?? undefined, place: (r.place as Check['place'] | null) ?? undefined,
      since: (r.issued_from as string | null) ?? undefined, months: (r.max_months as number | null) ?? undefined,
    });
  }
  function dates(r: FactRow): string[] {
    const day = calendar();
    const [a, b] = [r.opens as string | null, r.closes as string | null];
    const span = a && b ? day.range(a, b) : a ? (r.rolling ? t('w_valid_from', { x: day.at(a) }) : t('w_from', { x: day.at(a) })) : b ? t('w_until', { x: day.at(b) }) : '';
    return [
      r.rolling ? t('w_rolling') : '', r.rolling && a && !b ? '' : span, r.soft ? t('w_soft') : '',
      ...(['docs_by', 'result_on', 'starts_on'] as const).map((k) => (r[k] ? t(k === 'docs_by' && r.postmark ? 'w_posted_by' : `w_${k}`, { x: day.at(r[k] as string) }) : '')),
    ];
  }
  function fee(r: FactRow): string[] {
    const price = f.fee({ min: r.amount_min as number | null, max: r.amount_max as number | null, currency: r.currency as Currency, per: r.per as 'year' });
    const once = r.per === 'once' && !!r.amount_min && r.kind !== 'application' && r.kind !== 'admission';
    return [`${price}${once ? ` ${t('w_once')}` : ''}${r.year ? ` (${r.year})` : ''}`];
  }
  function paper(r: FactRow): string[] {
    const langs = (r.translate as TeachLang[] | null) ?? [];
    return [
      t(r.required === false ? 'w_if_any' : 'w_must'), r.apostille ? t(`w_apostille_${r.apostille as 'yes'}`) : '', langs.length ? t('w_translate', { x: list(langs.map(f.teach), 'w_or') }) : '',
      r.original ? t(`w_original_${r.original as 'yes'}`) : '', r.later ? t('w_later') : '', r.direct ? t('w_direct') : '',
    ];
  }

  /** The row as a name and what stands beside it. Everything somebody confirms with it is in there. */
  function words(table: FactTable, r: FactRow, { country = '', courses = {} }: Around = {}): Words {
    const unsaid = r.said === false;
    const told = (): string[] => {
      switch (table) {
        case 'accreditations': {
          const [a, b] = [r.valid_from as string | null, r.valid_until as string | null];
          const day = calendar();
          return [topic(table, r), a && b ? t('w_valid', { x: day.range(a, b) }) : a ? t('w_valid_from', { x: day.at(a) }) : b ? t('w_valid_until', { x: day.at(b) }) : '', r.number ? t('w_number', { x: r.number as string }) : ''];
        }
        case 'programs': return [topic(table, r), f.level(r.level as Level), list(((r.teach as TeachLang[] | null) ?? []).map(f.inLang), 'w_and'), r.months ? t('w_months', { n: r.months as number }) : ''];
        case 'intakes': return [topic(table, r), ...dates(r)];
        case 'admission_requirements':
          return [requirement(r, country), r.mandatory === false ? t('soft') : '', r.foundation ? t('w_foundation') : '', r.group ? t('w_group', { x: r.group as string }) : '', r.kind === 'education' ? t(r.expected === true ? 'w_expected_yes' : r.expected === false ? 'w_expected_no' : 'w_expected_unsaid') : ''];
        case 'language_routes': return [route(r), r.to_start ? t('w_to_start') : '', r.only ? t('w_only') : '', r.course ? t('w_course', { x: courses[r.course as string] ?? (r.course as string) }) : ''];
        case 'tuition_fees': return [topic(table, r), ...fee(r)];
        case 'scholarships': return [topic(table, r), r.covers ? t(`w_covers_${r.covers as 'full'}`) : ''];
        case 'required_documents': return [topic(table, r), ...paper(r)];
        case 'country_visa_rules': return [topic(table, r), r.amount !== null && r.amount !== undefined ? f.money(r.amount as number, r.currency as string) : '', (r.levels as Level[] | null)?.length ? t('w_levels', { x: list((r.levels as Level[]).map((x) => small(f.level(x)))) }) : ''];
      }
    };
    const [name, ...rest] = unsaid ? [topic(table, r), t('w_unsaid')] : told();
    const note = r.note as Text3 | null;
    const missing = note ? LANGS.filter((l) => !own(note, l)) : [];
    return {
      about: t(table), name, value: rest.filter(Boolean).join(', '),
      more: table === 'programs' && !unsaid ? (['fields', 'majors', 'method', 'apply_url', 'code'] as const).map((k): [string, string] => [field(table, k), value(table, k, r)]).filter(([, v]) => v) : [],
      scope: f.upper([r.term && table !== 'intakes' ? t('w_only_term', { term: f.term(r.term as string) }) : '', r.citizenship ? t('w_only_citizens', { country: f.country(r.citizenship as string) }) : ''].filter(Boolean).join(', ')),
      note: f.text(note), lacks: missing.length ? t('w_untranslated', { x: missing.map((l) => t(`l_${l}`)).join(', ') }) : '', unsaid,
    };
  }
  /** The same in one line: "Tuition: 4,300,000 KRW a semester (2027), only for studies from March 2027". */
  function line(table: FactTable, r: FactRow, around?: Around): string {
    const w = words(table, r, around);
    return `${w.name}${w.value ? `: ${w.value}` : ''}${w.scope ? `, ${small(w.scope)}` : ''}`;
  }

  // --- from one version to the next -------------------------------------------

  const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  /** What is different, field by field; a fact of another kind, or one the page no longer says, is told as a whole. */
  function changes(table: AnyTable, was: FactRow, now: FactRow, around?: Around): Change[] {
    if (isFact(table) && ((was.said === false) !== (now.said === false) || was.kind !== now.kind)) return [{ key: 'row', label: t(table), was: line(table, was, around), now: now.said === false ? t('now_unsaid') : line(table, now, around) }];
    return Object.entries(specOf(table, now.kind)).flatMap(([k, s]): Change[] => {
      if (k === 'said' || same(was[k], now[k])) return [];
      const label = field(table, k, now.kind);
      if (s.kind !== 'text3') return [{ key: k, label, was: k === 'citizenship' && !was[k] ? t('everybody') : value(table, k, was), now: k === 'citizenship' && !now[k] ? t('everybody') : value(table, k, now) }];
      const [a, b] = [texts(was[k]), texts(now[k])];
      return LANGS.filter((l) => own(a, l) !== own(b, l)).map((l) => ({ key: `${k}.${l}`, label: `${label} (${t(`l_${l}`)})`, was: own(a, l), now: own(b, l) }));
    });
  }

  // --- what is wrong ------------------------------------------------------------

  /** 'closes:order' → "It closes before it opens. Check the days." */
  function problem(table: AnyTable, code: string, row: FactRow | Raw = {}): { key: string; label: string; text: string } {
    const [k, what] = code.split(':');
    const s = specOf(table, row.kind)[k];
    const test = TESTS[row.test as TestKey];
    const range = { min: f.num(s?.min ?? 0), max: f.num(s?.max ?? 0) };
    const late = k === 'closes' && what === 'order' && !(row.opens && (row.opens as string) > (row.closes as string));
    const text =
      what === 'score' && test ? t('x_score', { test: f.test(row.test as TestKey), min: score(row.test, test.min), max: score(row.test, test.max), step: f.num(test.step, 1) })
      : (late && t('x_closes:late')) || word([`x_${String(row.kind)}.${code}`, `x_${code}`]) || (what === 'invalid' && s ? word([`x_${s.kind}`], range) : '') || (what === 'required' && s && ['one', 'many', 'month'].includes(s.kind) ? t(s.kind === 'many' ? 'x_choose_some' : 'x_choose') : '') || word([`x_${what}`]) || t('x_invalid');
    return { key: k, label: k === 'source_id' ? t('f_source') : field(table, k, row.kind), text };
  }
  const refusal = (why: Refusal) => t(`why_${why}`);

  // --- how it stands --------------------------------------------------------------

  function standing(x: Dated & Pick<DataFact, 'row' | 'checked_by' | 'replaces_id'> & Partial<Pick<DataFact, 'auto'>>, today = tashkentToday()): Standing {
    const day = x.checked_at ? f.day(x.checked_at) : '';
    const by = (one: 'on_day' | 'checked') => (!day ? '' : x.checked_by ? t(`${one}_by`, { day, name: x.checked_by }) : t(one, { day }));
    const compared = t(x.auto ? 'compared_auto' : 'compared', { day });
    switch (x.state) {
      case 'draft':
        return x.replaces_id
          ? { text: t('s_change'), detail: t('s_change_text'), tone: 'warn', icon: 'pencil-simple' }
          : { text: t(x.row.said === false ? 's_unsaid_draft' : 's_draft'), detail: t('s_draft_text'), tone: 'warn', icon: 'pencil-simple' };
      case 'outdated': {
        const why = isOver(x, today) ? t('term_over', { term: f.term(x.row.term as string) }) : day && isOld({ state: 'confirmed', checked_at: x.checked_at }, today) ? compared : t('marked_old');
        return { text: t('s_outdated'), detail: why, tone: 'bad', icon: 'calendar-x' };
      }
      default: {
        const last = endOf(x, today);
        if (last) return { text: t(last < today ? 's_ended' : 's_ends'), detail: t('until_day', { day: f.day(last) }), tone: last < today ? 'bad' : 'warn', icon: last < today ? 'calendar-x' : 'clock-countdown' };
        if (isOld(x, today)) return { text: t(hasNoDays(x) ? 's_again' : 's_soon'), detail: compared, tone: 'warn', icon: 'clock-countdown' };
        if (x.auto) return x.state === 'confirmed' ? { text: t('s_auto'), detail: t('s_auto_text', { day }), tone: 'plain', icon: 'gear' } : { text: t('s_unknown'), detail: t('auto_unsaid_text', { day }), tone: 'off', icon: 'gear' };
        return x.state === 'confirmed' ? { text: t('s_confirmed'), detail: by('on_day'), tone: 'ok', icon: 'check-circle' } : { text: t('s_unknown'), detail: by('checked'), tone: 'off', icon: 'question' };
      }
    }
  }

  return {
    t, f, say, words, line, field, hint, option, value, changes, problem, refusal, standing,
    /** "Fees" */
    all: (table: FactTable) => t(`all_${table}`),
    drafted: (by: DataFact['drafted_by']) => t(`by_${by}`),
    list,
  };
}
export type RowWords = ReturnType<typeof makeWords>;
export function useWords(): RowWords {
  const { lang } = useApp();
  return useMemo(() => makeWords(lang), [lang]);
}
/** Which of the fields every fact has this table uses. */
export const extrasOf = (table: FactTable) => EXTRA.filter((k) => (k !== 'term' || !!spec(table).term) && (k !== 'citizenship' || !!spec(table).citizenship));
