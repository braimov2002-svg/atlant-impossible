// The questionnaire without its looks: which question stands where and for whom, what counts as an
// answer, and how a guest's answers get into the profile without writing over it.
import { describe, expect, it } from 'vitest';
import { askedBy, beginAt, dunno, instead, isDone, marksOf, NOTHING, ORDER, questionIn, questionsOf, RARE, settled, stepIn, stepOf, STEPS, stillOpen, type Asked } from '../src/client/answers/steps';
import { answersFor } from '../src/client/guest';
import { findAll } from '../src/shared/find';
import { cleanProfile, completeness, emptyProfile, QUESTIONS, type Profile, type Question } from '../src/shared/profile';
import { demoCatalog } from './demo';
import { NOW, PEOPLE, person } from './people';

const nobody = emptyProfile();
const at = (address: string) => new URLSearchParams(address);
const told = (change: object, base: Profile = nobody) => cleanProfile(change, base);
const wants = (...open: Question[]): Asked => ({ ...NOTHING, open: new Map(open.map((q) => [q, 3])) });

/** One answer to every question. */
const ANSWERS: Record<Question, object> = {
  citizenship: { extra: { citizenship: 'UZ' } }, parents: { extra: { parents: 'same' } }, birth: { person: { birth_date: '2008-03-14' } },
  education: { school: { kind: 'school', finished: true } }, end_year: { school: { end_year: 2026 } }, grade: { school: { grade: 4.4, scale: '5' } },
  level: { goals: { level: 'bachelor' } }, fields: { goals: { fields: ['it'] } }, countries: { goals: { countries: ['KR'] } }, term: { goals: { term: '2027-03' } },
  certs: { certs: [{ test: 'ielts', score: 6, date: '2026-09-12' }] }, levels: { extra: { levels: { en: 3 } } }, interview: { extra: { interview: [] } }, studied_in: { extra: { studied_in: 'uz' } },
  budget: { goals: { budget: 5000 } }, grant: { extra: { grant: 'no' } }, savings: { extra: { savings: 10_000 } },
  ready: { extra: { ready: [] } }, work: { extra: { work_years: 0 } }, gap: { extra: { gap_years: 0 } },
};

describe('the steps', () => {
  it('every question has exactly one place', () => {
    expect(Object.values(STEPS).flat().sort()).toEqual([...QUESTIONS].sort());
  });
  it.each(QUESTIONS)('?q=%s opens its step, and the question stands there even if nobody else would ask it', (q) => {
    const query = at(`q=${q}`);
    expect(questionIn(query)).toBe(q);
    const step = stepIn(query)!;
    expect(step).toBe(stepOf(q));
    // Also for somebody who still studies, and where no programme asks.
    for (const p of [nobody, told({ school: { finished: false } })]) expect(questionsOf(step, p, NOTHING, new Set([q]))).toContain(q);
  });
  it('what the address does not say is the first step with something open', () => {
    expect(questionIn(at('q=toString'))).toBeNull();
    expect(stepIn(at('q=nothing&step=elsewhere'))).toBeNull();
    expect(stepIn(at('q=nothing&step=money'))).toBe('money');
    expect(stepIn(at('q=gap&step=money'))).toBe('papers');
    expect(beginAt(nobody)).toBe('you');
    const half = ['citizenship', 'education', 'end_year', 'grade'].reduce((p, q) => told(ANSWERS[q as Question], p), nobody);
    expect(beginAt(half)).toBe('goals');
    // Whoever has answered everything begins at the beginning.
    expect(beginAt(QUESTIONS.reduce((p, q) => told(ANSWERS[q], p), nobody))).toBe('you');
  });
});

