// What the rules have found, as sentences (the words are in i18n/judge.ts). One place for all screens:
// the list, the card, the application and our staff read the same thing about the same programme.
import { useMemo } from 'react';
import type { Fact, Intake, Proof, Source, University } from '../shared/catalog';
import { isAuto, isStale } from '../shared/catalog';
import { tashkentToday } from '../shared/dates';
import { EXAM_SITES } from '../shared/exams';
import { lacking, metBefore, reasons } from '../shared/find';
import { conditionOf, type Check, type Judged, type Step } from '../shared/judge';
import { anyScore, scoreText, TESTS, type DocType, type Lang, type Section, type TestKey } from '../shared/names';
import { gradePercent, SCALES, type Cert, type Question, type Scale } from '../shared/profile';
import { certEnds, isSilent } from '../shared/rounds';
import { useApp, makeFmt } from './context';
import { translator } from './i18n';
import { common } from './i18n/common';
import { judge } from './i18n/judge';

/** Something to do: `to` is a page of the app, `href` one outside; `label` is what the link says. */
export interface Act {
  kind: Step['kind'];
  title: string;
  text: string;
  to?: string;
  href?: string;
  label?: string;
}
/** Where a fact comes from and how far it can be trusted. */
export interface Told {
  text: string;
  /** solid – confirmed lately; old – confirmed, but too long ago; before – confirmed for another intake; open – not determined. */
  state: 'solid' | 'old' | 'before' | 'open';
  href: string | null;
  /** 'Official page' */
  link: string;
}
type Where = Pick<University, 'sources' | 'website' | 'country'> & Partial<Pick<University, 'slug'>>;

/** The questionnaire, opened at one question; it leads back to the page that lacked the answer. */
export const askFor = (q: Question) => `/study/answers?${new URLSearchParams({ q, ...(typeof location === 'undefined' ? {} : { next: location.pathname + location.search }) })}`;
const TELLING: Check['key'][] = ['language', 'grade', 'exam', 'funds', 'window', 'education'];
/** Met on a condition (group b). */
const ON_CONDITION: (Check['why'] | undefined)[] = ['interview', 'own_exam', 'conditional', 'course'];
/** Not "cV" and not "iELTS". */
export const small = (s: string) => (/^.\p{Lu}/u.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));

/**
 * A remark that has to say by itself what it is about, as its name and the rest: the first sentence names it or, where
 * that is long, what stands before its colon. Without a name ('') only the whole of it tells.
 */
export function named(note: string): [name: string, rest: string] {
  const text = note.trim();
  const [, first, rest = ''] = /^(.+?)[.!](?:\s+(.+))?$/s.exec(text) ?? [text, text];
  if (first.length <= 100) return [first, rest];
  const [, head, more = ''] = /^([^:;]{34,100})[:;]\s+(.+)$/s.exec(text) ?? [];
  return head ? [head, more.charAt(0).toUpperCase() + more.slice(1)] : ['', text];
}
/** Its name alone, as a sentence; the whole of it where it has none. */
const heading = (note: string) => (named(note)[0] ? `${named(note)[0]}.` : note.trim());

/** Somebody has entered these days, but nobody has compared them: they may be out already. */
export const isUnseen = (c: Pick<Check, 'key' | 'why' | 'doubt'>) => c.key === 'window' && c.why === 'doubt' && c.doubt === 'unchecked';
/** The same of an intake itself. */
export const isUnseenIntake = (i: Intake) => isSilent(i) && i.proof.state === 'unknown' && !i.proof.at;
/** Only what may come or not is still ahead: then nothing leads «through» it. */
const onlyMaybe = (checks: Check[] = []) => { const ahead = checks.filter((c) => c.state === 'way'); return ahead.length > 0 && ahead.every((c) => c.maybe) ? ahead[0] : undefined; };
/** On another scale than the one the page names, and below it however one converts. */
export function looksLow(c: Check): boolean {
  const both = (n: number, scale: Scale) => [gradePercent(n, scale) ?? 0, (n / SCALES[scale].max) * 100];
  return c.key === 'grade' && c.why === 'near' && !!c.own && !!c.scale && Math.max(...both(c.have!, c.own)) < Math.min(...both(c.need!, c.scale));
}

