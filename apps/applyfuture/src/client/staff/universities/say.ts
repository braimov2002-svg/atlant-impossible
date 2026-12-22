// A university in words: what stands where, what has changed, and what is wrong with it.
import { useMemo } from 'react';
import type { DocNeed, Intake, Program, TestNeed, University } from '../../../shared/catalog';
import { DOC_TYPES, LANGS, uzText, type DocType, type Text3 } from '../../../shared/names';
import { SCALES } from '../../../shared/profile';
import { makeFmt, useApp, useT, type Fmt } from '../../context';
import type { Tr } from '../../i18n';
import type { common } from '../../i18n/common';
import { places } from '../../i18n/places';
import { unis } from '../../i18n/universities';
import { line } from '../../places/words';
import type { Part } from './draft';
import { NAMES } from './merge';

/** The sections of a programme in the order a student reads them. */
export const SECTIONS = ['about', 'needs', 'costs', 'papers', 'dates', 'sending', 'words'] as const;
export type Section = (typeof SECTIONS)[number];
const SECTION: Record<string, Section> = {
  code: 'about', level: 'about', name: 'about', teach: 'about', fields: 'about', majors: 'about', months: 'about',
  tuition: 'costs', fee: 'costs', funds: 'costs', scholarship: 'costs', docs: 'papers', intakes: 'dates', result_weeks: 'dates', method: 'sending', apply_url: 'sending', interview: 'sending', notes: 'words', confidence: 'words',
};
/** 'programs[2].docs[1].note' → 2. Where there is no programme yet, the first one is added after the sources. */
export const partOf = (path: string): Part => {
  const i = /^programs\[(\d+)\]/.exec(path)?.[1];
  return i ? Number(i) : /^(sources|programs)/.test(path) ? 'sources' : 'general';
};
/** What has to stand open for the field at `path` to be seen. */
export const openFor = (path: string): string[] => {
  const section = SECTION[/^programs\[\d+\]\.(\w+)/.exec(path)?.[1] ?? ''] ?? (path.startsWith('programs[') ? 'needs' : undefined);
  const item = /^(sources|programs\[\d+\]\.(docs|intakes))\[\d+\]/.exec(path)?.[0];
  return [section, item].filter((x) => x !== undefined);
};

/** One mistake; `path` is the field it belongs to. */
export interface Problem { path: string; place: string; text: string; /** As the file says it, when there are no words for it. */ raw?: string }
/** `key` is the way to it through the document: 'city', 'programs>bachelor-en>intakes>2027-03>close'. Two people touch the same thing where theirs are the same (see merge.ts). */
export interface Change { key: string; part: string; place: string; was?: string; now?: string }
interface More { /** Said when the thing itself comes or goes. */ whole?: string; /** The line that says enough when it comes or goes. */ of?: string }
interface Value extends More { part: string; place: string; value: string }

/** In the middle of a line a name begins small; «IT» and «CV» stay as they are. */
const low = (s: string) => (/^\p{Lu}{2}/u.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));

