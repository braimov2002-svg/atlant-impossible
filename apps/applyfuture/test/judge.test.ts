// The rules that say who can apply now (a), on a condition (b), after a step (c), or not any more.
import { describe, expect, it } from 'vitest';
import { mergeRows, type Intake, type Program, type Proof, type Requirement, type Route } from '../src/shared/catalog';
import { addDays, addMonths } from '../src/shared/dates';
import { doubtOf, judge, judgeAll, sealOf, type Check, type CheckKey, type Setting } from '../src/shared/judge';
import { cleanProfile, type Profile } from '../src/shared/profile';
import { certEnds, DEFAULT_RULES } from '../src/shared/rounds';
import { cert, intake, program, RATES, student, sure, TODAY, university } from './sample';

const NOW = intake({ term: '2027-03', open: '2026-12-01', close: '2027-01-29', result: '2027-02-10', start: '2027-03-02' });
const ALL = ['passport', 'photo', 'school_diploma', 'school_transcript', 'language_cert', 'uni_diploma', 'uni_transcript'];
const me = (over: Record<string, unknown> = {}): Profile => {
  const { extra, ...rest } = over;
  return student({ goals: { level: 'bachelor' }, extra: { citizenship: 'UZ', parents: 'same', interview: [], ready: ALL, ...(extra as object) }, ...rest });
};
const set = (today = TODAY): Setting => ({ rates: RATES, rules: DEFAULT_RULES, today });
const go = (p: Partial<Program> = {}, who: Profile = me(), today = TODAY) => judge(program({ intakes: [NOW], ...p }), university(), who, set(today));
const check = (j: { checks: Check[] }, key: CheckKey) => j.checks.find((c) => c.key === key)!;
const need = (n: Partial<Requirement>): Requirement => ({ proof: sure(), ...n }) as Requirement;
const EDU = program().needs[0];
const off = (state: Proof['state'], at = TODAY): Proof => ({ state, src: 0, at });

describe('group a', () => {
  it('everything confirmed, everything met, the doors open', () => {
    const j = go();
    expect(j.group).toBe('a');
    expect(j.steps).toEqual([{ kind: 'apply', checks: [] }]);
    expect(j.checks.map((c) => [c.key, c.state])).toEqual([['education', 'met'], ['language', 'met'], ['papers', 'met'], ['window', 'met'], ['complete', 'met'], ['accreditation', 'met']]);
  });

  it('papers that are still to be got come first, as long as there is time', () => {
    const j = go({}, me({ extra: { ready: ['passport'] } }));
    expect(j.group).toBe('a');
    expect(j.steps.map((s) => s.kind)).toEqual(['papers', 'apply']);
    expect(j.steps[0].docs).toEqual(['photo', 'school_diploma', 'school_transcript', 'language_cert']);
    // Ten days before it closes nobody gets an apostille any more.
    const late = go({}, me({ extra: { ready: ['passport'] } }), '2027-01-19');
    expect([late.group, check(late, 'papers').why, late.steps[0].kind]).toEqual(['c', 'too_late', 'papers']);
    expect(go({}, me({ extra: { ready: null } }), '2027-01-19').steps[0]).toMatchObject({ kind: 'tell', question: 'ready' });
    expect(go({}, me(), '2027-01-19').group).toBe('a');
    // A courier needs a week, and what is told is the day of the university, not the one before that week.
    const posted = go({ docs: program().docs.map((d) => ({ ...d, original: true })), intakes: [{ ...NOW, docs_by: '2027-02-02' }] }, me({ extra: { ready: ['passport'] } }), '2027-01-13');
    expect(check(posted, 'papers')).toMatchObject({ why: 'too_late', post: true, day: '2027-02-02' });
    // Where that day is not published, only the closing day is told, and nobody says that the papers have to be there by then.
    const unsaid = go({ docs: program().docs.map((d) => ({ ...d, original: true })) }, me({ extra: { ready: ['passport'] } }), '2027-01-13');
    expect(check(unsaid, 'papers')).toMatchObject({ why: 'too_late', day: '2027-01-29' });
    expect(check(unsaid, 'papers').post).toBeUndefined();
  });

  it.each([
    ['the language', { routes: [cert('ielts', 5.5, { proof: off('outdated') })] }, 'language', 'old'],
    ['the language, looked at seven months ago', { routes: [cert('ielts', 5.5, { proof: off('confirmed', '2026-05-20') })] }, 'language', 'old'],
    ['the language, not compared yet', { routes: [{ kind: 'any', proof: off('unknown', '') }] }, 'language', 'unchecked'],
    ['the language, not on the page', { routes: [{ kind: 'any', proof: off('unknown') }] }, 'language', 'unsaid'],
    ['no way to show the language entered', { routes: [] }, 'language', 'unchecked'],
    ['the education', { needs: [{ ...EDU, proof: off('outdated') }] }, 'education', 'old'],
    ['no education entered', { needs: [] }, 'education', 'unsaid'],
    ['an average nobody has compared', { needs: [EDU, need({ kind: 'grade', value: null, proof: off('unknown', '') })] }, 'grade', 'unchecked'],
    ['money the page does not name', { needs: [EDU, need({ kind: 'funds', value: null, proof: off('unknown') })] }, 'funds', 'unsaid'],
    ['the days', { intakes: [{ ...NOW, proof: off('outdated'), sure: false }] }, 'window', 'old'],
    ['the list of papers', { docs: [{ type: 'passport', required: true, proof: off('outdated') }] }, 'papers', 'old'],
    ['the programme as a whole', { checked: off('confirmed', '2026-05-20') }, 'complete', 'old'],
    ['a programme with rows still waiting', { checked: off('unknown', '') }, 'complete', 'unchecked'],
  ] as [string, Partial<Program>, CheckKey, string][])('never while something is in doubt: %s', (_, over, key, doubt) => {
    const j = go(over);
    expect(j.group).toBe('c');
    expect(check(j, key)).toMatchObject({ state: 'ask', doubt });
    expect(j.steps.some((s) => s.kind === 'ask_them' && s.checks.some((c) => c.key === key))).toBe(true);
  });

  describe('a condition in words, that nobody but the person can judge', () => {
    const LEAVE = { en: 'Whoever studies at another university has to leave it first.', uz: 'Boshqa joyda oʻqiyotgan boʻlsangiz, avval undan chiqasiz.', ru: 'Кто учится в другом вузе, сначала уходит оттуда.' };
    const words = (over: Partial<Requirement> = {}) => ({ needs: [EDU, need({ kind: 'other', note: LEAVE, ...over })] });
    const said = (fits: boolean, seal = sealOf('sample', LEAVE)) => me({ extra: { conditions: { [seal]: fits } } });

    it('waits for their answer, and the answer decides', () => {
      const open = go(words());
      expect([open.group, check(open, 'other').state, check(open, 'other').why, open.steps.map((s) => s.kind)]).toEqual(['c', 'ask', 'note', ['read']]);
      expect(check(open, 'other').seal).toBe(sealOf('sample', LEAVE));

      const yes = go(words(), said(true));
      expect([yes.group, check(yes, 'other').state, check(yes, 'other').why, yes.steps.map((s) => s.kind)]).toEqual(['a', 'met', 'agreed', ['apply']]);
      expect(check(yes, 'other').note).toEqual(LEAVE);

      const no = go(words(), said(false));
      expect([no.group, check(no, 'other').state, check(no, 'other').why, no.steps.map((s) => s.kind)]).toEqual(['c', 'lack', 'refused', ['ask_them']]);
    });
    it('is asked again once it says something else, and one place does not answer for another', () => {
      const now = { ...LEAVE, en: 'Whoever studies at another university has to leave it before 1 March.' };
      expect(go(words({ note: now }), said(true)).group).toBe('c');
      // A better translation is no other condition.
      expect(go(words({ note: { ...LEAVE, uz: 'Avval oldingi universitetdan chiqish kerak.' } }), said(true)).group).toBe('a');
      expect(go(words(), said(true, sealOf('another', LEAVE))).group).toBe('c');
    });
    it('their word is no help where nobody has compared the condition with the page, or long ago', () => {
      for (const proof of [off('unknown', ''), off('outdated'), off('confirmed', '2026-05-20')]) {
        const j = go(words({ proof }), said(true));
        expect([j.group, check(j, 'other').state, check(j, 'other').why]).toEqual(['c', 'ask', 'doubt']);
      }
    });
    it('what is only recommended decides nothing, answered or not', () => {
      for (const who of [me(), said(true), said(false)]) expect(go(words({ soft: true }), who).group).toBe('a');
    });
    it('a language course whose terms are in words is theirs to judge too', () => {
      const routes = [cert('ko_course', 4, { note: { en: 'Only the course of our own institute counts.', uz: 'x', ru: 'x' } })];
      const own = { certs: [{ test: 'ko_course', score: 4, date: '2026-11-01' }] };
      const seal = sealOf('sample', routes[0].note);
      const [open, yes, no] = [{}, { [seal]: true }, { [seal]: false }].map((conditions) => check(go({ routes }, me({ ...own, extra: { conditions } })), 'language'));
      expect([open.state, open.why, open.seal]).toEqual(['ask', 'cert_course', seal]);
      expect([yes.state, yes.why, yes.seal]).toEqual(['met', 'cert', seal]);
      expect([no.state, no.why, no.seal]).toEqual(['lack', 'cert_none', seal]);
    });
  });

  it('six months hold exactly', () => {
    expect([doubtOf(off('confirmed', '2026-06-22'), TODAY), doubtOf(off('confirmed', '2026-06-21'), TODAY)]).toEqual([null, 'old']);
  });

  it('nor where the recognition is not sure', () => {
    const at = (a: object[]) => judge(program({ intakes: [NOW] }), university({ accreditations: a as never }), me(), set());
    expect(at([{ body: 'M', until: '2028-02-29', proof: sure() }]).group).toBe('a');
    expect([at([]).group, at([{ body: 'M', until: '2026-12-21', proof: sure() }]).group, at([{ body: 'M', proof: off('confirmed', '2026-01-01') }]).group]).toEqual(['c', 'c', 'c']);
  });

  it('what is only recommended decides nothing', () => {
    const j = go({ needs: [EDU, need({ kind: 'grade', value: { on: { '100': 99 } }, soft: true }), need({ kind: 'other', value: null, soft: true, note: { uz: 'x' } })] });
    expect(j.group).toBe('a');
    expect(j.checks.filter((c) => c.soft)).toHaveLength(2);
  });
});

