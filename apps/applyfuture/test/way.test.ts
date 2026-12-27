// What the first page makes of a text or a paper: the pieces that can be corrected, what changes in the answers,
// what a certificate says, and which question comes next.
import { describe, expect, it } from 'vitest';
import { changeOf, chipsOf, paperFacts } from '../src/client/way/facts';
import { leftOut, MOST, nextItem } from '../src/client/way/asks';
import { shutOf, without } from '../src/client/way/choices';
import { once } from '../src/client/way/later';
import { isYesNo } from '../src/client/way/words';
import { cleanProfile, emptyProfile } from '../src/shared/profile';
import { tell, withFacts, type Ask } from '../src/shared/tell';
import type { LevelWays } from '../src/shared/ways';

const told = (text: string, base = emptyProfile()) => withFacts(tell(text).found, base);
const keys = (text: string) => chipsOf(told(text)).map((c) => c.key);
const facts = (text: string, doubtful: string[] = []) => paperFacts(text, doubtful).map(({ fact, unsure }) => [fact.at, fact.value, unsure]);

describe('what was understood, piece by piece', () => {
  it('shows nothing before anything is told, and one piece for each thing after', () => {
    expect(chipsOf(emptyProfile())).toEqual([]);
    expect(keys('IELTS 5, universitetni tugatganman')).toEqual(['education', 'cert ielts']);
    expect(keys("sertifikatim yo'q, magistraturaga topshirmoqchiman, Germaniya yoki Italiya")).toEqual(['no_certs', 'level', 'country DE', 'country IT']);
  });
  it('takes away exactly the one that is pressed', () => {
    const text = "IELTS 6, TOPIK 4, maktabni 2024 yilda tugatdim, Koreya yoki Germaniyada o'qimoqchiman, fuqaroligim O'zbekiston, byudjetim yiliga 3000 dollar";
    const p = told(text);
    const all = chipsOf(p);
    expect(all.length).toBeGreaterThan(6);
    for (const c of all) expect(chipsOf(cleanProfile(c.cut, p)).map((x) => x.key), c.key).toEqual(all.filter((x) => x !== c).map((x) => x.key));
  });
  it('sends only what is new, and that leads to the same answers', () => {
    const base = told('IELTS 6, Koreya');
    const next = told("universitetni 2023 yilda tugatganman, Italiyada o'qimoqchiman", base);
    const change = changeOf(base, next);
    expect(change).not.toHaveProperty('certs');
    expect(cleanProfile(change, base)).toEqual(next);
    expect(changeOf(next, next)).toEqual({});
    expect(changeOf(next, { ...next, uni: null })).toEqual({ uni: null });
  });
});

describe('what a paper says', () => {
  const IELTS = `International English Language Testing System\nTest Report Form\tACADEMIC\nCentre Number\tUZ001\tDate\t12/MAR/2026\tCandidate Number\t001234
Date of Birth\t05/07/2003\tSex (M/F)\tM\nCountry of Nationality\tUZBEKISTAN\nFirst Language\tUZBEK
Listening\t6.5\tReading\t6.0\tWriting\t5.5\tSpeaking\t6.0\tOverall Band Score\t6.0\tCEFR Level\tB2`;
  it('reads a report by the names of its numbers', () => {
    const got = facts(IELTS);
    expect(got[0]).toEqual(['certs', { test: 'ielts', score: 6, date: '2026-03-12', number: '', sections: { listening: 6.5, reading: 6, writing: 5.5, speaking: 6 } }, false]);
    // The level beside it is no second certificate, and 05/07 may be May or July.
    expect(got.filter(([at]) => at === 'certs')).toHaveLength(1);
    expect(got.find(([at]) => at === 'person.birth_date')?.[2]).toBe(true);
    expect(got.find(([at]) => at === 'extra.citizenship')?.[1]).toBe('UZ');
  });
  it('never takes a number that was not read clearly', () => {
    expect(facts(IELTS, ['6.5'])[0][2]).toBe(true);
    expect(facts(IELTS, ['2026'])[0][2]).toBe(true);
    expect(facts(IELTS, ['UZ001'])[0][2]).toBe(false);
  });
  it('knows the form of a report whose name cannot be read, and leaves it to be confirmed', () => {
    const nameless = IELTS.replace('International English Language Testing System\n', '');
    expect(facts(nameless)[0]).toEqual([...facts(IELTS)[0].slice(0, 2), true]);
    expect(facts('Overall Band Score 6.0').filter(([at]) => at === 'certs')).toEqual([]);
  });
  it('leaves a score out that the exam does not give', () => {
    expect(facts('IELTS\nOverall Band Score 60').filter(([at]) => at === 'certs')).toEqual([]);
  });
  it('knows the level of TOPIK, and no day where the page names none for the test', () => {
    const got = facts('한국어능력시험 TOPIK\nDate of Birth 2003.07.05\nTotal 190\nLevel 4급\nValid until 2028.05.30');
    expect(got[0]).toEqual(['certs', { test: 'topik', score: 4, date: '', number: '' }, false]);
  });
  it('takes a diploma for what they have, not for what they want', () => {
    const got = facts("O'ZBEKISTON RESPUBLIKASI\nDIPLOM B 1234567\n5330500 - Kompyuter injiniringi ta'lim yo'nalishi bo'yicha BAKALAVR darajasi berildi");
    expect(got).toContainEqual(['uni.degree', 'bachelor', false]);
    expect(got).toContainEqual(['uni.finished', true, false]);
    expect(got.some(([at]) => String(at).startsWith('goals.'))).toBe(false);
  });
  it('a transcript has the average of the university', () => {
    const got = facts('TRANSCRIPT\nBachelor of Science in Economics\nCumulative GPA: 3.72 / 4.00');
    expect(got).toContainEqual(['uni.grade', { grade: 3.72, scale: '4' }, false]);
    expect(got.some(([at]) => at === 'school.grade' || at === 'uni.finished')).toBe(false);
  });
});

