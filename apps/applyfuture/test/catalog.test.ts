import { readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkUniversity, type Program, type University } from '../src/shared/catalog';
import { byPost } from '../src/shared/match';
import type { TestKey } from '../src/shared/names';

const root = fileURLToPath(new URL('../catalog', import.meta.url));
const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.json')).sort();
const all = files.map((file) => ({ file, u: JSON.parse(readFileSync(join(root, file), 'utf8')) as University }));

describe('the catalog in the repository', () => {
  it.each(all)('$file', ({ file, u }) => {
    expect(checkUniversity(u)).toEqual([]);
    expect(u.slug).toBe(basename(file, '.json'));
    expect(u.country.toLowerCase()).toBe(dirname(file));
    // Nobody can apply where there is no programme.
    expect(u.programs.length).toBeGreaterThan(0);
    // Whoever reads a number must be able to look it up.
    expect(u.sources.some((s) => s.official)).toBe(true);
  });

  it('every university is there once', () => {
    expect(new Set(all.map((x) => x.u.slug)).size).toBe(all.length);
  });

  // The app reads the fields. What stands in a note alone changes no answer, no reminder and no list of papers.
  it.each(all)('the notes of $file ask for nothing that its fields do not know', ({ u }) => {
    if (/women's university/.test(u.about.en!)) expect(u.flags).toContain('women_only');
    for (const p of u.programs) {
      if (/\b(by|until) \d{1,2} [A-Z][a-z]+ 20\d\d/.test(p.notes?.en ?? '')) expect(p.intakes, p.code).not.toEqual([]);
      if (/\bpost the papers\b/.test(p.notes?.en ?? '')) expect(byPost(p), p.code).toBe(true);
      if (/\bmajors (need|also assess) .*portfolio/.test(p.notes?.en ?? '')) expect(p.docs.map((d) => d.type), p.code).toContain('portfolio');
      for (const d of p.docs) {
        // A statement will do until the certificate is there: whoever has none yet is not refused.
        if (d.type === 'language_cert' && /If it is not ready/.test(d.note?.en ?? '')) expect(p.tests_required, p.code).not.toBe(true);
        if (/^With a notarised translation/.test(d.note?.en ?? '')) expect(d.translate, `${p.code}, ${d.type}`).toBeTruthy();
        // An exam besides the language is no paper to fetch: the answer has to name it.
        if (d.type === 'other' && d.required && /\b(SAT|ACT|GMAT|GRE|TOEIC)\b/.test(d.note?.en ?? '')) expect(d.earned, p.code).toBe(true);
      }
    }
  });

  // Nor does it look at the major a student picks: one with a day or a score of its own is a route of its own.
  it.each<[string, string, Partial<Record<TestKey, number>>, 'its own day'?]>([
    ['york', 'Schulich School of Business', { ielts: 7, duolingo: 130 }, 'its own day'], ['york', 'Engineering (Lassonde)', { ielts: 6.5 }, 'its own day'],
    ['york', 'Design', { ielts: 6.5 }, 'its own day'], ['york', 'Nursing', { ielts: 7, duolingo: 130 }],
    ['memorial', 'Nursing (BScN)', {}, 'its own day'], ['memorial', 'Music', {}, 'its own day'], ['memorial', 'Commerce (co-op)', {}, 'its own day'], ['memorial', 'Engineering', {}, 'its own day'],
    ['ubc', 'Nursing', {}, 'its own day'], ['ubc', 'Computer Science (MSc)', { ielts: 7 }], ['ubc', 'English (MA)', { ielts: 7.5 }],
    ['asu', 'Software Engineering', { ielts: 6.5, toefl: 79, duolingo: 105 }], ['asu', 'Nursing', { ielts: 6.5 }], ['asu', 'Journalism and Mass Communication', { ielts: 7, toefl: 100, duolingo: 120 }],
    ['asu', 'Computer Science', {}, 'its own day'], ['asu', 'Data Science, Analytics and Engineering', {}, 'its own day'], ['asu', 'Information Systems Management', {}, 'its own day'],
    ['masaryk', 'English Language for Education', {}, 'its own day'], ['latvia', 'English Studies', { ielts: 7, toefl: 100 }],
    ['debrecen', 'English and American Studies BA', { ielts: 6 }], ['debrecen', 'English Studies MA', { ielts: 7 }], ['debrecen', 'Instruction of English as a Foreign Language MA', { ielts: 8 }],
    ['hanyang', 'International Studies', { ielts: 6.5, toefl: 89 }], ['woosong', 'Nursing', { topik: 5 }], ['soongsil', 'Film Arts', { topik: 4 }],
    ['snu', 'Business Administration', { topik: 6 }], ['pusan', 'Psychology', { topik: 5 }], ['kyungpook', 'Media and Communication', { topik: 5 }], ['kyungpook', 'Computer Science and Engineering', { topik: 4 }],
    ['gachon', 'Tourism', { topik: 4 }], ['chungang', 'Medicine', { topik: 6 }], ['chonnam', 'Culture and Tourism Management (Yeosu Campus)', { topik: 2 }], ['inha', 'Nursing', { topik: 3 }, 'its own day'],
    ['hertfordshire', 'Physiotherapy', { ielts: 7 }], ['hertfordshire', 'Medicine (MBBS)', { ielts: 7 }, 'its own day'], ['hertfordshire', 'Social Work', { ielts: 7 }], ['berea', 'Nursing', { toefl: 83 }],
  ])('%s: %s has a route of its own', (slug, major, scores, day) => {
    const { programs } = all.find((x) => x.u.slug === slug)!.u;
    const own = programs.filter((p) => p.majors?.includes(major) && programs.some((g) => p.code.startsWith(`${g.code}-`)));
    expect(own).toHaveLength(1);
    expect(Object.fromEntries(own[0].tests.map((t) => [t.test, t.min]))).toMatchObject(scores);
    const days = (p: Program) => p.intakes.map((i) => `${i.term} ${i.close}`);
    if (day) expect(days(own[0])).not.toEqual(days(programs.find((g) => own[0].code.startsWith(`${g.code}-`))!));
  });
});
