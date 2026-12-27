// What follows from the universities somebody has chosen: the round to aim for, one list of papers, the applications.
import { describe, expect, it } from 'vitest';
import type { DocNeed, Program } from '../src/shared/catalog';
import { placeOf, type DocLike } from '../src/shared/checklist';
import {
  alike, changed, chosenOf, cleanChoice, countOf, isMine, MOST, papersFor, pickRound, roundsFor, sendingOf, startsOf, still, toggled, wentIn, type Choice, type Paper,
} from '../src/shared/choose';
import { todayIn } from '../src/shared/dates';
import { findAll } from '../src/shared/find';
import type { Profile } from '../src/shared/profile';
import { DEFAULT_RULES as RULES } from '../src/shared/rounds';
import type { AppDetail, AppRow, Catalog, CatalogUniversity } from '../src/shared/types';
import { demoCatalog } from './demo';
import { NOW } from './people';
import { cert, intake, program, student, sure, TODAY, university } from './sample';

const at = (id: number, programs: Program[], over: object = {}): CatalogUniversity => ({ ...university({ slug: `u${id}`, name: `University ${id}`, programs, ...over }), id });
const catalog = (...universities: CatalogUniversity[]): Catalog => ({ ...demoCatalog(), universities });
const ask = (list: CatalogUniversity[], choice: Choice[], profile: Profile = student(), docs: DocLike[] = [], whole?: CatalogUniversity[]) =>
  chosenOf(choice, findAll(catalog(...list), profile, NOW), { profile, docs }, () => TODAY, RULES, whole);
const papers = (...x: Parameters<typeof ask>) => papersFor(ask(...x), RULES, x[2]?.extra.ready ?? []);
const of = (list: Paper[], type: string) => list.filter((p) => p.type === type);
const doc = (id: number, type: string, over: Partial<DocLike> = {}): DocLike => ({ id, type: type as DocLike['type'], part: 'main', lang: '', status: 'uploaded', reason: '', expires_on: null, ...over });
const docs = (...d: DocNeed[]) => program({ docs: d });
/** With days one can still make, seen from 22 December 2026. */
const open = (over = {}) => intake({ open: '2026-12-01', close: '2027-02-26', result: null, term: '2027-03', start: '2027-03-29', ...over });

describe('the choice as it is kept', () => {
  it('takes only what it can count with', () => {
    expect(cleanChoice(null)).toEqual([]);
    expect(cleanChoice({ id: 1 })).toEqual([]);
    expect(cleanChoice([{ id: 3, program: 'x', term: '2027-09', more: 1 }, { id: 3 }, { id: '4' }, { id: -1 }, null, { id: 5, program: 7, term: 'soon' }, { id: 6, term: '2027-13' }]))
      .toEqual([{ id: 3, program: 'x', term: '2027-09' }, { id: 5 }, { id: 6 }]);
    expect(cleanChoice(Array.from({ length: 99 }, (_, i) => ({ id: i + 1 })))).toHaveLength(MOST);
  });
  it('is pressed on and off, and keeps its order', () => {
    const list = toggled(toggled([], { id: 1 }), { id: 2, program: 'x' });
    expect(list).toEqual([{ id: 1 }, { id: 2, program: 'x' }]);
    expect(toggled(list, { id: 1 })).toEqual([{ id: 2, program: 'x' }]);
  });
  it('forgets the round with another programme', () => {
    const list = [{ id: 1, program: 'a', term: '2027-03' }, { id: 2 }];
    expect(changed(list, 1, { program: 'b' })).toEqual([{ id: 1, program: 'b' }, { id: 2 }]);
    expect(changed(list, 1, { term: '2027-09' })[0]).toEqual({ id: 1, program: 'a', term: '2027-09' });
  });
  it('drops universities that have left the catalogue, and those without a programme', () => {
    const list = [{ id: 1 }, { id: 2 }, { id: 3 }];
    expect(still(list, [at(1, [program()]), at(3, [])])).toEqual([{ id: 1 }]);
    expect(still(list, [1, 2, 3].map((id) => at(id, [program()])))).toBe(list);
  });
});

