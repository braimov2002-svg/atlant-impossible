import { describe, expect, it } from 'vitest';
import { lastWord } from '../src/client/ui/history';
import { beforeSent, canMove, MARKS, marksFrom, needsWhy, senderOf, stations, STATUSES, TRANSITIONS, turnOf, type Status } from '../src/shared/status';
import type { AppDetail, AppEvent } from '../src/shared/types';

const at = (status: Status, over = {}) =>
  stations({
    status, sender: 'us', dates: {}, originals: true, interview: 'no', close_on: '2027-01-08', close_sure: true, check_due: '2026-12-24', send_due: '2026-12-29', expected: '2027-01-29', interview_at: null, ...over,
  });
/** The same to a university that takes applications only from the student. */
const own = (status: Status, over = {}) => at(status, { sender: 'student', send_due: null, ...over });
const row = (l: ReturnType<typeof stations>) => l.map((s) => `${s.key}:${s.state}`).join(' ');

describe('statuses', () => {
  it('every move leads to a known status', () => {
    for (const [from, to] of Object.entries(TRANSITIONS)) for (const s of [from, ...to]) expect(STATUSES).toHaveProperty(s);
    expect(canMove('submitted', 'preparing')).toBe(true);
    expect(canMove('submitted', 'accepted')).toBe(false);
  });

  it('says who sends it: we only to a partner', () => {
    expect((['portal', 'cabinet', 'api'] as const).map(senderOf)).toEqual(['student', 'us', 'us']);
    // An application from before anybody wrote that down.
    expect(senderOf(undefined)).toBe('student');
  });

  it('says whose turn it is', () => {
    const all: Status[] = ['draft', 'fix', 'submitted', 'preparing', 'sent', 'review', 'interview', 'accepted', 'rejected'];
    const turns = ['student', 'student', 'staff', 'staff', 'university', 'university', 'student', 'student', 'nobody'];
    expect(all.map((s) => turnOf(s, 'us'))).toEqual(turns);
    // What we have checked the student sends.
    expect(all.map((s) => turnOf(s, 'student'))).toEqual(turns.map((x, i) => (i === 3 ? 'student' : x)));
  });

  it('the student can write down only that it is sent, then everything the university may answer', () => {
    for (const s of ['draft', 'submitted', 'fix', 'preparing'] as const) expect(marksFrom(s, false)).toEqual(['sent']);
    // «Something more is asked for» comes from the university once it has the application.
    for (const s of ['fix', ...MARKS] as const) expect(marksFrom(s, true)).toEqual(MARKS);
    expect(marksFrom('review', false)).toEqual(MARKS);
    for (const s of ['enrolled', 'declined', 'withdrawn'] as const) expect(marksFrom(s, true)).toEqual([]);
  });

  it('a first «sent» leads back to where it came from, as long as nothing has happened since', () => {
    const from = (...steps: (Status | [Status, number])[]) => beforeSent(steps.map((x) => (Array.isArray(x) ? { status: x[0], by: x[1] } : { status: x, by: 7 })), 7);
    expect(from('sent')).toBe('draft');
    expect(from('submitted', 'sent')).toBe('submitted');
    expect(from('submitted', 'preparing', 'sent')).toBe('preparing');
    expect(from('submitted', 'fix', 'sent')).toBe('fix');
    expect(from('sent', 'draft', 'sent')).toBe('draft');
    // Not when our staff have marked it, when it has gone on, or when it was there before.
    expect(from('submitted', ['sent', 1])).toBeNull();
    for (const s of ['mailed', 'review', 'fix', 'preparing'] as const) expect(from('submitted', 'sent', s)).toBeNull();
    for (const s of ['mailed', 'review', 'fix'] as const) expect(from('submitted', 'sent', s, 'sent')).toBeNull();
    expect(from()).toBeNull();
  });

  it('our staff say why, where only the student can know', () => {
    for (const own of [true, false]) {
      expect(needsWhy('submitted', 'preparing', own, false)).toBe(false);
      expect(needsWhy('fix', 'preparing', own, false)).toBe(false);
      expect(needsWhy('sent', 'preparing', own, true)).toBe(true);
      expect(needsWhy('submitted', 'sent', own, false)).toBe(own);
      expect(needsWhy('preparing', 'withdrawn', own, false)).toBe(own);
      for (const to of ['review', 'accepted'] as const) expect(needsWhy('sent', to, own, true)).toBe(own);
    }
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

  it('to a university of its own hand the way leads over «ready to submit»', () => {
    expect(row(own('draft'))).toBe('draft:now submitted:next preparing:next sent:next mailed:next review:next decision:next');
    const checked = { dates: { submitted: '2026-12-22 10:00:00', preparing: '2026-12-23 10:00:00' } };
    expect(row(own('preparing', checked))).toBe('draft:done submitted:done preparing:now sent:next mailed:next review:next decision:next');
    expect(row(own('review', { dates: { ...checked.dates, sent: '2026-12-24 10:00:00' } }))).toBe('draft:done submitted:done preparing:done sent:done review:now decision:next');
    // Sent without waiting for us: we have checked nothing.
    expect(row(own('sent', { dates: { sent: '2026-12-24 10:00:00' } }))).toBe('draft:done sent:now mailed:next review:next decision:next');
    // Nor when we had it and were not done.
    expect(row(own('sent', { dates: { submitted: '2026-12-22 10:00:00', sent: '2026-12-24 10:00:00' } }))).toBe('draft:done sent:now mailed:next review:next decision:next');
    expect(row(own('withdrawn', { dates: { submitted: '2026-12-22 10:00:00', withdrawn: '2026-12-24 10:00:00' } }))).toBe('draft:done submitted:done decision:now');
  });

  it('what is behind bears the day on which it was over, not the one on which it began', () => {
    const days = (l: ReturnType<typeof stations>) => l.filter((x) => x.state === 'done').map((x) => `${x.key} ${x.at?.slice(5, 10) ?? '–'}`).join(', ');
    const dates = {
      draft: '2026-12-01 09:00:00', submitted: '2026-12-16 09:00:00', preparing: '2026-12-22 09:00:00', sent: '2026-12-23 09:00:00',
      review: '2027-01-08 09:00:00', interview: '2027-01-12 09:00:00', accepted: '2027-01-30 09:00:00',
    };
    expect(days(own('accepted', { dates, interview_at: '2027-01-19 05:00:00' }))).toBe('draft 12-16, submitted 12-22, preparing 12-22, sent 12-23, review 01-12, interview 01-19');
    expect(days(at('enrolled', { dates: { ...dates, interview: undefined } }))).toBe('draft 12-16, submitted 12-22, sent 12-23, review 01-30, decision 01-30');
    // Nobody has written down when the interview was.
    expect(days(own('accepted', { dates }))).toContain('interview –');
    // Our staff may go on from the check to the university in one step.
    expect(days(at('sent', { dates: { submitted: dates.submitted, sent: dates.sent } }))).toBe('draft 12-16, submitted 12-23');
    // Taken back in the middle of the review: that is not over.
    expect(days(at('withdrawn', { dates: { ...dates, interview: undefined, withdrawn: '2027-01-10 09:00:00' } }))).toBe('draft 12-16, submitted 12-22, sent 12-23, review 01-08');
  });

  it('only days that follow one another are told', () => {
    const days = (l: ReturnType<typeof stations>) => l.map((x) => `${x.key} ${x.at?.slice(5, 10) ?? '–'}`).join(', ');
    // It came back from the university and is with us again.
    expect(days(at('submitted', { originals: false, dates: { submitted: '2027-01-12 09:00:00', preparing: '2026-12-22 09:00:00', sent: '2026-12-23 09:00:00' } })))
      .toBe('draft –, submitted 12-22, sent 12-23, review 01-12, decision –');
    // Submitted before we had checked it, and marked only afterwards; on the day of the check itself nothing is wrong.
    const late = (sent: string) => days(own('sent', { originals: false, dates: { submitted: '2026-12-16 09:00:00', preparing: '2026-12-22 09:00:00', sent } }));
    expect(late('2026-12-20 07:00:00')).toBe('draft 12-16, submitted –, preparing –, sent 12-20, review –, decision –');
    expect(late('2026-12-22 07:00:00')).toBe('draft 12-16, submitted 12-22, preparing 12-22, sent 12-22, review –, decision –');
    // The originals may have gone first: the day it was sent is needed elsewhere and stays.
    expect(days(own('review', { dates: { submitted: '2026-12-16 09:00:00', preparing: '2026-12-22 09:00:00', mailed: '2026-12-24 09:00:00', sent: '2026-12-26 07:00:00', review: '2027-01-08 09:00:00' } })))
      .toBe('draft 12-16, submitted 12-22, preparing 12-22, sent 12-26, mailed 12-24, review 01-08, decision –');
  });

  it('its day there is the last day of the university, not one of ours', () => {
    const dues = (l: ReturnType<typeof stations>) => Object.fromEntries(l.filter((x) => x.due).map((x) => [x.key, x.due]));
    expect(dues(own('submitted'))).toEqual({ submitted: '2026-12-24', preparing: '2027-01-08', decision: '2027-01-29' });
    expect(dues(own('preparing'))).toEqual({ preparing: '2027-01-08', decision: '2027-01-29' });
    // It does not move while something has to be corrected.
    expect(dues(own('fix'))).toEqual({ preparing: '2027-01-08', decision: '2027-01-29' });
    expect(dues(own('preparing', { close_on: null }))).toEqual({ decision: '2027-01-29' });
    const about = (over = {}) => own('preparing', over).filter((x) => x.about).map((x) => x.key);
    expect(about()).toEqual([]);
    expect(about({ close_sure: false })).toEqual(['preparing']);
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

  it('what the university asked for stands with it until we have passed it on', () => {
    const was = { dates: { submitted: '2026-12-22 10:00:00', sent: '2026-12-29 08:00:00' } };
    expect(row(at('preparing', was))).toBe('draft:done submitted:done sent:done review:now decision:next');
    const now = (s: Status) => at(s, was).find((x) => x.state === 'now')!;
    expect(now('preparing')).toMatchObject({ key: 'review', status: 'preparing', due: '2026-12-29' });
    expect(now('submitted')).toMatchObject({ key: 'review', status: 'submitted', due: '2026-12-24' });
    expect(now('fix').due).toBeUndefined();
    // The student passes it on by themselves; the closing day has nothing to do with it.
    expect(own('fix', was).find((x) => x.state === 'now')).toMatchObject({ key: 'review', status: 'fix' });
    expect(own('fix', was).filter((x) => x.due).map((x) => x.key)).toEqual(['decision']);
  });

  it('a wrong «accepted» that was taken back leaves no word at the decision still to come', () => {
    const dates = { sent: '2026-12-29 08:00:00', accepted: '2027-01-20 08:00:00' };
    expect(at('review', { dates }).at(-1)).toMatchObject({ key: 'decision', status: 'decision', state: 'next' });
    expect(at('enrolled', { dates }).find((x) => x.key === 'decision')).toMatchObject({ status: 'accepted', state: 'done', at: '2027-01-20 08:00:00' });
  });

  it('one thing more that is asked for does not hide what was asked for before', () => {
    const word = (...steps: [Status, string, Partial<AppEvent>?][]) =>
      lastWord({ status: 'fix', items: [], events: steps.map(([status, note, over], id) => ({ id, kind: 'status', status, note, doc: null, ...over })) } as unknown as AppDetail);
    expect(word(['fix', 'Rasm'], ['submitted', ''], ['fix', 'Familiya'])).toMatchObject({ id: 2, note: 'Familiya' });
    expect(word(['submitted', ''], ['fix', 'Familiya'], ['fix', 'Rasm foni']))
      .toMatchObject({ id: 2, note: 'Familiya\nRasm foni' });
    // The papers alone may be asked for; the reason of a refused one stands at the paper.
    expect(word(['submitted', ''], ['fix', 'Familiya'], ['fix', ''])).toMatchObject({ id: 2, note: 'Familiya' });
    expect(word(['submitted', ''], ['fix', 'Xira', { doc: 'passport' }], ['fix', 'Rasm foni'])).toMatchObject({ doc: null, note: 'Rasm foni' });
    expect(word(['submitted', ''], ['fix', 'Xira', { doc: 'passport' }])).toMatchObject({ doc: 'passport', note: 'Xira' });
  });

  it('a «sent» the student has taken back does not hide what was asked for either', () => {
    const [us, them] = [{ by: { id: 1, name: 'Xodim' } }, { by: { id: 7, name: 'Malika' } }];
    const word = (...steps: [Status, string, Partial<AppEvent>][]) =>
      lastWord({ status: 'fix', items: [], events: steps.map(([status, note, over], id) => ({ id, kind: 'status', status, note, doc: null, unusual: false, ...over })) } as unknown as AppDetail);
    expect(word(['submitted', '', them], ['fix', 'Rasm', us], ['sent', '', them], ['fix', '', { ...them, unusual: true }])).toMatchObject({ id: 1, note: 'Rasm' });
    // What the university asks for later is another matter.
    expect(word(['fix', 'Rasm', us], ['sent', '', them], ['fix', 'Bank', them])).toMatchObject({ id: 2, note: 'Bank' });
  });

  it('a withdrawn application stops where it was', () => {
    const l = at('withdrawn', { dates: { submitted: '2026-12-22 10:00:00', sent: '2026-12-24 10:00:00', withdrawn: '2026-12-26 10:00:00' } });
    expect(row(l)).toBe('draft:done submitted:done sent:done decision:now');
    expect(l.at(-1)).toMatchObject({ tone: 'off', at: '2026-12-26 10:00:00' });
  });
});
