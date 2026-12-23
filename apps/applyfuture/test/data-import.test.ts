import { describe, expect, it } from 'vitest';
import { makeWords } from '../src/client/staff/data/facts/words';
import { readFile, sizeOf, wrongOf } from '../src/client/staff/data/institution/file';
import { deskOf, gapsOf, isThere, needsOf } from '../src/client/staff/data/institution/way';
import { PROGRAM_TABLES, type FactRow } from '../src/shared/facts';
import { LANGS, type Lang } from '../src/shared/names';
import type { DataFact, DataInstitution, DataProgram } from '../src/shared/types';
import { demoCatalog, demoFiles, type Fate } from './demo';
import { TODAY } from './sample';

const words = Object.fromEntries(LANGS.map((l) => [l, makeWords(l)])) as Record<Lang, ReturnType<typeof makeWords>>;
type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const haedong = () => copy(demoFiles().find((f) => f.slug === 'demo-haedong')!) as Any;
const read = (x: unknown) => readFile(typeof x === 'string' ? x : JSON.stringify(x));
/** What is said about a file, as one line for each problem. */
const said = (x: unknown, lang: Lang = 'en') => {
  const r = read(x);
  return r.problems.map((code) => { const { where, field, text } = wrongOf(code, r, words[lang]); return [where, field, text].filter(Boolean).join(' | ').replace(/[\u00a0\u202f]/g, ' '); });
};

