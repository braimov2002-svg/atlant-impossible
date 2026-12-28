// The rows of the catalog: what may stand in them, how they lie in the database, and what of them students read.
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { programFor, type University } from '../src/shared/catalog';
import { cleanFact, cleanInstitution, columnsOf, FACT_TABLES, fromColumns, PROGRAM_TABLES, readDraft, toColumns, type FactTable, type Raw } from '../src/shared/facts';
import { briefOf, compile, compileVisa, oldestCheck, type FactState } from '../src/shared/publish';
import { demoDrafts, demoFiles, recordOf } from './demo';
import { TODAY } from './sample';

const problems = (table: FactTable, row: Raw) => cleanFact(table, row, true).problems;

describe('one fact', () => {
  it('what is needed, by its kind', () => {
    expect(problems('language_routes', { kind: 'certificate' })).toEqual(['test:required', 'min_total:required']);
    expect(problems('language_routes', { kind: 'certificate', test: 'ielts', min_total: 5.5 })).toEqual([]);
    expect(problems('language_routes', { kind: 'moi' })).toEqual(['language:required']);
    expect(problems('language_routes', { kind: 'guess' })).toEqual(['kind:invalid']);
    expect(problems('admission_requirements', { kind: 'funds', amount: 20000 })).toEqual(['currency:required']);
    expect(problems('admission_requirements', { kind: 'other' })).toEqual(['note:required']);
    expect(problems('intakes', { opens: '2026-12-01', closes: '2027-01-10' })).toEqual(['term:required']);
  });
  it('what cannot be', () => {
    const one = (table: FactTable, row: Raw) => problems(table, row)[0];
    expect(one('language_routes', { kind: 'certificate', test: 'ielts', min_total: 5.7 })).toBe('min_total:score');
    expect(one('language_routes', { kind: 'certificate', test: 'topik', min_total: 7 })).toBe('min_total:score');
    expect(one('language_routes', { kind: 'certificate', test: 'topik', min_total: 3, sections: { writing: 5 } })).toBe('sections:invalid');
    expect(one('intakes', { term: '2027-03', opens: '2027-01-10', closes: '2026-12-01' })).toBe('closes:order');
    expect(one('intakes', { term: '2027-03', closes: '2027-05-01' })).toBe('closes:order');
    expect(one('intakes', { term: '2027-3', closes: '2027-01-01' })).toBe('term:invalid');
    expect(one('intakes', { term: '2027-03' })).toBe('closes:required');
    expect(one('tuition_fees', { kind: 'tuition', amount_min: 5, amount_max: 4, currency: 'KRW', per: 'year' })).toBe('amount_max:order');
    expect(one('tuition_fees', { kind: 'tuition', amount_min: '5', currency: 'KRW', per: 'year' })).toBe('amount_min:invalid');
    expect(one('admission_requirements', { kind: 'grade', on: { '100': 101 } })).toBe('on:invalid');
    expect(one('programs', { code: 'x', level: 'bachelor', name: { en: 'X' }, teach: ['en'], fields: ['it'], apply_url: 'javascript:alert(1)' })).toBe('apply_url:invalid');
    expect(problems('required_documents', { type: 'passport', requierd: true })).toEqual(['requierd:unknown']);
  });
  it('which certificates count, what is one of several, and which day the post has to be out', () => {
    const cert = { kind: 'certificate', test: 'ielts', min_total: 5.5 };
    const note = { en: 'Only the one taken on paper' };
    expect(problems('language_routes', { ...cert, issued_from: '2025-02-04', max_months: 24, only: true, note })).toEqual([]);
    expect(problems('language_routes', { ...cert, only: true })).toEqual(['note:required']);
    // Studies in the language: with `only` the person is asked what the note says.
    expect(problems('language_routes', { kind: 'moi', language: 'en', only: true, note })).toEqual([]);
    expect(problems('language_routes', { kind: 'moi', language: 'en', only: true })).toEqual(['note:required']);
    expect(problems('language_routes', { kind: 'own_exam', language: 'en', only: true, note })).not.toEqual([]);
    expect(problems('language_routes', { ...cert, issued_from: '2025-02-30', max_months: 0 })).toEqual(['issued_from:invalid', 'max_months:invalid']);
    expect(problems('language_routes', { kind: 'conditional', language: 'de', max_months: 24 })).toEqual(['test:required']);
    expect(problems('admission_requirements', { kind: 'exam', test: 'sat', min: 960, issued_from: '2024-01-01', group: 'aptitude' })).toEqual([]);
    expect(problems('admission_requirements', { kind: 'other', note, group: 'Two words' })).toEqual(['group:invalid']);
    expect(problems('admission_requirements', { kind: 'years', min: 12, foundation: true })).toEqual([]);
    expect(problems('admission_requirements', { kind: 'interview', form: 'exam', place: 'onsite' })).toEqual([]);
    expect(problems('admission_requirements', { kind: 'interview', form: 'talk' })).toEqual(['form:invalid']);
    expect(problems('intakes', { term: '2027-03', closes: '2027-01-01', docs_by: '2027-01-06', postmark: true })).toEqual([]);
    expect(problems('intakes', { term: '2027-03', closes: '2027-01-01', postmark: true })).toEqual(['docs_by:required']);
  });
  it('what the page does not say has nothing but its kind', () => {
    expect(problems('language_routes', { kind: 'any', said: false })).toEqual([]);
    expect(problems('language_routes', { kind: 'any' })).toEqual(['kind:invalid']);
    expect(problems('tuition_fees', { kind: 'tuition', said: false })).toEqual([]);
    expect(problems('tuition_fees', { said: false })).toEqual(['kind:required']);
  });
  it('an institution', () => {
    const good = { slug: 'x', name: 'X', country: 'KR', city: 'Seoul', type: 'university', website: 'https://example.edu/' };
    expect(cleanInstitution({ ...good, slug: 'A b', website: 'example.edu' }).problems.sort()).toEqual(['slug:invalid', 'website:invalid']);
    // Who hands an application over: the student, unless it is a partner. Nothing goes straight into the system of a university yet.
    for (const submit of [undefined, 'portal', 'cabinet']) expect(cleanInstitution({ ...good, submit })).toMatchObject({ row: { submit: submit ?? 'portal' }, problems: [] });
    expect(cleanInstitution({ ...good, submit: 'api' }).problems).toEqual(['submit:later']);
    expect(cleanInstitution({ ...good, submit: 'post' }).problems).toEqual(['submit:invalid']);
  });
});

