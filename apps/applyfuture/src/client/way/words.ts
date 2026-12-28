// What is known of a person, what a text left open and where a university stands, in words.
import type { Check, Step } from '../../shared/judge';
import type { Cert, Profile } from '../../shared/profile';
import type { Ask, Fact } from '../../shared/tell';
import { onCondition, type LevelWays, type UniversityWay } from '../../shared/ways';
import type { CatalogUniversity } from '../../shared/types';
import { useFmt, useT } from '../context';
import { answers, asked } from '../i18n/answers';
import { way } from '../i18n/way';
import { isUnseen, looksLow, small, useSay } from '../say';
import type { Chip } from './facts';

/** The name of one piece of what somebody told. */
export function useChipText() {
  const t = useT(way);
  const q = useT(answers);
  const f = useFmt();
  const usd = (n: number | null) => f.money(n ?? 0, 'USD');
  const cert = (c: Cert) => (c.date ? t('c_taken', { x: f.result(c.test, c.score), day: f.day(c.date) }) : c.when ? t('c_taken', { x: f.result(c.test, c.score), day: c.when.length === 4 ? c.when : f.term(c.when) }) : f.result(c.test, c.score));
  const education = ({ uni, school }: Profile): string => {
    if (uni) {
      const name = uni.degree ? f.upper(f.level(uni.degree)) : t('c_uni');
      return uni.finished === null ? name : t(uni.finished ? 'c_kind_done' : 'c_kind_now', { x: name });
    }
    if (!school.kind || school.kind === 'school') return school.finished === null ? q('k_school') : t(school.finished ? 'c_school_done' : 'c_school_now');
    const name = q(`k_${school.kind}`);
    return school.finished === null ? name : t(school.finished ? 'c_kind_done' : 'c_kind_now', { x: name });
  };
  const chip = (c: Chip, p: Profile): string => {
    switch (c.is) {
      case 'education': return education(p);
      case 'no_certs': return t('c_no_certs');
      case 'cert': return cert(c.cert);
      case 'level': return p.goals.level ? t('c_level', { x: f.level(p.goals.level) }) : '';
      case 'field': return f.upper(f.field(c.field));
      case 'country': return f.country(c.country);
      case 'teach': return t('c_teach', { x: f.teach(c.lang) });
      case 'speaks': return `${f.upper(f.teach(c.lang))}: ${small(q(`lv_${p.extra.levels[c.lang] ?? 0}`)).replace(/^([a-c]\d)/, (x) => x.toUpperCase())}`;
      case 'grade': { const x = p[c.part]; return x && x.grade !== null ? t(c.part === 'uni' ? 'c_grade_uni' : 'c_grade_school', { x: f.mark(x.grade, x.scale) }) : ''; }
      case 'end_year': return t('c_year', { x: String(p[c.part]?.end_year ?? '') });
      case 'citizenship': return p.extra.citizenship ? t('c_citizen', { x: f.country(p.extra.citizenship) }) : '';
      case 'parents': return t(p.extra.parents === 'other' ? 'c_parents_other' : 'c_parents_same');
      case 'birth': return t('c_birth', { x: f.day(p.person.birth_date) });
      case 'budget': return t('c_budget', { x: usd(p.goals.budget) });
      case 'savings': return t('c_savings', { x: usd(p.extra.savings) });
      case 'grant': return t(`c_grant_${p.extra.grant || 'no'}`);
      case 'studied_in': return p.extra.studied_in ? t('c_studied', { x: f.inLang(p.extra.studied_in) }) : '';
      case 'interview': return p.extra.interview?.length ? t('c_interview', { x: p.extra.interview.map(f.teach).join(', ') }) : t('c_interview_none');
      case 'term': return t('c_term', { x: f.term(p.goals.term) });
      case 'work': return p.extra.work_years ? t('c_work', { n: p.extra.work_years }) : t('c_work_none');
      case 'gap': return p.extra.gap_years ? t('c_gap', { n: p.extra.gap_years }) : t('c_gap_none');
    }
  };
  /** One fact of a text or a paper, before it is anybody's answer. */
  const fact = (x: Fact): string => {
    switch (x.at) {
      case 'certs': return cert(x.value);
      case 'no_certs': return t('c_no_certs');
      case 'school.kind': return q(`k_${x.value}`);
      case 'school.finished': return t(x.value ? 'c_school_done' : 'c_school_now');
      case 'uni.finished': return t(x.value ? 'c_kind_done' : 'c_kind_now', { x: t('c_uni') });
      case 'school.end_year': case 'uni.end_year': return t('c_year', { x: String(x.value) });
      case 'school.years': return q('q_years') + ` ${x.value}`;
      case 'school.grade': return t('c_grade_school', { x: f.mark(x.value.grade, x.value.scale) });
      case 'uni.grade': return t('c_grade_uni', { x: f.mark(x.value.grade, x.value.scale) });
      case 'uni.degree': return f.upper(f.level(x.value));
      case 'uni.major': return x.value;
      case 'person.birth_date': return t('c_birth', { x: f.day(x.value) });
      case 'goals.level': return t('c_level', { x: f.level(x.value) });
      case 'goals.countries': return f.country(x.value);
      case 'goals.fields': return f.upper(f.field(x.value));
      case 'goals.teach': return t('c_teach', { x: f.teach(x.value) });
      case 'goals.budget': return t('c_budget', { x: usd(x.value) });
      case 'extra.savings': return t('c_savings', { x: usd(x.value) });
      case 'extra.work_years': return x.value ? t('c_work', { n: x.value }) : t('c_work_none');
      case 'extra.gap_years': return x.value ? t('c_gap', { n: x.value }) : t('c_gap_none');
      case 'goals.term': return t('c_term', { x: f.term(x.value) });
      case 'extra.citizenship': return t('c_citizen', { x: f.country(x.value) });
      case 'extra.levels': return `${f.upper(f.teach(x.value.lang))}: ${q(`lv_${x.value.level}`)}`;
      case 'extra.parents': return t('c_parents_same');
      case 'extra.studied_in': return t('c_studied', { x: f.inLang(x.value) });
      case 'extra.grant': return t(`c_grant_${x.value}`);
      case 'extra.unsure': return q('dunno');
    }
  };
  return { chip, fact };
}