describe('the rounds', () => {
  const rounds = (intakes: Program['intakes'], missing = true, p = student()) => roundsFor(program({ intakes }), p, TODAY, RULES, missing);

  it('says of each when it is and whether there is time', () => {
    const list = rounds([
      intake({ term: '2027-02', open: '2026-10-01', close: '2026-12-01', result: null, start: '2027-02-20' }), open(), intake(),
      intake({ term: '2028-03', open: null, close: null, result: null, start: null, sure: false }),
    ]);
    expect(list.map((r) => [r.term, r.state, r.can, r.makes])).toEqual([
      ['2027-02', 'over', false, false], ['2027-03', 'open', true, true], ['2027-09', 'soon', true, true], ['2028-03', 'silent', true, true],
    ]);
    expect(list[1]).toMatchObject({ close: '2027-02-26', sure: true, left: 66, opens: null });
    expect(list[1].by! < '2027-02-26').toBe(true);
    expect(list[2]).toMatchObject({ opens: '2027-03-01' });
    expect(list[3]).toMatchObject({ close: null, sure: false, by: null });
  });
  it('never calls a round open whose opening day nobody has said', () => {
    const list = rounds([open({ open: null })]);
    expect(list[0]).toMatchObject({ state: 'unsaid', close: '2027-02-26', can: true });
    expect(pickRound(list)).toMatchObject({ why: 'unsaid' });
    expect(rounds([open({ open: null, rolling: true })])[0].state).toBe('open');
    // The day it was best to apply by has gone: it did open, and whether it still is has to be asked.
    expect(rounds([open({ open: null, close: '2026-12-10', soft: true, result: '2027-02-20' })])[0]).toMatchObject({ state: 'open', close: null, passed: '2026-12-10' });
  });
  it('ends the last day by the clock of the university', () => {
    // 21:00 in Tashkent, 1:00 of the next day in Seoul.
    const late = new Date('2027-02-26T16:00:00Z');
    const list = [at(1, [program({ intakes: [open()] })])];
    const on = (day: string) => chosenOf([{ id: 1 }], findAll(catalog(...list), student(), late), { profile: student(), docs: [] }, () => day, RULES)[0];
    expect(on(todayIn('Asia/Tashkent', late)).rounds[0].state).toBe('open');
    const seoul = on(todayIn('Asia/Seoul', late));
    expect([seoul.today, seoul.rounds[0].state, seoul.round]).toEqual(['2027-02-27', 'over', null]);
    expect(startsOf([seoul], [])[0].kind).toBe('wait');
  });
  it('tells the next round as a guess where all are over, and lets nobody begin one for it', () => {
    const list = rounds([intake({ term: '2026-09', open: '2026-03-01', close: '2026-05-28', result: null, start: '2026-09-01' })]);
    expect(list.map((r) => [r.term, r.state, r.can, r.close])).toEqual([['2026-09', 'over', false, '2026-05-28'], ['2027-09', 'expected', false, null]]);
    expect(pickRound(list)).toBeNull();
    expect(rounds([])).toEqual([]);
  });
  it('does not repeat a start as expected that is over already', () => {
    const list = rounds([intake({ term: '2027-03', open: '2026-09-01', close: '2026-11-28', result: null, start: '2027-03-02' })]);
    expect(list.map((r) => [r.term, r.state])).toEqual([['2027-03', 'over'], ['2028-03', 'expected']]);
  });
  it('days that are not confirmed, or not lately, are not sure', () => {
    expect(rounds([open({ sure: false })])[0].sure).toBe(false);
    expect(rounds([open({ proof: { state: 'confirmed', src: 0, at: '2025-01-01' } })])[0].sure).toBe(false);
  });

  it('puts forward the nearest that leaves time for the papers, and says why', () => {
    const near = open({ term: '2027-02', close: '2027-01-08', start: '2027-02-25' });
    expect(pickRound(rounds([open(), intake()]))).toMatchObject({ round: { term: '2027-03' }, why: 'nearest' });
    expect(pickRound(rounds([near, open()]))).toMatchObject({ round: { term: '2027-03' }, why: 'late' });
    // With all papers at hand the near one is fine.
    expect(pickRound(rounds([near, open()], false))).toMatchObject({ round: { term: '2027-02' }, why: 'nearest' });
    expect(pickRound(rounds([near]))).toMatchObject({ round: { term: '2027-02', makes: false }, why: 'tight' });
  });
  it('keeps to what they told and picked, while it can be made', () => {
    const list = rounds([open(), intake()]);
    expect(pickRound(list, '', '2027-09')).toMatchObject({ round: { term: '2027-09' }, why: 'wanted' });
    expect(pickRound(list, '2027-03', '2027-09')).toMatchObject({ round: { term: '2027-03' }, why: 'mine' });
    expect(pickRound(list, '2026-03')).toMatchObject({ why: 'nearest' });
  });
  it('does not offer a start before they finish school', () => {
    const list = rounds([open(), intake()], true, student({ school: { finished: false, end_year: 2027 } }));
    expect(list.map((r) => [r.term, r.early, r.can])).toEqual([['2027-03', true, false], ['2027-09', false, true]]);
    expect(pickRound(list)).toMatchObject({ round: { term: '2027-09' }, why: 'early' });
  });
  it('a round without days comes after those with days', () => {
    const silent = intake({ term: '2027-05', open: null, close: null, result: null, start: null, sure: false });
    expect(pickRound(rounds([silent, intake()]))).toMatchObject({ round: { term: '2027-09' }, why: 'nearest' });
    expect(pickRound(rounds([silent]))).toMatchObject({ round: { term: '2027-05' }, why: 'silent' });
  });
});