describe('the next question', () => {
  const ask = (question: Ask['question']): Ask => ({ question, why: 'sure', from: { start: 0, end: 1, text: 'x' }, options: [] });
  const me = { counted: emptyProfile() };
  const level = (open: Partial<Record<Ask['question'], number>>) => {
    // Just enough of a level for what is still to be answered.
    const best = Object.entries(open).flatMap(([q, n]) => Array.from({ length: n! }, () => ({ asks: [q], reads: [], lacks: [], group: 'answers', found: { university: { id: 1 } } })));
    return { groups: { answers: best.map((b) => ({ best: b, more: [] })) } } as unknown as LevelWays;
  };
  it('what decides most comes first, but a certificate that is not clear before all', () => {
    expect(nextItem([], [], level({ grant: 2, citizenship: 5 }), me)).toMatchObject({ question: 'citizenship', n: 5 });
    expect(nextItem([ask('grant')], [], level({ grant: 2, citizenship: 5 }), me)?.question).toBe('citizenship');
    expect(nextItem([ask('certs')], [], level({ citizenship: 5 }), me)?.ask?.question).toBe('certs');
  });
  it('asks three at most, none twice, and nothing that decides nothing', () => {
    expect(nextItem([], ['citizenship'], level({ citizenship: 5, grant: 1 }), me)?.question).toBe('grant');
    expect(nextItem([], Array(MOST).fill('x'), level({ citizenship: 5 }), me)).toBeNull();
    expect(nextItem([ask('birth')], [], level({}), me)).toBeNull();
  });
  it('what will not be asked is named, not dropped', () => {
    const asks = tell('Мне 17 лет, учусь в 11 классе, хочу в Германию на бакалавриат, IELTS 6.5, бюджет 5000 долларов').asks;
    const birth = asks.find((a) => a.question === 'birth')!;
    expect(birth.from.text).toMatch(/17/);
    expect(leftOut([birth], [], level({ citizenship: 3 }), me)).toEqual([birth]);
    // Where it decides something it is asked, and then it is not left out.
    expect(leftOut([birth], [], level({ birth: 3 }), me)).toEqual([]);
    expect(leftOut([birth], Array(MOST).fill('x'), level({ birth: 3 }), me)).toEqual([birth]);
    expect(leftOut([ask('certs')], [], level({}), me)).toEqual([]);
    // Nobody knows yet while the programmes are being counted.
    expect(leftOut([birth], [], undefined, { counted: told('IELTS 6') })).toEqual([]);
  });
  it('where nothing is known yet, the unclear is asked and then what leads on', () => {
    const [gpa] = tell('GPA 3.4').asks;
    expect(gpa.question).toBe('grade');
    expect(nextItem([gpa], [], undefined, me)?.ask).toBe(gpa);
    // «I want an IELTS of 7»: nothing is counted, but the page goes on.
    expect(tell('IELTS 7 olmoqchiman')).toMatchObject({ found: [], without: [{ test: 'ielts', why: 'wish', score: 7 }] });
    expect(nextItem([], [], undefined, me)?.question).toBe('education');
    expect(nextItem([], ['education'], undefined, me)?.question).toBe('level');
    expect(nextItem([], [], undefined, { counted: told('IELTS 6') })).toBeNull();
  });
  it('a practice test and a General Training are a yes or a no', () => {
    for (const text of ['Mock IELTS 6.5', 'IELTS General 6.5']) expect(tell(text).asks.map((a) => [isYesNo(a), a.options.length])).toEqual([[true, 1]]);
  });
});

describe('what they want and is not there', () => {
  const lands = [{ code: 'KR', state: 'open', entered: 9 }, { code: 'DE', state: 'open', entered: 3 }, { code: 'IT', state: 'open', entered: 0 }, { code: 'JP', state: 'soon', entered: 0 }] as unknown as Parameters<typeof shutOf>[1];
  const shut = (text: string, universities: number) => { const x = shutOf(chipsOf(told(text)), lands, { universities }); return [x.lands.map((c) => c.key), x.wishes.map((c) => c.key)]; };
  it('names the country without a university, and else the wishes that leave nothing', () => {
    expect(shut("Yaponiyada magistratura o'qimoqchiman", 0)).toEqual([['country JP'], []]);
    expect(shut("Yaponiya yoki Koreyada magistratura o'qimoqchiman", 5)).toEqual([['country JP'], []]);
    expect(shut("Koreyada magistratura o'qimoqchiman", 0)).toEqual([[], ['country KR']]);
    expect(shut("Koreyada magistratura o'qimoqchiman", 5)).toEqual([[], []]);
  });
  it('takes away only these', () => {
    const p = told("Yaponiya yoki Koreyada magistratura o'qimoqchiman, IELTS 6");
    const after = cleanProfile(without(chipsOf(p).filter((c) => c.key === 'country JP'), p), p);
    expect([after.goals.countries, after.goals.level, after.certs.length]).toEqual([['KR'], 'master', 1]);
  });
});

describe('code that comes later', () => {
  it('is loaded once, and asked for anew after a failure', async () => {
    let [n, down] = [0, true];
    const code = once(async () => { n++; if (down) throw new TypeError('Failed to fetch'); return 'there'; });
    await expect(code.get()).rejects.toThrow();
    expect(code.now()).toBeUndefined();
    down = false;
    expect(await Promise.all([code.get(), code.get()])).toEqual(['there', 'there']);
    await code.get();
    expect([n, code.now()]).toEqual([2, 'there']);
  });
});