/** «No» is the whole answer to these: there is nothing else to say about it. */
export const isYesNo = (a: Ask) => a.why === 'sure' || a.why === 'whose' || a.why === 'trial' || a.why === 'general';
/** The question behind what a text left open, and what stands on its buttons. */
export function useAskText() {
  const t = useT(way);
  const q = useT(answers);
  const f = useFmt();
  const { fact } = useChipText();
  const ordinary = (a: Ask) => q(a.question === 'studied_in' ? 'q_studied' : `q_${a.question}` as 'q_level');
  const title = (a: Ask): string => {
    switch (a.why) {
      case 'score': case 'score_wrong': return a.test ? t('y_score', { x: f.test(a.test) }) : ordinary(a);
      case 'two': return a.options.length ? t('y_two') : ordinary(a);
      case 'which_level': case 'birth_day': case 'month': case 'year': case 'currency': return ordinary(a);
      case 'which_money': return a.options.length ? t('y_which_money') : ordinary(a);
      case 'which_degree': return a.options.length ? t('y_which_degree') : ordinary(a);
      case 'which_school': return a.options.length ? t('y_which_school') : ordinary(a);
      default: return t(`y_${a.why}`);
    }
  };
  const option = (a: Ask, x: Fact): string => {
    if (a.why === 'have_or_want' && x.at === 'uni.degree') return t('o_have_degree', { x: f.upper(f.level(x.value)) });
    if (a.why === 'have_or_want' && x.at === 'goals.level') return t('o_want_level', { x: f.upper(f.level(x.value)) });
    if (a.why === 'have_or_want' && x.at === 'certs') return t('o_have', { x: fact(x) });
    if (x.at === 'goals.fields') return t('o_field');
    if (x.at === 'no_certs') return t('o_none');
    if (a.why === 'scale' && (x.at === 'school.grade' || x.at === 'uni.grade')) return f.mark(x.value.grade, x.value.scale);
    if (a.options.length === 1 && isYesNo(a)) return `${t('ask_yes')}: ${fact(x)}`;
    return fact(x);
  };
  return { title, option };
}

/** A level in one or two sentences: how many institutions it has for them, and at how many they can apply now. */
export function useSaid() {
  const t = useT(way);
  const f = useFmt();
  return (l: LevelWays): string => {
    const { now, no } = l.groups;
    const b = now.filter((u) => onCondition(u.best)).length;
    return t('said', { level: f.upper(f.level(l.level)), n: l.universities - no.length, a: now.length - b }) + (b ? ` ${t('said_condition', { n: b })}` : '');
  };
}