describe('the calendar', () => {
  const at = (over: Partial<Intake>, today = TODAY) => { const j = go({ intakes: [{ ...NOW, ...over }] }, me(), today); return [j.group, check(j, 'window').why]; };
  it('open, not yet open, closed, and what nobody has said', () => {
    expect(at({})).toEqual(['a', 'open']);
    expect(at({ open: '2026-12-23' })).toEqual(['c', 'opens']);
    expect(at({}, '2027-01-30')).toEqual(['c', 'closed']);
    expect(at({ open: null })).toEqual(['c', 'opens_unknown']);
    expect(at({ close: null })).toEqual(['c', 'closes_unknown']);
    expect(at({ open: null, close: null, rolling: true })).toEqual(['a', 'rolling']);
    expect(at({ soft: true }, '2027-01-30')).toEqual(['c', 'soft_passed']);
    const none = go({ intakes: [] });
    expect([none.group, none.steps[0].kind]).toEqual(['c', 'next_round']);
  });
  it('waiting has a day, and the next round is one step, not a refusal', () => {
    expect(go({ intakes: [{ ...NOW, open: '2027-01-04' }] }).steps).toEqual([expect.objectContaining({ kind: 'wait', day: '2027-01-04' })]);
    expect(go({}, me(), '2027-01-30').steps.map((s) => s.kind)).toEqual(['next_round']);
  });
  it('of several starts it takes the one that is open, unless another is wanted', () => {
    const two = { intakes: [NOW, intake()] };
    expect(go(two).intake!.term).toBe('2027-03');
    const later = go(two, me({ goals: { level: 'bachelor', term: '2027-09' } }));
    expect([later.intake!.term, later.group, later.steps[0].kind]).toEqual(['2027-09', 'c', 'wait']);
  });
  it('a start without published days: told as such, with the page; one that is open comes before it', () => {
    const quiet: Intake = { term: '2027-09', open: null, close: null, docs_by: null, result: null, start: null, sure: false, proof: off('unknown') };
    const two = { intakes: [NOW, quiet] };
    expect(go(two).intake!.term).toBe('2027-03');
    for (const j of [go(two, me({ goals: { level: 'bachelor', term: '2027-09' } })), go(two, me(), '2027-01-30'), go({ intakes: [quiet] })]) {
      expect([j.intake!.term, j.group, j.steps.map((s) => s.kind)]).toEqual(['2027-09', 'c', ['next_round']]);
      expect(check(j, 'window')).toEqual({ key: 'window', state: 'ask', why: 'no_dates', proof: quiet.proof });
    }
    // Six days before March closes nobody gets a certificate any more: then it is September they can aim for.
    const late = go(two, me({ certs: [], no_certs: true, extra: { ready: ['passport'] } }), '2027-01-23');
    expect([late.intake!.term, late.steps.map((s) => s.kind)]).toEqual(['2027-09', ['certificate', 'next_round']]);
  });
  describe('what was said for another start', () => {
    const LAST = { term: '2026-09' };
    /** The next intake, of which nothing is published yet. */
    const SOON: Intake = { term: '2027-09', open: null, close: null, docs_by: null, result: null, start: null, sure: false, proof: off('unknown') };
    const same = { extra: { citizenship: 'UZ', parents: 'same' } };

    it('is not relied on for this one: whoever would have been admitted then is told so, and not that they may apply', () => {
      const old = go({ routes: [cert('ielts', 5.5, LAST)] });
      expect(old.group).toBe('c');
      expect(check(old, 'language')).toMatchObject({ state: 'ask', why: 'last', was: 'cert', doubt: 'old', proof: { state: 'outdated', term: '2026-09' } });
      // The days of this start are known and what it asks for is not: that can be asked.
      expect(old.steps.map((s) => s.kind)).toEqual(['ask_them']);
      expect(go({ routes: [cert('ielts', 6, { term: '2027-03' }), cert('ielts', 7)] }).group).toBe('a');
      expect(go({ routes: [cert('ielts', 7, { term: '2027-03' }), cert('ielts', 6)] }).group).toBe('c');
    });
    it('while not even the days of the next one are published there is one thing to do, and that is to wait', () => {
      const j = go({ routes: [cert('ielts', 5.5, LAST)], needs: [{ ...EDU, ...LAST }, need({ kind: 'foreign', value: { parents: true }, ...LAST })], docs: [{ type: 'passport', required: true, proof: sure(), ...LAST }], intakes: [SOON] }, me(same));
      expect([j.group, j.steps.map((s) => s.kind)]).toEqual(['c', ['next_round']]);
      expect(['education', 'language', 'foreign', 'papers'].map((k) => check(j, k as CheckKey).why)).toEqual(['last', 'last', 'last', 'last']);
      // What the rule was is still told.
      expect(check(j, 'foreign')).toMatchObject({ was: 'parents' });
    });
    it('what was not enough then is something to get, and what cannot be got is said to be so', () => {
      const low = go({ routes: [cert('ielts', 7, LAST)], intakes: [SOON] });
      expect(check(low, 'language')).toMatchObject({ state: 'lack', why: 'cert_low', doubt: 'old' });
      expect(low.steps.map((s) => s.kind)).toEqual(['certificate', 'next_round']);
      expect(go({ needs: [EDU, need({ kind: 'ordinary', value: {}, ...LAST })], intakes: [SOON] }, me({ school: { kind: 'extern', finished: true } })).group).toBe('no');
    });
    it('a certificate that was enough goes before the ways one could still ask about', () => {
      const j = go({ routes: [{ kind: 'interview', lang: 'en', proof: off('unknown') }, cert('ielts', 5.5, LAST)], intakes: [SOON] });
      expect(check(j, 'language')).toMatchObject({ why: 'last', was: 'cert' });
    });
    it('what was compared too long ago is another matter: it was for this start', () => {
      const j = go({ routes: [cert('ielts', 5.5, { proof: off('confirmed', '2026-05-20') })] });
      expect(check(j, 'language')).toMatchObject({ why: 'doubt', was: 'cert', doubt: 'old' });
      expect(check(j, 'language').proof!.term).toBeUndefined();
    });
  });
});

describe('the language', () => {
  const lang = (routes: Route[], who: Record<string, unknown> = {}, more: Partial<Program> = {}) => check(go({ routes, ...more }, me(who)), 'language');
  const ielts = (score: number, date = '2026-10-10', sections?: object) => ({ certs: [{ test: 'ielts', score, date, ...(sections ? { sections } : {}) }] });
  const on = (kind: Route['kind'], over: Partial<Route> = {}): Route => ({ kind, proof: sure(), ...over });

  it('a certificate: enough, too low, run out, without its day', () => {
    const r = [cert('ielts', 5.5)];
    expect(lang(r, ielts(5.5))).toMatchObject({ state: 'met', why: 'cert' });
    expect(lang(r, ielts(5))).toMatchObject({ state: 'lack', why: 'cert_low', need: 5.5, have: 5 });
    expect(lang(r, ielts(7, '2024-12-01'))).toMatchObject({ state: 'lack', why: 'cert_ended' });
    expect(lang(r, ielts(7, ''))).toMatchObject({ state: 'ask', why: 'cert_day_untold', question: 'certs' });
    // It holds today, but not until the closing day: whether that matters, only they can say.
    expect(lang(r, ielts(7, '2025-01-10'))).toMatchObject({ state: 'ask', why: 'cert_ends' });
    expect(lang([cert('ielts', 5.5, { to_start: true })], ielts(7, '2025-02-10'))).toMatchObject({ state: 'lack', why: 'cert_ended' });
  });
  it('only the month or the year of an exam: enough where every day of it leads to the same answer', () => {
    const r = [cert('ielts', 5.5)];
    const told = (when: string) => lang(r, { certs: [{ test: 'ielts', score: 6, date: '', when }] });
    expect(told('2026-05')).toMatchObject({ state: 'met', why: 'cert' });
    // No day is made up of it.
    expect(told('2026-05').day).toBeUndefined();
    expect(told('2026-05').cert).toMatchObject({ date: '', when: '2026-05' });
    expect(told('2026')).toMatchObject({ state: 'met', why: 'cert' });
    expect(told('2023')).toMatchObject({ state: 'lack', why: 'cert_ended' });
    // The day decides, or it is still to come: then it is asked for.
    expect(told('2024')).toMatchObject({ state: 'ask', why: 'cert_day_untold', question: 'certs' });
    expect(told('2030-01')).toMatchObject({ state: 'ask', why: 'cert_day_untold' });
    expect(me({ certs: [{ test: 'ielts', score: 6, date: '2026-05-04', when: '2026-05' }, { test: 'topik', score: 3, date: '', when: 'May' }] }).certs.map((c) => c.when)).toEqual([undefined, undefined]);
  });
  it('single parts have scores of their own', () => {
    const r = [cert('ielts', 6, { sections: { writing: 5.5 } })];
    expect(lang(r, ielts(6.5, '2026-10-10', { writing: 5.5 })).state).toBe('met');
    expect(lang(r, ielts(6.5, '2026-10-10', { writing: 5 }))).toMatchObject({ state: 'lack', why: 'cert_part_low' });
    expect(lang(r, ielts(6.5))).toMatchObject({ state: 'ask', why: 'cert_parts_untold' });
  });
  it('an exam that is not on the list is a question; one that is, and too low, is not', () => {
    expect(lang([cert('toefl', 71)], ielts(6.5))).toMatchObject({ state: 'ask', why: 'cert_other' });
    expect(lang([cert('toefl', 71), cert('ielts', 7)], ielts(6.5))).toMatchObject({ state: 'lack', why: 'cert_low', test: 'ielts' });
    expect(lang([cert('topik', 3)], ielts(9))).toMatchObject({ state: 'lack', why: 'cert_none' });
    // B2 is written there, and an IELTS of 7 is C1: the tables are not the institution's word.
    expect(lang([cert('cefr_en', 4)], ielts(7))).toMatchObject({ state: 'ask', why: 'level_only' });
    expect(lang([cert('cefr_en', 4), cert('toefl', 71)], ielts(7))).toMatchObject({ state: 'ask', why: 'cert_other' });
  });
  it('a finished course: enough where the page sets no condition, otherwise they read it first; an exam comes before a course', () => {
    const sejong = { certs: [{ test: 'sejong', score: 3 }] };
    const note = { uz: 'Onlayn kurs hisobga olinmaydi', ru: 'Онлайн-курсы не считаются', en: 'Courses held online do not count' };
    expect(lang([cert('sejong', 3)], sejong)).toMatchObject({ state: 'met', why: 'cert' });
    const read = go({ routes: [cert('sejong', 3, { note })] }, me(sejong));
    expect([read.group, read.steps.map((x) => x.kind)]).toEqual(['c', ['read']]);
    expect(check(read, 'language')).toMatchObject({ state: 'ask', why: 'cert_course', note });
    expect(lang([cert('sejong', 4, { note })], sejong)).toMatchObject({ state: 'lack', why: 'cert_low' });
    // The page names TOPIK alone: whether they take a course of the same level is a question.
    expect(lang([cert('topik', 3)], sejong)).toMatchObject({ state: 'ask', why: 'cert_other' });
    expect(lang([cert('topik', 4)], sejong)).toMatchObject({ state: 'lack', why: 'cert_none' });
    expect(lang([cert('ko_course', 3, { note }), cert('sejong', 3, { note }), cert('topik', 3)], { certs: [], no_certs: true })).toMatchObject({ state: 'lack', test: 'topik' });
  });
  it('their own test, an interview: open to whoever knows something of the language', () => {
    const own = [on('own_exam', { lang: 'ko' })];
    const none = { certs: [], no_certs: true };
    expect(lang(own, { ...none, extra: { levels: { ko: 2 } } })).toMatchObject({ state: 'way', why: 'own_exam' });
    expect(lang(own, { ...none, extra: { levels: { ko: 0 } } })).toMatchObject({ state: 'lack', why: 'lang_none' });
    // Of another language nothing is known, whatever they have told of this one: a level of it, or a certificate.
    expect(lang(own, { ...none, extra: { levels: { en: 3 } } })).toMatchObject({ state: 'ask', why: 'untold', question: 'levels' });
    expect(lang(own, { certs: [{ test: 'ielts', score: 6.5, date: '2026-06-10' }] })).toMatchObject({ state: 'ask', why: 'untold', question: 'levels' });
    expect(lang(own, none)).toMatchObject({ state: 'ask', question: 'levels' });
    const talk = [on('interview', { lang: 'en', place: 'online' })];
    expect(lang(talk, { ...none, extra: { interview: ['en'] } })).toMatchObject({ state: 'way', why: 'interview', place: 'online' });
    expect(lang(talk, { ...none, extra: { interview: [], levels: { en: 3 } } })).toMatchObject({ state: 'lack', why: 'interview_no' });
    expect(lang(talk, { ...none, extra: { interview: null } })).toMatchObject({ state: 'ask', question: 'interview' });
    // No language is named: then any it is taught in.
    expect(lang([on('interview')], { ...none, extra: { interview: ['ko'] } }, { teach: ['en', 'ko'] })).toMatchObject({ state: 'way', lang: 'ko' });
  });
  it('studies in that language, no proof at all, a course first', () => {
    const none = { certs: [], no_certs: true };
    expect(lang([on('moi', { lang: 'en' })], { ...none, extra: { studied_in: 'en' } })).toMatchObject({ state: 'met', why: 'moi' });
    expect(lang([on('moi', { lang: 'en' })], { ...none, extra: { studied_in: 'uz' } })).toMatchObject({ state: 'lack', why: 'moi_no' });
    expect(lang([on('moi', { lang: 'en' })], none)).toMatchObject({ state: 'ask', question: 'studied_in' });
    // Whoever does not know the language has not studied in it: that is not asked.
    expect(lang([on('moi', { lang: 'de' })], { ...none, extra: { levels: { de: 0 } } })).toMatchObject({ state: 'lack', why: 'moi_no' });
    expect(lang([on('moi', { lang: 'de' })], { ...none, extra: { levels: { de: 1 } } })).toMatchObject({ state: 'ask', question: 'studied_in' });
    expect(lang([on('none')], none)).toMatchObject({ state: 'met', why: 'not_asked' });
    expect(go({ routes: [on('conditional', { lang: 'ko' })] }, me(none))).toMatchObject({ group: 'b', via: 'conditional' });
    expect(lang([on('conditional', { test: 'ielts', min: 4.5 })], ielts(4.5))).toMatchObject({ state: 'way', why: 'conditional' });
    expect(lang([on('conditional', { test: 'ielts', min: 4.5 })], ielts(4))).toMatchObject({ state: 'lack', why: 'cert_low', need: 4.5 });
  });
  it('the best way counts, and all of them are told, the best first', () => {
    const c = lang([cert('ielts', 7), on('own_exam', { lang: 'en' }), cert('toefl', 60)], ielts(6));
    expect(c).toMatchObject({ state: 'way', why: 'own_exam' });
    expect(c.ways!.map((w) => w.state)).toEqual(['way', 'lack', 'lack']);
  });
  it('nothing told is not nothing there', () => {
    expect(lang([cert('ielts', 5.5)], { certs: [] })).toMatchObject({ state: 'ask', question: 'certs' });
    expect(lang([cert('ielts', 5.5)], { certs: [], no_certs: true })).toMatchObject({ state: 'lack', why: 'cert_none' });
  });
});

