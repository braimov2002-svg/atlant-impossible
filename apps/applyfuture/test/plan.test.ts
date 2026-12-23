import { describe, expect, it } from 'vitest';
import { appOf, keyOf, lineOf, planOf, soonest, split, titleOf, type Known } from '../src/client/papers/plan';
import type { DocNeed } from '../src/shared/catalog';
import { matchNeeds, mergeItems, needsOf, placeOf } from '../src/shared/checklist';
import type { DocType, TestKey } from '../src/shared/names';
import { emptyProfile, type Profile } from '../src/shared/profile';
import type { Status } from '../src/shared/status';
import type { AppRow, DocInfo } from '../src/shared/types';
import { cert } from './sample';

const TODAY = '2026-12-22';
interface Asks { uni: string; by?: string | null; closes?: string; docs: DocNeed[]; tests?: TestKey[]; status?: Status; /** The university has had it. */ was?: true }
const doc = (id: number, type: DocType, more: Partial<DocInfo> = {}) => ({ id, type, part: 'main', lang: '', about: '', title: '', status: 'uploaded', reason: '', expires_on: null, ...more }) as DocInfo;

const idOf = (uni: string) => [...uni].reduce((n, c) => n * 31 + c.charCodeAt(0), 7);
const about = (uni: string, type: DocType) => `${placeOf(idOf(uni), 'x')}:${type}:main`;

/** The page's plan for applications that ask for exactly these papers, as the server would merge them. */
function plan(asks: Asks[], docs: DocInfo[] = []) {
  const profile = emptyProfile();
  const from = asks.map((a, i) => ({ id: i + 1, university: { id: idOf(a.uni), name: a.uni, slug: a.uni.toLowerCase() }, send_by: a.by ?? null }) as unknown as Known['needed'][number]['for'][number]['from']);
  const basics: DocNeed[] = (['passport', 'school_diploma', 'school_transcript'] as const).filter((type) => !asks.some((a) => a.docs.some((d) => d.type === type))).map((type) => ({ type, required: false }));
  const needed = mergeItems(asks.map((a, i) => ({
    from: from[i],
    items: matchNeeds(
      needsOf({ docs: [...a.docs, ...basics], level: 'bachelor', routes: (a.tests ?? []).map((test) => cert(test, 1)) }, profile),
      docs, TODAY, { place: placeOf(idOf(a.uni), 'x') },
      // Of one that has been sent the server names only what it still waits for.
    ).filter((x) => !a.status || a.status === 'fix' || (x.required && ['missing', 'rejected', 'expired'].includes(x.state))),
  })));
  // The server says whether a draft can still go anywhere.
  const apps = asks.map((a, i) => ({
    ...from[i], status: a.status ?? 'draft', turn: 'student', close_on: a.closes ?? null, close_sure: true, line: a.was ? [{ key: 'sent', state: 'done' }] : [],
    ...(a.closes && a.closes < TODAY ? { shut: 'closed' } : {}),
  }) as unknown as AppRow);
  return planOf({ needed, apps, docs, profile }, TODAY, new Map());
}
const names = (p: ReturnType<typeof plan>) => lineOf(p).map((i) => i.type);

describe('what a paper of no usual kind is called', () => {
  const long = 'Only if your parents are divorced, married again or not married, or if one of them has died or became a citizen: the paper that proves it.';
  it.each([
    ['The list of papers, ticked. On the form of the university.', 'The list of papers, ticked', 'On the form of the university.'],
    ['Form 3', 'Form 3', ''],
    // A long sentence would be a heading of many lines: what stands before its colon is the name.
    ['Only for applicants whose family once held the citizenship: the record of all entries to the country since birth, not older than two months. Ask the office.',
      'Only for applicants whose family once held the citizenship', 'The record of all entries to the country since birth, not older than two months. Ask the office.'],
    // Neither is short, or what stands before the colon says nothing: then there is no name.
    [long, '', long],
    [`If you have them: ${'awards with proof, '.repeat(6)}and a letter.`, '', `If you have them: ${'awards with proof, '.repeat(6)}and a letter.`],
  ])('%s', (note, name, rest) => expect(split(note)).toEqual([name, rest]));

  it('gives its file a name in any case, no longer than the server keeps', () => {
    expect(titleOf('Form 3. Signed.')).toBe('Form 3');
    expect(titleOf(long)).toBe(long.slice(0, 120));
  });
});