function speak(t: Tr<typeof unis & typeof common>, w: Tr<typeof places & typeof common>, f: Fmt) {
  const or = (list: string[]) => list.join(', ').replace(/, (?=[^,]*$)/, t('or'));
  /** What there is to say, as one line; what is not known leaves no gap. */
  const all = (...parts: unknown[]) => line(parts.map((x) => (typeof x === 'string' ? x : undefined)));
  const langs = (p: Program) => or(p.teach.map(f.teach));

  /** The mark as the university names it, or the percent it was worked out to. */
  const grade = (p: Program) => {
    if (p.min_grade == null) return '';
    const s = p.min_scale && p.min_scale !== '100' ? SCALES[p.min_scale] : null;
    return s ? `${f.num(s.min + (p.min_grade / 100) * (s.max - s.min), 2)} (${f.name(s.names)})` : `${f.num(p.min_grade, 1)}%`;
  };
  const test = (x: TestNeed) => (x.min === null ? f.test(x.test) : f.result(x.test, x.min));
  const paper = (d: DocNeed) =>
    all(
      t(d.required ? 'is_must' : 'is_if'), d.earned && t('is_earned'), d.later && t('is_later'),
      ...(d.direct ? [t('is_direct')] : [
        d.apostille && t(d.apostille === 'after' ? 'is_apostille_after' : 'is_apostille'), d.translate?.length && t('is_translate', { x: or(d.translate.map(f.teach)) }),
        d.original && t(d.original === 'after' ? 'is_original_after' : 'is_original'),
      ]),
    );
  const until = (n: Intake) => {
    if (!n.close) return w('no_day');
    const day = f.day(n.close);
    return n.open && !n.soft ? w(n.sure ? 'from_until' : 'from_until_about', { from: f.day(n.open), day }) : w(`until${n.soft ? '_soft' : ''}${n.sure ? '' : '_about'}`, { day });
  };
  /** The month studies begin, where it begins a line: in Russian it has a small letter otherwise. */
  const term = (x: string) => line([f.term(x)]);
  const intake = (n: Intake) => (n.term ? `${term(n.term)}: ${low(until(n))}` : t('no_term'));

  /** Every section in one line; `p` is tidy. */
  const sum = (p: Program): Record<Section, string> => ({
    about: all(p.level && f.level(p.level), p.teach.length > 0 && t('in_lang', { x: langs(p) }), ...p.fields.map((x) => low(f.field(x))), p.months && t('n_months', { n: p.months })),
    needs: all(
      p.min_grade != null && t('grade_from', { x: grade(p) }), p.tests.length > 0 && or(p.tests.map(test)), !p.tests.length && p.tests_required === false && t('no_test'),
      p.school_rule && low(t(`rule_${p.school_rule}`)), p.school_years && w('need_years', { n: p.school_years }), p.contest && t('is_contest'),
    ),
    costs: all(
      p.tuition && p.tuition.min !== null && p.tuition.per && (p.tuition.max ? f.tuition(p) : w('free')), p.fee && t('fee_is', { x: p.fee.amount ? f.money(p.fee.amount, p.fee.currency) : w('none_free') }),
      p.funds && t('funds_is', { x: f.money(p.funds.amount, p.funds.currency) }),
    ),
    papers: p.docs.length ? `${t('n_papers', { n: p.docs.length })}: ${p.docs.map((d) => low(f.doc(d.type))).join(', ')}` : '',
    dates: p.intakes.map(intake).join('. '),
    sending: all(p.method && t(`m_${p.method}`), p.interview && t(`int_is_${p.interview}`)),
    words: [p.confidence && t(`conf_${p.confidence}`), f.text(p.notes)].filter(Boolean).join('. '),
  });

  const label: Record<string, string> = {
    slug: t('l_slug'), name: t('l_name'), name_local: t('l_local'), country: w('country'), city: t('l_city'), kind: t('l_kind'), website: w('site'), aliases: t('l_aliases'), qs_rank: t('l_rank'), about: t('l_about'),
    accept: t('accept'), 'accept.note': t('l_accept_note'), flags: t('l_flags'), sources: w('sources'), 'sources.url': t('l_url'), 'sources.title': t('l_source_title'), 'sources.official': t('l_official'), checked_at: t('l_checked'), programs: w('ways'),
    'programs.code': t('l_code'), 'programs.level': w('level'), 'programs.name': t('l_pname'), 'programs.teach': w('teach'), 'programs.fields': t('l_fields'), 'programs.majors': t('l_majors'), 'programs.months': t('l_months'),
    'programs.min_grade': t('l_grade'), 'programs.tests': t('l_tests'), 'programs.tests_required': t('l_must'), 'programs.tests_to_start': t('l_to_start'), 'programs.tests_note': t('l_tests_note'),
    'programs.school_rule': t('l_rule'), 'programs.school_years': t('l_years'), 'programs.contest': t('l_contest'), 'programs.tuition': t('l_tuition'), 'programs.fee': w('fee'), 'programs.funds': w('funds'), 'programs.scholarship': w('scholarship'),
    'programs.docs': w('papers'), 'programs.docs.note': t('l_note'), 'programs.intakes': w('dates'), 'programs.intakes.term': t('l_term'), 'programs.intakes.open': w('d_open'), 'programs.intakes.close': w('d_close'), 'programs.intakes.docs_by': w('d_docs'),
    'programs.intakes.result': w('d_result'), 'programs.intakes.start': t('l_start'), 'programs.result_weeks': t('l_weeks'), 'programs.method': t('l_method'), 'programs.apply_url': t('l_form'), 'programs.interview': w('interview'),
    'programs.notes': w('notes'), 'programs.confidence': t('l_confidence'),
  };

  // --- what has changed --------------------------------------------------

  /** Everything the document says, one line for every value. Both are tidy; `u` came from `was`. */
  const values = (u: University, was: University) => {
    const out = new Map<string, Value>();
    let part = t('general');
    const say = (key: string, place: string, value: string | number | null | undefined | false, more?: More) => void (value && out.set(key, { part, place, value: String(value), ...more }));
    const words = (key: string, place: string, x: Text3 | null | undefined, more?: More) =>
      LANGS.forEach((l) => say(`${key}>${l}`, l === 'uz' ? place : `${place}, ${t(`also_${l}`)}`, x?.[l] && (l === 'uz' ? uzText(x.uz) : x[l]), more));

    say('name', label.name, u.name);
    say('name_local', label.name_local, u.name_local);
    say('country', label.country, u.country && f.country(u.country));
    say('city', label.city, u.city);
    say('kind', label.kind, u.kind && w(`kind_${u.kind}`));
    say('website', label.website, u.website);
    say('qs_rank', label.qs_rank, u.qs_rank && f.num(u.qs_rank));
    say('aliases', label.aliases, u.aliases.join(', '));
    words('about', label.about, u.about);
    say('accept>high', label.accept, u.accept.high && t('yes'));
    words('accept>note', label['accept.note'], u.accept.note);
    say('flags', label.flags, u.flags?.filter((x) => x !== 'women_only').map((x) => t(`flag_${x}`)).join(', '));
    say('women', t('flag_women_only'), u.flags?.includes('women_only') && t('yes'));
    part = label.sources;
    NAMES.sources(u.sources).forEach((url, i) => {
      const s = u.sources[i];
      const key = `sources>${url}`;
      say(key, s.title, `${s.url}, ${t(s.official ? 'official' : 'not_official').toLowerCase()}`);
      say(`${key}>title`, label['sources.title'], s.title, { of: key });
    });

    for (const p of u.programs) {
      part = f.text(p.name) || t('no_name');
      const at = `programs>${p.code}`;
      const own = (key: string, value: string | number | null | undefined | false, place = label[`programs.${key}`], more?: More) => say(`${at}>${key}`, place, value, more);
      const text = (key: string, x: Text3 | null | undefined, place = label[`programs.${key}`], more?: More) => words(`${at}>${key}`, place, x, more);
      say(at, '', part);
      text('name', p.name);
      own('level', p.level && f.level(p.level));
      own('teach', langs(p));
      own('fields', all(...p.fields.map((x) => low(f.field(x)))));
      own('majors', p.majors?.join(', '));
      own('months', p.months && t('n_months', { n: p.months }));
      own('min_grade', p.min_grade != null && all(grade(p), !p.min_scale && low(t('scale_other'))));
      for (const x of p.tests) own(`tests>${x.test}`, test(x), `${label['programs.tests']}: ${f.test(x.test)}`);
      own('tests_required', p.tests_required !== null && t(p.tests_required ? 'must_yes' : 'must_no'));
      own('tests_to_start', p.tests_to_start && t('yes'));
      text('tests_note', p.tests_note);
      own('school_rule', p.school_rule && t(`rule_${p.school_rule}`));
      own('school_years', p.school_years);
      own('contest', p.contest && t('yes'));
      own('tuition', p.tuition && p.tuition.min !== null && p.tuition.per && [f.tuition(p), p.tuition.year].filter(Boolean).join(', '));
      own('fee', p.fee && f.money(p.fee.amount, p.fee.currency));
      own('funds', p.funds && f.money(p.funds.amount, p.funds.currency));
      text('scholarship', p.scholarship);
      NAMES.docs(p.docs).forEach((kind, i) => {
        const d = p.docs[i];
        const name = f.doc(d.type) + kind.slice(d.type.length);
        const key = `docs>${kind}`;
        own(key, paper(d), name, { whole: [paper(d), f.text(d.note)].filter(Boolean).join('. ') });
        text(`${key}>note`, d.note, `${name}, ${t('l_note').toLowerCase()}`, { of: `${at}>${key}` });
      });
      NAMES.intakes(p.intakes, was.programs.find((x) => x.code === p.code)?.intakes ?? []).forEach((round, i) => {
        const n = p.intakes[i];
        const several = p.intakes.filter((x) => x.term === n.term);
        const name = !n.term ? t('no_term') : several.length > 1 ? t('round', { term: term(n.term), n: several.indexOf(n) + 1 }) : term(n.term);
        const key = `intakes>${round}`;
        own(key, all(t(n.sure ? 'sure_yes' : 'sure_no'), n.soft && t('is_soft')), name, { whole: until(n) });
        for (const k of ['open', 'close', 'docs_by', 'result', 'start'] as const) own(`${key}>${k}`, n[k] && f.day(n[k]), `${name}: ${low(label[`programs.intakes.${k}`])}`, { of: `${at}>${key}` });
      });
      own('result_weeks', p.result_weeks);
      own('method', p.method && t(`m_${p.method}`));
      own('apply_url', p.apply_url);
      own('interview', p.interview && t(`int_${p.interview}`));
      text('notes', p.notes);
      own('confidence', p.confidence && t(`conf_${p.confidence}`));
    }
    return out;
  };

  /** What is different in `b`; both are tidy. */
  const changes = (a: University, b: University): Change[] => {
    const [was, now] = [values(a, a), values(b, a)];
    const lone = (key: string) => was.has(key) !== now.has(key);
    const list = [...new Set([...now.keys(), ...was.keys()])].flatMap((key): Change[] => {
      const [x, y] = [was.get(key), now.get(key)];
      const { part, place, of } = (y ?? x)!;
      const program = /^programs>[^>]+/.exec(key)?.[0];
      // Of a programme, a paper, a round or a source that comes or goes one line says enough.
      if (program && lone(program)) return key === program ? [{ key, part, place: '', now: t(y ? 'p_added' : 'p_gone') }] : [];
      if (key === program || x?.value === y?.value || (of && lone(of))) return [];
      return [{ key, part, place, was: y ? x?.value : (x!.whole ?? x!.value), now: x ? y?.value : (y!.whole ?? y!.value) }];
    });
    const moved = (key: string, part: string, name: string, x: string[], y: string[]): Change[] =>
      x.filter((k) => y.includes(k)).join() === y.filter((k) => x.includes(k)).join() ? [] : [{ key: `${key}>*`, part, place: '', now: t('new_order', { x: name }) }];
    return [
      ...list, ...moved('sources', label.sources, label.sources, NAMES.sources(a.sources), NAMES.sources(b.sources)),
      ...b.programs.flatMap((p) => {
        const old = a.programs.find((x) => x.code === p.code);
        return !old ? [] : (['tests', 'docs', 'intakes'] as const).flatMap((k) => {
          const names = NAMES[k] as (list: unknown[], was: unknown[]) => string[];
          return moved(`programs>${p.code}>${k}`, f.text(p.name), label[`programs.${k}`], names(old[k], old[k]), names(p[k], old[k]));
        });
      }),
      ...moved('programs', w('ways'), w('ways'), NAMES.programs(a.programs), NAMES.programs(b.programs)),
    ];
  };

  // --- what is wrong -----------------------------------------------------

  const TEXT: Record<string, string> = {
    slug: t('e_slug'), country: t('e_country'), website: t('e_link'), 'sources.url': t('e_link'), aliases: t('e_aliases'), qs_rank: t('e_between', { min: 1, max: f.num(2000) }), sources: t('e_sources'), programs: t('e_programs'),
    'programs.level': t('e_level'), 'programs.teach': t('e_teach'), 'programs.fields': t('e_fields'), 'programs.majors': t('e_majors'), 'programs.tuition': t('e_tuition'), 'programs.tuition.per': t('e_per'),
    'programs.tuition.year': t('e_between', { min: 2020, max: 2035 }), 'programs.min_grade': t('e_grade'), 'programs.min_scale': t('e_grade'), 'programs.tests': t('e_no_tests'), 'programs.tests.test': t('e_test'),
    'programs.docs': t('e_paper_parts'), 'programs.docs.type': t('e_paper'), 'programs.intakes.term': t('e_term'), 'programs.intakes.soft': t('e_soft'), 'programs.apply_url': t('e_link'), 'programs.confidence': t('e_confidence'),
  };
  /** A line of checkUniversity: 'programs[0].docs[2].note.uz: missing'. */
  const problem = (raw: string, u: University): Problem => {
    const cut = raw.indexOf(': ');
    let path = cut < 0 ? '' : raw.slice(0, cut);
    const what = raw.slice(cut < 0 ? 0 : cut + 2);
    const name = path.replace(/\[\d+\]/g, '');
    const between = /^([\d.]+)–([\d.]+)$/.exec(what);
    let text = TEXT[name];
    if (what === 'missing') text = t(name.endsWith('.uz') ? 'e_uz' : 'e_missing');
    else if (what.startsWith('longer than ')) text = t('e_long', { n: what.slice(12) });
    else if (between) text = t('e_between', { min: between[1], max: between[2] });
    else if (what.endsWith('is listed twice')) text = t('e_paper_twice');
    else if (what.startsWith('official needs')) text = t('e_official');
    else if (what === 'is in the list twice') text = t('e_twice');
    else if (what === 'must be YYYY-MM-DD') text = t('e_date');
    else if (what.startsWith('unknown currency')) text = t('e_currency');
    else if (/^(fee|funds)$/.test(name.split('.').at(-2) ?? '')) text = t('e_amount');
    else if (name === 'programs.tuition') {
      const { min, max } = u.programs[Number(/\d+/.exec(path))].tuition ?? {};
      if (typeof min === 'number' && typeof max === 'number') {
        path += '.max';
        text = t('e_max');
      }
    } else if (name === 'programs.docs.direct' || name === 'programs.docs.earned') {
      const [i, j] = path.match(/\d+/g)!.map(Number);
      if (!u.programs[i].docs[j].note) {
        const mark = name.endsWith('direct') ? 'direct' : 'earned';
        path = path.replace(mark, 'note.uz');
        text = t(`e_${mark}`);
      }
    } else if (name === 'programs.intakes') {
      // Two days do not go together: the one the text speaks of.
      const k = what.startsWith('opens') ? 'open' : what.startsWith('result') ? 'result' : 'start';
      path += `.${k}`;
      text = t(`e_${k}`);
    }
    return text ? { path, text, place: where(path, u) } : { path, text: t('e_other'), place: where(path, u), raw };
  };
  /** «Bakalavr, ingliz tilida: til sertifikati, izoh». In a file from elsewhere anything can stand anywhere. */
  const where = (path: string, u: University): string => {
    const [, i, rest = ''] = /^(?:programs|sources)\[(\d+)\](?:\.(.*))?$/.exec(path) ?? [];
    const key = path.replace(/\[\d+\]/g, '');
    // 'fee.currency' is called what 'fee' is called.
    const own = (k: string): string => label[k] ?? (k.includes('.') ? own(k.replace(/\.[^.]*$/, '')) : '');
    if (path.startsWith('sources[')) return `${u.sources[Number(i)]?.title || t('source')}: ${low(own(key))}`;
    if (!path.startsWith('programs[')) return own(key) || path;
    const p = u.programs[Number(i)];
    const [, list, j] = /^(docs|intakes)\[(\d+)\]/.exec(rest) ?? [];
    const item = String((list === 'docs' ? p?.docs?.[Number(j)]?.type : list === 'intakes' && p?.intakes?.[Number(j)]?.term) || '');
    const name = Object.hasOwn(DOC_TYPES, item) ? low(f.doc(item as DocType)) : /^\d{4}-(0[1-9]|1[0-2])$/.test(item) ? f.term(item) : '';
    const title = (typeof p?.name?.uz === 'string' && f.text(p.name)) || t('no_name');
    return `${title}: ${[name, (!name || rest.includes('.')) && low(own(key))].filter(Boolean).join(', ') || rest}`;
  };

  return { sum, paper, term, until, intake, changes, problem };
}

export function useSay() {
  const { lang } = useApp();
  const t = useT(unis);
  const w = useT(places);
  return useMemo(() => speak(t, w, makeFmt(lang)), [t, w, lang]);
}