describe('a chosen university', () => {
  const two = at(1, [
    program({ code: 'hard', routes: [cert('ielts', 8)] }), program({ code: 'fits' }), program({ code: 'master', level: 'master', needs: [{ kind: 'education', value: { need: 'bachelor' }, proof: sure() }] }),
  ]);
  it('comes with the programme that suits best, and the others of its level', () => {
    const [c] = ask([two], [{ id: 1 }]);
    expect(c.reading.found.base.code).toBe('fits');
    expect(c.options.map((r) => r.found.base.code)).toEqual(['fits', 'hard']);
    expect(ask([two], [{ id: 1, program: 'hard' }])[0]).toMatchObject({ reading: { found: { base: { code: 'hard' } } }, options: [{}, {}] });
    expect(ask([two], [{ id: 1, program: 'master' }])[0].options).toHaveLength(1);
    // A programme that has gone is no reason to lose the university.
    expect(ask([two], [{ id: 1, program: 'gone' }])[0].reading.found.base.code).toBe('fits');
    expect(ask([two], [{ id: 9 }])).toEqual([]);
  });
  it('asks for the papers of the start that is picked', () => {
    const p = program({ intakes: [open(), intake()], docs: [{ type: 'passport', required: true }, { type: 'cv', required: true, proof: { ...sure(), term: '2027-09' } }] });
    const has = (term: string) => of(papers([at(1, [p])], [{ id: 1, term }]), 'cv');
    expect(has('2027-09')).toHaveLength(1);
    expect(has('2027-09')[0].item.required).toBe(true);
  });
  it('takes the remarks from the whole university once it has been read', () => {
    const note = { uz: 'Rangli nusxa', ru: 'Цветная копия', en: 'A colour copy' };
    const [short, long] = [undefined, note].map((n) => at(1, [docs({ type: 'passport', required: true, ...(n ? { note: n } : {}) })]));
    expect(of(papers([short], [{ id: 1 }]), 'passport')[0].for[0].note).toBeUndefined();
    expect(of(papers([short], [{ id: 1 }], undefined, [], [long]), 'passport')[0].for[0].note).toEqual(note);
  });
});

