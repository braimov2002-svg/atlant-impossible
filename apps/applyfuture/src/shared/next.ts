// The one thing a student should do now: what the home page says in large letters.
import { dayOf, daysBetween } from './dates.ts';
import { missingFor, type Profile } from './profile.ts';
import { senderOf } from './status.ts';
import type { AppRow } from './types.ts';

export type Next =
  /** `submit`: the student hands it in at the university by `close_on`, once we have checked it or when there is no time left for that. */
  | { kind: 'offer' | 'fix' | 'interview' | 'submit' | 'send' | 'papers' | 'wait'; app: AppRow }
  /** The papers are there, but the profile lacks this many details: without them nothing can be sent. */
  | { kind: 'fields'; app: AppRow; fields: number }
  | { kind: 'choose' };

const isOwn = (a: AppRow) => senderOf(a.university.submit) === 'student';
/** Still with us when the university closes: in its last three days the student need not wait for our check, and after them only they can say whether they have submitted it all the same. */
export const cannotWait = (a: AppRow, today: string) => a.status === 'submitted' && isOwn(a) && !!a.close_on && (a.close_on < today ? a.close_sure : daysBetween(today, a.close_on) <= 3);

/** Of two with the same day the older one, as in the list of papers; they come in the order in which they were changed last. */
const soonest = (list: AppRow[], day: (a: AppRow) => string | null) => [...list].sort((a, b) => (day(a) ?? '9').localeCompare(day(b) ?? '9') || a.id - b.id)[0];

export function nextStep(o: { apps: AppRow[]; today: string; profile?: Profile }): Next {
  const { apps, today } = o;
  const by = (...s: AppRow['status'][]) => apps.filter((a) => s.includes(a.status));
  // One whose day has passed stands in nobody's way.
  const offer = soonest(by('accepted').filter((a) => !a.offer_until || a.offer_until >= today), (a) => a.offer_until);
  const fix = soonest(by('fix'), (a) => a.send_by ?? a.close_on);
  // What stops an application, and what only the student can hand in: the nearer day first. One that is only expected closes no door.
  const submit = soonest(apps.filter((a) => (a.status === 'preparing' ? a.turn === 'student' : cannotWait(a, today)) && (!a.close_on || !a.close_sure || a.close_on >= today)), (a) => a.close_on);
  // Its day may not be known yet.
  const interview = soonest(by('interview').filter((a) => !a.interview_at || dayOf(a.interview_at) >= today), (a) => a.interview_at);
  // Drafts whose door has closed, whose start comes too early or whose programme is no longer offered are nobody's next step.
  const draft = soonest(by('draft').filter((a) => !a.shut && (!a.close_on || a.close_on >= today)), (a) => a.send_by);

  // A place already won comes first; then what stops an application; then the calendar.
  if (offer) return { kind: 'offer', app: offer };
  if (interview?.interview_at && daysBetween(today, dayOf(interview.interview_at)) <= 3) return { kind: 'interview', app: interview };
  if (submit && (!fix || (submit.close_on ?? '9') < (fix.send_by ?? fix.close_on ?? '9'))) return { kind: 'submit', app: submit };
  if (fix) return { kind: 'fix', app: fix };
  if (draft && draft.docs.done < draft.docs.total) return { kind: 'papers', app: draft };
  if (draft) {
    const fields = o.profile ? missingFor(o.profile, { level: draft.program.level, country: draft.university.country }, today).length : 0;
    return fields ? { kind: 'fields', app: draft, fields } : { kind: 'send', app: draft };
  }
  if (interview) return { kind: 'interview', app: interview };
  // Whether a place is still theirs after its day is between them and the university: they say what came of it.
  const late = soonest(by('accepted').filter(isOwn), (a) => a.offer_until);
  if (late) return { kind: 'offer', app: late };
  // After an interview it is the university that decides.
  const busy = soonest(apps.filter((a) => (a.turn === 'staff' || a.turn === 'university' || a.status === 'interview') && !cannotWait(a, today)), (a) => a.expected_on);
  if (busy) return { kind: 'wait', app: busy };
  return { kind: 'choose' };
}
