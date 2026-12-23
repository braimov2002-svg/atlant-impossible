import { describe, expect, it } from 'vitest';
import { nextStep } from '../src/shared/next';
import type { Profile } from '../src/shared/profile';
import { turnOf, type Sender, type Status } from '../src/shared/status';
import type { AppRow } from '../src/shared/types';
import { student, TODAY } from './sample';

let id = 0;
const app = (status: Status, over: Partial<AppRow> = {}, sender: Sender = 'student') =>
  ({ id: ++id, status, turn: turnOf(status, sender), university: { submit: sender === 'us' ? 'cabinet' : 'portal' }, close_on: '2027-05-28', close_sure: true, send_by: '2027-05-21', offer_until: null, interview_at: null, expected_on: null, docs: { done: 5, total: 5 }, ...over }) as AppRow;
const next = (apps: AppRow[]) => {
  const n = nextStep({ apps, today: TODAY });
  return 'app' in n ? [n.kind, n.app.id] : [n.kind];
};

describe('the next step', () => {
  it('without an application there is one to be chosen', () => {
    expect(next([])).toEqual(['choose']);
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
    // Whoever deals with the university themselves says what came of it; at a partner it is up to us.
    expect(next([over, app('review')])).toEqual(['offer', over.id]);
    expect(next([app('accepted', { offer_until: '2026-12-01' }, 'us')])).toEqual(['choose']);
  });
  it('of two drafts with the same day it is the older one, whichever was changed last', () => {
    const [first, second] = [app('draft', { docs: { done: 1, total: 5 } }), app('draft', { docs: { done: 2, total: 5 } })];
    expect(next([second, first])).toEqual(['papers', first.id]);
    expect(next([first, second])).toEqual(['papers', first.id]);
  });
  it('an interview in three days goes before a fix, a later one after it', () => {
    const fix = app('fix');
    const near = app('interview', { interview_at: '2026-12-24 05:00:00' });
    const far = app('interview', { interview_at: '2027-01-24 05:00:00' });
    expect(next([fix, near])).toEqual(['interview', near.id]);
    expect(next([fix, far])).toEqual(['fix', fix.id]);
    // One that has already taken place asks nothing of the student: the university decides.
    const past = app('interview', { interview_at: '2026-12-01 05:00:00' });
    expect(next([past])).toEqual(['wait', past.id]);
    expect(next([past, app('draft')])[0]).toBe('send');
    // One in the morning in Tashkent is still the evening before in London.
    const night = app('interview', { interview_at: '2026-12-21 20:00:00' });
    expect(next([night])).toEqual(['interview', night.id]);
    // Somebody was invited and does not know the day yet: that waits for them all the same, after what has a day.
    const some = app('interview');
    expect(next([some])).toEqual(['interview', some.id]);
    expect(next([some, far])).toEqual(['interview', far.id]);
    expect(next([some, fix])).toEqual(['fix', fix.id]);
  });
  it('what we have checked the student submits, before anything that is not ready yet', () => {
    const ready = app('preparing', { close_on: '2027-02-10' });
    const sooner = app('preparing', { close_on: '2027-01-20' });
    expect(next([app('draft', { send_by: '2026-12-24' }), ready, sooner])).toEqual(['submit', sooner.id]);
    // Whichever has less time left; a day of the university's own, not one of ours.
    expect(next([ready, app('fix', { send_by: '2027-02-03', close_on: '2027-02-10' })])[0]).toBe('fix');
    expect(next([app('fix', { send_by: '2027-02-03', close_on: '2027-02-10' }), sooner])).toEqual(['submit', sooner.id]);
    expect(next([app('accepted', { offer_until: '2027-03-01' }), ready])[0]).toBe('offer');
    expect(next([app('preparing', { close_on: null })])[0]).toBe('submit');
    // Nothing can be handed in any more once the door is shut, and our check is of no use then either.
    expect(next([app('preparing', { close_on: '2026-12-01' })])).toEqual(['choose']);
    expect(next([app('submitted', { close_on: '2026-12-01' })])).toEqual(['choose']);
    expect(next([app('submitted', { close_on: '2026-12-01' }, 'us')])[0]).toBe('wait');
    // While we are still checking, it waits for us only as long as there is time.
    const with_us = (close_on: string, sender?: Sender) => next([app('submitted', { close_on }, sender)])[0];
    expect(['2026-12-25', '2026-12-24', TODAY].map((d) => with_us(d))).toEqual(['submit', 'submit', 'submit']);
    expect(with_us('2026-12-26')).toBe('wait');
    expect(with_us(TODAY, 'us')).toBe('wait');
    // A day that was only expected shuts nothing.
    expect(next([app('preparing', { close_on: '2026-12-01', close_sure: false })])[0]).toBe('submit');
    // To a partner we hand it in ourselves.
    expect(next([app('preparing', {}, 'us')])[0]).toBe('wait');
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
    const step = (a: AppRow, profile?: Profile) => nextStep({ apps: [a], today: TODAY, profile });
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
