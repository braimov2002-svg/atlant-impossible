import { describe, expect, it } from 'vitest';
import { data } from '../src/client/i18n/data';
import { isOld, makeWords, specOf, type AnyTable } from '../src/client/staff/data/facts/words';
import { cleanFact, COMMON_FIELDS, FACT_TABLES, PROGRAM_TABLES, spec, TABLES, type FactRow, type FactTable, type Raw } from '../src/shared/facts';
import { LANGS, type Lang } from '../src/shared/names';
import { demoDrafts } from './demo';

const words = Object.fromEntries(LANGS.map((l) => [l, makeWords(l)])) as Record<Lang, ReturnType<typeof makeWords>>;
const row = (table: FactTable, raw: Raw): FactRow => {
  const { row: r, problems } = cleanFact(table, raw);
  expect(problems, `${table} ${JSON.stringify(raw)}`).toEqual([]);
  return r;
};
/** As people read it: the spaces and hyphens that keep things together on a line are like any other. */
const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ').replace(/\u2011/g, '-');
const say = (table: FactTable, raw: Raw, around = {}, lang: Lang = 'en') => plain(words[lang].line(table, row(table, raw), around));
const T = (en: string) => ({ uz: `${en} uz`, ru: `${en} ru`, en });
/** One row of each kind there is, with everything filled in. */
const FULL: [FactTable, Raw][] = [
  ['accreditations', { body: 'Ministry of Education', number: '0451', valid_from: '2024-03-01', valid_until: '2029-02-28' }],
  ['programs', { code: 'bachelor-business', level: 'bachelor', name: T('Business'), teach: ['en', 'ko'], fields: ['business', 'it'], majors: ['Marketing', 'Finance'], months: 48, method: 'portal', apply_url: 'https://apply.example.com/' }],
  ['intakes', { term: '2027-03', opens: '2026-10-01', closes: '2026-11-15', docs_by: '2026-11-20', result_on: '2026-12-28', starts_on: '2027-03-02', soft: true }],
  ['admission_requirements', { kind: 'education', need: 'school', rule: 'foundation', expected: true }],
  ['admission_requirements', { kind: 'grade', on: { '100': 70, '4.5': 2.5 }, mandatory: false }],
  ['admission_requirements', { kind: 'years', min: 12 }],
  ['admission_requirements', { kind: 'foreign', parents: true }],
  ['admission_requirements', { kind: 'funds', amount: 20_000, currency: 'USD' }],
  ['admission_requirements', { kind: 'age', min: 18, max: 30 }],
  ['admission_requirements', { kind: 'gap', max: 3 }],
  ['admission_requirements', { kind: 'work', years: 2 }],
  ['admission_requirements', { kind: 'exam', test: 'sat', min: 1200 }],
  ['admission_requirements', { kind: 'interview' }],
  ['admission_requirements', { kind: 'contest' }],
  ['admission_requirements', { kind: 'women' }],
  ['admission_requirements', { kind: 'other', note: T('A drawing test') }],
  ['language_routes', { kind: 'certificate', test: 'ielts', min_total: 5.5, sections: { reading: 5, writing: 5.5 }, to_start: true }],
  ['language_routes', { kind: 'own_exam', language: 'ko', place: 'online' }],
  ['language_routes', { kind: 'interview', language: 'en', place: 'onsite' }],
  ['language_routes', { kind: 'moi', language: 'en' }],
  ['language_routes', { kind: 'conditional', language: 'ko', course: 'korean', test: 'topik', min_total: 2 }],
  ['language_routes', { kind: 'none' }],
  ...(['tuition', 'application', 'admission', 'insurance', 'dormitory', 'other'].map((kind) => ['tuition_fees', { kind, amount_min: 100, amount_max: 250.5, currency: 'EUR', per: 'semester', year: 2027 }]) as [FactTable, Raw][]),
  ['scholarships', { name: T('New student'), covers: 'part' }],
  ['required_documents', { type: 'school_diploma', required: false, apostille: 'after', translate: ['en', 'ko'], original: 'yes', later: true, direct: true }],
  ...(['funds', 'language', 'interview', 'document', 'fee', 'work', 'other'].map((kind) => ['country_visa_rules', { kind, levels: ['bachelor', 'master'], amount: 10_000_000, currency: 'KRW', note: T('For a year') }]) as [FactTable, Raw][]),
  ['admission_requirements', { kind: 'ordinary' }],
  ['intakes', { term: '2027-03', closes: '2026-11-15', docs_by: '2026-11-20', postmark: true }],
  ['admission_requirements', { kind: 'years', min: 12, foundation: true }],
  ['admission_requirements', { kind: 'exam', test: 'sat', min: 960, issued_from: '2024-01-01', group: 'aptitude' }],
  ['admission_requirements', { kind: 'other', group: 'aptitude', note: T('A TestAS result') }],
  ...(['interview', 'exam'].flatMap((form) => ['online', 'onsite'].map((place) => ['admission_requirements', { kind: 'interview', form, place }])) as [FactTable, Raw][]),
  ['language_routes', { kind: 'certificate', test: 'cefr_de', min_total: 6, issued_from: '2024-09-15', max_months: 24, only: true, note: T('Only the Goethe-Zertifikat C2') }],
];
const scoped = (table: FactTable, raw: Raw): Raw => ({ ...raw, note: raw.note ?? T('Closes at 18:00 there'), quote: 'As the page has it', ...(spec(table).term ? { term: '2027-03' } : {}), ...(spec(table).citizenship ? { citizenship: 'UZ' } : {}) });
const BROKEN = /undefined|null|NaN|\{|\}|\[object|, ,|\s,|: *$|^[^\p{L}\d]*$/u;

describe('a row in words', () => {
  it('says what the page says, in one line', () => {
    expect(say('intakes', { term: '2027-03', opens: '2026-10-01', closes: '2026-11-15', docs_by: '2026-11-20' })).toBe('Applications for March 2027: 1 October – 15 November 2026, documents by 20 November');
    expect(say('language_routes', { kind: 'certificate', test: 'ielts', min_total: 5.5, sections: { listening: 5, reading: 5, writing: 5, speaking: 5 } })).toBe('IELTS 5.5 or higher (each part at least 5.0)');
    expect(say('tuition_fees', { kind: 'tuition', amount_min: 4_300_000, amount_max: 5_100_000, currency: 'KRW', per: 'semester', year: 2027 })).toBe('Tuition: 4,300,000 – 5,100,000 KRW a semester (2027)');
    expect(say('accreditations', FULL[0][1])).toBe('Ministry of Education: valid 1 March 2024 – 28 February 2029, number 0451 in the register');
    expect(say('programs', FULL[1][1])).toBe("Business: Bachelor's, in English and in Korean, 48 months");
    expect(say('admission_requirements', FULL[4][1])).toBe('Average mark of 70% or GPA 2.5 / 4.5 or higher: recommended, not required');
    expect(say('admission_requirements', FULL[6][1], { country: 'KR' })).not.toContain('that country');
    expect(say('scholarships', FULL.find(([t]) => t === 'scholarships')![1])).toBe('New student: covers a part of the tuition');
    expect(say('country_visa_rules', { kind: 'funds', amount: 10_000_000, currency: 'KRW', levels: ['bachelor'] })).toBe('Money for the visa: 10,000,000 KRW, only for these levels: bachelor\'s');
  });
  it('says which certificates count, what stands in for what, and what is still ahead', () => {
    const at = (table: FactTable, raw: Raw) => say(table, raw);
    expect(at('intakes', { term: '2027-03', closes: '2026-11-15', docs_by: '2026-11-20', postmark: true })).toContain('documents posted by 20 November');
    expect(at('admission_requirements', { kind: 'years', min: 12, foundation: true })).toContain('a foundation year makes up for one missing year');
    expect(at('admission_requirements', { kind: 'exam', test: 'sat', min: 960, issued_from: '2024-01-01', group: 'aptitude' })).toMatch(/SAT 960.*1 January 2024.*one of the group “aptitude” is enough/);
    expect(at('language_routes', { kind: 'certificate', test: 'ielts', min_total: 6, issued_from: '2025-02-04', max_months: 24, only: true, note: T('x') })).toMatch(/4 February 2025.*24 months.*not every one counts/);
    const [talk, exam] = ['interview', 'exam'].map((form) => at('admission_requirements', { kind: 'interview', form, place: 'onsite' }));
    expect(talk).not.toBe(exam);
    expect(exam).toMatch(/exam/);
  });
  it('a year is written once while it stays the same, and never left out', () => {
    expect(say('intakes', { term: '2027-03', opens: '2026-12-10', closes: '2027-01-20', result_on: '2027-02-05' })).toBe('Applications for March 2027: 10 December 2026 – 20 January 2027, the answer on 5 February');
    expect(say('intakes', { term: '2027-09', closes: '2027-05-31', starts_on: '2027-09-01' })).toBe('Applications for September 2027: until 31 May 2027, the opening day is not given, studies begin on 1 September');
    expect(say('intakes', { term: '2027-03', opens: '2026-10-01', closes: '2026-11-15' }, {}, 'ru')).toContain('1 октября – 15 ноября 2026');
    expect(say('intakes', { term: '2027-03', opens: '2026-10-01', closes: '2026-11-15' }, {}, 'uz')).toContain('2026-yil 1-oktabr – 15-noyabr');
    expect(say('intakes', { term: '2027-03', rolling: true })).toBe('Applications for March 2027: taken all the time');
  });
  it('whom it is for stands with it', () => {
    expect(say('tuition_fees', { kind: 'application', amount_min: 0, currency: 'EUR', per: 'once', term: '2027-03', citizenship: 'UZ' })).toBe('Application fee: free, only for studies from March 2027, only for citizens of Uzbekistan');
    expect(words.en.words('language_routes', row('language_routes', { kind: 'moi', language: 'en', citizenship: 'UZ' })).scope).toBe('Only for citizens of Uzbekistan');
  });
  it('what the page does not say is never left empty', () => {
    expect(say('admission_requirements', { kind: 'grade', said: false })).toBe('Average mark: the page does not say');
    expect(say('language_routes', { kind: 'any', said: false })).toBe('Language requirement: the page does not say');
    expect(say('intakes', { term: '2027-09', said: false })).toBe('Applications for September 2027: the page does not say');
    expect(say('required_documents', { type: 'passport', said: false })).toBe('Passport: the page does not say');
    // … and an average nobody asks for is not the same
    expect(say('admission_requirements', { kind: 'grade', on: {} })).toBe(plain(words.en.t('n_grade_none')));
  });
  it('a note without one of the languages says so', () => {
    const lacks = (note: Raw) => words.en.words('required_documents', row('required_documents', { type: 'passport', note })).lacks;
    expect(lacks({ uz: 'bir', ru: 'один', en: 'one' })).toBe('');
    expect(lacks({ uz: 'bir', en: 'one' })).toBe('No translation: Russian');
    expect(lacks({ en: 'one' })).toBe('No translation: Uzbek, Russian');
  });
  it('every kind of every table can be said in every language', () => {
    for (const [table, raw] of FULL) {
      for (const lang of LANGS) {
        const w = words[lang].words(table, row(table, scoped(table, raw)), { country: 'KR', courses: { korean: 'Korean course' } });
        for (const s of [w.about, w.name, ...(w.value ? [w.value] : []), w.note, ...w.more.flat(), ...(w.scope ? [w.scope] : [])]) expect(s, `${lang} ${table} ${String(raw.kind)}`).not.toMatch(BROKEN);
        const silent = words[lang].words(table, { ...row(table, raw), said: false });
        expect(silent.unsaid && silent.value === words[lang].t('w_unsaid'), `${lang} ${table}`).toBe(true);
        expect(silent.name).not.toMatch(BROKEN);
      }
    }
    // Every kind is among them.
    for (const table of FACT_TABLES) for (const kind of Object.keys(spec(table).kinds ?? {})) expect(FULL.some(([t, r]) => t === table && r.kind === kind) || kind === 'any', `${table} ${kind}`).toBe(true);
  });
  it('everything the demo files hold can be said', () => {
    let rows = 0;
    for (const d of demoDrafts()) {
      const country = d.institution.country as string;
      const courses = Object.fromEntries(d.programs.map((p) => [p.row.code as string, 'Course']));
      const all: [FactTable, FactRow][] = [...d.accreditations.map((x): [FactTable, FactRow] => ['accreditations', x.row]), ...d.programs.flatMap((p) => [['programs', p.row] as [FactTable, FactRow], ...PROGRAM_TABLES.flatMap((t) => p.facts[t].map((x): [FactTable, FactRow] => [t, x.row]))])];
      for (const [table, r] of all) for (const lang of LANGS) {
        rows++;
        expect(words[lang].line(table, r, { country, courses }), JSON.stringify(r)).not.toMatch(BROKEN);
      }
    }
    expect(rows).toBeGreaterThan(300);
  });
});

describe('the fields of a row', () => {
  const tables: AnyTable[] = [...FACT_TABLES, 'institutions', 'sources', 'countries'];
  const fields = tables.flatMap((table) => {
    const kinds = table in TABLES ? Object.keys(spec(table as FactTable).kinds ?? {}) : [];
    return (kinds.length ? kinds : [undefined]).flatMap((kind) => Object.entries(specOf(table, kind)).map(([k, s]) => ({ table, kind, k, s })));
  });
  it('each has a name in every language', () => {
    for (const { table, kind, k } of fields) for (const lang of LANGS) expect(words[lang].field(table, k, kind), `${lang} ${table} ${k}`).not.toBe(k);
  });
  it('each of the values one can choose has its word', () => {
    for (const { table, k, s } of fields) {
      if ((s.kind !== 'one' && s.kind !== 'many') || k === 'currency') continue;
      for (const v of s.of ?? []) for (const lang of LANGS) if (v) expect(words[lang].option(table, k, v), `${lang} ${table} ${k} ${v}`).toMatch(/^(?!undefined).+/);
      for (const v of s.of ?? []) if (v && !['level', 'levels', 'teach', 'translate', 'language', 'fields', 'test', 'type'].includes(k)) expect(words.en.option(table, k, v), `${table} ${k}`).not.toBe(v);
    }
  });
  it('the value of each can be shown by itself', () => {
    const cases: [FactTable, Raw, string, string][] = [
      ['language_routes', FULL[16][1], 'min_total', '5.5'], ['language_routes', FULL[16][1], 'sections', 'reading 5.0, writing 5.5'], ['language_routes', { kind: 'certificate', test: 'cefr_de', min_total: 4 }, 'min_total', 'B2'],
      ['admission_requirements', FULL[4][1], 'on', '70% or GPA 2.5 / 4.5'], ['admission_requirements', { kind: 'grade', on: {} }, 'on', plain(words.en.t('n_grade_none'))], ['admission_requirements', { kind: 'education', need: 'school' }, 'expected', 'Not said'],
      ['admission_requirements', { kind: 'exam', test: 'sat', min: 1200 }, 'min', '1200'], ['tuition_fees', { kind: 'tuition', amount_min: 4_300_000, currency: 'KRW', per: 'year', year: 2027 }, 'amount_min', '4,300,000'],
      ['tuition_fees', { kind: 'tuition', amount_min: 1, currency: 'KRW', per: 'year', year: 2027 }, 'year', '2027'], ['programs', FULL[1][1], 'teach', 'English, Korean'], ['programs', FULL[1][1], 'majors', 'Marketing, Finance'],
      ['required_documents', { type: 'passport' }, 'original', 'A scan is enough'], ['required_documents', { type: 'passport', citizenship: 'UZ' }, 'citizenship', 'Uzbekistan'], ['intakes', { term: '2027-03', closes: '2026-11-15' }, 'closes', '15 November 2026'],
    ];
    for (const [table, raw, k, text] of cases) expect(plain(words.en.value(table, k, row(table, raw))), k).toBe(text);
  });
});

describe('what changes', () => {
  const change = (table: FactTable, a: Raw, b: Raw) => words.en.changes(table, row(table, a), row(table, b)).map((c) => `${c.label}: ${plain(c.was) || '-'} > ${plain(c.now) || '-'}`);
  it('field by field, only what is different', () => {
    const fee = { kind: 'tuition', amount_min: 4_300_000, amount_max: 5_100_000, currency: 'KRW', per: 'semester', year: 2027 };
    expect(change('tuition_fees', fee, { ...fee })).toEqual([]);
    expect(change('tuition_fees', fee, { ...fee, amount_max: null, year: 2028, quote: 'x' })).toEqual(['To: 5,100,000 > -', 'Study year: 2027 > 2028', 'Words of the page: - > x']);
    expect(change('tuition_fees', fee, { ...fee, citizenship: 'UZ', note: { en: 'A note' } })).toEqual(['For whom: Everybody > Uzbekistan', 'Note for the student (English): - > A note']);
  });
  it('the Uzbek text only where somebody has written one', () => {
    const paper = (note: Raw) => ({ type: 'passport', required: true, note });
    expect(change('required_documents', paper({ en: 'A copy' }), paper({ en: 'A copy', uz: 'Nusxasi' }))).toEqual(['Note for the student (Uzbek): - > Nusxasi']);
    expect(change('required_documents', paper({ en: 'A copy', uz: 'Nusxasi' }), paper({ en: 'Two copies', uz: 'Nusxasi' }))).toEqual(['Note for the student (English): A copy > Two copies']);
  });
  it('what is ours is told from the lines of the log, where texts and lists are kept as strings', () => {
    const log = (table: AnyTable, was: Raw, now: Raw) => words.en.changes(table, was as FactRow, now as FactRow).map((c) => `${c.label}: ${plain(c.was) || '-'} > ${plain(c.now) || '-'}`);
    const about = (en: string) => JSON.stringify({ en, uz: en });
    expect(log('institutions', { about: about('Old'), aliases: '["A"]', kind: null, demo: 0 }, { about: about('New'), aliases: '["A","B"]', kind: 'public', demo: 1 })).toEqual([
      'Public or private: - > Public', 'Other spellings: A > A, B', 'In short (English): Old > New', 'Demo: No > Yes',
    ]);
    expect(log('countries', { state: 'soon', list_count: null }, { state: 'open', list_count: 1234 })).toEqual(['State: Coming soon > Open', 'Institutions on the list: - > 1,234']);
    expect(log('sources', { url: 'https://a.example', title: 'A', kind: 'other' }, { url: 'https://a.example', title: 'A', kind: 'official' })).toEqual(["Whose page it is: Another site > The institution itself"]);
  });
  it('names keep their capitals within a sentence', () => {
    expect(plain(words.en.line('country_visa_rules', row('country_visa_rules', { kind: 'funds', levels: ['bachelor', 'phd'], amount: 1000, currency: 'USD' })))).toBe("Money for the visa: $1,000, only for these levels: bachelor's, PhD");
  });
  it('another kind, and a page that has fallen silent, as a whole', () => {
    expect(change('language_routes', { kind: 'moi', language: 'en' }, { kind: 'none' })).toEqual(['Proof of language: A letter confirming that earlier studies were in English (MOI) > No proof of language needed']);
    expect(change('admission_requirements', { kind: 'gap', max: 3 }, { kind: 'gap', said: false })[0]).toMatch(/> The page no longer says it$/);
  });
});

describe('what is wrong with a row', () => {
  const wrong = (table: FactTable, raw: Raw) => cleanFact(table, raw).problems.map((p) => words.en.problem(table, p, raw)).map((p) => `${p.label}: ${p.text}`);
  it('is said so that one can put it right', () => {
    expect(wrong('intakes', { term: '2027-03', opens: '2026-11-15', closes: '2026-10-01' })).toEqual(['Applications close: It closes before it opens. Check the days.']);
    expect(wrong('intakes', { term: '2027-03', opens: '2026-10-01', closes: '2027-11-15' })).toEqual(['Applications close: It closes after the studies have begun. Check the year.']);
    expect(wrong('language_routes', { kind: 'certificate', test: 'ielts', min_total: 5.7 })).toEqual(['Lowest total: IELTS goes from 0.0 to 9.0 in steps of 0.5.']);
    expect(wrong('tuition_fees', { kind: 'tuition', currency: 'KRW', per: 'year' })).toEqual(['Price, from: Enter the price, or 0 if it is free.']);
    expect(wrong('admission_requirements', { kind: 'years', min: 40 })).toEqual(['Fewest years of schooling: A number from 1 to 25.']);
    expect(wrong('programs', { code: 'Bachelor Business', level: 'bachelor', name: T('B'), teach: ['en'], fields: ['it'] })).toEqual(['Code of the programme: Small Latin letters, digits and hyphens only.']);
    expect(words.en.problem('institutions', 'submit:later')).toEqual({ key: 'submit', label: 'Who submits the application', text: 'We cannot do that yet, it comes later. Choose one of the other two.' });
  });
  it('what is missing is asked for by its own name', () => {
    expect(wrong('admission_requirements', { kind: 'age' })).toEqual(['Youngest age: Give at least one of the two ages.']);
    expect(wrong('admission_requirements', { kind: 'years' })).toEqual(['Fewest years of schooling: Fill this in.']);
    expect(wrong('admission_requirements', { kind: 'exam', test: 'sat' })).toEqual(['Lowest score: Fill this in.']);
    expect(wrong('language_routes', { kind: 'certificate' })).toEqual(['Exam: Choose one.', 'Lowest total: Fill this in.']);
    expect(wrong('language_routes', { kind: 'conditional', test: 'topik' })).toEqual(['Lowest total: The exam and the score go together.']);
    expect(wrong('programs', { code: 'b', name: T('B'), level: 'bachelor' })).toEqual(['Language of teaching: Choose at least one.', 'Fields of study: Choose at least one.']);
  });
  it('a certificate of some kinds only says in its note which, and only a certificate can be too old', () => {
    expect(wrong('language_routes', { kind: 'certificate', test: 'ielts', min_total: 6, only: true })).toEqual(['Note for the student: Say in the note which certificates count.']);
    expect(wrong('language_routes', { kind: 'conditional', language: 'de', max_months: 24 })).toEqual(['Exam: This is about a certificate: choose the exam.']);
  });
  it('every rule of the catalog has its sentence, in every language', () => {
    const rules: [AnyTable, string][] = [
      ['accreditations', 'valid_until:order'], ['programs', 'code:invalid'], ['programs', 'code:fixed'], ['intakes', 'closes:order'], ['intakes', 'closes:required'], ['intakes', 'result_on:order'], ['intakes', 'starts_on:order'], ['intakes', 'term:required'], ['intakes', 'docs_by:required'],
      ['admission_requirements', 'group:invalid'], ['language_routes', 'note:required'], ['language_routes', 'issued_from:invalid'], ['language_routes', 'max_months:invalid'],
      ['admission_requirements', 'note:required'], ['admission_requirements', 'on:invalid'], ['language_routes', 'kind:invalid'], ['language_routes', 'min_total:required'], ['language_routes', 'min_total:score'], ['language_routes', 'sections:invalid'],
      ['tuition_fees', 'amount_min:required'], ['tuition_fees', 'amount_max:order'], ['country_visa_rules', 'currency:required'], ['sources', 'url:invalid'], ['sources', 'title:required'], ['institutions', 'slug:invalid'], ['institutions', 'submit:later'], ['programs', 'source_id:required'],
    ];
    for (const [table, code] of rules) for (const lang of LANGS) {
      const p = words[lang].problem(table, code, { kind: table === 'language_routes' ? 'certificate' : undefined, test: 'ielts' });
      expect(p.text, `${lang} ${code}`).not.toMatch(BROKEN);
      expect(p.label, `${lang} ${code}`).not.toBe(p.key);
    }
  });
});

describe('how a fact stands', () => {
  const fact = (state: 'draft' | 'confirmed' | 'unknown' | 'outdated', x: object = {}) => ({ state, row: {}, checked_at: '2026-07-21', checked_by: 'Aziza', replaces_id: null, ...x });
  const text = (x: ReturnType<typeof fact>, today = '2026-09-01') => { const s = words.en.standing(x, today); return `${s.text}, ${s.detail}`; };
  // Which years are left out depends on the day the test runs.
  const [july, january] = ['2026-07-21', '2026-01-10'].map(words.en.f.day);
  it('in words, and since when', () => {
    expect(text(fact('draft', { checked_at: null }))).toBe('Draft, not compared with the page yet');
    expect(text(fact('draft', { checked_at: null, replaces_id: 4 }))).toBe('Change not confirmed yet, students still see what was there before');
    expect(text(fact('confirmed'))).toBe(`Confirmed, on ${july} by Aziza`);
    expect(text(fact('unknown'))).toBe(`The page does not say, checked on ${july} by Aziza`);
    expect(text(fact('confirmed'), '2026-12-22')).toBe(`Soon outdated, last compared on ${july}`);
    expect(text(fact('outdated'))).toBe('Outdated, somebody marked it so');
    expect(text(fact('outdated', { checked_at: '2026-01-10' }))).toBe(`Outdated, last compared on ${january}`);
    expect(text(fact('outdated', { row: { term: '2026-08' } }))).toBe(`Outdated, the intake of ${words.en.f.term('2026-08')} is over`);
  });
  it('counts as old when the server counts it so', () => {
    expect(isOld(fact('confirmed'), '2026-12-21')).toBe(false);
    expect(isOld(fact('confirmed'), '2026-12-22')).toBe(true);
    expect(isOld(fact('draft', { checked_at: null }), '2030-01-01')).toBe(false);
    expect(isOld(fact('outdated'), '2026-07-22')).toBe(true);
    // Checked on 21 July: a start without days is looked at again after a month, a price the page does not name is not.
    const said = (table: string, day: string) => isOld(fact('unknown', { table }), day);
    expect([said('intakes', '2026-08-21'), said('intakes', '2026-08-22'), said('tuition_fees', '2026-08-22')]).toEqual([false, true, false]);
    expect(text(fact('unknown', { table: 'intakes' }), '2026-08-22')).toBe(`Look again, the dates may be out by now, last compared on ${july}`);
  });
});

it('no word is left over that nothing can name', () => {
  // A typing mistake in a composed key would show the key itself on the screen.
  const known = new Set<string>([...FACT_TABLES.map(spec).flatMap((t) => [...Object.keys(t.fields), ...Object.values(t.kinds ?? {}).flatMap((k) => Object.keys(k))]), ...Object.keys(COMMON_FIELDS), ...Object.keys(specOf('institutions')), ...Object.keys(specOf('sources'))]);
  const strange = Object.keys(data).filter((k) => /^[fh]_(\w+\.)*\w+$/.test(k) && k.includes('.') && !known.has(k.split('.').at(-1)!));
  expect(strange).toEqual([]);
});
