import type { Program, University } from '../src/shared/catalog';
import { cleanProfile, type Profile } from '../src/shared/profile';

/** A program and a university with sensible values; tests change what they need. */
export const program = (over: Partial<Program> = {}): Program => ({
  code: 'bachelor-en',
  level: 'bachelor',
  name: { uz: 'Bakalavr, ingliz tilida', ru: 'Бакалавриат на английском', en: "Bachelor's in English" },
  teach: ['en'],
  fields: ['business', 'it'],
  tuition: { min: 3_000_000, max: 4_000_000, currency: 'KRW', per: 'semester', year: 2027 },
  tests: [{ test: 'ielts', min: 5.5 }, { test: 'toefl', min: 71 }],
  tests_required: true,
  docs: [
    { type: 'passport', required: true },
    { type: 'photo', required: true },
    { type: 'school_diploma', required: true, apostille: true, translate: ['en', 'ko'] },
    { type: 'school_transcript', required: true },
    { type: 'language_cert', required: true },
    { type: 'bank_statement', required: true, later: true },
    { type: 'recommendation', required: false },
    { type: 'application_form', required: true },
  ],
  intakes: [{ term: '2027-09', open: '2027-03-01', close: '2027-05-28', result: '2027-06-30', start: '2027-09-01', sure: true }],
  method: 'portal',
  interview: 'no',
  confidence: 'official',
  ...over,
});

export const university = (over: Partial<University> = {}): University => ({
  slug: 'sample', name: 'Sample University', name_local: '견본대학교', country: 'KR', city: 'Seoul', kind: 'private',
  website: 'https://example.edu', aliases: ['sempl'], about: { uz: 'Seulda.', ru: 'В Сеуле.', en: 'In Seoul.' },
  accept: { high: false }, sources: [{ url: 'https://example.edu/guide', title: 'Guide', official: true }],
  checked_at: '2026-12-22', programs: [program()], ...over,
});

/** A school leaver with IELTS 6.5 and an average of 4.5 out of 5. */
export const student = (over: Record<string, unknown> = {}): Profile =>
  cleanProfile({
    person: {
      surname: 'KARIMOVA', given: 'MALIKA', birth_date: '2008-04-12', gender: 'f', passport_no: 'FA1234567',
      passport_issued: '2024-02-01', passport_expires: '2034-01-31', phone: '+998901234567', address: 'Tashkent, Chilonzor 5',
    },
    family: { father_name: 'KARIMOV ALISHER', mother_name: 'KARIMOVA NODIRA', sponsor: 'parents' },
    school: { name: 'School No. 17', city: 'Tashkent', end_year: 2026, years: 11, finished: true, grade: 4.5, scale: '5' },
    certs: [{ test: 'ielts', score: 6.5, date: '2026-10-10' }],
    goals: { level: 'bachelor', countries: ['KR'], fields: ['it'], budget: 8000, term: '2027-09' },
    ...over,
  });

export const RATES = { USD: 1, KRW: 1400, EUR: 0.9 } as const;
export const TODAY = '2026-12-22';
