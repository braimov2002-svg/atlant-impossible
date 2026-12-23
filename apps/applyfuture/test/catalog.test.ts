// How the document of an institution is read: whose terms, for which start, how old, and what is not said there.
import { describe, expect, it } from 'vitest';
import { accredited, applicationFee, certNeeded, certsFor, commonProof, gradeNeeded, isSolid, isStale, mergeRows, needOf, programFor, tuitionOf, type DocNeed, type Fee, type Proof, type Requirement } from '../src/shared/catalog';
import { cert, program, sure, TODAY, university } from './sample';

const grade = (min: number, over: Partial<Requirement> = {}) => ({ kind: 'grade', value: { on: { '100': min } }, proof: sure(), ...over }) as Requirement;
const fee = (over: Partial<Fee> = {}): Fee => ({ kind: 'tuition', min: 100, max: null, currency: 'USD', per: 'year', proof: sure(), ...over });

describe('the age of a fact', () => {
  it('counts from the day somebody looked, and half a year is the end of it', () => {
    const at = (day: string, state: Proof['state'] = 'confirmed') => ({ state, src: 0, at: day });
    // Today is 22 December.
    expect(['2026-06-22', '2026-06-21'].map((day) => [isStale(at(day), TODAY), isSolid(at(day), TODAY)])).toEqual([[false, true], [true, false]]);
    expect([isStale(at(TODAY, 'outdated'), TODAY), isSolid(at(TODAY, 'outdated'), TODAY)]).toEqual([true, false]);
    // Nobody has looked yet, or found nothing: that is not old, and nothing to rely on either.
    for (const day of ['', TODAY]) expect([isStale(at(day, 'unknown'), TODAY), isSolid(at(day, 'unknown'), TODAY)]).toEqual([false, false]);
  });
});

describe('a special rule', () => {
  it('takes the place of the general one about the same thing, and of nothing else', () => {
    const routes = mergeRows('routes', [cert('ielts', 5.5), cert('toefl', 71), { kind: 'moi', lang: 'en', proof: sure() }], [cert('ielts', 7), { kind: 'moi', lang: 'ko', proof: sure() }]);
    expect(routes.map((r) => `${r.kind} ${r.test ?? r.lang} ${r.min ?? ''}`.trim())).toEqual(['certificate toefl 71', 'moi en', 'certificate ielts 7', 'moi ko']);
  });

  it('where there may be several of a kind it comes on top', () => {
    const other = (en: string): Requirement => ({ kind: 'other', value: {}, note: { uz: en, en }, proof: sure() });
    expect(mergeRows('needs', [grade(70), other('A portfolio')], [grade(80), other('A letter of the embassy')]).map((x) => (x.kind === 'grade' ? x.value!.on['100'] : x.note!.en))).toEqual(['A portfolio', 80, 'A letter of the embassy']);
    const doc = (type: DocNeed['type'], required = true): DocNeed => ({ type, required });
    expect(mergeRows('docs', [doc('passport'), doc('recommendation')], [doc('passport', false), doc('recommendation')])).toEqual([doc('recommendation'), doc('passport', false), doc('recommendation')]);
    const grant = (en: string) => ({ name: { uz: en, en }, covers: 'part' as const, proof: sure() });
    expect(mergeRows('grants', [grant('A')], [grant('B')])).toHaveLength(2);
  });
});