describe('school, marks, money and the rest', () => {
  const at = (n: Partial<Requirement>, who: Record<string, unknown> = {}, more: Partial<Program> = {}) => {
    const j = go({ needs: n.kind === 'education' ? [need(n)] : [EDU, need(n)], ...more }, me(who));
    const c = check(j, n.kind === 'education' ? 'education' : (n.kind as CheckKey));
    return [j.group, c.state, c.why];
  };
  const school = (o: object) => ({ school: { kind: 'school', name: 'S', city: 'T', end_year: 2026, years: 11, finished: true, grade: 4.5, scale: '5', ...o } });

  it('those still at school', () => {
    const last = school({ finished: false, end_year: 2027 });
    const autumn = { intakes: [{ ...NOW, term: '2027-09', start: null, result: null }] };
    expect(at({ kind: 'education', value: { need: 'school', expected: true } }, last, autumn)).toEqual(['a', 'met', 'expected']);
    expect(at({ kind: 'education', value: { need: 'school' } }, last, autumn)).toEqual(['c', 'ask', 'expected']);
    expect(at({ kind: 'education', value: { need: 'school', expected: false } }, last, autumn)).toEqual(['c', 'lack', 'expected_no']);
    expect(at({ kind: 'education', value: { need: 'school', expected: true } }, last)).toEqual(['c', 'lack', 'finish_first']);
  });
  it('a degree where one is needed', () => {
    const upper = { level: 'master' as const, docs: [] as Program['docs'] };
    const bachelor = { kind: 'education' as const, value: { need: 'bachelor' as const, expected: true } };
    const uni = (o: object) => ({ uni: { name: 'U', degree: 'bachelor', end_year: 2025, finished: true, grade: 80, scale: '100', ...o } });
    const docs = { ...upper, docs: [{ type: 'passport' as const, required: true }] };
    expect(at(bachelor, uni({}), docs)).toEqual(['a', 'met', 'fine']);
    expect(at(bachelor, {}, docs)).toEqual(['no', 'never', 'degree_first']);
    expect(go({ ...docs, needs: [need(bachelor)] }, me()).steps[0].kind).toBe('finish');
    expect(at({ kind: 'education', value: { need: 'master' } }, uni({}), { ...docs, level: 'phd' })).toEqual(['no', 'never', 'degree_first']);
    expect(at(bachelor, uni({ degree: 'master', finished: false, end_year: 2027 }), docs)).toEqual(['a', 'met', 'fine']);
  });
  it('where the school certificate alone opens nothing', () => {
    const rule = (r: 'foundation' | 'lyceum') => ({ kind: 'education' as const, value: { need: 'school' as const, rule: r } });
    expect(at(rule('foundation'))).toEqual(['c', 'lack', 'foundation']);
    expect(at(rule('lyceum'))).toEqual(['c', 'lack', 'lyceum']);
    expect(at(rule('lyceum'), school({ kind: 'lyceum' }))).toEqual(['a', 'met', 'fine']);
    expect(at(rule('lyceum'), school({ kind: '' }))).toEqual(['c', 'ask', 'untold']);
  });
  it('an ordinary school: not as an extern, at home or online', () => {
    const ordinary = { kind: 'ordinary' as const, value: {} };
    for (const kind of ['school', 'lyceum', 'college']) expect(at(ordinary, school({ kind }))).toEqual(['a', 'met', 'fine']);
    // It cannot be made up for once school is over; before that one can still change to an ordinary one.
    expect(at(ordinary, school({ kind: 'extern' }))).toEqual(['no', 'never', 'extern']);
    expect(at(ordinary, school({ kind: 'extern', finished: false, end_year: 2027 }), { intakes: [{ ...NOW, term: '2027-09', start: null, result: null }] })).toEqual(['c', 'lack', 'extern']);
    // Nobody is taken for something they have not said.
    expect(at(ordinary, school({ kind: '' }))).toEqual(['c', 'ask', 'untold']);
    expect(at(ordinary, school({ kind: 'extern', finished: null }))).toEqual(['c', 'lack', 'extern']);
    // Whoever has been to a university had a school before it.
    const uni = { uni: { name: 'U', degree: 'bachelor', end_year: 2025, finished: true, grade: 80, scale: '100' } };
    expect(at(ordinary, { ...school({ kind: 'extern' }), ...uni })).toEqual(['no', 'never', 'extern']);
    expect(at(ordinary, { ...school({ kind: '' }), ...uni })).toEqual(['c', 'ask', 'untold']);
    expect(at({ ...ordinary, value: null }, school({ kind: 'school' }))).toEqual(['c', 'ask', 'doubt']);
    // Where a lyceum is wanted, an extern has none; where nothing is said, it is a school like others.
    expect(at({ kind: 'education', value: { need: 'school', rule: 'lyceum' } }, school({ kind: 'extern' }))).toEqual(['c', 'lack', 'lyceum']);
    expect(at({ kind: 'education', value: { need: 'school' } }, school({ kind: 'extern' }))).toEqual(['a', 'met', 'fine']);
  });
  it('the average: on the same scale a miss is a miss, between two a near one is a question', () => {
    const on = (o: object) => ({ kind: 'grade' as const, value: { on: o } });
    expect(at(on({ '5': 4.5 }))).toEqual(['a', 'met', 'fine']);
    expect(at(on({ '5': 4.6 }))).toEqual(['no', 'never', 'below']);
    expect(at(on({ '5': 4.6 }), school({ finished: false, end_year: 2027 }), { intakes: [{ ...NOW, term: '2027-09', start: null, result: null }] })).toEqual(['c', 'lack', 'below']);
    // 4 of 5 is 75 % when marks run from 1, and 80 % when one simply divides.
    expect(at(on({ '100': 75 }), school({ grade: 4 }))).toEqual(['a', 'met', 'fine']);
    expect(at(on({ '100': 78 }), school({ grade: 4 }))).toEqual(['c', 'ask', 'near']);
    // Far below by any reckoning, but the page names no limit on their scale: nobody can say that it is over.
    expect(at(on({ '100': 81 }), school({ grade: 4 }))).toEqual(['c', 'ask', 'near']);
    expect(at(on({ '100': 81, '5': 4.5 }), school({ grade: 4 }))).toEqual(['no', 'never', 'below']);
    expect(at(on({}))).toEqual(['a', 'met', 'fine']);
    expect(at(on({ '100': 50 }), school({ grade: null }))).toEqual(['c', 'ask', 'untold']);
  });
  it('years of school', () => {
    const years = (min: number) => ({ kind: 'years' as const, value: { min } });
    expect(at(years(11))).toEqual(['a', 'met', 'fine']);
    expect(at(years(12))).toEqual(['c', 'ask', 'near']);
    expect(at(years(13))).toEqual(['c', 'lack', 'below']);
    expect(at(years(11), school({ years: null }))).toEqual(['a', 'met', 'fine']);
    expect(at(years(11), { ...school({ years: null, kind: 'college' }) })).toEqual(['c', 'ask', 'untold']);
  });
  it('money to show, in dollars at the rate of the day', () => {
    const funds = { kind: 'funds' as const, value: { amount: 28_000_000, currency: 'KRW' as const } };
    expect(at(funds)).toEqual(['c', 'ask', 'untold']);
    expect(at(funds, { extra: { savings: 20000 } })).toEqual(['a', 'met', 'fine']);
    // The bank's paper goes in with the application here.
    const ownBank = [{ type: 'bank_statement' as const, required: true, proof: sure() }];
    // It is asked for in won, and the rate moves: so close to it nobody is told that it is too little.
    expect([19999, 19000, 18999].map((savings) => at(funds, { extra: { savings } }, { docs: ownBank })[1])).toEqual(['ask', 'ask', 'lack']);
    const dollars = { kind: 'funds' as const, value: { amount: 20_000, currency: 'USD' as const } };
    expect([20000, 19999].map((savings) => at(dollars, { extra: { savings } }, { docs: ownBank })[1])).toEqual(['met', 'lack']);
    const c = check(go({ needs: [EDU, need(funds)] }, me({ extra: { savings: 5000 } })), 'funds');
    expect(c).toMatchObject({ need: 28_000_000, currency: 'KRW', usd: 20000, have: 5000 });
    expect(at({ kind: 'funds', value: { amount: 1, currency: 'GBP' } }, { extra: { savings: 1e6 } })).toEqual(['c', 'ask', 'doubt']);
  });
  it('age, years without studies, work, another exam', () => {
    expect(at({ kind: 'age', value: { max: 17 } })).toEqual(['no', 'never', 'above']);
    expect(at({ kind: 'age', value: { min: 18, max: 25 } })).toEqual(['a', 'met', 'fine']);
    expect(at({ kind: 'age', value: { min: 18 } }, { person: { birth_date: '2009-03-02' } })).toEqual(['a', 'met', 'fine']);
    expect(at({ kind: 'age', value: { min: 18 } }, { person: { birth_date: '2009-03-03' } })).toEqual(['c', 'lack', 'below']);
    expect(at({ kind: 'gap', value: { max: 2 } })).toEqual(['a', 'met', 'fine']);
    expect(at({ kind: 'gap', value: { max: 2 } }, { extra: { gap_years: 3 } })).toEqual(['no', 'never', 'above']);
    expect(at({ kind: 'work', value: { years: 2 } })).toEqual(['c', 'ask', 'untold']);
    expect(at({ kind: 'work', value: { years: 2 } }, { extra: { work_years: 1 } })).toEqual(['c', 'lack', 'below']);
    expect(at({ kind: 'exam', value: { test: 'sat', min: 1200 } })).toEqual(['c', 'lack', 'cert_none']);
    expect(at({ kind: 'exam', value: { test: 'sat', min: 1200 } }, { certs: [{ test: 'ielts', score: 6, date: '2026-10-10' }, { test: 'sat', score: 1200, date: '2026-10-10' }] })).toEqual(['a', 'met', 'cert']);
  });
  it('work of a certain kind: the years alone are not taken for it, only what the person says of the condition', () => {
    const note = { en: "Full time, after the bachelor's.", uz: "To'liq stavkada, bakalavrdan keyin.", ru: 'На полную ставку, после бакалавриата.' };
    const work = { kind: 'work' as const, value: { years: 2 }, note };
    expect(at(work)).toEqual(['c', 'ask', 'untold']);
    expect(at(work, { extra: { work_years: 1 } })).toEqual(['c', 'lack', 'below']);
    expect(at(work, { extra: { work_years: 3 } })).toEqual(['c', 'ask', 'note']);
    const { seal, have, note: said } = check(go({ needs: [EDU, need(work)] }, me({ extra: { work_years: 3 } })), 'work');
    expect([typeof seal, have, said]).toEqual(['string', 3, note]);
    expect(at(work, { extra: { work_years: 3, conditions: { [seal!]: true } } })).toEqual(['a', 'met', 'agreed']);
    expect(at(work, { extra: { work_years: 3, conditions: { [seal!]: false } } })).toEqual(['c', 'lack', 'refused']);
    // Whoever agrees has still to have the years.
    expect(at(work, { extra: { work_years: 1, conditions: { [seal!]: true } } })).toEqual(['c', 'lack', 'below']);
  });
  it('only for foreigners: citizenship picks the official rule and nothing else', () => {
    const foreign = { kind: 'foreign' as const, value: { parents: true } };
    expect(at(foreign)).toEqual(['a', 'met', 'parents']);
    expect(at(foreign, { extra: { citizenship: 'KR' } })).toEqual(['no', 'never', 'citizen']);
    expect(at(foreign, { extra: { parents: '' } })).toEqual(['c', 'ask', 'untold']);
    expect(at(foreign, { extra: { parents: 'other' } })).toEqual(['c', 'ask', 'parents']);
    expect(at({ kind: 'foreign', value: {} }, { extra: { parents: '' } })).toEqual(['a', 'met', 'fine']);
  });
  it('a condition in words is read by the person, never taken as met', () => {
    const j = go({ needs: [EDU, need({ kind: 'other', value: {}, note: { uz: 'x', en: 'No visa was ever refused' } })] });
    expect([j.group, j.steps[0].kind]).toEqual(['c', 'read']);
  });
  it('terms of their own for citizens of one country', () => {
    const p = { only: { UZ: { routes: [cert('ielts', 7)] }, KZ: { intakes: [] } } };
    expect(go(p).group).toBe('c');
    expect(go(p, me({ extra: { citizenship: 'TJ' } })).group).toBe('a');
    expect(check(go(p, me({ extra: { citizenship: 'KZ' } })), 'window').why).toBe('no_dates');
  });
});

