import { describe, expect, it } from 'vitest';
import { keyOf, lineOf, planOf, type Known } from '../src/client/papers/plan';
import type { DocNeed } from '../src/shared/catalog';
import { matchNeeds, mergeItems, needsOf } from '../src/shared/checklist';
import type { DocType } from '../src/shared/names';
import { emptyProfile } from '../src/shared/profile';
import type { AppRow, DocInfo } from '../src/shared/types';

const TODAY = '2026-12-22';
interface Asks { uni: string; by?: string | null; closes?: string; docs: DocNeed[] }
const doc = (id: number, type: DocType, more: Partial<DocInfo> = {}) => ({ id, type, part: 'main', lang: '', title: '', status: 'uploaded', reason: '', expires_on: null, ...more }) as DocInfo;

/** The page's plan for applications that ask for exactly these papers, as the server would merge them. */
function plan(asks: Asks[], docs: DocInfo[] = []) {
  const profile = emptyProfile();
  const from = asks.map((a, i) => ({ id: i + 1, university: { id: [...a.uni].reduce((n, c) => n * 31 + c.charCodeAt(0), 7), name: a.uni, slug: a.uni.toLowerCase() }, send_by: a.by ?? null }) as unknown as Known['needed'][number]['for'][number]['from']);
  const basics: DocNeed[] = (['passport', 'school_diploma', 'school_transcript'] as const).map((type) => ({ type, required: false }));
  const needed = mergeItems(asks.map((a, i) => ({
    from: from[i],
    items: matchNeeds(needsOf({ docs: [...a.docs, ...basics], level: 'bachelor', tests: [], tests_required: false }, profile), docs, TODAY),
  })));
  // The server says whether a draft can still go anywhere.
  const apps = asks.map((a, i) => ({ ...from[i], status: 'draft', turn: 'student', close_on: a.closes ?? null, close_sure: true, ...(a.closes && a.closes < TODAY ? { shut: 'closed' } : {}) }) as unknown as AppRow);
  return planOf({ needed, apps, docs, profile }, TODAY, new Map());
}
const names = (p: ReturnType<typeof plan>) => lineOf(p).map((i) => i.type);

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

  it('never waits now for a paper that every application still asking for it can do without', () => {
    const other = (uz: string, required: boolean): DocNeed => ({ type: 'other', required, note: { uz } });
    // One must have its own form; the other one only takes a licence if there is one.
    const p = plan([{ uni: 'Must', by: '2027-01-08', docs: [other('Forma.', true)] }, { uni: 'May', by: '2027-02-08', docs: [other('Litsenziya.', false)] }], [doc(1, 'other', { title: 'Forma' })]);
    expect(p.open).toEqual([]);
    expect(p.stops.map((s) => s.left)).toEqual([0, 0]);
    expect(p.later.map((i) => i.note?.uz)).toEqual(['Litsenziya.']);
  });

  it('keeps two «other» papers apart, each with its own file', () => {
    const other = (uz: string): DocNeed => ({ type: 'other', required: true, note: { uz } });
    const p = plan([{ uni: 'A', by: '2027-01-08', docs: [other('Forma. Imzolang.')] }, { uni: 'B', by: '2027-02-08', docs: [other('Litsenziya.')] }], [doc(1, 'other', { title: 'Litsenziya' })]);
    expect(p.open.map((i) => i.note?.uz)).toEqual(['Forma. Imzolang.']);
    expect(new Set(p.items.map(keyOf)).size).toBe(p.items.length);
  });
});
