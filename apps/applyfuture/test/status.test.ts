import { describe, expect, it } from 'vitest';
import { canMove, stations, STATUSES, TRANSITIONS, turnOf, type Status } from '../src/shared/status';

const at = (status: Status, over = {}) =>
  stations({ status, dates: {}, originals: true, interview: 'no', check_due: '2026-12-24', send_due: '2026-12-29', expected: '2027-01-29', interview_at: null, ...over });
const row = (l: ReturnType<typeof stations>) => l.map((s) => `${s.key}:${s.state}`).join(' ');

describe('statuses', () => {
  it('every move leads to a known status', () => {
    for (const [from, to] of Object.entries(TRANSITIONS)) for (const s of [from, ...to]) expect(STATUSES).toHaveProperty(s);
    expect(canMove('submitted', 'preparing')).toBe(true);
    expect(canMove('submitted', 'accepted')).toBe(false);
  });

  it('says whose turn it is', () => {
    expect((['draft', 'fix', 'submitted', 'preparing', 'sent', 'review', 'interview', 'accepted', 'rejected'] as Status[]).map(turnOf)).toEqual([
      'student', 'student', 'staff', 'staff', 'university', 'university', 'student', 'student', 'nobody',
    ]);
  });

  it('shows the way and where we are', () => {
    expect(row(at('draft'))).toBe('draft:now submitted:next sent:next mailed:next review:next decision:next');
    expect(row(at('submitted', { dates: { submitted: '2026-12-22 10:00:00' } }))).toBe('draft:done submitted:now sent:next mailed:next review:next decision:next');
    const posted = { dates: { mailed: '2026-12-29 08:00:00' } };
    expect(row(at('review', posted))).toBe('draft:done submitted:done sent:done mailed:done review:now decision:next');
    expect(row(at('accepted', posted))).toBe('draft:done submitted:done sent:done mailed:done review:done decision:now enrolled:next');
    expect(row(at('enrolled', posted))).toBe('draft:done submitted:done sent:done mailed:done review:done decision:done enrolled:now');
    expect(row(at('rejected', posted))).toBe('draft:done submitted:done sent:done mailed:done review:done decision:now');
  });

  it('what was passed over is not shown as done', () => {
    expect(row(at('sent', { interview: 'yes' }))).toBe('draft:done submitted:done sent:now mailed:next review:next interview:next decision:next');
    expect(row(at('review', { interview: 'yes' }))).toBe('draft:done submitted:done sent:done review:now interview:next decision:next');
    expect(row(at('accepted', { interview: 'yes' }))).toBe('draft:done submitted:done sent:done review:done decision:now enrolled:next');
    expect(row(at('accepted', { interview: 'yes', dates: { interview: '2027-01-10 09:00:00' } }))).toContain('review:done interview:done decision:now');
  });

  it('mailed station only when originals go by post, interview only when there is one', () => {
    expect(row(at('sent', { originals: false }))).toBe('draft:done submitted:done sent:now review:next decision:next');
    expect(row(at('sent', { originals: false, interview: 'yes' }))).toContain('interview:next');
    expect(row(at('interview'))).toContain('interview:now');
  });

  it('the current station carries the expected day', () => {
    const now = (s: Status, o = {}) => at(s, o).find((x) => x.state === 'now')!;
    expect(now('submitted').due).toBe('2026-12-24');
    expect(now('preparing').due).toBe('2026-12-29');
    expect(now('review').due).toBe('2027-01-29');
    expect(now('interview', { interview_at: '2027-01-10T09:00:00Z' }).due).toBe('2027-01-10T09:00:00Z');
    expect(at('submitted').find((x) => x.key === 'decision')!.due).toBe('2027-01-29');
  });

  it('a fix stands where it happened', () => {
    expect(at('fix').find((x) => x.state === 'now')).toMatchObject({ key: 'submitted', tone: 'warn' });
    expect(at('fix', { dates: { sent: '2026-12-29 08:00:00' } }).find((x) => x.state === 'now')).toMatchObject({ key: 'review', tone: 'warn' });
    // While the student has it we cannot say by when we submit it.
    expect(at('fix').filter((x) => x.due).map((x) => x.key)).toEqual(['decision']);
  });

  it('a withdrawn application stops where it was', () => {
    const l = at('withdrawn', { dates: { submitted: '2026-12-22 10:00:00', sent: '2026-12-24 10:00:00', withdrawn: '2026-12-26 10:00:00' } });
    expect(row(l)).toBe('draft:done submitted:done sent:done decision:now');
    expect(l.at(-1)).toMatchObject({ tone: 'off', at: '2026-12-26 10:00:00' });
  });
});