describe('steps', () => {
  it('one letter asks about all that is not clear, one answer settles all it is needed for', () => {
    const j = go({ needs: [EDU, need({ kind: 'grade', value: null, proof: off('unknown') }), need({ kind: 'gap', value: null, proof: off('unknown') })], routes: [{ kind: 'interview', lang: 'en', proof: sure() }] }, me({ certs: [], no_certs: true, extra: { interview: null } }));
    expect(j.steps.map((s) => [s.kind, s.checks.length])).toEqual([['tell', 1], ['ask_them', 2]]);
  });
  it('what is missing comes before what is not told, the calendar last', () => {
    const j = go({ intakes: [{ ...NOW, open: '2027-01-04' }], needs: [EDU, need({ kind: 'funds', value: { amount: 1, currency: 'USD' } })], routes: [cert('ielts', 7)] });
    expect(j.steps.map((s) => s.kind)).toEqual(['certificate', 'tell', 'wait']);
  });
});

describe('a course of the same institution is a way', () => {
  const course = program({ code: 'language-ko', level: 'language', teach: ['ko'], fields: ['languages'], routes: [{ kind: 'none', proof: sure() }], intakes: [NOW] });
  const year = program({ code: 'foundation-en', level: 'foundation', routes: [cert('ielts', 5)], intakes: [NOW] });
  const all = (programs: Program[], who = me({ certs: [], no_certs: true })) => judgeAll(university({ programs }), who, set());
  it('where only the language is missing, and the course teaches it, and can be begun now', () => {
    const korean = program({ code: 'ko', teach: ['ko'], routes: [cert('topik', 3), cert('ko_course', 3)], intakes: [NOW] });
    expect(all([course, korean])[1]).toMatchObject({ group: 'b', via: 'course' });
    expect(check(all([course, korean])[1], 'language')).toMatchObject({ state: 'way', course: 'language-ko' });
    expect(all([course, program({ intakes: [NOW] })])[1].group).toBe('c');
    expect(all([{ ...course, intakes: [{ ...NOW, close: '2026-12-10', start: '2027-01-02', term: '2027-01' }] }, korean])[1].group).toBe('c');
    // Today's closing day is not theirs: they apply after the course.
    expect(all([course, { ...korean, intakes: [{ ...NOW, close: '2026-12-10', result: null }] }])[1].group).toBe('b');
  });
  it('only where the page says that the course counts: else the certificate is still needed', () => {
    const at = (...routes: Route[]) => { const j = all([course, program({ code: 'ko', teach: ['ko'], routes, intakes: [NOW] })])[1]; return [j.group, check(j, 'language').why]; };
    expect(at(cert('topik', 3))).toEqual(['c', 'cert_none']);
    expect(at(cert('topik', 3), cert('sejong', 3))).toEqual(['c', 'cert_none']);
    expect(at(cert('topik', 3), cert('ko_course', 3))).toEqual(['b', 'course']);
    expect(at(cert('topik', 4), { kind: 'conditional', lang: 'ko', test: 'topik', min: 2, proof: sure() })).toEqual(['b', 'course']);
    expect(at(cert('topik', 4), { kind: 'conditional', lang: 'ko', course: 'another', test: 'topik', min: 2, proof: sure() })).toEqual(['c', 'cert_none']);
  });
  it('never a course for one kind of school certificate before studies for the other', () => {
    const kind = (group: string): Requirement => need({ kind: 'other', group, note: { uz: group, ru: group, en: group }, soft: true });
    const korean = (group: string) => program({ code: 'ko', teach: ['ko'], routes: [cert('ko_course', 3)], intakes: [NOW], needs: [EDU, kind(group)] });
    const first = { ...course, needs: [EDU, kind('direct')] };
    expect(['direct', 'indirect'].map((g) => all([first, korean(g)])[1].group)).toEqual(['b', 'c']);
  });
  it('and a preparatory year where the school certificate is not enough', () => {
    const degree = program({ intakes: [NOW], needs: [need({ kind: 'education', value: { need: 'school', rule: 'foundation' } })] });
    expect(all([year, degree], me())[1]).toMatchObject({ group: 'b', via: 'foundation' });
    expect(all([degree], me())[0].group).toBe('c');
  });
  it('but it does not mend what else is missing', () => {
    const korean = program({ code: 'ko', teach: ['ko'], routes: [cert('topik', 3)], intakes: [NOW], needs: [EDU, need({ kind: 'grade', value: { on: { '5': 5 } } })] });
    expect(all([course, korean])[1].group).toBe('no');
  });
});

