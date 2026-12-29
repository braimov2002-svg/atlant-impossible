// The lists read the short form of an institution, its page the whole of it. Both have to say the same to everybody.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Catalog } from '../src/shared/types';
import { makeSay } from '../src/client/say';
import { readDraft } from '../src/shared/facts';
import { findAll } from '../src/shared/find';
import { LANGS } from '../src/shared/names';
import { emptyProfile, type Profile } from '../src/shared/profile';
import { briefOf, compile } from '../src/shared/publish';
import { demoCatalog, recordOf } from './demo';
import { NOW, PEOPLE, person } from './people';

const KR = new URL('../catalog/drafts/kr/', import.meta.url);
const demo = demoCatalog();
/** The drafts of Korea as they would be if every row of them were confirmed. */
const korea = readdirSync(KR).filter((f) => f !== 'country.json').map((f, n) => ({ ...compile(recordOf(readDraft(JSON.parse(readFileSync(new URL(f, KR), 'utf8'))).draft)), id: 100 + n }));
const sapienza = compile(recordOf(readDraft(JSON.parse(readFileSync(new URL('../it/sapienza.json', KR), 'utf8'))).draft));
const whole: Catalog = { ...demo, universities: [...demo.universities, ...korea] };
const short: Catalog = { ...demo, universities: whole.universities.map((u) => ({ ...briefOf(u), id: u.id })) };
const FINISHED = { test: 'ko_course', score: 4, date: '2026-11-01' };
const WHO: Record<string, Profile> = {
  ...PEOPLE, 'nobody yet': emptyProfile(), 'a finished Korean course': person({ certs: [FINISHED], goals: { level: 'bachelor', countries: ['KR'] } }),
  'a master from Kazakhstan': person({ uni: { degree: 'master', end_year: 2025, finished: true }, certs: [FINISHED], goals: { level: 'phd' }, extra: { citizenship: 'KZ' } }),
};
/** Everything but the words beside the facts. */
const bare = (x: unknown) => JSON.parse(JSON.stringify(x, (k, v) => (['note', 'notes', 'about', 'brief'].includes(k) ? undefined : v)));

describe('the short form of an institution', () => {
  it('there are programmes to compare', () => {
    expect(korea.length).toBeGreaterThanOrEqual(25);
    expect(whole.universities.flatMap((u) => u.programs).length).toBeGreaterThan(80);
  });

  it.each(Object.keys(WHO))('leads to the same verdicts: %s', { timeout: 30_000 }, (name) => {
    const [a, b] = [findAll(whole, WHO[name], NOW), findAll(short, WHO[name], NOW)];
    expect(bare(b)).toEqual(bare(a));
    // And to the same words in the lists.
    for (const lang of LANGS) {
      const say = makeSay(lang);
      const row = (x: (typeof a)[number]) => [say.lacks(x), say.fits(x, ['window']), say.acts(x, x.university)[0].title, x.checks.map((c) => say.brief(c))];
      expect(b.map(row)).toEqual(a.map(row));
    }
  });

  // The conditions in words stay in it: the person answers them, and the answer is kept by their wording.
  it('is far below half of the whole, and nothing in it is lost but notes', () => {
    const size = (x: unknown) => JSON.stringify(x).length;
    expect(size(korea.map(briefOf)) / size(korea)).toBeLessThan(0.4);
    expect(bare(short)).toEqual(bare(whole));
  });
  it('keeps what an interview that is only possible is about: it is a condition', () => {
    const soft = (list: typeof korea[number]['programs']) => list.flatMap((p) => p.needs).filter((n) => n.kind === 'interview' && n.soft).map((n) => n.note?.en);
    for (const u of [...korea, sapienza]) expect(soft(briefOf(u).programs)).toEqual(soft(u.programs));
    expect(soft(sapienza.programs).filter(Boolean).length).toBeGreaterThan(3);
  });
});