describe('the programme for one start', () => {
  const p = program({ needs: [grade(70), grade(80, { term: '2027-09' })], fees: [fee({ min: 100, term: '2026-09' }), fee({ min: 110, term: '2027-03' })], only: { UZ: { needs: [grade(60), grade(65, { term: '2027-09' })] } } });
  const at = (term: string, citizenship = '') => programFor(p, citizenship, term);

  it('what holds for this one goes before what holds for all', () => {
    expect(['2027-03', '2027-09', ''].map((term) => needOf(at(term), 'grade')!.value!.on['100'])).toEqual([70, 80, 70]);
    expect(['2027-03', '2027-09'].map((term) => needOf(at(term, 'UZ'), 'grade')!.value!.on['100'])).toEqual([60, 65]);
    expect(at('2027-09').needs).toHaveLength(1);
  });

  it('of what there may be several it has its own, or, while it has none, what the last one had', () => {
    const three = (en: string) => ({ uz: en, en });
    const grant = (en: string, term: string) => ({ name: three(en), covers: 'part' as const, term, proof: sure() });
    const other = (en: string, term: string): Requirement => ({ kind: 'other', value: {}, note: three(en), term, proof: sure() });
    const doc = (en: string, term: string): DocNeed => ({ type: 'other', required: true, note: three(en), term, proof: sure() });
    const several = program({ grants: [grant('Half', '2027-03'), grant('Half', '2027-09')], needs: [other('A portfolio', '2027-03')], docs: [doc('A form', '2027-03'), doc('A form', '2027-09'), doc('A receipt', '2027-09')] });
    const told = (term: string) => { const x = programFor(several, '', term); return [x.grants.map((g) => g.term), x.needs.map((n) => [n.term, n.proof.state]), x.docs.map((d) => d.note!.en)]; };
    expect(told('2027-09')).toEqual([['2027-09'], [['2027-03', 'outdated']], ['A form', 'A receipt']]);
    expect(told('2027-03')).toEqual([['2027-03'], [['2027-03', 'confirmed']], ['A form']]);
  });

  it('what was said only for others comes from the last of them, as something to ask about', () => {
    expect(at('2027-03').fees).toEqual([fee({ min: 110, term: '2027-03' })]);
    // Its start stays with it: the page tells which one the price was for.
    expect(at('2027-09').fees).toEqual([fee({ min: 110, term: '2027-03', proof: { ...sure(), state: 'outdated', term: '2027-03' } })]);
    // One that is not known does not become an old one.
    const nobody = { state: 'unknown' as const, src: -1, at: '' };
    expect(programFor(program({ fees: [fee({ min: null, term: '2026-09', proof: nobody })] }), '', '2027-09').fees[0].proof).toEqual(nobody);
  });
});

describe('where most of a list comes from', () => {
  const [a, b] = [sure(), sure(1)];
  it('is the page more than half of it was compared with', () => {
    expect(commonProof([a, { ...a }, b])).toEqual(a);
    expect(commonProof([a])).toEqual(a);
    expect(commonProof([a, b])).toBeNull();
    expect(commonProof([])).toBeNull();
    // Another day, another intake or nothing known is not the same.
    expect(commonProof([a, { ...a, at: '2026-12-01' }, { ...a, term: '2027-03' }])).toBeNull();
    expect(commonProof([a, undefined, undefined])).toBeNull();
  });
});

describe('not told is not «none»', () => {
  it('a certificate: needed, one of several ways, or not determined', () => {
    const by = (...routes: Parameters<typeof certNeeded>[0]['routes']) => certNeeded({ routes });
    expect(by(cert('ielts', 6), cert('topik', 3))).toBe(true);
    expect(by(cert('ielts', 6), { kind: 'interview', proof: sure() })).toBe(false);
    expect([by({ kind: 'any', proof: sure() }), by()]).toEqual([null, null]);
    expect(certsFor({ routes: [cert('ielts', 6), { kind: 'own_exam', proof: sure() }, cert('topik', 3)] })).toEqual([{ test: 'ielts', min: 6 }, { test: 'topik', min: 3 }]);
  });

  it('a price', () => {
    expect(tuitionOf({ fees: [fee({ kind: 'dormitory' }), fee({ min: 100 })] })).toMatchObject({ kind: 'tuition', min: 100, max: 100 });
    expect(tuitionOf({ fees: [fee({ min: 100, max: 150 })] })).toMatchObject({ min: 100, max: 150 });
    const applying = (min: number | null) => applicationFee({ fees: [fee({ kind: 'application', min, per: 'once' })] });
    expect([applying(0)?.amount, applying(70)?.amount, applying(null)]).toEqual([0, 70, null]);
    expect([tuitionOf({ fees: [fee({ min: null })] }), tuitionOf({ fees: [] }), applicationFee({ fees: [fee()] })]).toEqual([null, null, null]);
  });

  it('an average: of several scales the hardest one counts', () => {
    expect(gradeNeeded({ '100': 70 })).toBe(70);
    expect(gradeNeeded({ '100': 70, '4.5': 4 })).toBeGreaterThan(80);
    expect(gradeNeeded({})).toBeNull();
  });
});

it('recognised is only who stands in the register, confirmed, and still today', () => {
  const [said] = university().accreditations;
  const by = (...list: Partial<typeof said>[]) => accredited({ accreditations: list.map((a) => ({ ...said, ...a })) }, TODAY)?.body;
  expect(by({ body: 'Ministry' })).toBe('Ministry');
  expect(by({ until: TODAY, body: 'Ministry' })).toBe('Ministry');
  expect(by({ until: '2026-12-21' })).toBeUndefined();
  for (const state of ['unknown', 'outdated'] as const) expect(by({ proof: { ...sure(), state } })).toBeUndefined();
  expect(by({ until: '2026-12-21', body: 'Old' }, { until: '2030-01-01', body: 'New' })).toBe('New');
  expect(by()).toBeUndefined();
});