describe('something of the institution is still ahead', () => {
  const ahead = (over: Partial<Requirement> = {}, more: Partial<Program> = {}) => ({ needs: [EDU, need({ kind: 'interview', value: {}, ...over } as Partial<Requirement>)], ...more });
  const NOTE = { uz: 'Seulda, 20-fevralda.', ru: 'В Сеуле, 20 февраля.', en: 'In Seoul, on 20 February.' };
  it('an interview or an entrance exam of its own is a condition: possible, but not «now»', () => {
    const [talk, exam] = [go(ahead()), go(ahead({ value: { form: 'exam' } }))];
    expect([talk.group, talk.via, check(talk, 'ahead').state, talk.steps.map((x) => x.kind)]).toEqual(['b', 'interview', 'way', ['apply']]);
    expect([exam.group, exam.via, check(exam, 'ahead').form]).toEqual(['b', 'own_exam', 'own_exam']);
    // Whether they could talk in that language is no matter here.
    expect(go(ahead(), me({ extra: { interview: null } })).group).toBe('b');
    // An open requirement still weighs more.
    expect(go(ahead({}, { routes: [cert('ielts', 8)] })).group).toBe('c');
  });
  it('one that is only possible is a condition too, and nothing is asked about it', () => {
    for (const over of [{}, { value: { place: 'onsite' as const }, note: NOTE }, { value: { form: 'exam' as const } }, { proof: off('outdated') }]) {
      const j = go(ahead({ soft: true, ...over } as Partial<Requirement>));
      expect([j.group, check(j, 'ahead').state, check(j, 'ahead').maybe, check(j, 'ahead').soft, j.steps.map((x) => x.kind)]).toEqual(['b', 'way', true, undefined, ['apply']]);
    }
    expect(check(go(ahead()), 'ahead').maybe).toBeUndefined();
    expect(go(ahead({ soft: true, value: null, proof: off('unknown') })).group).toBe('a');
  });
  it('one nobody has compared is a question', () => {
    for (const over of [{ value: null, proof: off('unknown') }, { proof: off('outdated') }]) {
      const j = go(ahead(over as Partial<Requirement>));
      expect([j.group, check(j, 'ahead').state, j.steps[0].kind]).toEqual(['c', 'ask', 'ask_them']);
    }
  });
  it('held on the spot it is a way only for those who say that they can be there', () => {
    const spot = ahead({ value: { form: 'exam', place: 'onsite' }, note: NOTE });
    const open = go(spot);
    const { seal } = check(open, 'ahead');
    expect(seal).toBe(sealOf('sample', NOTE));
    expect([open.group, check(open, 'ahead').state, check(open, 'ahead').why, open.steps.map((x) => x.kind)]).toEqual(['c', 'ask', 'onsite', ['read']]);
    const said = (fits: boolean, key = seal!) => me({ extra: { conditions: { [key]: fits } } });
    expect(go(spot, said(true))).toMatchObject({ group: 'b', via: 'own_exam' });
    const no = go(spot, said(false));
    expect([no.group, check(no, 'ahead').state, check(no, 'ahead').why]).toEqual(['c', 'lack', 'onsite_no']);
    // Online nobody has to go anywhere.
    expect(go(ahead({ value: { place: 'online' }, note: NOTE })).group).toBe('b');
  });
  it('the test and the interview about the language too, with a question of our own where the page has no note', () => {
    const none = { certs: [], no_certs: true };
    const who = (extra: object = {}) => me({ ...none, extra: { levels: { ko: 2 }, interview: ['ko'], ...extra } });
    for (const kind of ['own_exam', 'interview'] as const) {
      const routes: Route[] = [{ kind, lang: 'ko', place: 'onsite', proof: sure() }];
      const c = check(go({ routes }, who()), 'language');
      expect([c.state, c.why, c.place]).toEqual(['ask', 'onsite', 'onsite']);
      const other = check(go({ routes, code: 'another' }, who()), 'language');
      // An answer for one programme is none for the next one.
      expect(other.seal).not.toBe(c.seal);
      expect(go({ routes }, who({ conditions: { [c.seal!]: true } }))).toMatchObject({ group: 'b', via: kind });
      expect(check(go({ routes }, who({ conditions: { [c.seal!]: false } })), 'language')).toMatchObject({ state: 'lack', why: 'onsite_no' });
      // Without the language there is nothing to go there for.
      expect(check(go({ routes }, me({ ...none, extra: { levels: { ko: 0 }, interview: [] } })), 'language').why).toBe('lang_none');
    }
  });
});

describe('the last days', () => {
  it('on the closing day itself the hour decides, and that is in the note', () => {
    const at = (over: Partial<Intake>, today: string) => go({ intakes: [{ ...NOW, ...over }] }, me(), today);
    expect(check(at({}, '2027-01-28'), 'window').state).toBe('met');
    const last = at({}, '2027-01-29');
    expect([last.group, check(last, 'window').state, check(last, 'window').why]).toEqual(['c', 'ask', 'last_day']);
    expect(check(at({}, '2027-01-30'), 'window').why).toBe('closed');
    // A recommended day is no closing day.
    expect(check(at({ soft: true }, '2027-01-29'), 'window').why).toBe('open');
  });
  it('papers that no courier brings there in time any more, ready or not', () => {
    const post = (over: Partial<Intake>, today: string, who = me()) => go({ method: 'post', intakes: [{ ...NOW, ...over }] }, who, today);
    expect(post({}, '2027-01-22').group).toBe('a');
    const late = post({}, '2027-01-23');
    expect([late.group, check(late, 'papers').state, check(late, 'papers').why]).toEqual(['c', 'lack', 'post_late']);
    expect(check(post({}, '2027-01-23', me({ extra: { ready: null } })), 'papers').why).toBe('post_late');
    // Without a closing day it is the day for the papers that counts.
    expect(check(post({ rolling: true, close: null, docs_by: '2026-12-30' }, TODAY, me({ extra: { ready: [] } })), 'papers')).toMatchObject({ state: 'lack', why: 'too_late', day: '2026-12-30' });
    // The papers may come after the closing day.
    expect(post({ docs_by: '2027-02-05' }, '2027-01-28').group).toBe('a');
    // A paper only some have to bring sends nobody to the post.
    expect(go({ docs: [...program().docs, { type: 'recommendation', required: false, original: true }] }, me(), '2027-01-27').group).toBe('a');
  });
  it('where the postmark counts, sending them is in time until that very day', () => {
    const post = (today: string, postmark?: true) => go({ method: 'post', intakes: [{ ...NOW, docs_by: '2027-01-27', ...(postmark ? { postmark } : {}) }] }, me(), today);
    expect([post('2027-01-21').group, post('2027-01-27', true).group]).toEqual(['c', 'a']);
    expect(check(post('2027-01-28', true), 'papers')).toMatchObject({ state: 'lack', why: 'post_late', day: '2027-01-27' });
  });
  it('papers the page does not name keep the programme out of a and b, however many are known', () => {
    const unlisted = [{ type: 'school_diploma' as const, required: true, unlisted: true as const, proof: off('unknown') }];
    const j = go({ unlisted });
    expect([j.group, check(j, 'papers').state, check(j, 'papers').doubt, j.steps.map((x) => x.kind)]).toEqual(['c', 'ask', 'unsaid', ['ask_them']]);
    // They are none of the papers to prepare.
    expect(check(go({ unlisted }, me({ extra: { ready: ['passport'] } })), 'papers').docs).toEqual(['photo', 'school_diploma', 'school_transcript', 'language_cert']);
    expect(check(go({ docs: [], unlisted }), 'papers').doubt).toBe('unsaid');
    expect(check(go({ docs: [] }), 'papers').doubt).toBe('unchecked');
  });
  it('a round that is open today goes before a later one', () => {
    const list = [{ ...NOW, open: '2027-01-10', close: '2027-02-10' }, { ...NOW, open: '2026-12-01', close: '2027-01-29' }];
    for (const intakes of [list, [...list].reverse()]) expect(go({ intakes })).toMatchObject({ group: 'a', intake: { open: '2026-12-01' } });
  });
});

describe('which certificates count', () => {
  const lang = (r: Route, c: object, conditions: Record<string, boolean> = {}) => check(go({ routes: [r] }, me({ certs: [{ test: 'ielts', score: 7, date: '2025-06-10', ...c }], extra: { conditions } })), 'language');
  it('only those from a certain day on', () => {
    const r = cert('ielts', 6, { issued_from: '2025-06-10' });
    expect(lang(r, {}).state).toBe('met');
    expect(lang(r, { date: '2025-06-09' })).toMatchObject({ state: 'lack', why: 'cert_old', since: '2025-06-10' });
    // An exam that never ends still needs its day here.
    const de = cert('cefr_de', 4, { issued_from: '2025-06-10' });
    expect(lang(de, { test: 'cefr_de', score: 4, date: '' })).toMatchObject({ state: 'ask', why: 'cert_day_untold', question: 'certs' });
    expect(lang(cert('cefr_de', 4), { test: 'cefr_de', score: 4, date: '' }).state).toBe('met');
  });
  it('or up to a certain age on the day of applying', () => {
    const r = cert('ielts', 6, { max_months: 18 });
    expect(lang(r, { date: '2026-01-10' }).state).toBe('met');
    expect(lang(r, { date: '2025-06-22' })).toMatchObject({ state: 'ask', why: 'cert_ends', day: '2026-12-22' });
    expect(lang(r, { date: '2025-06-21' })).toMatchObject({ state: 'lack', why: 'cert_old', months: 18 });
    // Where applications open later, that is the day that counts.
    const later = go({ routes: [r], intakes: [{ ...NOW, open: '2027-01-11' }] }, me({ certs: [{ test: 'ielts', score: 7, date: '2025-07-10' }] }));
    expect(check(later, 'language').why).toBe('cert_old');
  });
  it('or some of a kind: the person reads which', () => {
    const note = { uz: 'Faqat Goethe-Zertifikat C2', ru: 'Только Goethe-Zertifikat C2', en: 'Only the Goethe-Zertifikat C2' };
    const r = cert('cefr_de', 6, { only: true, note });
    const mine = { test: 'cefr_de', score: 6 };
    const seal = sealOf('sample', note);
    expect(lang(r, mine)).toMatchObject({ state: 'ask', why: 'cert_course', seal, note });
    expect(lang(r, mine, { [seal]: true }).state).toBe('met');
    expect(lang(r, mine, { [seal]: false }).state).toBe('lack');
    expect(lang(cert('cefr_de', 6, { note }), mine).state).toBe('met');
    expect(lang(r, { test: 'cefr_de', score: 5 })).toMatchObject({ state: 'lack', why: 'cert_low' });
    // The page names more than a level here: another exam is simply not on its list.
    expect(lang(cert('cefr_de', 4, { only: true, note }), { test: 'testdaf', score: 4 }).why).toBe('cert_other');
    expect(lang(cert('cefr_de', 4), { test: 'testdaf', score: 4 }).why).toBe('level_only');
  });
  it('and all of it holds for a conditional admission and another exam as well', () => {
    const c = (over: Partial<Route>, date: string) => lang({ kind: 'conditional', test: 'ielts', min: 5, proof: sure(), ...over }, { date });
    expect([c({ issued_from: '2025-06-10' }, '2025-06-10').state, c({ issued_from: '2025-06-10' }, '2025-06-09').why, c({ max_months: 12 }, '2025-06-10').why]).toEqual(['way', 'cert_old', 'cert_old']);
    const sat = (date: string) => check(go({ needs: [EDU, need({ kind: 'exam', value: { test: 'sat', min: 960, issued_from: '2024-01-01' } })] }, me({ certs: [{ test: 'ielts', score: 6.5, date: '2026-10-10' }, { test: 'sat', score: 1200, date }] })), 'exam');
    expect([sat('2024-01-01').state, sat('2023-12-31').why]).toEqual(['met', 'cert_old']);
  });
});