describe('the order in which papers are asked for', () => {
  it('puts each paper under the application that wants it first', () => {
    const p = plan([
      { uni: 'Late', by: '2027-03-01', docs: [{ type: 'photo', required: true }, { type: 'cv', required: true }] },
      { uni: 'Soon', by: '2027-01-08', docs: [{ type: 'photo', required: true }] },
      { uni: 'Unknown', docs: [{ type: 'photo', required: true }, { type: 'motivation', required: true }] },
    ]);
    expect(p.stops.map((s) => [s.university.name, s.items.map((i) => i.type), s.left])).toEqual([['Soon', ['photo'], 1], ['Late', ['cv'], 2], ['Unknown', ['motivation'], 2]]);
    expect(p.open).toHaveLength(3);
  });

  it('starts with what came back, whatever the days say', () => {
    const p = plan(
      [{ uni: 'Soon', by: '2027-01-08', docs: [{ type: 'photo', required: true }] }, { uni: 'Late', by: '2027-03-01', docs: [{ type: 'cv', required: true }] }],
      [doc(1, 'cv', { status: 'rejected', reason: 'Imzo yo‘q' })],
    );
    expect(names(p)).toEqual(['cv', 'photo']);
    expect(p.fix[0].reason).toBe('Imzo yo‘q');
  });

  it('forgets a draft whose university has closed its doors', () => {
    const p = plan([{ uni: 'Closed', by: '2026-12-01', closes: '2026-12-10', docs: [{ type: 'cv', required: true }] }, { uni: 'Open', by: '2027-03-01', docs: [{ type: 'photo', required: true }] }]);
    expect(p.stops.map((s) => s.university.name)).toEqual(['Open']);
    expect(names(p)).toEqual(['photo']);
  });

  it('puts what an application already sent still lacks before any day', () => {
    const cv: DocNeed = { type: 'cv', required: true };
    const p = plan(
      [{ uni: 'Soon', by: '2026-12-24', docs: [{ type: 'photo', required: true }, cv] }, { uni: 'Sent', status: 'review', docs: [cv] }, { uni: 'Back', by: '2027-05-01', status: 'fix', was: true, docs: [{ type: 'medical', required: true }] }],
      [doc(1, 'cv', { expires_on: '2026-12-01' })],
    );
    expect(p.stops.map((s) => [s.university.name, s.left])).toEqual([['Sent', 1], ['Back', 1], ['Soon', 2]]);
    expect(p.fix.map((i) => soonest(i).university.name)).toEqual(['Sent']);
  });

  it('does not ask again for a paper that has been replaced, though the university has the old one', () => {
    const old = doc(1, 'cv', { expires_on: '2026-12-01' });
    const now = plan([{ uni: 'Sent', status: 'review', docs: [{ type: 'cv', required: true }] }], [old]);
    expect(names(now)).toEqual(['cv']);
    expect(planOf({ needed: now.fix, apps: [{ id: 1, status: 'review', turn: 'university', line: [] }] as unknown as AppRow[], docs: [doc(2, 'cv')], profile: emptyProfile() }, TODAY, new Map()).open).toEqual([]);
  });

  it('does not take an application already sent for one to be sent', () => {
    const p = plan([{ uni: 'Sent', status: 'submitted', docs: [{ type: 'school_diploma', required: true, later: true }] }]);
    expect(p.stops).toEqual([]);
    expect(p.later.map((i) => i.type)).toEqual(['school_diploma']);
  });

  it('never waits now for a paper that every application still asking for it can do without', () => {
    // The one that insists on it has closed its doors.
    const p = plan([{ uni: 'Must', closes: '2026-12-10', docs: [{ type: 'cv', required: true }] }, { uni: 'May', by: '2027-02-08', docs: [{ type: 'cv', required: false }] }]);
    expect(p.open).toEqual([]);
    expect(p.stops.map((s) => [s.university.name, s.left])).toEqual([['May', 0]]);
    expect(p.later.map((i) => i.type)).toEqual(['cv']);
  });

  it('keeps letters, «other» papers and exams apart, each with its own file', () => {
    const own: DocNeed[] = [{ type: 'other', required: true }, { type: 'motivation', required: true }];
    const asks: Asks[] = [{ uni: 'A', by: '2027-01-08', docs: own, tests: ['topik'] }, { uni: 'B', by: '2027-02-08', docs: own, tests: ['ielts', 'toefl'] }];
    const p = plan(asks, [doc(1, 'motivation', { about: about('A', 'motivation') }), doc(2, 'other', { about: about('B', 'other') }), doc(3, 'language_cert', { about: 'toefl' })]);
    expect(p.stops.map((s) => s.items.map((i) => i.type))).toEqual([['language_cert', 'other'], ['motivation']]);
    expect(new Set(p.items.map(keyOf)).size).toBe(p.items.length);
  });

  it('does not take a paper nobody has asked for for the one a university wants', () => {
    const p = plan([{ uni: 'A', by: '2027-01-08', docs: [{ type: 'other', required: true }] }], [doc(1, 'other')]);
    expect(names(p)).toEqual(['other']);
  });

  it('asks for nothing that somebody else sends, and names it apart from what our staff fill in', () => {
    const note = { uz: 'Ustozingiz o‘zi yuboradi.' };
    const p = plan([{ uni: 'A', by: '2027-01-08', docs: [{ type: 'recommendation', required: true, direct: true, note }, { type: 'application_form', required: true }, { type: 'cv', required: true }] }]);
    expect([p.open, p.direct, p.staff].map((l) => l.map((i) => i.type))).toEqual([['cv'], ['recommendation'], ['application_form']]);
    expect(p.direct[0].for[0]).toMatchObject({ from: { university: { name: 'A' } }, note });
  });

  it('wants a certificate, before a university is chosen, only from somebody who has one', () => {
    const basics = (docs: DocInfo[], certs: Profile['certs'] = []) => planOf({ needed: [], apps: [], docs, profile: { ...emptyProfile(), certs } }, TODAY, new Map());
    const all: DocType[] = ['passport', 'photo', 'school_diploma', 'school_transcript'];
    expect(new Set(names(basics([])))).toEqual(new Set(all));
    expect(new Set(names(basics([], [{ test: 'ielts', score: 6, date: '2026-10-10', number: '' }])))).toEqual(new Set([...all, 'language_cert']));
    // One that was uploaded and has run out, though the profile does not know of it.
    expect(basics([doc(1, 'language_cert', { about: 'ielts', expires_on: '2026-12-01' })]).fix.map((i) => i.type)).toEqual(['language_cert']);
  });

  it('knows whom a letter was written for', () => {
    const apps = [{ id: 1, university: { id: 7, name: 'A' }, program: { code: 'ba' } }, { id: 2, university: { id: 7, name: 'A' }, program: { code: 'ba-en' } }] as unknown as AppRow[];
    expect(appOf(doc(1, 'motivation', { about: '7:ba-en:motivation:main' }), apps)?.id).toBe(2);
    for (const d of [doc(1, 'motivation'), doc(1, 'language_cert', { about: 'ielts' }), doc(1, 'other')]) expect(appOf(d, apps)).toBeUndefined();
  });
});