describe('one list of papers', () => {
  const a = at(1, [docs({ type: 'passport', required: true }, { type: 'school_diploma', required: true, apostille: true, translate: ['en', 'ko'] }, { type: 'motivation', required: true })]);
  const b = at(2, [program({
    docs: [
      { type: 'passport', required: true }, { type: 'school_diploma', required: true, original: true, translate: ['en'] }, { type: 'motivation', required: true },
      { type: 'recommendation', required: true, direct: true }, { type: 'application_form', required: true }, { type: 'bank_statement', required: true, later: true }, { type: 'cv', required: false },
    ],
    intakes: [open({ docs_by: '2027-02-20' })],
  })]);
  const both = papers([a, b], [{ id: 1 }, { id: 2 }]);

  it('names each paper once, with all it is for', () => {
    for (const type of ['passport', 'school_diploma', 'motivation']) expect(of(both, type), type).toHaveLength(1);
    const [diploma] = of(both, 'school_diploma');
    expect(diploma.for).toEqual([
      expect.objectContaining({ university: expect.objectContaining({ id: 1 }), apostille: 'now', langs: ['en', 'ko'] }),
      expect.objectContaining({ university: expect.objectContaining({ id: 2 }), original: 'now', langs: ['en'] }),
    ]);
    expect(diploma.for[1]).not.toHaveProperty('apostille');
    // One English translation does for both.
    expect(diploma.parts.filter((i) => i.part === 'translation').map((i) => i.langs)).toEqual([['en']]);
    expect(alike(diploma.for)).toBe(false);
    expect(alike(of(both, 'passport')[0].for)).toBe(true);
  });
  it('a letter is written for each university, and still stands there once', () => {
    expect(of(both, 'motivation')[0]).toMatchObject({ copies: 2, state: 'missing' });
    expect(of(both, 'passport')[0].copies).toBe(1);
  });
  it('tells the ways apart, and what can wait', () => {
    const way = (type: string) => of(both, type).map((p) => [p.way, p.when]);
    expect(way('passport')).toEqual([['upload', 'now']]);
    expect(way('school_diploma')).toEqual([['post', 'now']]);
    expect(way('recommendation')).toEqual([['direct', 'now']]);
    expect(way('application_form')).toEqual([['form', 'now']]);
    expect(way('bank_statement')).toEqual([['upload', 'later']]);
    expect(way('cv')).toEqual([['upload', 'free']]);
  });
  it('the earliest day of all counts, and the post has a day of its own', () => {
    const list = ask([a, b], [{ id: 1 }, { id: 2 }]);
    const [passport] = of(both, 'passport');
    expect(passport.by).toBe(list.map((c) => c.round!.by).sort()[0]);
    expect(of(both, 'school_diploma')[0].post).toBe('2027-02-13');
    expect(passport.post).toBeNull();
    expect(of(both, 'bank_statement')[0].by).toBeNull();
  });
  it('an apostille asked for after admission waits', () => {
    const [p] = of(papers([at(1, [docs({ type: 'school_diploma', required: true, apostille: 'after', original: 'after' })])], [{ id: 1 }], undefined, [doc(1, 'school_diploma')]), 'school_diploma');
    expect(p).toMatchObject({ way: 'upload', state: 'here', for: [{ apostille: 'later', original: 'after' }] });
  });
  it('knows what is here, what is half here, what was told, and what is no good', () => {
    const state = (d: DocLike[], ready: string[] | null = null) => Object.fromEntries(papers([a], [{ id: 1 }], student({ extra: { citizenship: 'UZ', ready } }), d).map((p) => [p.type, p.state]));
    expect(state([])).toMatchObject({ passport: 'missing', school_diploma: 'missing' });
    expect(state([], ['passport'])).toMatchObject({ passport: 'told', school_diploma: 'missing' });
    expect(state([doc(1, 'passport'), doc(2, 'school_diploma')])).toMatchObject({ passport: 'here', school_diploma: 'some' });
    expect(state([doc(1, 'passport', { status: 'rejected', reason: 'Blurred' }), doc(2, 'school_diploma'), doc(3, 'school_diploma', { part: 'apostille' }), doc(4, 'school_diploma', { part: 'translation', lang: 'en' })]))
      .toMatchObject({ passport: 'bad', school_diploma: 'here' });
    expect(state([doc(1, 'passport', { expires_on: '2026-01-01' })])).toMatchObject({ passport: 'bad' });
  });
  it('a letter for one university does not make it complete for both', () => {
    const [p] = of(papers([a, b], [{ id: 1 }, { id: 2 }], undefined, [doc(7, 'motivation', { about: `${placeOf(1, 'bachelor-en')}:motivation:main` })]), 'motivation');
    expect(p).toMatchObject({ copies: 2, state: 'some' });
  });
  it('«another document» is a different one at every university', () => {
    const other = (id: number, en: string) => at(id, [docs({ type: 'other', required: true, note: { uz: en, ru: en, en } })]);
    expect(of(papers([other(1, 'A form'), other(2, 'A plan')], [{ id: 1 }, { id: 2 }]), 'other')).toHaveLength(2);
  });
  it('counts what they have to bring for the application, and nothing else', () => {
    // Passport, the diploma, its school report (nobody gets by without it), the certificate and the letters.
    const now = both.filter((p) => p.when === 'now' && ['upload', 'post'].includes(p.way));
    expect(countOf(both)).toEqual({ need: now.length, here: 0 });
    expect(now.map((p) => p.type)).not.toContain('application_form');
    expect(countOf(papers([a], [{ id: 1 }], undefined, [doc(1, 'passport')])).here).toBe(1);
    expect(countOf([])).toEqual({ need: 0, here: 0 });
  });
  it('loses no paper of any university of the demo', () => {
    const c = demoCatalog();
    const p = student();
    const chosen = chosenOf(c.universities.map((u) => ({ id: u.id })), findAll(c, p, NOW), { profile: p, docs: [] }, () => TODAY, RULES);
    expect(chosen.length).toBe(c.universities.filter((u) => u.programs.length).length);
    const list = papersFor(chosen, RULES);
    expect(new Set(list.map((x) => x.key)).size).toBe(list.length);
    for (const x of chosen) for (const i of x.items.filter((n) => n.part === 'main')) {
      expect(list.some((n) => n.type === i.type && n.for.some((f) => f.university.id === x.university.id && !f.free === i.required)), `${x.university.slug} ${i.key}`).toBe(true);
    }
  });
});