describe('one of several is enough', () => {
  const HAS = { uz: 'TestAS bor', ru: 'Есть TestAS', en: 'You have a TestAS result.' };
  const exam = (test: 'sat' | 'act', min: number, group?: string) => need({ kind: 'exam', value: { test, min }, ...(group ? { group } : {}) });
  const words = (group?: string) => need({ kind: 'other', value: {}, note: HAS, ...(group ? { group } : {}) });
  const who = (sat: number | null, conditions = {}) => me({ certs: [{ test: 'ielts', score: 6.5, date: '2026-10-10' }, ...(sat ? [{ test: 'sat', score: sat, date: '2026-06-01' }] : [])], extra: { conditions } });
  it('the best of them stands for all, with the others beside it', () => {
    const needs = [EDU, exam('sat', 1240, 'aptitude'), exam('act', 25, 'aptitude'), words('aptitude')];
    const j = go({ needs }, who(1300));
    expect(j.group).toBe('a');
    const all = j.checks.filter((c) => c.key === 'exam' || c.key === 'other');
    expect([all.length, all[0].state, all[0].ways!.length]).toEqual([1, 'met', 3]);
    expect(go({ needs }, who(null, { [sealOf('sample', HAS)]: true })).group).toBe('a');
    // Nothing is met, and one of them is a question: then that is what is asked.
    expect(go({ needs }, who(1000)).steps.map((x) => x.kind)).toEqual(['read']);
    expect(go({ needs }, who(1000, { [sealOf('sample', HAS)]: false })).group).toBe('c');
  });
  it('those of one citizenship or start take the place of the whole group', () => {
    const general = [EDU, exam('sat', 1000, 'aptitude'), words('aptitude')];
    expect(go({ needs: general }, who(1100)).group).toBe('a');
    const strict = exam('sat', 1400, 'aptitude');
    expect(go({ needs: general, only: { UZ: { needs: mergeRows('needs', general, [strict]) } } }, who(1100)).group).toBe('c');
    expect(go({ needs: [...general, { ...strict, term: NOW.term }] }, who(1100)).group).toBe('c');
    // What another start asked for is no promise for this one, and all of it is still there.
    const before = go({ needs: [EDU, ...general.slice(1).map((n) => ({ ...n, term: '2026-09' }))] }, who(1100));
    expect([before.group, before.checks.find((c) => c.key === 'exam')!.ways!.length]).toEqual(['c', 2]);
  });
  it('without a word in common all of them are asked for, and two groups are two requirements', () => {
    expect(go({ needs: [EDU, exam('sat', 1240), exam('act', 25)] }, who(1300)).group).toBe('c');
    expect(go({ needs: [EDU, exam('sat', 1240, 'one'), words('two')] }, who(1300)).checks.filter((c) => c.key === 'exam' || c.key === 'other').map((c) => c.state)).toEqual(['met', 'ask']);
  });
});

describe('a missing year of school that can be made up for', () => {
  const YEARS = (min: number) => need({ kind: 'years', value: { min, foundation: true } });
  const uni = (finished: boolean) => ({ uni: { name: 'U', degree: 'bachelor', end_year: finished ? 2025 : 2029, finished, grade: 80, scale: '100' } });
  it('one year short: a foundation year, or, for a student, their first year', () => {
    const at = (min: number, more = {}) => { const c = check(go({ needs: [EDU, YEARS(min)] }, me(more)), 'years'); return [c.state, c.why]; };
    expect([at(11), at(12), at(12, uni(false)), at(12, uni(true)), at(13)]).toEqual([['met', 'fine'], ['lack', 'foundation'], ['ask', 'foundation'], ['met', 'fine'], ['lack', 'below']]);
  });
  it('the institution’s own foundation year is the way, if it takes this person', () => {
    const degree = program({ intakes: [NOW], needs: [EDU, YEARS(12)] });
    const year = program({ code: 'foundation-en', level: 'foundation', routes: [cert('ielts', 5)], intakes: [NOW] });
    const at = (programs: Program[]) => judgeAll(university({ programs }), me(), set())[0];
    expect(at([degree, year])).toMatchObject({ group: 'b', via: 'foundation' });
    expect(check(at([degree, year]), 'years')).toMatchObject({ state: 'way', course: 'foundation-en' });
    expect([at([degree]).group, at([degree, { ...year, routes: [cert('ielts', 8)] }]).group]).toEqual(['c', 'c']);
    // Without the word of the page it stays a question.
    expect(at([{ ...degree, needs: [EDU, need({ kind: 'years', value: { min: 12 } })] }, year]).group).toBe('c');
  });
});

describe('what is not sure stays so when a course comes first', () => {
  const none = { certs: [{ test: 'ielts', score: 5, date: '2026-10-10' }], extra: { ready: [] } };
  const course = program({ code: 'language', level: 'language', intakes: [NOW], routes: [{ kind: 'none', proof: sure() }] });
  const at = (over: Partial<Program>, p = course, who = me(none)) => judgeAll(university({ programs: [program({ intakes: [NOW], routes: [cert('ielts', 5.5), { kind: 'conditional', lang: 'en', test: 'ielts', min: 5.5, proof: sure() }], ...over }), p] }), who, set())[0];
  it('a gap in the list of papers, however little time is left today', () => {
    const unlisted = [{ type: 'school_diploma' as const, required: true, unlisted: true as const, proof: off('unknown') }];
    const soon = [{ ...NOW, close: '2026-12-28' }];
    // Too little time today is no matter: they apply for a later start.
    expect(at({ intakes: soon })).toMatchObject({ group: 'b', via: 'course' });
    for (const over of [{ unlisted }, { unlisted, intakes: soon }, { unlisted, intakes: soon, method: 'post' as const }]) {
      const j = at(over);
      expect([j.group, check(j, 'papers').state, check(j, 'papers').doubt]).toEqual(['c', 'ask', 'unsaid']);
    }
    const old = at({ intakes: soon, docs: [{ type: 'passport', required: true, proof: off('outdated') }] });
    expect([old.group, check(old, 'papers').doubt]).toEqual(['c', 'old']);
  });
  it('a rule about the missing year that nobody has looked at lately', () => {
    const year = program({ code: 'foundation-en', level: 'foundation', intakes: [NOW] });
    const rows = (proof: Proof): Requirement[][] => [[EDU, need({ kind: 'years', value: { min: 12, foundation: true }, proof })], [need({ kind: 'education', value: { need: 'school', rule: 'foundation' }, proof })]];
    expect(rows(sure()).map((needs) => at({ needs }, year, me()).group)).toEqual(['b', 'b']);
    expect(rows(off('outdated')).map((needs) => at({ needs }, year, me()).group)).toEqual(['c', 'c']);
  });
  it('of two starts with the same gap the one with time enough is shown', () => {
    const unlisted = [{ type: 'school_diploma' as const, required: true, unlisted: true as const, proof: off('unknown') }];
    const j = go({ unlisted, intakes: [{ ...NOW, close: '2026-12-28' }, { ...NOW, term: '2027-09', close: '2027-05-28', start: '2027-09-01', result: null }] }, me({ extra: { ready: [] } }));
    expect(j.intake!.term).toBe('2027-09');
  });
});

describe('admitted on condition of a course', () => {
  const degree = program({ code: 'ba-de', teach: ['de'], intakes: [NOW], routes: [{ kind: 'conditional', lang: 'de', course: 'german', proof: sure() }] });
  const course = (over: Partial<Program> = {}) => program({ code: 'german', level: 'language', teach: ['de'], intakes: [{ ...NOW, open: '2027-06-01', close: '2027-07-01' }], routes: [{ kind: 'none', proof: sure() }], ...over });
  const at = (c: Program, who = me()) => judgeAll(university({ programs: [degree, c] }), who, set())[0];
  it('is a way only for those whom the course itself takes', () => {
    // Its days and papers are for later.
    expect(at(course())).toMatchObject({ group: 'b', via: 'conditional' });
    const short = at(course({ routes: [cert('cefr_de', 3)] }));
    expect([short.group, check(short, 'language').state, check(short, 'language').why, short.steps[0].kind]).toEqual(['c', 'lack', 'course_first', 'course']);
    expect(check(short, 'language')).toMatchObject({ course: 'german', name: course().name });
    expect(check(at(course({ needs: [EDU, need({ kind: 'funds', value: { amount: 1, currency: 'USD' } })] })), 'language')).toMatchObject({ state: 'ask', why: 'course_first', question: 'savings' });
    // What the course only recommends keeps nobody out.
    expect(at(course({ needs: [EDU, need({ kind: 'age', value: { max: 17 }, soft: true })] })).group).toBe('b');
  });
  it('another way of the programme is tried before it', () => {
    const both = { ...degree, routes: [...degree.routes, { kind: 'own_exam' as const, lang: 'de' as const, proof: sure() }] };
    const c = check(judgeAll(university({ programs: [both, course({ routes: [cert('cefr_de', 3)] })] }), me({ extra: { levels: { de: 2 } } }), set())[0], 'language');
    expect([c.state, c.why, c.ways!.length]).toEqual(['way', 'own_exam', 2]);
  });
});

/**
 * Thousands of made-up programmes and people. `veto` is written apart from the rules and the other way
 * round: it names every reason why somebody could not be told «you can apply now». Group a must be
 * exactly those without a reason.
 */
