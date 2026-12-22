// The one thing a student should do now: what the home page says in large letters.
import { daysBetween, tashkentToday } from './dates.ts';
import { missingFor, type Profile } from './profile.ts';
import type { AppRow } from './types.ts';

export type Next =
  | { kind: 'offer' | 'fix' | 'interview' | 'send' | 'papers' | 'wait'; app: AppRow }
  /** The papers are there, but the profile lacks this many details: without them nothing can be sent. */
  | { kind: 'fields'; app: AppRow; fields: number }
  /** Nothing to do yet but to tell about oneself. */
  | { kind: 'profile' }
  | { kind: 'choose' };

/** The day in Tashkent of a UTC moment. */
const dayOf = (at: string) => tashkentToday(new Date(`${at.replace(' ', 'T')}Z`));
const soonest = (list: AppRow[], day: (a: AppRow) => string | null) => [...list].sort((a, b) => (day(a) ?? '9').localeCompare(day(b) ?? '9'))[0];

export function nextStep(o: { apps: AppRow[]; percent: number; today: string; profile?: Profile }): Next {
  const { apps, today } = o;
  const by = (...s: AppRow['status'][]) => apps.filter((a) => s.includes(a.status));
  // One whose day has passed is no longer the student's to accept.
  const offer = soonest(by('accepted').filter((a) => !a.offer_until || a.offer_until >= today), (a) => a.offer_until);
  const fix = soonest(by('fix'), (a) => a.send_by ?? a.close_on);
  const interview = soonest(by('interview').filter((a) => a.interview_at && dayOf(a.interview_at) >= today), (a) => a.interview_at);
  // Drafts whose door has closed, whose start comes too early or whose programme is no longer offered are nobody's next step.
  const draft = soonest(by('draft').filter((a) => !a.shut && (!a.close_on || a.close_on >= today)), (a) => a.send_by);

  // A place already won comes first; then what stops an application; then the calendar.
  if (offer) return { kind: 'offer', app: offer };
  if (interview && daysBetween(today, dayOf(interview.interview_at!)) <= 3) return { kind: 'interview', app: interview };
  if (fix) return { kind: 'fix', app: fix };
  if (draft && draft.docs.done < draft.docs.total) return { kind: 'papers', app: draft };
  if (draft) {
    const fields = o.profile ? missingFor(o.profile, { level: draft.program.level, country: draft.university.country }, today).length : 0;
    return fields ? { kind: 'fields', app: draft, fields } : { kind: 'send', app: draft };
  }
  if (interview) return { kind: 'interview', app: interview };
  const busy = soonest(apps.filter((a) => a.turn === 'staff' || a.turn === 'university'), (a) => a.expected_on);
  if (busy) return { kind: 'wait', app: busy };
  return o.percent < 60 ? { kind: 'profile' } : { kind: 'choose' };
}
