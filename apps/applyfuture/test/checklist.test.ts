import { describe, expect, it } from 'vitest';
import { askFor, blockers, matchNeeds, mergeItems, needsOf, progress, standNeeds, type DocLike } from '../src/shared/checklist';
import type { Program } from '../src/shared/catalog';
import { cert, program, student, sure, TODAY } from './sample';

const doc = (type: string, over: Partial<DocLike> = {}): DocLike =>
  ({ id: 1, type, part: 'main', lang: '', status: 'uploaded', expires_on: null, reason: '', ...over }) as DocLike;
const keys = (l: { key: string }[]) => l.map((n) => n.key);
/** Nobody has found out yet how one shows the language there. */
const unknown = { kind: 'any' as const, proof: { state: 'unknown' as const, src: -1, at: '' } };

describe('documents of one application', () => {
  it('apostille and translation become separate parts', () => {
    expect(keys(needsOf(program(), student()))).toEqual([
      'passport:main', 'photo:main', 'school_diploma:main', 'school_diploma:apostille', 'school_diploma:translation',
      'school_transcript:main', 'language_cert:main', 'bank_statement:main', 'recommendation:main', 'application_form:main',
    ]);
  });

  it('only what is needed now, from the student, blocks', () => {
    const items = matchNeeds(needsOf(program(), student()), [], TODAY);
    expect(keys(blockers(items))).toEqual([
      'passport:main', 'photo:main', 'school_diploma:main', 'school_diploma:apostille', 'school_diploma:translation', 'school_transcript:main', 'language_cert:main',
    ]);
    expect(items.find((i) => i.type === 'recommendation')!.state).toBe('optional');
    expect(items.find((i) => i.type === 'application_form')!.state).toBe('staff');
    expect(progress(items)).toEqual({ done: 0, total: 7 });
  });

  it('a translation in any accepted language is enough', () => {
    const needs = needsOf(program(), student());
    const find = (lang: string) => matchNeeds(needs, [doc('school_diploma', { part: 'translation', lang: lang as never })], TODAY).find((i) => i.key === 'school_diploma:translation')!.state;
    expect(find('ko')).toBe('uploaded');
    expect(find('en')).toBe('uploaded');
    expect(find('ru')).toBe('missing');
  });

  it('a rejected or expired document blocks', () => {
    const items = matchNeeds(needsOf(program(), student()), [
      doc('passport', { expires_on: '2026-12-01', status: 'verified' }), doc('photo', { status: 'rejected', reason: 'dark' }), doc('language_cert', { status: 'verified' }),
    ], TODAY);
    expect(items.find((i) => i.type === 'passport')!.state).toBe('expired');
    expect(items.find((i) => i.type === 'photo')).toMatchObject({ state: 'rejected', reason: 'dark' });
    expect(keys(blockers(items))).toContain('passport:main');
    expect(keys(blockers(items))).toContain('photo:main');
    expect(keys(blockers(items))).not.toContain('language_cert:main');
  });

  it('a pupil who has not finished school brings a certificate from the school instead', () => {
    const pupil = student({ school: { name: 'S', end_year: 2027, finished: false, years: 11, grade: 5, scale: '5' } });
    const items = matchNeeds(needsOf(program(), pupil), [], TODAY);
    const now = keys(blockers(items));
    expect(now).toContain('enrollment:main');
    expect(now).not.toContain('school_diploma:main');
    expect(items.find((i) => i.key === 'school_diploma:main')!.later).toBe(true);
  });

  it("in the middle of a master's the bachelor's diploma is there already", () => {
    const uni = (degree: string, finished: boolean) => student({ uni: { name: 'TSU', degree, end_year: 2028, finished, grade: 80, scale: '100' } });
    const now = (level: 'master' | 'phd', p: ReturnType<typeof student>) => keys(blockers(matchNeeds(needsOf(program({ level, docs: [] }), p), [], TODAY)));
    expect(now('master', uni('master', false))).toContain('uni_diploma:main');
    expect(now('master', uni('master', false))).not.toContain('enrollment:main');
    // Still studying for the degree that is asked for.
    for (const l of [now('master', uni('bachelor', false)), now('phd', uni('master', false))]) {
      expect(l).toContain('enrollment:main');
      expect(l).not.toContain('uni_diploma:main');
    }
  });

  it('the certificate is asked for only when the program needs one', () => {
    const line = (over: Parameters<typeof program>[0], who = student()) => needsOf(program(over), who).find((n) => n.type === 'language_cert');
    const docs = [{ type: 'passport' as const, required: true }];
    expect(line({})).toMatchObject({ required: true });
    // One can also show the language in an interview, whoever has no certificate.
    expect(line({ routes: [cert('ielts', 5.5), { kind: 'interview', lang: 'en', proof: sure() }] }, student({ certs: [] }))).toMatchObject({ required: false });
    // Only the requirements speak of it, the list of papers does not: our staff make sure.
    expect(line({ docs })).toMatchObject({ required: true, usual: true });
    expect(line({ docs, routes: [{ kind: 'none', proof: sure() }] })).toBeUndefined();
    expect(line({ docs, routes: [unknown] })).toBeUndefined();
  });

  it('whoever goes by the language of their last studies brings the letter that says so', () => {
    const p = program({ routes: [cert('ielts', 5.5), { kind: 'moi', lang: 'en', proof: sure() }] });
    const letter = (over: Record<string, unknown>) => needsOf(p, student(over)).find((n) => n.type === 'moi');
    expect(letter({ certs: [], extra: { studied_in: 'en' } })).toMatchObject({ key: 'moi:main', required: true });
    expect(letter({ certs: [], extra: { studied_in: 'uz' } })).toBeUndefined();
    // Whoever has the certificate needs no letter.
    expect(letter({ extra: { studied_in: 'en' } })).toBeUndefined();
  });

  it('staff can ask for more', () => {
    const needs = askFor(needsOf(program(), student()), [{ type: 'medical', note: 'Forma 086' }, { type: 'recommendation' }, { type: 'other', note: 'A' }, { type: 'other', note: 'B' }]);
    expect(needs.find((n) => n.type === 'medical')).toMatchObject({ key: 'medical:main', required: true, note: { uz: 'Forma 086' } });
    expect(needs.filter((n) => n.type === 'recommendation')).toMatchObject([{ required: true }]);
    expect(keys(needs).filter((k) => k.startsWith('other'))).toEqual(['other:main', 'other2:main']);
  });

  const at = (items: { key: string }[], key: string) => items.find((i) => i.key === key) as ReturnType<typeof matchNeeds>[number];

  it('of several papers the one that is good stands there', () => {
    const needs = needsOf(program(), student());
    const items = matchNeeds(needs, [
      doc('school_diploma', { id: 5, part: 'translation', lang: 'ko', status: 'verified' }),
      doc('school_diploma', { id: 6, part: 'translation', lang: 'en', status: 'rejected', reason: 'stamp' }),
      doc('school_diploma', { id: 7, part: 'translation', lang: 'en', expires_on: '2026-12-01' }),
    ], TODAY);
    expect(at(items, 'school_diploma:translation')).toMatchObject({ state: 'verified', doc_id: 5, reason: '' });
  });

  it('a certificate counts for its own exam', () => {
    const needs = needsOf(program({ routes: [cert('topik', 3)] }), student({ certs: [] }));
    const line = (...docs: DocLike[]) => at(matchNeeds(needs, docs, TODAY), 'language_cert:main');
    const [topik, ielts, old] = [doc('language_cert', { id: 1, about: 'topik' }), doc('language_cert', { id: 2, about: 'ielts', status: 'verified' }), doc('language_cert', { id: 3 })];
    expect(line(topik, ielts, old)).toMatchObject({ doc_id: 1, state: 'uploaded', tests: ['topik'] });
    // Nobody has said which exam it is: our staff will see.
    expect(line(ielts, old).doc_id).toBe(3);
    expect(line(ielts)).toMatchObject({ doc_id: null, state: 'missing' });
    // Another exam of the same language is a question for the university, not for this list.
    const english = needsOf(program(), student({ certs: [] }));
    expect(at(matchNeeds(english, [doc('language_cert', { id: 4, about: 'duolingo' })], TODAY), 'language_cert:main').doc_id).toBe(4);
    // Of those that count only the ones the student has passed are asked for.
    expect(needsOf(program(), student()).find((n) => n.type === 'language_cert')!.tests).toEqual(['ielts']);
  });

  it('whoever gets in by a certificate has to show it, whoever goes another way need not', () => {
    const line = (routes: Program['routes'], who = student(), docs: Program['docs'] = []) => needsOf(program({ routes, docs }), who).find((n) => n.type === 'language_cert');
    const none = student({ certs: [] });
    const ways: Program['routes'] = [cert('ielts', 5.5), { kind: 'interview', lang: 'en', proof: sure() }];
    expect(line(ways)).toMatchObject({ required: true, usual: true, tests: ['ielts'] });
    expect(line(ways, none)).toBeUndefined();
    // The same where the page names the certificate itself, whether as a must or not.
    for (const required of [true, false]) {
      expect(line(ways, student(), [{ type: 'language_cert', required }])!.required).toBe(true);
      expect(line(ways, none, [{ type: 'language_cert', required }])!.required).toBe(false);
    }
    // Where nothing is asked for, nothing has to be shown.
    expect(line([cert('ielts', 5.5), { kind: 'none', proof: sure() }])).toBeUndefined();
  });

  it('a letter written for one university is not sent to another', () => {
    const needs = needsOf(program({ docs: [{ type: 'motivation', required: true }] }), student());
    const letter = doc('motivation', { about: '7:bachelor-en:motivation:main' });
    const line = (place: string, d = letter) => at(matchNeeds(needs, [d], TODAY, { place }), 'motivation:main');
    expect(line('7:bachelor-en')).toMatchObject({ doc_id: 1, about: '7:bachelor-en:motivation:main' });
    expect(line('8:bachelor-en')).toMatchObject({ doc_id: null, about: '8:bachelor-en:motivation:main' });
    // One for all of them.
    expect(line('8:bachelor-en', doc('motivation')).doc_id).toBe(1);
  });

  it('what is asked for anew is not what was there already', () => {
    const has = [doc('passport', { id: 10 }), doc('other', { id: 11 })];
    const needs = askFor(needsOf(program(), student()), [{ type: 'passport', note: 'Yangisi' }, { type: 'other' }], has);
    const line = (key: string, ...docs: DocLike[]) => at(matchNeeds(needs, docs, TODAY, { place: '7:bachelor-en' }), key);
    expect(line('passport:main', ...has)).toMatchObject({ state: 'missing', required: true, note: { uz: 'Yangisi' } });
    expect(line('other:main', ...has).state).toBe('missing');
    expect(line('passport:main', ...has, doc('passport', { id: 12 })).doc_id).toBe(12);
    expect(line('other:main', ...has, doc('other', { id: 13, about: '7:bachelor-en:other:main' })).doc_id).toBe(13);
    // An "other" paper of which nobody says what it is for answers no question.
    expect(line('other:main', ...has, doc('other', { id: 14 })).doc_id).toBeNull();
  });

  it('what somebody else sends to the university is nothing to upload, and holds nothing up', () => {
    const note = { uz: "Ustozingiz o'zi yuboradi" };
    const needs = needsOf(program({ docs: [{ type: 'recommendation', required: true, direct: true, note }] }), student());
    const letter = doc('recommendation', { id: 21, status: 'verified' });
    const list = matchNeeds(needs, [letter], TODAY);
    // A letter written for another university stays out of it.
    expect(at(list, 'recommendation:main')).toMatchObject({ state: 'staff', direct: true, doc_id: null, note });
    expect(blockers(list).map((i) => i.type)).not.toContain('recommendation');
    // Where another university wants a file there is one thing to upload, and one to leave to them.
    const file = matchNeeds(needsOf(program({ docs: [{ type: 'recommendation', required: true }] }), student()), [], TODAY);
    expect(mergeItems([{ from: 'A', items: list }, { from: 'B', items: file }]).filter((i) => i.type === 'recommendation').map((i) => [i.state, i.for.map((x) => x.from).join()])).toEqual([['staff', 'A'], ['missing', 'B']]);
    // Our staff want to see one after all.
    const more = askFor(needs, [{ type: 'recommendation' }]);
    expect(more.filter((n) => n.type === 'recommendation').map((n) => [n.key, n.staff, !!n.direct])).toEqual([['recommendation:main', true, true], ['recommendation2:main', false, false]]);
    expect(at(matchNeeds(more, [letter], TODAY), 'recommendation2:main').doc_id).toBe(21);
  });

  it('one more letter is asked for beside the one there is already', () => {
    const has = [{ ...doc('recommendation', { id: 20 }), key: 'recommendation:main' }];
    const needs = askFor(needsOf(program(), student()), [{ type: 'recommendation' }], has);
    expect(needs.filter((n) => n.type === 'recommendation').map((n) => [n.key, n.required])).toEqual([['recommendation:main', false], ['recommendation2:main', true]]);
    const items = matchNeeds(needs, [doc('recommendation', { id: 20 }), doc('recommendation', { id: 21 })], TODAY);
    expect([at(items, 'recommendation:main').doc_id, at(items, 'recommendation2:main').doc_id]).toEqual([20, 21]);
  });

  it('a passport that runs out before studies begin is good and says so', () => {
    const needs = needsOf(program(), student());
    const line = (expires_on: string) => at(matchNeeds(needs, [doc('passport', { expires_on })], TODAY, { term: '2027-09' }), 'passport:main');
    expect(line('2027-08-31')).toMatchObject({ state: 'uploaded', ends: '2027-08-31' });
    expect(line('2027-09-01')).not.toHaveProperty('ends');
    expect(line('2026-12-01').state).toBe('expired');
  });

  it('what the university wants only from those it has admitted does not hold an application up', () => {
    const needs = needsOf(program({ docs: [{ type: 'school_diploma', required: true, apostille: 'after', original: 'after', translate: ['en'] }] }), student());
    const items = matchNeeds(needs, [], TODAY);
    expect(at(items, 'school_diploma:main')).toMatchObject({ later: false, original: false, after: true });
    expect(at(items, 'school_diploma:apostille')).toMatchObject({ required: true, later: true });
    expect(at(items, 'school_diploma:translation')).toMatchObject({ required: true, later: false });
    expect(blockers(items).map((i) => i.key)).not.toContain('school_diploma:apostille');
  });

  it('after sending each paper stays at its line, whatever else there is', () => {
    const needs = needsOf(program(), student());
    const items = standNeeds(needs, [{ ...doc('photo', { id: 4, status: 'rejected', reason: 'dark' }), key: 'photo:main' }], TODAY);
    expect(at(items, 'photo:main')).toMatchObject({ doc_id: 4, state: 'rejected', reason: 'dark' });
    expect(at(items, 'passport:main')).toMatchObject({ doc_id: null, state: 'missing' });
  });

  it('several applications ask for a paper once, but each for its own letter', () => {
    const needs = needsOf(program({ docs: [{ type: 'passport', required: true }, { type: 'motivation', required: true }, { type: 'language_cert', required: true }], routes: [cert('ielts', 5.5), cert('topik', 3)] }), student({ certs: [] }));
    const korean = needs.map((n) => (n.type === 'language_cert' ? { ...n, tests: ['topik' as const] } : n));
    const list = mergeItems([{ from: 'A', items: matchNeeds(needs, [], TODAY, { place: '1:x' }) }, { from: 'B', items: matchNeeds(korean, [], TODAY, { place: '2:x' }) }]);
    const lines = (type: string) => list.filter((i) => i.type === type);
    expect(lines('passport').map((i) => i.for.map((f) => f.from))).toEqual([['A', 'B']]);
    expect(lines('motivation').map((i) => [i.about, i.for[0].from])).toEqual([['1:x:motivation:main', 'A'], ['2:x:motivation:main', 'B']]);
    // One certificate for both has to be the one that both take.
    expect(lines('language_cert').map((i) => i.tests)).toEqual([['topik']]);
  });

  it('nobody gets by without the basics, whatever the published list says', () => {
    const empty = needsOf(program({ docs: [] }), student());
    expect(keys(empty)).toEqual(['passport:main', 'school_diploma:main', 'school_transcript:main', 'photo:main', 'language_cert:main']);
    expect(empty.filter((n) => n.usual).map((n) => n.type)).toEqual(['passport', 'school_diploma', 'school_transcript', 'photo', 'language_cert']);
    expect(keys(needsOf(program({ docs: [], level: 'master' }), student()))).toContain('uni_diploma:main');

    const short = needsOf(program({ docs: [{ type: 'school_diploma', required: true, apostille: true }, { type: 'bank_statement', required: true }], routes: [unknown] }), student());
    expect(keys(short)).toEqual(['passport:main', 'school_transcript:main', 'school_diploma:main', 'school_diploma:apostille', 'bank_statement:main']);
    expect(short.filter((n) => n.usual).map((n) => n.type)).toEqual(['passport', 'school_transcript']);
    // A complete list stays exactly as the university has it.
    expect(needsOf(program(), student()).some((n) => n.usual)).toBe(false);
  });
});