describe('group a against a second opinion', () => {
  let seed = 20261222;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(rnd() * list.length)];
  const maybe = (chance: number) => rnd() < chance;
  const proof = (): Proof => (maybe(0.98) ? sure(0, pick([TODAY, '2026-10-01', '2026-06-22'])) : pick([off('outdated'), off('unknown'), off('unknown', ''), off('confirmed', '2026-06-21')]));

  const ONE = { uz: '', en: 'Only the one taken on paper' };
  const HAS = { uz: '', en: 'You have a national exam' };
  const aRoute = (): Route => {
    const p = proof();
    if (p.state === 'unknown') return { kind: 'any', proof: p };
    const kind = pick(['certificate', 'certificate', 'certificate', 'own_exam', 'interview', 'moi', 'none', 'conditional'] as const);
    if (kind === 'certificate') return { ...pick([cert('ielts', pick([5, 5.5, 6, 6.5])), cert('toefl', 72), cert('topik', pick([2, 3, 4])), cert('ielts', 5.5, { sections: { writing: 5.5 } }), cert('ielts', 5.5, { to_start: true }), cert('ielts', 5.5, { issued_from: '2025-01-05' }), cert('ielts', 5.5, { issued_from: '2026-01-01' }), cert('ielts', 5, { max_months: 12 }), cert('ielts', 5, { max_months: 24 }), cert('ielts', 5, { only: true, note: ONE })]), proof: p };
    return { kind, lang: pick(['en', 'ko'] as const), proof: p, ...(maybe(0.3) ? { place: pick(['online', 'onsite'] as const) } : {}) };
  };
  const aNeed = (): Requirement => {
    const p = proof();
    const kind = pick(['grade', 'years', 'funds', 'age', 'gap', 'work', 'foreign', 'ordinary', 'other', 'interview'] as const);
    const value = p.state === 'unknown' ? null : { grade: { on: pick([{}, { '5': pick([3.5, 4, 4.5]) }, { '100': pick([60, 75, 90]) }]) }, years: { min: pick([11, 12]), ...(maybe(0.5) ? { foundation: true } : {}) }, interview: pick([{}, { form: 'exam' }, { place: 'onsite' }]), funds: { amount: pick([5000, 20000]), currency: 'USD' }, age: { min: 17, max: pick([18, 30]) }, gap: { max: pick([1, 3]) }, work: { years: 1 }, foreign: { parents: maybe(0.5) }, ordinary: {}, other: {} }[kind];
    return { kind, value, proof: p, ...(maybe(0.15) ? { soft: true } : {}) } as Requirement;
  };
  /** One of the two is enough. */
  const aGroup = (): Requirement[] => [
    need({ kind: 'exam', value: { test: 'sat', min: pick([1000, 1200]), ...(maybe(0.3) ? { issued_from: '2026-01-01' } : {}) }, group: 'exam', proof: proof() }),
    need({ kind: 'other', value: {}, note: HAS, group: 'exam', proof: proof() }),
  ].map((n) => (n.proof.state === 'unknown' && n.kind === 'exam' ? { ...n, value: null } : n));
  const aProgram = (): Program => program({
    ...(maybe(0.05) ? { unlisted: [{ type: 'cv' as const, required: true, unlisted: true as const, proof: off('unknown') }] } : {}),
    method: maybe(0.15) ? 'post' : 'portal',
    checked: proof(), routes: Array.from({ length: pick([0, 1, 1, 2, 3]) }, aRoute),
    needs: [...(maybe(0.95) ? [{ kind: 'education', value: { need: 'school', ...pick([{ expected: true }, { expected: true }, { expected: true }, {}, { expected: false }, { rule: 'foundation' }, { rule: 'lyceum', expected: true }]) }, proof: proof() } as Requirement] : []), ...(maybe(0.5) ? [aNeed()] : []), ...(maybe(0.15) ? aGroup() : [])],
    intakes: Array.from({ length: pick([0, 1, 1, 1, 2]) }, () => {
      const open = pick([null, '2026-12-01', '2026-12-01', '2026-12-22', '2026-12-23']);
      const close = pick([null, '2026-12-21', '2026-12-22', '2027-01-04', '2027-01-05', '2027-01-29', '2027-01-29', '2027-01-29']);
      const p = proof();
      return { ...NOW, term: pick(['2027-03', '2027-09']), start: null, result: null, open, close, ...(maybe(0.1) ? { rolling: true as const } : {}), ...(maybe(0.1) ? { soft: true as const } : {}), proof: p, sure: p.state === 'confirmed', ...(close && maybe(0.3) ? { docs_by: pick([addDays(close, 7), '2026-12-22', '2026-12-28']), ...(maybe(0.5) ? { postmark: true as const } : {}) } : {}) };
    }),
    docs: [{ type: 'passport', required: true, proof: proof() }, { type: 'school_diploma', required: true, proof: sure() }, { type: 'cv', required: false }],
  });
  const aPerson = (): Profile => cleanProfile({
    person: { birth_date: pick(['2008-04-12', '1995-01-01', '']) },
    school: { kind: pick(['school', 'school', 'lyceum', 'extern', '']), end_year: pick([2026, 2024, 2027, null]), years: pick([11, null]), finished: pick([true, true, false, null]), grade: pick([3.6, 4, 4.5, null]), scale: '5' },
    certs: maybe(0.7) ? [{ test: pick(['ielts', 'toefl', 'topik']), score: 0, date: pick(['2026-10-10', '2025-01-05', '2024-06-01', '']), sections: maybe(0.5) ? { writing: pick([5, 6]) } : {} }].map((c) => ({ ...c, score: c.test === 'ielts' ? pick([5, 5.5, 6.5]) : c.test === 'toefl' ? pick([60, 90]) : pick([2, 3, 5]) })).concat(maybe(0.4) ? [{ test: 'sat', score: pick([900, 1100, 1300]), date: pick(['2025-10-04', '2026-06-06']), sections: {} }] : []) : [],
    no_certs: maybe(0.5),
    extra: {
      citizenship: pick(['UZ', 'UZ', 'KR', '']), parents: pick(['same', 'other', '']), levels: pick([{}, { en: 3 }, { en: 0, ko: 3 }]), interview: pick([null, [], ['en']]), studied_in: pick(['', 'uz', 'en']),
      savings: pick([null, 1000, 20000]), ready: pick([null, [], ['passport', 'school_diploma']]), work_years: pick([null, 0, 2]), gap_years: pick([null, 0, 5]),
      conditions: Object.fromEntries([ONE, HAS].flatMap((x) => (maybe(0.7) ? [[sealOf('sample', x), maybe(0.7)]] : []))),
    },
  });

  const fresh = (p: Proof) => p.state === 'confirmed' && p.at >= '2026-06-22';
  function veto(p: Program, who: Profile, i: Intake | null): string[] {
    const out: string[] = [];
    const bad = (why: string, on: boolean) => { if (on) out.push(why); };
    bad('programme not compared', !fresh(p.checked));
    bad('list of papers not sure', p.docs.some((d) => d.required && !!d.proof && !fresh(d.proof)));
    bad('the page does not name all the papers', !!p.unlisted);
    // the days
    if (!i) out.push('no start');
    else {
      bad('days not sure', !fresh(i.proof));
      bad('not open yet, or nobody knows', !(i.open ? i.open <= TODAY : i.rolling));
      bad('closed, or nobody knows', !(i.close ? i.close >= TODAY : i.rolling));
      bad('the last day, and nobody knows until when', i.close === TODAY && !i.soft);
      const post = p.method === 'post';
      const there = (post && i.docs_by) || i.close;
      // A week on the way, unless it is the postmark that counts.
      const way = post && !(i.postmark && i.docs_by) ? 7 : 0;
      bad('the post is too slow by now', post && !!there && there < addDays(TODAY, way));
      const short = !!there && there < addDays(TODAY, 14 + way);
      bad('no time for the papers', short && !(['passport', 'school_diploma'] as const).every((d) => who.extra.ready?.includes(d)));
    }
    // the language
    const c = who.certs.find((x) => x.test !== 'sat');
    const shows = p.routes.some((r) => {
      if (!fresh(r.proof)) return false;
      if (r.kind === 'none') return true;
      if (r.kind === 'moi') return who.extra.studied_in === r.lang;
      if (r.kind !== 'certificate' || !c || c.test !== r.test || c.score < r.min! || !c.date) return false;
      if (r.issued_from && c.date < r.issued_from) return false;
      if (r.only && who.extra.conditions[sealOf('sample', ONE)] !== true) return false;
      const till = r.max_months ? addMonths(c.date, r.max_months) : '9999';
      if (till < TODAY || (i?.close && i.close >= TODAY && till < i.close)) return false;
      const ends = certEnds(c)!;
      if (ends < TODAY || (r.to_start && ends < `${i?.term ?? '2027-01'}-01`) || (i?.close && i.close >= TODAY && ends < i.close)) return false;
      return Object.entries(r.sections ?? {}).every(([k, v]) => (c.sections?.[k as 'writing'] ?? 0) >= v);
    });
    bad('no way to show the language', !shows);
    // the school
    const e = p.needs.find((n) => n.kind === 'education');
    if (!e || !e.value || !fresh(e.proof)) out.push('education not sure');
    else {
      const s = who.school;
      const rule = (e.value as { rule?: string }).rule;
      bad('foundation first', rule === 'foundation');
      bad('lyceum only', rule === 'lyceum' && s.kind !== 'lyceum');
      if (!s.finished) {
        bad('end of school not told', s.end_year === null);
        bad('still at school', !(e.value as { expected?: boolean }).expected || !i || (s.end_year !== null && `${s.end_year}-07` > i.term));
      }
    }
    // one of several
    const several = p.needs.filter((n) => n.group);
    bad('none of several', several.length > 0 && !several.some((n) => {
      if (!fresh(n.proof)) return false;
      if (n.kind === 'other') return who.extra.conditions[sealOf('sample', HAS)] === true;
      return n.kind === 'exam' && !!n.value && who.certs.some((x) => x.test === 'sat' && x.score >= n.value!.min && x.date >= (n.value!.issued_from ?? ''));
    }));
    // the rest
    for (const n of p.needs) {
      if (n.kind === 'education' || n.soft || n.group) continue;
      if (!n.value || !fresh(n.proof)) { out.push(`${n.kind} not sure`); continue; }
      const x = who.extra;
      if (n.kind === 'grade') {
        const g = who.school.grade;
        const on = n.value.on;
        const [min5, min100] = [on['5'], on['100']];
        // 5 against 100: both ways to convert have to be enough.
        if (min5 !== undefined || min100 !== undefined) bad('average', g === null || (min5 !== undefined ? g < min5 : Math.min(((g - 1) / 4) * 100, g * 20) < min100! - 1e-9));
      }
      if (n.kind === 'years') bad('years of school', (who.school.years ?? (x.citizenship === 'UZ' && who.school.kind === 'school' ? 11 : 0)) < n.value.min);
      if (n.kind === 'ordinary') bad('no ordinary school', !['school', 'lyceum', 'college'].includes(who.school.kind));
      if (n.kind === 'funds') bad('money', x.savings === null || x.savings < n.value.amount);
      if (n.kind === 'age') {
        const born = who.person.birth_date;
        const start = `${i?.term ?? '2026-12'}-${i ? '01' : '22'}`;
        const age = born ? Math.floor((Number(start.replaceAll('-', '')) - Number(born.replaceAll('-', ''))) / 10000) : -1;
        bad('age', age < n.value.min! || age > n.value.max!);
      }
      if (n.kind === 'gap') bad('gap', (x.gap_years ?? (who.school.end_year === null ? 99 : Math.max(0, Number((i?.term ?? '2026').slice(0, 4)) - who.school.end_year))) > n.value.max);
      if (n.kind === 'work') bad('work', (x.work_years ?? 0) < n.value.years);
      if (n.kind === 'foreign') bad('foreigners only', !x.citizenship || x.citizenship === 'KR' || (!!n.value.parents && x.parents !== 'same'));
      if (n.kind === 'other') out.push('a condition in words');
      if (n.kind === 'interview') out.push('an interview or an exam is still ahead');
    }
    return out;
  }

  it('agrees on 30 000 pairs, and nobody is without a step', () => {
    const count = { a: 0, b: 0, c: 0, no: 0 };
    for (let n = 0; n < 30_000; n++) {
      const [p, who] = [aProgram(), aPerson()];
      const j = judge(p, university(), who, set());
      count[j.group]++;
      const reasons = veto(p, who, j.intake);
      expect({ group: j.group === 'a', reasons, p: n }).toEqual({ group: reasons.length === 0, reasons, p: n });
      expect(j.steps.length).toBeGreaterThan(0);
      if (j.group === 'b') expect(j.via).toBeTruthy();
    }
    // The dice have really thrown some of each.
    for (const g of ['a', 'b', 'c', 'no'] as const) expect(count[g], g).toBeGreaterThan(300);
  }, 60_000);
});