describe('an answer', () => {
  it.each(QUESTIONS)('%s: is there once it is given, and gone with «I don\'t know»', (q) => {
    expect(settled(nobody, q)).toBe(false);
    const p = told(ANSWERS[q]);
    expect(settled(p, q)).toBe(true);
    const unsure = told(dunno(p, q), p);
    expect(unsure.extra.unsure).toEqual([q]);
    expect(settled(unsure, q)).toBe(true);
    expect({ ...unsure, extra: { ...unsure.extra, unsure: [] } }).toMatchObject(q === 'grade' ? { school: { grade: null } } : nobody);
    // Said twice it stands there once, and an answer takes its place.
    expect(told(dunno(unsure, q), unsure).extra.unsure).toEqual([q]);
    const again = told(instead(unsure, q, ANSWERS[q]), unsure);
    expect(again.extra.unsure).toEqual([]);
    expect(settled(again, q)).toBe(true);
  });
  it('«none» is an answer where it can be one', () => {
    for (const q of ['interview', 'ready', 'work', 'gap'] as const) expect(settled(told(ANSWERS[q]), q)).toBe(true);
    expect(settled(told({ no_certs: true }), 'certs')).toBe(true);
    expect(settled(told({ goals: { countries: [] } }), 'countries')).toBe(false);
  });
  it('other «I don\'t know» stay when one is taken back', () => {
    const p = told({ extra: { unsure: ['budget', 'grade'] } });
    expect(told(instead(p, 'budget', { goals: { budget: 4000 } }), p).extra.unsure).toEqual(['grade']);
    expect(instead(p, 'level', { goals: { level: 'master' } })).toEqual({ goals: { level: 'master' } });
  });
  it('a wish that is left open is nothing the profile still waits for', () => {
    expect(completeness(nobody).missing).toEqual(expect.arrayContaining(['goals.level', 'goals.countries']));
    const level = told(dunno(nobody, 'level'));
    const open = told(dunno(level, 'countries'), level);
    expect(completeness(open).missing.filter((path) => path.startsWith('goals.'))).toEqual([]);
    // An average is another matter: no application can do without it.
    expect(completeness(told(dunno(nobody, 'grade'))).missing).toContain('school.grade');
  });
  it('for a master\'s the average of the university counts, for a bachelor\'s the one of the school', () => {
    const uni = { degree: 'bachelor', finished: true, end_year: 2025 };
    expect(marksOf(told({ goals: { level: 'master' } }))).toEqual(['school']);
    expect(marksOf(told({ uni, goals: { level: 'master' } }))).toEqual(['uni']);
    expect(marksOf(told({ uni, goals: { level: 'bachelor' } }))).toEqual(['school']);
    expect(marksOf(told({ uni }))).toEqual(['uni']);
    const p = told({ uni: { ...uni, grade: 82, scale: '100' }, goals: { level: 'master' } });
    expect(settled(p, 'grade')).toBe(true);
    expect(told(dunno(p, 'grade'), p).uni!.grade).toBeNull();
    // That they are at a university does not say yet whether they have finished it.
    expect(settled(told({ uni: { degree: 'bachelor' } }), 'education')).toBe(false);
  });
});

describe('who is asked what', () => {
  it('rare questions only where a programme asks them', () => {
    for (const q of RARE) {
      expect(questionsOf(stepOf(q), nobody, NOTHING)).not.toContain(q);
      expect(questionsOf(stepOf(q), nobody, wants(q))).toContain(q);
      // Asked once, the answer can be changed; only the day of birth may have come from the passport.
      expect(questionsOf(stepOf(q), told(ANSWERS[q]), NOTHING).includes(q)).toBe(q !== 'birth');
      expect(isDone(stepOf(q), QUESTIONS.filter((x) => x !== q).reduce((p, x) => told(ANSWERS[x], p), nobody), wants(q))).toBe(false);
    }
  });
  it('whoever still studies is not asked about a break', () => {
    expect(questionsOf('papers', told({ school: { finished: false } }), NOTHING)).not.toContain('gap');
    expect(questionsOf('papers', told({ school: { finished: true } }), NOTHING)).toContain('gap');
    expect(questionsOf('papers', told({ school: { finished: true }, uni: { degree: 'bachelor', finished: false } }), NOTHING)).not.toContain('gap');
  });
  it('the parts of a certificate and the years at school keep their step open', () => {
    const all = QUESTIONS.reduce((p, q) => told(ANSWERS[q], p), nobody);
    for (const step of ORDER) expect(isDone(step, all, NOTHING)).toBe(true);
    expect(isDone('languages', all, wants('certs'))).toBe(false);
    expect(stillOpen(all, wants('certs', 'education')).map((x) => x.question)).toEqual(['certs', 'education']);
    // «I don't know» has been said: nobody asks again.
    expect(stillOpen(told(dunno(all, 'education'), all), wants('certs', 'education')).map((x) => x.question)).toEqual(['certs']);
  });
  it('asks what the programmes of the demo ask', () => {
    const catalog = demoCatalog();
    const look = (p: Profile) => askedBy(findAll(catalog, p, NOW), p);
    const fresh = look(person({ goals: { level: 'bachelor', countries: ['KR'] }, extra: { citizenship: '', parents: '', interview: null } }));
    expect(fresh.open.get('citizenship')).toBeGreaterThan(0);
    // Whose parents they are matters only once it is known that they are foreigners themselves.
    const uz = look(person({ goals: { level: 'bachelor', countries: ['KR'] }, extra: { parents: '' } }));
    expect(uz.open.get('parents')).toBeGreaterThan(0);
    expect(uz.open.has('citizenship')).toBe(false);
    expect(look(PEOPLE['1. IELTS 6.5, bachelor, Korea']).open.has('parents')).toBe(false);
    // Other countries ask other things: only what the wishes leave counts.
    expect([...look(person({ goals: { level: 'bachelor', countries: ['ZZ'] } })).open]).toEqual([]);
  });
});