/** What one thing to do is called: for a certificate the one that is nearest to what they have. */
export function useStandText() {
  const t = useT(way);
  const name = useT(asked);
  const say = useSay();
  const todo = (s: Step, u: CatalogUniversity, exam: Check | null) => {
    const c = s.checks[0];
    // A course that comes first by itself is known by its language only.
    if (s.kind === 'course' && c && !c.name) return c.lang ? t('s_course', { lang: say.f.teach(c.lang) }) : t('r_course');
    return say.act(s.kind === 'certificate' && exam ? { ...s, checks: [exam] } : s, u).title;
  };
  const list = (all: string[]) => [...new Set(all)].join(', ');
  /** A certificate they have told of already lacks only its day or its parts: the exam itself is not asked for again. */
  const open = (r: UniversityWay['best']) => r.asks.map((x) => {
    const c = x === 'certs' ? r.found.checks.flatMap((k) => [k, ...(k.ways ?? [])]).find((k) => k.cert && (k.why === 'cert_day_untold' || k.why === 'cert_parts_untold')) : undefined;
    return c ? t(c.why === 'cert_day_untold' ? 'r_day' : 'r_parts', { x: say.f.test(c.cert!.test) }) : small(name(x));
  });
  /** What the page does not say of this start. */
  const silent = (all: Check[], r: UniversityWay['best'], u: CatalogUniversity) => list(all.map((c) => small(say.need({ ...c, need: undefined, most: undefined, route: undefined }, r.found, u.country))));
  const join = (all: (string | undefined | 0)[]) => all.filter(Boolean).join('. ') || undefined;
  /**
   * What only the institution can settle, each thing for what it is: days that nobody has compared yet, what the page does not
   * say, and what it does say but nobody can work out for this person, such as an average on another scale.
   */
  const unsettled = (r: UniversityWay['best'], u: CatalogUniversity) => {
    const [days, near, rest] = [r.unsaid.filter(isUnseen), r.unsaid.filter((c) => c.why === 'near'), r.unsaid.filter((c) => !isUnseen(c) && c.why !== 'near')];
    const ask = near.filter((c) => !looksLow(c) && !c.later);
    return {
      near: join([...near.filter(looksLow).map(() => t('r_low')), ask.length && t('r_ask', { list: list(ask.map(say.question)) }), ...near.filter((c) => c.later).map((c) => t('r_later', { x: say.money(c) }))]),
      rest: [rest.length ? t('r_unsaid', { list: silent(rest, r, u) }) : '', days.length ? say.f.upper(say.brief(days[0])) : ''].filter(Boolean),
      n: days.length + rest.length,
    };
  };
  return ({ best: r, university: u }: UniversityWay): Stand => {
    const loose = r.asks.length + r.reads.length + r.unsaid.length;
    const note = r.remark ? t('r_note', { x: say.f.text(r.remark) }) : undefined;
    // The certificate that would do without all this: who has a result that is too low learns here what would be enough.
    const exam = r.exam && small(todo({ kind: 'certificate', checks: [r.exam] }, u, r.exam));
    const own = r.asks.length > 0 || r.reads.some((c) => c.key === 'language');
    const instead = exam ? t(r.remark ? 'r_else_note' : own ? 'r_else' : 'r_else_page', { x: exam }) : undefined;
    switch (r.group) {
      case 'now': return { text: r.remark && r.found.group !== 'b' ? t('r_note_is') : say.verdict(r.found), also: 0, note, instead };
      case 'answers': return { text: r.asks.length ? t('r_answers', { list: list(open(r)) }) : t('r_reads'), also: r.asks.length ? r.reads.length : 0, note, instead };
      case 'waiting': {
        const [wait] = r.waits;
        const asks = r.asks.length ? t('r_answers', { list: list(open(r)) }) : r.reads.length ? t('r_reads') : undefined;
        const reads = r.asks.length ? r.reads.length : 0;
        const { near, rest, n } = unsettled(r, u);
        if (!wait) {
          const [text = '', ...more] = [near, ...rest].filter(Boolean);
          return { text, also: reads, asks: join([...more, asks]), note, instead };
        }
        const act = say.act(wait, u);
        return { text: wait.day ? act.text.replace(/\.$/, '') : act.title, also: reads + n, asks: join([near, asks]), note, instead };
      }
      case 'step': case 'more': return { text: r.lacks.slice(0, 3).map((s, i) => (i ? small(todo(s, u, r.exam)) : todo(s, u, r.exam))).join('; '), also: loose + r.waits.length + Math.max(0, r.lacks.length - 3), note: r.lacks.some((s) => s.checks[0]?.key === 'language') ? undefined : note };
      case 'no': return { text: list(r.never.map((c, i) => (i ? small(say.need(c, r.found, u.country)) : say.need(c, r.found, u.country)))), also: 0 };
    }
  };
}
/** How a university stands, in words. */
export interface Stand {
  text: string;
  /** Other things that are open besides. */
  also: number;
  /** Beside a day to wait for: the answers that are open as well. */
  asks?: string;
  /** What the page says where no certificate is asked for: it may be a condition. */
  note?: string;
  /** What to do if that, or the open answer, turns out not to suit. */
  instead?: string;
}
