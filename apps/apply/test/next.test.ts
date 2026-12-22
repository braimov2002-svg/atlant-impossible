import { describe, expect, it } from 'vitest';
import { nextStep } from '../src/shared/next';
import type { Profile } from '../src/shared/profile';
import { turnOf, type Status } from '../src/shared/status';
import type { AppRow } from '../src/shared/types';
import { student, TODAY } from './sample';

let id = 0;
const app = (status: Status, over: Partial<AppRow> = {}) =>
  ({ id: ++id, status, turn: turnOf(status), close_on: '2027-05-28', send_by: '2027-05-21', offer_until: null, interview_at: null, expected_on: null, docs: { done: 5, total: 5 }, ...over }) as AppRow;
const next = (apps: AppRow[], percent = 100) => {
  const n = nextStep({ apps, percent, today: TODAY });
  return 'app' in n ? [n.kind, n.app.id] : [n.kind];
};

describe('the next step', () => {
  it('a new student fills in the profile, then chooses a university', () => {
    expect(next([], 0)).toEqual(['profile']);
    expect(next([], 80)).toEqual(['choose']);
  });
  it('an offer comes before everything, the one that ends first', () => {
    const late = app('accepted', { offer_until: '2027-02-01' });
    const soon = app('accepted', { offer_until: '2027-01-10' });
    expect(next([app('fix'), late, soon])).toEqual(['offer', soon.id]);
    const over = app('accepted', { offer_until: '2026-12-01' });
    expect(next([over, late])).toEqual(['offer', late.id]);
    // It does not stand in the way of a draft that has to be sent.
    const draft = app('draft');
    expect(next([over, draft])).toEqual(['send', draft.id]);
  });
  it('an interview in three days goes before a fix, a later one after it', () => {
    const fix = app('fix');
    const near = app('interview', { interview_at: '2026-12-24 05:00:00' });
    const far = app('interview', { interview_at: '2027-01-24 05:00:00' });
    expect(next([fix, near])).toEqual(['interview', near.id]);
    expect(next([fix, far])).toEqual(['fix', fix.id]);
    // One that has already taken place asks nothing of the student.
    const past = app('interview', { interview_at: '2026-12-01 05:00:00' });
    expect(next([past])).toEqual(['choose']);
    // One in the morning in Tashkent is still the evening before in London.
    const night = app('interview', { interview_at: '2026-12-21 20:00:00' });
    expect(next([night])).toEqual(['interview', night.id]);
  });
  it('drafts: the nearest day first; papers first, then the button', () => {
    const near = app('draft', { send_by: '2027-01-05', docs: { done: 2, total: 5 } });
    const far = app('draft');
    expect(next([far, near])).toEqual(['papers', near.id]);
    expect(next([far])).toEqual(['send', far.id]);
    expect(next([app('draft', { close_on: '2026-12-01' })])).toEqual(['choose']);
    // Nothing can be done about these today.
    for (const shut of ['gone', 'closed', 'early'] as const) expect(next([app('draft', { shut, close_on: null }), far])).toEqual(['send', far.id]);
  });
  it('a draft with all its papers is not sent while the profile lacks something', () => {
    const to = { program: { level: 'master' }, university: { country: 'KR' } } as Partial<AppRow>;
    const step = (a: AppRow, profile?: Profile) => nextStep({ apps: [a], percent: 100, today: TODAY, profile });
    const uni = { name: 'TSU', degree: 'bachelor', end_year: 2026, finished: true, grade: 80, scale: '100' };
    const a = app('draft', to);
    // For a master's four lines about the university are missing.
    expect(step(a, student())).toEqual({ kind: 'fields', app: a, fields: 4 });
    expect(step(a, student({ uni }))).toEqual({ kind: 'send', app: a });
    // Not loaded yet: the server says what is missing.
    expect(step(a)).toEqual({ kind: 'send', app: a });
    expect(step(app('draft', { ...to, docs: { done: 1, total: 5 } }), student()).kind).toBe('papers');
  });
  it('everything in other hands: wait for the nearest answer', () => {
    const a = app('review', { expected_on: '2027-02-20' });
    const b = app('submitted', { expected_on: '2027-01-20' });
    expect(next([a, b, app('rejected')])).toEqual(['wait', b.id]);
    expect(next([app('rejected'), app('enrolled')])).toEqual(['choose']);
  });
});