describe('what a guest answered goes into the profile', () => {
  const guest = QUESTIONS.reduce((p, q) => told(ANSWERS[q], p), nobody);
  const after = (mine: Profile, guest: Profile) => told(answersFor(mine, guest), mine);

  it('an empty profile takes everything', () => {
    const { person: a, goals, school, extra, certs } = after(nobody, guest);
    expect({ goals, school, extra, certs }).toEqual({ goals: guest.goals, school: guest.school, extra: guest.extra, certs: guest.certs });
    expect(a.birth_date).toBe('2008-03-14');
  });
  it('nothing is written over', () => {
    const mine = told({
      person: { birth_date: '2007-01-02' }, goals: { level: 'master', countries: ['DE'], budget: 900 }, school: { kind: 'lyceum', grade: 90, scale: '100' },
      certs: [{ test: 'topik', score: 4, date: '2026-04-12' }], extra: { citizenship: 'KZ', levels: { ko: 4 }, interview: ['ko'], ready: ['passport'], work_years: 2 },
    });
    const out = after(mine, guest);
    expect(out.person.birth_date).toBe('2007-01-02');
    expect(out.goals).toMatchObject({ level: 'master', countries: ['DE'], budget: 900, fields: ['it'], term: '2027-03' });
    expect(out.school).toMatchObject({ kind: 'lyceum', grade: 90, scale: '100', end_year: 2026, finished: true });
    expect(out.certs.map((c) => c.test)).toEqual(['topik']);
    expect(out.extra).toMatchObject({ citizenship: 'KZ', levels: { ko: 4 }, interview: ['ko'], ready: ['passport'], work_years: 2, grant: 'no', gap_years: 0 });
  });
  it('a mark brings its scale, a scale alone brings nothing', () => {
    expect(answersFor(nobody, told({ school: { grade: 88, scale: '100' } })).school).toEqual({ grade: 88, scale: '100' });
    expect(answersFor(told({ school: { grade: 4.1 } }), told({ school: { grade: 88, scale: '100' } })).school).toBeUndefined();
    expect(answersFor(nobody, told({ school: { scale: '12' } }))).toEqual({});
  });
  it('«none» counts as an answer, an empty list of wishes does not', () => {
    expect(answersFor(nobody, told({ extra: { interview: [], ready: [] } })).extra).toEqual({ interview: [], ready: [] });
    expect(answersFor(told({ extra: { interview: [] } }), told({ extra: { interview: ['en'] } })).extra).toBeUndefined();
    expect(answersFor(nobody, told({ goals: { fields: [] } }))).toEqual({});
    expect(answersFor(nobody, told({ no_certs: true }))).toEqual({ no_certs: true });
    expect(answersFor(told({ certs: [{ test: 'ielts', score: 6 }] }), told({ no_certs: true }))).toEqual({});
  });
  it('what was said of each condition is an answer of its own', () => {
    const [mine, guest] = [{ aaaa1: true, bbbb2: false }, { bbbb2: true, cccc3: true }].map((conditions) => told({ extra: { conditions } }));
    expect(answersFor(mine, guest)).toEqual({ extra: { conditions: { aaaa1: true, bbbb2: false, cccc3: true } } });
    expect(after(mine, guest).extra.conditions).toEqual({ aaaa1: true, bbbb2: false, cccc3: true });
    expect(answersFor(mine, told({ extra: { conditions: { aaaa1: false } } }))).toEqual({});
  });
  it('a university only where the profile has none', () => {
    const uni = { degree: 'bachelor', finished: true, end_year: 2025, grade: 82, scale: '100' };
    expect(after(nobody, told({ uni })).uni).toMatchObject(uni);
    expect(after(told({ uni: { name: 'My university', degree: 'master' } }), told({ uni })).uni).toMatchObject({ name: 'My university', degree: 'master', grade: null });
  });
  it('«I don\'t know» is added to those that are there', () => {
    const mine = told({ extra: { unsure: ['budget'] } });
    expect(after(mine, told({ extra: { unsure: ['budget', 'grade'] } })).extra.unsure.sort()).toEqual(['budget', 'grade']);
  });
});