describe('in the database', () => {
  const db = new DatabaseSync(':memory:');
  for (const f of ['0001_init.sql', '0002_moves.sql', '0006_postmark.sql']) db.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));

  it('has every column the rows are written to', () => {
    for (const table of FACT_TABLES) {
      const there = (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
      expect(there, table).toEqual(expect.arrayContaining([...columnsOf(table), 'source_id', 'state', 'checked_at', 'checked_by', 'drafted_by', 'replaces_id', 'updated_at']));
    }
  });
  it('gives back each row as it was written', () => {
    db.exec("INSERT INTO institutions (id, slug, country, name) VALUES (1, 'x', 'KR', 'X')");
    db.exec("INSERT INTO programs (id, institution_id, code) VALUES (1, 1, 'x')");
    const parent = { institution: 'institution_id', program: 'program_id', country: 'country' };
    const put = (table: FactTable, row: Raw) => {
      const cols = columnsOf(table);
      const [key, value] = table === 'country_visa_rules' ? [parent.country, 'KR'] : table === 'programs' || table === 'accreditations' ? [parent.institution, 1] : [parent.program, 1];
      const { row: clean } = cleanFact(table, row);
      const { lastInsertRowid } = db.prepare(`INSERT INTO ${table} (${[key, ...cols].join()}) VALUES (${[key, ...cols].map(() => '?').join()})`).run(value, ...toColumns(table, clean));
      return { clean, back: fromColumns(table, db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(lastInsertRowid) as Record<string, unknown>) };
    };
    let n = 0;
    for (const d of demoDrafts()) {
      for (const [table, rows] of [['accreditations', d.accreditations], ['programs', d.programs], ...d.programs.flatMap((p) => PROGRAM_TABLES.map((t) => [t, p.facts[t]] as const))] as [FactTable, { row: Raw }[]][]) {
        for (const { row } of rows) {
          if (table === 'programs') db.exec('DELETE FROM programs WHERE id > 1');
          const { clean, back } = put(table, row);
          expect(back, `${table} ${JSON.stringify(row)}`).toEqual(clean);
          n++;
        }
      }
    }
    expect(n).toBeGreaterThan(80);
    for (const [table, row] of [
      ['language_routes', { kind: 'conditional', test: 'ielts', min_total: 4.5, course: 'language-en', language: 'en' }], ['language_routes', { kind: 'certificate', test: 'ielts', min_total: 6, sections: { writing: 5.5 }, to_start: true }],
      ['admission_requirements', { kind: 'education', need: 'school', expected: false }],
      ['language_routes', { kind: 'certificate', test: 'cefr_de', min_total: 6, issued_from: '2024-09-15', max_months: 24, only: true, note: { en: 'x' } }], ['intakes', { term: '2027-03', docs_by: '2027-01-06', postmark: true }],
      ['admission_requirements', { kind: 'exam', test: 'sat', min: 960, issued_from: '2024-01-01', group: 'aptitude' }], ['admission_requirements', { kind: 'years', min: 12, foundation: true }], ['admission_requirements', { kind: 'interview', form: 'exam', place: 'onsite' }],
      ['admission_requirements', { kind: 'foreign' }], ['country_visa_rules', { kind: 'funds', amount: 20000, currency: 'USD', citizenship: 'UZ', levels: ['language'] }],
    ] as [FactTable, Raw][]) {
      const { clean, back } = put(table, row);
      expect(back).toEqual(clean);
    }
  });
});