describe('the applications', () => {
  const list = [at(1, [program()]), at(2, [program()]), at(3, [program({ intakes: [] })])];
  const chosen = ask(list, [{ id: 1 }, { id: 2 }, { id: 3 }]);
  const row = (over: Partial<AppRow> & { uni?: number } = {}) => {
    const { uni = 1, ...rest } = over;
    return { id: 10, status: 'draft', university: { id: uni, submit: 'portal' }, program: { code: 'bachelor-en' }, term: '2027-09', line: [], send_by: null, blocks: [], ...rest } as unknown as AppDetail;
  };
  it('begins one for each that has a round, takes the one that is there, and leaves the others', () => {
    expect(startsOf(chosen, [row()]).map((s) => [s.kind, s.chosen.university.id])).toEqual([['have', 1], ['make', 2], ['wait', 3]]);
    expect(startsOf(chosen, [row()])[1]).toMatchObject({ body: { university_id: 2, program_code: 'bachelor-en', term: '2027-09' } });
  });
  it('another start, another programme or one that is over is not the same', () => {
    for (const other of [row({ term: '2028-03' }), row({ status: 'withdrawn' }), row({ program: { code: 'x' } as AppRow['program'] })]) expect(startsOf(chosen, [other])[0].kind).toBe('make');
    expect(startsOf(chosen, [row({ status: 'submitted' })])[0].kind).toBe('have');
  });
  it('only what nothing stands in the way of goes, the most urgent first', () => {
    const { ready, waiting } = sendingOf([
      row({ id: 1, send_by: '2027-02-01' }), row({ id: 2, send_by: '2027-01-10' }), row({ id: 3 }), row({ id: 4, blocks: ['documents'] } as Partial<AppRow>), row({ id: 5, status: 'submitted' }),
    ]);
    expect(ready.map((a) => a.id)).toEqual([2, 1, 3]);
    expect(waiting.map((a) => a.id)).toEqual([4]);
  });
  it('what the student has handed in at the university themselves is not ours to send', () => {
    const line = [{ key: 'sent', state: 'done' }] as AppRow['line'];
    expect(isMine(row({ status: 'fix', line }))).toBe(false);
    expect(isMine(row({ status: 'fix' }))).toBe(true);
    expect(isMine(row({ status: 'fix', line, university: { id: 1, submit: 'cabinet' } as AppRow['university'] }))).toBe(true);
  });
  it('counts as handed in only what has been', () => {
    expect((['submitted', 'preparing', 'sent', 'draft', 'fix', 'withdrawn', 'rejected', 'declined'] as const).filter((status) => wentIn({ status }))).toEqual(['submitted', 'preparing', 'sent']);
  });
});