describe('what is said without being known', () => {
  const on = (kind: Route['kind'], over: Partial<Route> = {}): Route => ({ kind, proof: sure(), ...over });
  const NOTE = { uz: 'Faqat maktab ingliz tilida bo‘lgan bo‘lsa.', ru: 'Только если школа была на английском.', en: 'Only if your school was in English.' };
  it('studies in the language count only as the page says it', () => {
    const p = { routes: [on('moi', { lang: 'en', only: true, note: NOTE }), cert('ielts', 6.5)] };
    const who = (extra = {}, more = {}) => me({ certs: [], no_certs: true, ...more, extra: { studied_in: 'en', ...extra } });
    const open = go(p, who());
    const seal = sealOf('sample', NOTE);
    expect(check(open, 'language')).toMatchObject({ state: 'ask', why: 'note', route: 'moi', seal, note: NOTE });
    expect([open.group, open.steps.map((x) => x.kind)]).toEqual(['c', ['read']]);
    expect(go(p, who({ conditions: { [seal]: true } }))).toMatchObject({ group: 'a' });
    expect(check(go(p, who({ conditions: { [seal]: false } })), 'language')).toMatchObject({ state: 'lack' });
    // A certificate that settles it is not hidden behind the letter.
    expect(check(go(p, who({}, { certs: [{ test: 'ielts', score: 7, date: '2026-06-10' }], no_certs: false })), 'language')).toMatchObject({ state: 'met', why: 'cert' });
    expect(check(go({ routes: [on('moi', { lang: 'en', note: NOTE })] }, who()), 'language')).toMatchObject({ state: 'met', why: 'moi' });
  });
  it('a certificate they hold comes before a question nobody has answered', () => {
    const who = me({ certs: [{ test: 'cefr_de', score: 3, date: '2026-06-10' }] });
    const c = check(go({ teach: ['de'], routes: [on('moi', { lang: 'de' }), cert('cefr_de', 3, { only: true, note: NOTE })] }, who), 'language');
    expect([c.state, c.why, c.question]).toEqual(['ask', 'cert_course', undefined]);
  });
  it('a degree the page does not name is a question for whoever has another one, and none for a school leaver', () => {
    const phd = (needs: Requirement[]) => ({ level: 'phd' as const, needs });
    const holder = me({ uni: { degree: 'bachelor', finished: true, end_year: 2024 } });
    const unsaid = need({ kind: 'education', value: null, proof: off('unknown') });
    for (const needs of [[], [unsaid]]) {
      expect(check(go(phd(needs), holder), 'education')).toMatchObject({ state: 'ask', why: 'doubt', doubt: 'unsaid' });
      expect(check(go(phd(needs)), 'education')).toMatchObject({ state: 'never', why: 'degree_first' });
    }
    expect(check(go(phd([need({ kind: 'education', value: { need: 'master' } })]), holder), 'education').state).toBe('never');
  });
  it('but who studies on until after the start is not there yet, whichever degree it is', () => {
    const phd = (uni: object) => check(go({ level: 'phd', needs: [] }, me({ uni: { degree: 'bachelor', finished: false, ...uni } })), 'education');
    expect(phd({ end_year: 2030 })).toMatchObject({ state: 'lack', why: 'finish_first', year: 2030 });
    expect(phd({ end_year: null })).toMatchObject({ state: 'ask', why: 'untold', question: 'end_year' });
    expect(phd({ end_year: 2026 })).toMatchObject({ state: 'ask', why: 'doubt', doubt: 'unsaid' });
  });
  it('a degree in Korean is a question for whoever knows the language, whatever they studied in', () => {
    const route = on('moi', { lang: 'ko', only: true, note: NOTE });
    const p = (o: object = {}) => ({ level: 'master' as const, teach: ['ko' as const], routes: [cert('topik', 4), route], ...o });
    const who = (extra: object) => me({ uni: { degree: 'bachelor', finished: true, end_year: 2024 }, extra: { studied_in: 'uz', ...extra } });
    const lang = (extra: object, o?: object) => check(go(p(o), who(extra)), 'language');
    const seal = sealOf('sample', NOTE);
    expect(lang({})).toMatchObject({ state: 'ask', why: 'untold', question: 'levels', lang: 'ko' });
    expect(lang({ levels: { ko: 4 } })).toMatchObject({ state: 'ask', why: 'note', seal });
    expect(lang({ levels: { ko: 4 }, conditions: { [seal]: true } })).toMatchObject({ state: 'met', why: 'agreed', lang: 'ko' });
    expect(lang({ levels: { ko: 4 }, conditions: { [seal]: false } }).state).toBe('lack');
    for (const ko of [0, 2]) expect(lang({ levels: { ko } }).state).toBe('lack');
    // A school in the language is another matter, and so is a row without a condition.
    expect(lang({ levels: { ko: 4 } }, { level: 'bachelor' }).state).toBe('lack');
    expect(lang({ levels: { ko: 4 } }, { routes: [cert('topik', 4), on('moi', { lang: 'ko' })] }).state).toBe('lack');
    expect(lang({ levels: { en: 5 } }, { teach: ['en'], routes: [cert('ielts', 9), on('moi', { lang: 'en', only: true, note: NOTE })] }).state).toBe('lack');
  });
  it('money that is shown only after admission is not missing today', () => {
    const funds = need({ kind: 'funds', value: { amount: 20_000, currency: 'USD' } });
    const bank = (later?: true) => ({ needs: [EDU, funds], docs: [...program().docs.filter((d) => d.type !== 'bank_statement'), { type: 'bank_statement' as const, required: true, ...(later && { later }), proof: sure() }] });
    const poor = me({ extra: { savings: 5000 } });
    expect(check(go(bank(true), poor), 'funds')).toMatchObject({ state: 'ask', later: true });
    expect(check(go(bank(), poor), 'funds')).toMatchObject({ state: 'lack', why: 'below' });
    expect(go(bank(true), me({ extra: { savings: 20000 } })).group).toBe('a');
  });
  it('days that nobody has compared yet are not «not published»', () => {
    const quiet = (proof: Proof) => ({ ...intake({ term: '2027-03', open: null, close: null, result: null, start: null }), sure: false, proof });
    const [ours, theirs] = [off('unknown', ''), off('unknown')].map((proof) => go({ intakes: [quiet(proof)] }));
    expect([check(ours, 'window').why, check(ours, 'window').doubt, ours.steps[0].kind]).toEqual(['doubt', 'unchecked', 'ask_them']);
    expect([check(theirs, 'window').why, theirs.steps[0].kind]).toEqual(['no_dates', 'next_round']);
  });
  it('years at another university: missing straight from school, a question for a student', () => {
    const p = { needs: [EDU, need({ kind: 'other', group: 'transfer', note: NOTE })] };
    const [leaver, student] = [go(p), go(p, me({ uni: { degree: 'bachelor', finished: false, end_year: 2028 } }))];
    expect(check(leaver, 'other')).toMatchObject({ state: 'lack', transfer: true, note: NOTE });
    expect(leaver.steps.map((x) => x.kind)).toEqual(['finish']);
    expect(check(student, 'other')).toMatchObject({ state: 'ask', why: 'note' });
    expect(go(p, me({ extra: { conditions: { [sealOf('sample', NOTE)]: true } } })).group).toBe('a');
  });
});

describe('which start is shown', () => {
  const soon = { ...NOW, open: '2027-01-04', close: '2027-01-11' };
  const silent = { ...intake({ term: '2027-09', open: null, close: null }), start: null, result: null, sure: false, proof: off('unknown') };
  const ASKED = need({ kind: 'grade', value: { on: { '100': 80 } }, proof: { ...sure(), term: '2026-09' } });
  it('for whoever lacks nothing the one with days, though less is known of the other', () => {
    const j = go({ needs: [EDU, ASKED], intakes: [soon, silent] }, me({ school: { grade: null } }));
    expect([j.intake!.term, check(j, 'window').why]).toEqual(['2027-03', 'opens']);
  });
  it('also where the time for the papers is short: a start that closes in days is not hidden behind one nobody knows the days of', () => {
    const busy = me({ extra: { ready: [] } });
    const j = go({ intakes: [soon, silent] }, busy, '2026-12-30');
    expect([j.intake!.term, check(j, 'papers').why]).toEqual(['2027-03', 'too_late']);
    // A later one with days, for which the papers can be ready, suits them better.
    const later = { ...soon, term: '2027-09', start: '2027-09-01', open: '2027-05-03', close: '2027-05-28', docs_by: null, result: null };
    expect(go({ intakes: [soon, later] }, busy, '2026-12-30').intake!.term).toBe('2027-09');
  });
});