describe('a draft file', () => {
  const copy = () => structuredClone(demoFiles().find((f) => f.slug === 'demo-hangang')!) as { programs: Record<string, Raw[] & Raw>[]; sources: Record<string, Raw>; accreditations: Raw[] } & Raw;
  it('every fact names a source and quotes it', () => {
    const f = copy();
    delete f.programs[1].language_routes[0].quote;
    f.programs[1].tuition_fees[0].source = 'somewhere';
    delete f.accreditations[0].source;
    f.programs[2].code = f.programs[1].code;
    expect(readDraft(f).problems).toEqual(['accreditations.0.source:required', 'programs.1.language_routes.0.quote:required', 'programs.1.tuition_fees.0.source:unknown', 'programs.2.code:twice']);
  });
  it('without any way to show the language it is not whole: what the page does not say is written down too', () => {
    const f = copy();
    f.programs[0].language_routes = [] as never;
    expect(readDraft(f).problems).toEqual(['programs.0.language_routes:required']);
    expect(readDraft([]).problems).toContain('file:invalid');
  });
});

describe('what students read', () => {
  const draft = () => demoDrafts().find((d) => d.institution.slug === 'demo-hangang')!;
  const of = (fate: (table: string, row: Raw, program: string) => FactState | undefined): University => compile(recordOf(draft(), (t, r, p) => { const state = fate(t, r, p); return state ? { state } : {}; }));
  const ko = (u: University) => u.programs.find((p) => p.code === 'bachelor-ko')!;

  it('a confirmed programme with everything that belongs to it, each fact with its page and its day', () => {
    const u = of(() => undefined);
    expect(u.programs.map((p) => p.code)).toEqual(['language-ko', 'bachelor-ko', 'bachelor-en', 'master-en']);
    const p = ko(u);
    expect(p.routes.map((r) => [r.kind, r.test, r.min, r.lang, r.place])).toEqual([['certificate', 'topik', 3, undefined, undefined], ['own_exam', undefined, undefined, 'ko', 'online']]);
    expect(p.interview).toBe('maybe');
    expect(p.checked).toMatchObject({ state: 'confirmed', at: TODAY });
    for (const x of [...p.routes, ...p.needs, ...p.fees, ...p.intakes, ...p.docs, ...p.grants, ...u.accreditations]) expect(u.sources[x.proof!.src].url).toMatch(/^https:/);
    expect(u.sources[u.accreditations[0].proof.src].kind).toBe('register');
    expect(oldestCheck(u)).toBe(TODAY);
  });

  it('no draft ever gets out, whichever row it is', () => {
    const tables = [...PROGRAM_TABLES, 'accreditations', 'programs'];
    const secret = 'DRAFT-ONLY';
    for (const table of tables) {
      const d = draft();
      const mark = (rows: { row: Raw }[]) => { for (const x of rows) { x.row.quote = secret; x.row.note = { uz: secret }; for (const k of ['amount_min', 'min_total', 'min'] as const) if (k in x.row) x.row[k] = 987654; for (const k of ['opens', 'closes'] as const) if (k in x.row) x.row[k] = '2031-01-01'; } };
      if (table === 'accreditations') mark(d.accreditations);
      else for (const p of d.programs) mark(table === 'programs' ? [p] : p.facts[table as (typeof PROGRAM_TABLES)[number]]);
      const u = compile(recordOf(d, (t) => (t === table ? { state: 'draft' } : {})));
      expect(JSON.stringify(u), table).not.toMatch(/DRAFT-ONLY|987654|2031-01-01/);
      if (table === 'programs') expect(u.programs).toEqual([]);
      if (table === 'accreditations') expect(u.accreditations).toEqual([]);
      if (table === 'language_routes') expect(ko(u).routes).toEqual([{ kind: 'any', proof: expect.objectContaining({ state: 'unknown', at: '' }) }]);
      if (table === 'intakes') expect(ko(u).intakes).toEqual([]);
      // Nobody can say yet that nothing is missing.
      if (['admission_requirements', 'language_routes', 'required_documents'].includes(table)) expect(ko(u).checked.state).toBe('unknown');
    }
  });

  it('a draft that would take the place of a confirmed row changes nothing yet', () => {
    const r = recordOf(draft());
    const p = r.programs[1];
    const now = p.facts.language_routes[0];
    p.facts.language_routes.push({ ...now, id: 999, row: { ...now.row, min_total: 5 }, state: 'draft', checked_at: null, replaces_id: now.id });
    expect(ko(compile(r))).toEqual(ko(of(() => undefined)));
  });

  it('what a moderator did not find is not determined, not free', () => {
    const p = ko(of((t, r) => (t === 'tuition_fees' && r.kind === 'application' ? 'unknown' : undefined)));
    expect(p.fees.find((f) => f.kind === 'application')).toMatchObject({ min: null, proof: { state: 'unknown', at: TODAY } });
  });

  it('where the page does not say the thing itself, the note tells what it says instead', () => {
    const note = { uz: 'Narx yanvarda aytiladi.', ru: '', en: 'The price will be told in January.' };
    const silent = (state: FactState) => {
      const r = recordOf(draft());
      for (const t of ['tuition_fees', 'admission_requirements', 'language_routes', 'intakes'] as const) {
        const [x] = r.programs[1].facts[t];
        r.programs[1].facts[t] = [{ ...x, state, row: { kind: x.row.kind, term: x.row.term, said: false, note } as Raw as typeof x.row }];
      }
      const p = ko(compile(r));
      return [p.fees[0], p.needs[0], p.routes[0], p.intakes[0]];
    };
    for (const x of silent('unknown')) expect(x).toMatchObject({ note, proof: { state: 'unknown' } });
    expect(silent('unknown')[0]).toMatchObject({ min: null, max: null });
    // What nobody has looked at yet stays inside, its note too.
    expect(JSON.stringify(silent('draft'))).not.toContain('January');
  });

  /** The programme taught in Korean, with rows written over or added. */
  const written = (table: 'admission_requirements' | 'language_routes' | 'required_documents' | 'intakes', rows: (Raw & { state?: FactState })[], keep = false) => {
    const r = recordOf(draft());
    const facts = r.programs[1].facts;
    const [first] = facts[table];
    facts[table] = [...(keep ? facts[table] : []), ...rows.map(({ state = 'confirmed', ...raw }, n) => ({ ...first, id: 2000 + n, state, row: { ...cleanFact(table, raw).row } }))];
    return compile(r);
  };
  it('the newer fields come out where the rules look for them', () => {
    const needs = ko(written('admission_requirements', [
      { kind: 'years', min: 12, foundation: true }, { kind: 'interview', form: 'exam', place: 'onsite' },
      { kind: 'exam', test: 'sat', min: 960, issued_from: '2024-01-01', group: 'aptitude' }, { kind: 'other', group: 'aptitude', note: { en: 'TestAS' }, said: false, state: 'unknown' },
    ])).needs;
    expect(needs.map((n) => [n.kind, n.value, n.group])).toEqual([
      ['years', { min: 12, foundation: true }, undefined], ['interview', { form: 'exam', place: 'onsite' }, undefined], ['exam', { test: 'sat', min: 960, issued_from: '2024-01-01' }, 'aptitude'], ['other', null, 'aptitude'],
    ]);
    const u = written('language_routes', [{ kind: 'certificate', test: 'cefr_de', min_total: 6, issued_from: '2024-09-15', max_months: 24, only: true, note: { en: 'Goethe' } }]);
    expect(ko(u).routes[0]).toMatchObject({ issued_from: '2024-09-15', max_months: 24, only: true });
    // The lists have to know which note was answered.
    expect(ko(briefOf(u)).routes[0].note).toMatchObject({ en: 'Goethe' });
    expect(ko(written('intakes', [{ term: '2027-03', closes: '2027-01-01', docs_by: '2027-01-06', postmark: true }])).intakes[0]).toMatchObject({ docs_by: '2027-01-06', postmark: true });
  });
  it('an entrance exam is no interview', () => {
    const asked = (row: Raw) => ko(written('admission_requirements', [row])).interview;
    expect(asked({ kind: 'interview', form: 'exam' })).toBe(asked({ kind: 'contest' }));
    expect(asked({ kind: 'interview' })).toBe('yes');
  });
  it('papers the page does not name stand apart from those it does', () => {
    const gap = { type: 'uni_diploma', said: false, note: { en: 'The list could not be opened' } };
    const p = ko(written('required_documents', [{ ...gap, state: 'unknown' }], true));
    expect(p.docs.some((d) => d.type === 'uni_diploma')).toBe(false);
    expect(p.unlisted).toMatchObject([{ type: 'uni_diploma', note: { en: 'The list could not be opened' }, proof: { state: 'unknown', at: TODAY } }]);
    // One nobody has looked at yet stays inside, and one only some have to bring is no gap.
    for (const more of [{ state: 'draft' as const }, { state: 'unknown' as const, required: false }, { state: 'unknown' as const, later: true }]) expect(ko(written('required_documents', [{ ...gap, ...more }], true)).unlisted).toBeUndefined();
    // It may hold for the citizens of one country alone.
    const uz = ko(written('required_documents', [{ ...gap, state: 'unknown', citizenship: 'UZ' }], true));
    expect([programFor(uz, 'UZ').unlisted?.length, programFor(uz, 'KZ').unlisted]).toEqual([1, undefined]);
  });

  it('terms of their own for citizens of one country', () => {
    const r = recordOf(draft());
    const [route] = r.programs[1].facts.language_routes;
    r.programs[1].facts.language_routes.push({ ...route, id: 1000, row: { ...route.row, min_total: 4, citizenship: 'UZ' } });
    const p = ko(compile(r));
    expect(p.routes.map((x) => x.min)).toEqual([3, undefined]);
    expect(programFor(p, 'UZ').routes.map((x) => x.min)).toEqual([undefined, 4]);
    expect(programFor(p, 'KZ').routes.map((x) => x.min)).toEqual([3, undefined]);
  });

  it('visa rules stand apart, drafts of them stay inside', () => {
    const row = cleanFact('country_visa_rules', { kind: 'funds', amount: 20000, currency: 'USD', citizenship: 'UZ', note: { uz: 'x' } }).row;
    const base = { id: 1, row, source_id: 1, checked_at: TODAY, replaces_id: null };
    const sources = [{ id: 1, url: 'https://visa.example/', title: 'Visa', kind: 'official' as const }];
    expect(compileVisa([{ ...base, state: 'confirmed' }], sources)).toMatchObject({ visa: [{ kind: 'funds', amount: 20000, citizenship: 'UZ', proof: { state: 'confirmed', src: 0 } }], sources: [{ url: 'https://visa.example/' }] });
    expect(compileVisa([{ ...base, state: 'draft' }], sources)).toEqual({ visa: [], sources: [] });
  });
});