export function makeSay(lang: Lang) {
  const t = translator<typeof judge & typeof common>(lang, judge, common);
  const f = makeFmt(lang);
  const usd = (n: number) => f.money(Math.round(n), 'USD');
  const papers = (docs: DocType[] = []) => docs.map((d) => small(f.doc(d))).join(', ');
  const held = (c: Cert) => f.result(c.test, c.score);
  const any = (c: Pick<Check, 'test' | 'need'>) => !!c.test && c.need !== undefined && anyScore(c.test, c.need);
  const wanted = (c: Check) => (any(c) ? f.test(c.test!) : c.test && c.need !== undefined ? f.result(c.test, c.need) : '');
  /** 'in English' */
  const within = (c: Pick<Check, 'lang'>) => (c.lang ? f.inLang(c.lang) : '');
  const money = (c: Check) => `${f.money(c.need!, c.currency!)}${c.usd && c.currency !== 'USD' ? ` (${f.usd(c.usd)})` : ''}`;

  function parts(test: TestKey, list: Partial<Record<Section, number>>, keys = Object.keys(list) as Section[]) {
    const all = keys.map((k) => list[k]!);
    if (keys.length === 4 && all.every((n) => n === all[0])) return t('w_each', { n: scoreText(test, all[0], lang) });
    return keys.map((k) => `${small(f.section(k))} ${scoreText(test, list[k]!, lang)}`).join(', ');
  }
  /** "…, taken on 1 January 2025 or later, at most 24 months old on the day of applying" */
  function recent(c: Pick<Check, 'since' | 'months'>, x: string): string {
    const since = c.since ? t('w_since', { x, day: f.day(c.since) }) : x;
    return c.months ? t('w_months', { x: since, n: c.months }) : since;
  }
  /** One way to show the language: "IELTS 6.0 or higher (each part at least 5.5)", "An interview in English, online" */
  function way(c: Pick<Check, 'route' | 'test' | 'need' | 'parts' | 'lang' | 'place' | 'since' | 'months'>): string {
    const at = c.place ? `, ${t(c.place)}` : '';
    const l = c.lang ? f.teach(c.lang) : '';
    const x = c.test && c.need !== undefined ? f.result(c.test, c.need) : '';
    switch (c.route) {
      case 'certificate': return recent(c, c.parts ? t('w_parts', { x, parts: parts(c.test!, c.parts) }) : any(c) ? t('w_any_score', { x: f.test(c.test!) }) : t('w_certificate', { x }));
      case 'own_exam': return t('w_own_exam', { lang: l }) + at;
      case 'interview': return f.upper(t('w_interview', { in: within(c) })) + at;
      case 'moi': return t('w_moi', { in: within(c) });
      case 'conditional': return x ? t('w_conditional_test', { x: recent(c, x) }) : t('w_conditional', { lang: l });
      case 'none': return t('w_none');
      default: return t('w_any');
    }
  }

  /** It holds on, and only gets too old for this page. */
  const ages = (c: Check) => c.why === 'cert_ends' && certEnds(c.cert!) !== c.day;

  /** What the page asks for. */
  function need(c: Check, j?: Pick<Judged, 'intake'>, country = ''): string {
    const known = c.need !== undefined;
    const where = country ? f.country(country) : '';
    // An old rule is still told as what it was.
    const why = c.was ?? c.why;
    switch (c.key) {
      case 'accreditation': return t('n_accreditation');
      case 'window': return j?.intake ? t('n_window_term', { term: f.term(j.intake.term) }) : t('n_window');
      case 'papers': return t('n_papers');
      case 'education': return t(why === 'foundation' ? 'n_foundation' : why === 'lyceum' ? 'n_lyceum' : `n_${c.degree ?? 'school'}`);
      case 'ordinary': return t('n_ordinary');
      case 'grade': return known ? t('n_grade', { x: f.mark(c.need!, c.scale!) }) : t(why === 'fine' ? 'n_grade_none' : 'n_grade_unknown');
      case 'years': return known ? t('n_years', { n: c.need! }) : t('n_years_unknown');
      case 'foreign': return why === 'doubt' ? t('n_foreign_unknown') : t(why === 'parents' || c.question === 'parents' || c.parents ? 'n_foreign_parents' : 'n_foreign', { country: where });
      case 'funds': return known ? t('n_funds', { x: money(c) }) : t('n_funds_unknown');
      case 'age':
        return known && c.most !== undefined ? t('n_age', { a: c.need!, b: c.most }) : known ? t('n_age_min', { a: c.need! }) : c.most !== undefined ? t('n_age_max', { b: c.most }) : t('n_age_unknown');
      case 'gap': return c.most !== undefined ? t('n_gap', { n: c.most }) : t('n_gap_unknown');
      case 'work': return known ? t('n_work', { n: c.need! }) : t('n_work_unknown');
      case 'exam': return c.test ? recent(c, t(any(c) ? 'w_any_score' : 'w_certificate', { x: wanted(c) })) : t('n_exam_unknown');
      case 'ahead': return !c.form ? t('n_ahead') : t(`n_${c.maybe ? 'maybe' : 'ahead'}_${c.form}`) + (c.place ? `, ${t(c.place)}` : '');
      case 'complete': return t('n_complete');
      case 'other': return c.transfer ? t('n_transfer') : named(f.text(c.note))[0] || t('n_other');
      case 'language': return c.route ? way(c) : t('n_language');
    }
  }

  /** Why we do not rely on what the catalog says. */
  const doubt = (c: Pick<Check, 'doubt' | 'proof'>) =>
    c.doubt === 'unsaid' ? (c.proof?.at ? t(isAuto(c.proof) ? 'auto_unsaid' : 'unsaid', { day: f.day(c.proof.at) }) : t('unsaid_there')) : c.doubt === 'old' ? f.upper(told(c.proof).text) : t('unchecked');

  /** How it stands with this person; '' where there is nothing to add. `unsure`: what they have answered with «I don't know». */
  function have(c: Check, unsure: Question[] = []): string {
    const day = f.day(c.day);
    const year = c.year ?? '';
    if (isUnseen(c)) return t('h_dates_unchecked');
    if (c.transfer) return t('h_transfer');
    switch (c.why) {
      case 'doubt': return c.key === 'papers' && !c.doubt ? '' : doubt(c);
      case 'last': return have({ ...c, state: 'met', why: c.was! }, unsure);
      case 'untold': return t(c.question && unsure.includes(c.question) ? 'h_unsure' : 'h_untold');
      case 'fine': case 'below': case 'above': case 'near':
        if (c.have === undefined) return c.key === 'education' || c.key === 'papers' ? t('h_done') : '';
        switch (c.key) {
          case 'grade': return t(looksLow(c) ? 'h_grade_low' : c.why === 'near' ? 'h_grade_near' : 'h_grade', { x: f.mark(c.have, c.own ?? c.scale!) });
          case 'years': return t('h_years', { n: c.have });
          case 'funds': return c.why === 'below' || c.later ? t(c.later ? 'h_money_later' : 'h_money_low', { x: usd(c.have), y: usd(c.usd! - c.have) }) : c.why === 'near' ? t('h_money_near', { x: usd(c.have) }) : t('h_money', { x: usd(c.have) });
          case 'age': return t('h_age', { n: c.have });
          case 'gap': return c.have ? t('h_gap', { n: c.have }) : t('h_no_gap');
          case 'work': return c.have ? t('h_work', { n: c.have }) : t('h_no_work');
          default: return '';
        }
      case 'open': case 'opens': case 'opens_unknown': case 'soft_passed': return t(`h_${c.why}`, { day });
      case 'last_day': return t('h_last_day');
      case 'rolling': case 'closes_unknown': case 'no_dates': case 'after_course': return t(`h_${c.why}`);
      case 'closed': return day ? t('h_closed', { day }) : t('h_closed_no_day');
      case 'to_prepare': return t('h_to_prepare', { list: papers(c.docs) });
      case 'too_late': return t(c.post ? 'h_too_late_post' : 'h_too_late', { day, list: papers(c.docs) });
      case 'post_late': return [t(c.marked ? 'h_posted_late' : c.post ? 'h_post_late' : 'h_post_late_close', { day }), ...(c.docs?.length ? [t('h_to_prepare', { list: papers(c.docs) })] : [])].join('. ');
      case 'expected': return t(c.state === 'ask' ? 'h_expected_ask' : 'h_expected', { year });
      case 'expected_no': case 'finish_first': return t(`h_${c.why}`, { year });
      case 'degree_first': case 'lyceum': return c.course ? t('h_year') : t(`h_${c.why}`);
      case 'foundation':
        if (c.key === 'years' && !c.course) return t(c.state === 'ask' ? 'h_years_foundation_ask' : 'h_years_foundation', { n: c.have! });
        return t(c.course ? 'h_year' : c.state === 'ask' ? 'h_foundation_ask' : 'h_foundation');
      case 'extern': return t('h_extern');
      case 'cert': return day ? t('h_cert_until', { x: held(c.cert!), day }) : t('h_cert', { x: held(c.cert!) });
      case 'cert_low': case 'cert_parts_untold': case 'cert_day_untold': case 'cert_other': return t(`h_${c.why}`, { x: held(c.cert!) });
      case 'cert_ends': return t(ages(c) ? 'h_cert_ages' : 'h_cert_ends', { x: held(c.cert!), day });
      case 'cert_ended': case 'cert_old': return t(`h_${c.why}`, { x: held(c.cert!), day });
      case 'cert_part_low': {
        const low = (Object.keys(c.parts ?? {}) as Section[]).filter((k) => (c.cert!.sections?.[k] ?? Infinity) < c.parts![k]!);
        return t('h_cert_part_low', { x: held(c.cert!), parts: parts(c.test!, c.cert!.sections ?? {}, low) });
      }
      case 'level_only': return t('h_level_only', { x: held(c.cert!), y: wanted(c) });
      case 'course_first': return t('h_course_first', { x: f.text(c.name), y: brief(c.blocker!) });
      case 'onsite': case 'onsite_no': return t(`h_${c.why}`);
      case 'cert_none': case 'own_exam': case 'interview': case 'interview_no': case 'moi': case 'moi_no': case 'conditional': case 'lang_none': case 'course': return c.maybe ? '' : t(c.key === 'ahead' ? 'h_ahead' : `h_${c.why}`);
      case 'not_asked': return '';
      case 'citizen': return t('h_citizen_there');
      case 'parents': return c.state === 'ask' ? t('h_parents') : '';
      case 'cert_course': return t(TESTS[c.cert!.test].course ? 'h_cert_course' : 'h_cert_only', { x: held(c.cert!) });
      case 'note': return t('h_read');
      case 'agreed': case 'refused': return t(`h_${c.why}`);
    }
  }

  /** The same in a few words, for a list. */
  function brief(c: Check): string {
    const l = c.lang ? f.teach(c.lang) : '';
    const topic = small(c.key === 'language' ? t('n_language') : c.key === 'education' ? t('n_education') : c.key === 'ordinary' ? t('s_ordinary') : c.key === 'window' ? t('n_window') : need({ ...c, need: undefined, most: undefined, test: undefined, why: 'doubt', was: undefined }));
    if (c.key === 'complete') return t('s_not_all');
    if (isUnseen(c)) return t('s_dates_unchecked');
    if (c.transfer) return small(t('n_transfer'));
    if (c.why === 'last') return t('s_last', { term: f.term(c.proof!.term!) });
    if (c.why === 'doubt') return t(c.doubt === 'old' ? 's_old' : 's_unknown', { x: topic });
    if (c.why === 'untold') return t('s_untold', { x: c.question === 'parents' ? t('s_parents') : topic });
    if (c.why === 'cert_ended' || c.why === 'cert_old') return t(c.why === 'cert_old' ? 's_too_old' : 's_ended', { x: wanted(c) });
    if (c.why === 'note') return t('s_fit');
    if (c.why === 'refused') return t('s_unfit');
    if (c.why === 'onsite' || c.why === 'onsite_no') return t(`s_${c.why}`);
    if (c.why === 'course_first') return t('s_course_first', { y: brief(c.blocker!) });
    switch (c.key) {
      case 'window':
        return c.why === 'open' ? t('s_open', { day: f.day(c.day) }) : c.why === 'rolling' ? t('s_rolling') : c.why === 'opens' ? t('s_opens', { day: f.day(c.day) }) : c.why === 'closed' ? t('s_closed') : c.why === 'no_dates' ? t('s_no_dates') : c.why === 'last_day' ? t('s_last_day') : small(have(c));
      case 'papers': return c.why === 'post_late' ? t('s_post_late') : t('s_papers', { n: c.docs?.length ?? 0 });
      case 'education': return c.state === 'met' ? (c.why === 'expected' ? small(have(c)) : t(`s_${c.degree ?? 'school'}`)) : small(c.why === 'expected' ? have(c) : need(c));
      case 'grade': return c.state === 'met' ? (c.have === undefined ? t('s_grade_none') : t('s_grade', { x: f.mark(c.have, c.own ?? c.scale!) })) : c.why === 'near' ? t('s_grade_ask') : t('s_grade_need', { x: f.mark(c.need!, c.scale!) });
      case 'funds': return c.state === 'met' ? t('s_funds') : c.later ? t('s_funds_later', { x: small(need(c)) }) : small(need(c));
      case 'ahead': return c.maybe ? t(`s_maybe_${c.form!}`) : small(need(c));
      case 'ordinary': return t('s_ordinary');
      case 'foreign': return t(c.why === 'parents' ? 's_foreign_parents' : 's_foreigners');
      case 'exam': return c.state === 'met' ? t('s_cert', { x: held(c.cert!) }) : wanted(c);
      case 'language':
        switch (c.why) {
          case 'cert': return t('s_cert', { x: held(c.cert!) });
          case 'interview': case 'interview_no': return t('s_interview', { in: within(c) });
          case 'own_exam': return t('s_own_exam', { lang: l });
          case 'conditional': case 'course': return t('s_conditional');
          case 'not_asked': return t('s_none');
          case 'moi': case 'moi_no': return t('s_moi', { in: within(c) });
          default: return c.test ? wanted(c) : small(way(c));
        }
      default: return small(need(c));
    }
  }

  /** The ways to show the language in a few words, whoever reads them, after the words "Proof of language": "IELTS 5.5 or an interview in English". */
  function asks(ways: Check[]): string {
    const known = ways.filter((w) => w.route !== 'any' && (w.why !== 'doubt' || w.doubt === 'old'));
    if (known.some((w) => w.route === 'none')) return t('s_not_needed');
    const why = { own_exam: 'own_exam', interview: 'interview', moi: 'moi', conditional: 'conditional', none: 'not_asked', certificate: 'cert_none', any: 'doubt' } as const;
    const said = [...new Set(known.map((w) => brief({ ...w, why: why[w.route ?? 'any'] })))];
    const last = said.pop() ?? t('unknown');
    return said.length ? said.join(', ') + t('s_or') + last : last;
  }

  /** One question for the institution, as the end of the sentence "Find out …". */
  function question(c: Check): string {
    if (c.state === 'never' || c.why === 'refused' || c.why === 'extern') return t('a_exception');
    if (c.why === 'last') return t('a_last', { term: f.term(c.proof!.term!) });
    if (c.why === 'onsite_no') return t('a_onsite');
    if (c.why === 'level_only') return t('a_level', { x: held(c.cert!), y: wanted(c) });
    switch (c.key) {
      case 'window': return t(c.why === 'soft_passed' ? 'a_window_late' : c.why === 'last_day' ? 'a_window_hour' : 'a_window');
      case 'education': return t(c.why === 'expected' ? 'a_expected' : c.why === 'foundation' ? 'a_foundation' : 'a_education');
      case 'grade': return t(looksLow(c) ? 'a_grade_low' : c.why === 'near' ? 'a_grade_near' : 'a_grade');
      case 'years': return c.why === 'foundation' ? t('a_years_foundation') : c.have !== undefined ? t('a_years', { n: c.have }) : t('a_years_unknown');
      case 'language': return c.why === 'cert_other' ? t('a_cert', { x: held(c.cert!) }) : c.why === 'cert_ends' ? t(ages(c) ? 'a_cert_ages' : 'a_cert_ends', { x: held(c.cert!) }) : t(c.route && c.route !== 'any' ? 'a_language' : 'a_language_any');
      case 'exam': return c.why === 'cert_other' ? t('a_cert', { x: held(c.cert!) }) : c.why === 'cert_ends' ? t(ages(c) ? 'a_cert_ages' : 'a_cert_ends', { x: held(c.cert!) }) : t('a_exam');
      case 'funds': return t(c.later ? 'a_funds_later' : c.why === 'near' ? 'a_funds_near' : 'a_funds');
      case 'foreign': return t(c.why === 'parents' ? 'a_parents' : 'a_foreign');
      case 'accreditation': case 'complete': return t('a_complete');
      default: return t(`a_${c.key}`);
    }
  }

  const sourceOf = (p: Proof | null | undefined, sources: Source[] = []) => (p && p.src >= 0 ? sources[p.src] : undefined);

  /** What there is to do next, and where. */
  function act(s: Step, u?: Where): Act {
    const c = s.checks[0] as Check | undefined;
    const l = c?.lang ? f.teach(c.lang) : '';
    const page = c && sourceOf(c.proof, u?.sources);
    const open = page || u ? { href: page?.url ?? u!.website, label: t('t_open_page') } : {};
    const make = (title: string, text = '', more: Partial<Act> = {}): Act => ({ kind: s.kind, title: f.upper(title), text, ...more });
    switch (s.kind) {
      case 'apply': return make(t('t_apply'));
      case 'papers': return c?.why === 'post_late' ? make(t('t_post_late'), `${have(c)}.`, open) : make(t('t_papers', { n: s.docs?.length ?? 0 }), c?.why === 'too_late' ? have(c) : `${f.upper(papers(s.docs))}`);
      case 'tell': return make(t(`q_${s.question!}`), '', { to: askFor(s.question!), label: t('t_answer') });
      case 'certificate': {
        const site = c!.test && EXAM_SITES[c!.test];
        // Other certificates that would do as well.
        const also = (c!.ways ?? []).filter((w) => w.route === 'certificate' && w.test !== c!.test && w.state === 'lack').map((w) => way(w));
        const text = [c!.why === 'cert_none' ? '' : `${have(c!)}.`, also.length ? t('t_or', { list: also.join('; ') }) : ''].filter(Boolean).join(' ');
        return make(c!.why === 'cert_ended' || c!.why === 'cert_old' ? t('t_certificate_new', { x: f.test(c!.test!) }) : t(TESTS[c!.test!].course ? 't_course' : any(c!) ? 't_any_score' : 't_certificate', { x: wanted(c!) }), text, site ? { href: site, label: t('t_exam_site') } : {});
      }
      case 'learn': return make(t('t_learn', { lang: l }), t('t_learn_text', { way: small(way(c!)) }));
      case 'practise': return make(t('t_practise', { in: within(c!) }), c!.place ? `${way(c!)}.` : '');
      case 'letter': return make(t('t_letter', { in: within(c!) }), t('t_letter_text'));
      case 'finish': return c!.transfer ? make(t('t_transfer'), `${have(c!)}.`) : c!.why === 'degree_first' ? make(t('t_degree', { x: small(need(c!)) })) : make(t('t_finish'), c!.year ? t('t_finish_text', { year: c!.year }) : '');
      case 'foundation': return make(t('t_foundation'), t('t_foundation_text'), { to: `/study?levels=foundation${u ? `&countries=${u.country}` : ''}`, label: t('t_find_years') });
      case 'grade': return make(t('t_grade', { x: f.mark(c!.need!, c!.scale!) }), `${have(c!)}.`);
      case 'funds': return make(t('t_funds', { x: money(c!) }), `${have(c!)}.`);
      case 'work': return make(t('t_work', { n: c!.need! }), `${have(c!)}.`);
      case 'course': return make(t('t_course_first', { x: f.text(c!.name) }), `${have(c!)}.`, u?.slug ? { to: `/u/${u.slug}/${c!.course}`, label: t('t_open_course') } : open);
      case 'ask_them': {
        // These days are not theirs to tell: they may stand on the page already.
        if (s.checks.every(isUnseen)) return make(t('t_dates'), t('t_dates_text'), open);
        const text = t('t_ask_text', { list: [...new Set(s.checks.map(question))].join('; ') });
        return make(t('t_ask'), s.checks.some((x) => x.doubt === 'unsaid') ? `${text} ${t('t_ask_unsaid')}` : text, open);
      }
      case 'read': return make(s.checks.length > 1 ? t('t_read_n', { n: s.checks.length }) : t('t_read'), s.checks.map((x) => [x.why === 'onsite' && t('t_read_onsite', { x: x.key === 'language' ? f.upper(way(x)) : need(x) }), x.note && heading(f.text(x.note))].filter(Boolean).join(' ')).join(' '), open);
      case 'wait': return make(t('t_wait'), `${t('h_opens', { day: f.day(s.day) })}.`);
      case 'next_round': return make(t('t_next_round'), `${have(c!)}. ${t('t_next_round_text')}`, open);
    }
  }

  /** What the conditions of group b mean once they have applied. */
  function after(j: Judged): string {
    const all = j.checks.filter((x) => x.state === 'way').map((c) => (c.key === 'ahead' ? t(`then_${c.maybe ? 'maybe' : 'ahead'}_${c.form!}`) : t(`then_${conditionOf(c)}`, { in: within(c), lang: c.lang ? f.teach(c.lang) : '' })));
    return [...new Set(all)].join(' ');
  }

  /** The source of a fact and the day of the last look, as one line. */
  function told(p: Proof | null | undefined, sources: Source[] = [], term?: Fact['term'], today = tashkentToday()): Told {
    const s = sourceOf(p, sources);
    const base = { href: s?.url ?? null, link: t(s ? (s.kind === 'official' ? 'source' : s.kind === 'other' ? 'other_page' : s.kind) : 'source') };
    if (!p || p.state === 'unknown') return { ...base, state: 'open', text: p?.at ? t(isAuto(p) ? 'auto_unsaid' : 'unsaid', { day: f.day(p.at) }) : t('unchecked') };
    if (p.term) return { ...base, state: 'before', text: t(isAuto(p) ? 'auto_other_term' : 'other_term', { term: f.term(p.term), day: f.day(p.at) }) };
    if (isStale(p, today)) return { ...base, state: 'old', text: term && term <= today.slice(0, 7) ? t('old_term', { term: f.term(term) }) : t(isAuto(p) ? 'auto_old' : 'old', { day: f.day(p.at) }) };
    return { ...base, state: 'solid', text: t(isAuto(p) ? 'auto_checked' : 'checked', { day: f.day(p.at) }) };
  }

  return {
    t, f, need, have, way, brief, asks, act, told, question, money,
    /** What a year costs, as found (shared/find.ts): "≈ $3,200 a year", "Free to ≈ $3,200 a year", "No tuition fee". */
    price: (p: { min: number; max: number } | null) =>
      !p ? t('no_price') : !p.max ? t('no_tuition') : `${p.min ? f.usd(p.min, p.max) : t('price_upto', { x: f.usd(p.max) })} ${t('per_year')}`,
    /** "Why it fits", a few words each; first what is special about this one. `but`: what already stands beside it. */
    fits: (j: Judged, but: Check['key'][] = []) => {
      const term = metBefore(j);
      if (term) return [t('s_all_last', { term: f.term(term) }), ...j.checks.filter((c) => c.why === 'last' && ON_CONDITION.includes(c.was)).map((c) => brief({ ...c, why: c.was! }))];
      // What may come or not is no reason: the verdict and the requirements say it.
      return reasons(j).filter((c) => !c.maybe && !but.includes(c.key)).sort((a, b) => TELLING.indexOf(a.key) - TELLING.indexOf(b.key)).map(brief);
    },
    /** "What is missing", a few words each. */
    lacks: (j: Judged) => {
      const list = lacking(j).filter((c) => j.group !== 'no' || c.state === 'never');
      // Neither the days nor the requirements of the next intake are out: that is one thing, not one for each of them.
      const both = list.some((c) => c.why === 'last') && list.some((c) => c.why === 'no_dates');
      return [...new Set(list.filter((c) => !both || c.why !== 'last').map((c) => (both && c.why === 'no_dates' ? t('s_no_round') : brief(c))))];
    },
    acts: (j: Judged, u?: Where) => j.steps.map((s) => (s.kind === 'apply' && j.via ? { ...act(s, u), text: after(j) } : act(s, u))),
    /** "You can apply now", "Through an interview", "2 steps left" */
    verdict: (j: Verdict) => {
      const maybe = j.group === 'b' ? onlyMaybe(j.checks) : undefined;
      if (maybe) return t(`via_maybe_${maybe.form!}`);
      // One that is sure to come is named before one that is only possible.
      const via = j.group === 'b' && conditionFirst(j);
      return via ? t(`via_${via}`) : j.group === 'c' ? t('c_steps', { n: j.steps.length }) : t(j.group);
    },
  };
}
export type Verdict = Pick<Judged, 'group' | 'via' | 'steps'> & Partial<Pick<Judged, 'checks'>>;
const conditionFirst = (j: Verdict) => { const sure = j.checks?.find((c) => c.state === 'way' && !c.maybe); return sure ? conditionOf(sure) : j.via; };
export type Say = ReturnType<typeof makeSay>;
export function useSay(): Say {
  const { lang } = useApp();
  return useMemo(() => makeSay(lang), [lang]);
}