describe('a draft file before it comes in', () => {
  it('is counted: what there is to compare, what its pages do not say, when they were read', () => {
    for (const file of demoFiles()) {
      const r = read(file);
      expect(r.problems, String(file.slug)).toEqual([]);
      const size = sizeOf(r);
      expect(size.facts).toBeGreaterThan(10);
      expect(size.unsaid).toBeLessThan(size.facts);
      expect(size.from! <= size.to!).toBe(true);
    }
    expect(sizeOf(read(haedong())).facts).toBe(25);
    // Some editors put a mark before the first character.
    expect(read(`\uFEFF${JSON.stringify(haedong())}`).kind).toBe('institution');
  });

  it('tells a country from an institution, and anything else from both', () => {
    const visa = { country: 'KR', sources: { rules: { url: 'https://demo-visa.example/kr', title: 'DEMO visa rules', kind: 'official', lang: 'en', seen_at: TODAY } }, country_visa_rules: [] };
    expect(read(visa)).toMatchObject({ kind: 'country', problems: [] });
    expect(sizeOf(read(visa))).toEqual({ facts: 0, unsaid: 0, from: TODAY, to: TODAY });
    for (const other of ['{"slug": "demo-', '', 'slug,name']) expect(said(other), other).toEqual([words.en.t('im_x_json')]);
    for (const other of [[], 5, null, 'text', { universities: [] }]) expect(said(JSON.stringify(other)), JSON.stringify(other)).toEqual([words.en.t('im_x_file')]);
    expect(sizeOf(read('{'))).toEqual({ facts: 0, unsaid: 0, from: undefined, to: undefined });
  });

  it('says where a mistake is and what to do about it', () => {
    const f = haedong();
    delete f.programs[0].tuition_fees[0].currency;
    f.programs[1].language_routes = [];
    f.programs[1].code = f.programs[0].code;
    f.accreditations[0].source = 'elsewhere';
    f.sources.guide.url = 'demo';
    f.colour = 'blue';
    delete f.city;
    const all = said(f);
    expect(all).toContain('Global Hospitality: Fee, row 1 | Currency | Choose the currency.');
    expect(all.some((x) => /^Culinary Arts \| Proof of language \| At least one is needed\./.test(x))).toBe(true);
    expect(all.some((x) => x.startsWith('Culinary Arts | ') && x.endsWith(words.en.t('im_x_twice')))).toBe(true);
    expect(all.some((x) => /^Accreditation, row 1 \| .*elsewhere/.test(x))).toBe(true);
    expect(all.some((x) => x.startsWith(`${words.en.t('im_page', { x: 'guide' })} | `))).toBe(true);
    expect(all).toContain('colour | There is no such field.');
    expect(all.some((x) => x.startsWith('City | '))).toBe(true);
  });

  it('has words for whatever can be wrong, in every language', () => {
    const BROKEN = /undefined|null|NaN|\{|\}|\[object|[a-z]+_[a-z]+|:(required|invalid|unknown|twice|too_long)/;
    // Each value of the file in turn is taken out, and is something it cannot be.
    const paths = (x: unknown, at: (string | number)[] = []): (string | number)[][] => (typeof x === 'object' && x ? Object.entries(x).flatMap(([k, v]) => [[...at, k], ...paths(v, [...at, k])]) : []);
    const codes = new Map<string, unknown>();
    for (const file of [demoFiles()[0], haedong()]) {
      for (const path of paths(file)) {
        for (const value of [undefined, 'x!', -1, [], {}, null, '9'.repeat(4000)]) {
          const broken = copy(file) as Any;
          const last = path.at(-1)!;
          const holder = path.slice(0, -1).reduce((o: Any, k) => o[k], broken);
          if (value === undefined) delete holder[last];
          else holder[last] = value;
          for (const code of read(broken).problems) if (!codes.has(code)) codes.set(code, broken);
        }
      }
    }
    // So many different ones that nothing was left out by accident.
    expect(codes.size).toBeGreaterThan(250);
    for (const lang of LANGS) {
      for (const [code, broken] of codes) {
        const w = wrongOf(code, read(broken), words[lang]);
        expect(w.text, `${lang} ${code}`).not.toBe('');
        // A field nobody knows is called what the file calls it, all others have a name.
        for (const part of [w.text, w.where, ...(code.endsWith(':unknown') ? [] : [w.field])]) expect(part, `${lang} ${code}`).not.toMatch(BROKEN);
      }
    }
  });
});

const fact = (table: DataFact['table'], id: number, more: Partial<DataFact> = {}, row: FactRow = {}): DataFact => ({
  table, id, row: { said: true, ...row }, source_id: 1, state: 'confirmed', checked_at: TODAY, checked_by: null, auto: false, drafted_by: 'staff', replaces_id: null, updated_at: '1', ...more,
});
const program = (id: number, more: Partial<DataFact> = {}, facts: DataFact[] = []): DataProgram => ({ ...fact('programs', id, more), facts });

describe('what keeps an institution from being seen', () => {
  const needs = (blocks: DataInstitution['blocks'], accreditations: DataFact[], programs: DataProgram[] = []) => needsOf({ blocks, accreditations, programs }, TODAY).map(({ key, why, fact: x, n }) => ({ key, why, id: x?.id, n }));

  it('is said with the reason, and leads to the row that would settle it', () => {
    const acc = (id: number, more: Partial<DataFact> = {}, row: FactRow = {}) => fact('accreditations', id, more, row);
    expect(needs([], [acc(1)])).toEqual([]);
    expect(needs(['accreditation'], [])).toEqual([{ key: 'accreditation', why: 'none', id: undefined, n: 0 }]);
    expect(needs(['accreditation'], [acc(1, { state: 'draft', checked_at: null }), acc(2, { state: 'draft', checked_at: null })])).toEqual([{ key: 'accreditation', why: 'draft', id: 1, n: 2 }]);
    expect(needs(['accreditation'], [acc(1, { state: 'unknown' }, { said: false })])).toMatchObject([{ why: 'unsaid' }]);
    expect(needs(['accreditation'], [acc(1, {}, { valid_until: '2020-01-01' })])).toMatchObject([{ why: 'over', id: 1 }]);
    expect(needs(['accreditation'], [acc(1, { checked_at: '2020-01-01' })])).toMatchObject([{ why: 'old', id: 1 }]);
    expect(needs(['accreditation'], [acc(1, { state: 'outdated' })])).toMatchObject([{ why: 'marked', id: 1 }]);
    // A draft beside a confirmed programme is a change of it, not a programme of its own.
    expect(needs(['programs'], [], [program(5, { state: 'unknown' }), program(6, { state: 'draft', checked_at: null, replaces_id: 5 })])).not.toMatchObject([{ why: 'draft' }]);
    expect(needs(['programs', 'country'], [], [program(7, { state: 'draft', checked_at: null })])).toMatchObject([{ key: 'programs', why: 'draft', id: 7 }, { key: 'country', why: 'closed' }]);
  });
});

describe('what students are left without', () => {
  const programs = (fate?: (table: string, row: FactRow) => Fate) => demoCatalog(fate).universities.find((u) => u.slug === 'demo-haedong')!.programs;
  it('is nothing once every row is compared, and what waits is named', () => {
    for (const p of programs()) expect(gapsOf(p, TODAY), p.code).toEqual([]);
    const left = { tuition_fees: ['price', 'fee'], language_routes: ['language'], required_documents: ['papers'], intakes: ['dates'], admission_requirements: ['education'], scholarships: [] } as const;
    for (const table of PROGRAM_TABLES) {
      const [p] = programs((t) => (t === table ? { state: 'draft' } : {}));
      const gaps = gapsOf(p, TODAY);
      expect(gaps, table).toEqual(expect.arrayContaining([...left[table]]));
      if (!left[table].length) expect(gaps, table).toEqual([]);
    }
    // What was compared too long ago is as good as open.
    expect(gapsOf(programs(() => ({ checked_at: '2020-01-01' }))[0], TODAY)).toEqual(expect.arrayContaining(['price', 'language', 'papers', 'dates']));
  });
});

describe('an address inside the desk of an institution', () => {
  const x = {
    sources: [{ id: 3 }] as DataInstitution['sources'],
    accreditations: [fact('accreditations', 8, { source_id: null })],
    programs: [program(5, {}, [fact('tuition_fees', 9)])],
  };
  const there = (at: Parameters<typeof deskOf>[1]) => isThere(x, at?.view ?? 'pages', new URLSearchParams(deskOf(1, at).split('?')[1]));
  it('names something that is there, or the list is shown', () => {
    expect(deskOf(1)).toBe('/staff/data/u/1');
    expect(deskOf(1, { view: 'pages', source: '3' })).toBe('/staff/data/u/1?source=3');
    expect([{ source: '3' }, { source: 'none' }, { fact: 'tuition_fees:9' }, { view: 'programs', program: '5' }, { view: 'programs', program: 'all' }, { view: 'programs', fact: 'programs:5' }].map((at) => there(at as never))).toEqual([true, true, true, true, true, true]);
    expect([{}, { source: '4' }, { fact: 'tuition_fees:1' }, { view: 'programs' }, { view: 'programs', program: '3' }, { view: 'general', source: '3' }, { view: 'reports' }].map((at) => there(at as never))).toEqual([false, false, false, false, false, false, false]);
  });
});
