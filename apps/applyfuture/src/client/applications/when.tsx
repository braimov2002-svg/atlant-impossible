// The day that matters to an application now, in the same words in the list and on its own page.
import { daysBetween, serverNow, tashkentToday } from '../../shared/dates';
import { cannotWait } from '../../shared/next';
import type { AppDetail, AppRow } from '../../shared/types';
import { useFmt } from '../context';
import type { applications } from '../i18n/applications';
import type { own } from '../i18n/own';
import { Icon } from '../ui/kit';
import { isOwn, useWords } from './words';

type Key = keyof typeof applications | keyof typeof own;
export interface When {
  /** Null while nobody knows it. */
  day: string | null;
  /** As a list says it: «24-dekabrgacha tekshiramiz», «Yuborish muddati 31-dekabr edi» */
  text: string;
  /** The day alone, where the words around it say what for: «24-dekabrgacha», «31-dekabr edi» */
  short: string;
  /** «9 kun qoldi», «bugun», «3 soat qoldi»; empty without a day. */
  left: string;
  /** soon: little time is left; late: the student's day has passed; slow: somebody else's has. */
  tone: '' | 'soon' | 'late' | 'slow';
}

const HOUR = 3600_000;
/** A server moment in milliseconds. */
export const msOf = (at: string) => Date.parse(`${at.replace(' ', 'T')}Z`);
/** Nobody knows how long an interview takes: for three hours after its start it may still be going on. */
export const isOver = (a: Pick<AppRow, 'interview_at'>) => !!a.interview_at && msOf(a.interview_at) + 3 * HOUR < +serverNow();
/** The university had it before it came back: our own last day means nothing any more. */
export const wasSent = (a: Pick<AppRow, 'line'>) => a.line.some((s) => s.key === 'sent' && s.state === 'done');
/** They have submitted it themselves: from then on it is between them and the university, and they write down here what comes of it. */
export const isOut = (a: Pick<AppDetail, 'marks'>) => a.marks.includes('review');
/** The day by which we do our part. */
export const dueOf = (a: Pick<AppRow, 'line'>) => a.line.find((s) => s.state === 'now')?.due?.slice(0, 10) ?? null;
/** They submit it themselves, and may not want to wait for our check: we are late, or the last day is near. */
export function isPressing(a: AppDetail) {
  const today = tashkentToday();
  const ours = a.status === 'submitted' ? dueOf(a) : a.send_by;
  return a.marks.includes('sent') && !isOut(a) && !a.shut && ((!!ours && ours < today) || (!!a.close_on && daysBetween(today, a.close_on) <= 7));
}
/** Not sent for checking yet, and the university closes today: nobody can wait for us any more. */
export const isLastDay = (a: AppRow) => (a.status === 'draft' || a.status === 'fix') && isOwn(a) && !wasSent(a) && !a.shut && a.close_sure && a.close_on === tashkentToday();
/** After an interview everybody waits for the university's word; what the university takes only for some days more, or no longer, does not wait for our check. */
export const turnOf = (a: AppRow) => (a.status === 'interview' && isOver(a) ? 'university' : cannotWait(a, tashkentToday()) ? 'student' : a.turn);

export function useWhen() {
  const words = useWords();
  const f = useFmt();
  const today = tashkentToday();
  return (a: AppRow & Partial<Pick<AppDetail, 'blocks'>>): When | null => {
    const t = words(a);
    const mine = turnOf(a) === 'student';
    const say = (day: string | null, late: Key, { ahead = 'until', none = 'd_none', short = ahead }: { ahead?: Key; none?: Key; short?: Key } = {}): When => {
      const past = !!day && day < today;
      const tell = (before: Key, after: Key) => t(!day ? none : past ? after : before, { day: f.day(day) });
      return { day, text: tell(ahead, late), short: tell(short, 'was'), left: day ? f.until(day) : '', tone: past ? (mine ? 'late' : 'slow') : day && mine && daysBetween(today, day) <= 7 ? 'soon' : '' };
    };
    switch (a.status) {
      case 'draft':
      case 'fix':
        // The last day of a start that is not theirs says nothing.
        if (a.shut || a.blocks?.includes('too_early')) return null;
        if (wasSent(a)) return { day: null, text: t('d_soon'), short: t('d_soon'), left: '', tone: 'soon' };
        // Our own last day has passed, but whoever submits it themselves may still do so until the university's.
        if (isOwn(a) && a.send_by && a.send_by < today && a.close_on && a.close_on >= today) return say(a.close_on, 'd_send_late', { ahead: a.close_sure ? 'd_close' : 'd_close_about', short: a.close_sure ? 'until' : 'until_about' });
        return say(a.send_by, 'd_send_late', { ahead: a.close_sure ? 'until' : 'until_about' });
      case 'submitted':
        if (!mine) return say(dueOf(a), 'd_check_late', { ahead: 'd_check', short: 'until' });
        return say(a.close_on, 'd_send_late', { ahead: a.close_sure ? 'until' : 'until_about' });
      case 'preparing':
        if (!mine) return say(dueOf(a), 'd_submit_late', { ahead: 'd_submit', short: 'until' });
        // A day that is only expected and has passed says nothing any more.
        return say(a.close_sure || (a.close_on ?? '') >= today ? a.close_on : null, 'd_send_late', { ahead: a.close_sure ? 'until' : 'until_about' });
      case 'interview': {
        if (!a.interview_at) return say(null, 'd_interview_was', { none: 'd_interview_none' });
        const at = msOf(a.interview_at);
        const day = tashkentToday(new Date(at));
        const min = Math.ceil((at - +serverNow()) / 60_000);
        const short = f.moment(a.interview_at);
        if (isOver(a)) return { day, text: t('d_interview_was', { day: short }), short, left: f.until(day), tone: '' };
        const left = min <= 0 ? t('now') : day > today ? f.until(day) : min < 60 ? t('minutes_left', { n: min }) : t('hours_left', { n: Math.floor(min / 60) });
        return { day, text: short, short, left, tone: daysBetween(today, day) <= 7 ? 'soon' : '' };
      }
      case 'accepted': return say(a.offer_until, 'd_offer_late');
      case 'sent':
      case 'mailed':
      case 'review':
      case 'waitlist': return say(a.expected_on, 'd_answer_late', { ahead: 'd_answer', none: 'd_answer_none', short: 'around' });
      default: return null;
    }
  };
}

/** What waits for the student comes first, then a place that is theirs, then the others by whose turn it is. */
const GROUPS = ['student', 'won', 'staff', 'university', 'shut', 'nobody'] as const;
export type Group = (typeof GROUPS)[number];
/** A draft for a closed intake is moved to the next one by itself, one of a hidden university goes on when that is back; what came back waits for the student's choice. */
export const groupOf = (a: AppRow): Group => (a.shut === 'hidden' || (a.shut === 'closed' && a.status === 'draft') ? 'shut' : a.status === 'enrolled' ? 'won' : turnOf(a));
/** The order in which applications matter: by those groups, and in each an offer before everything else, then what is wanted at once, then the nearest day. */
export function useOrder() {
  const when = useWhen();
  const rank = (a: AppRow) => {
    const w = when(a);
    return `${GROUPS.indexOf(groupOf(a))}${a.status === 'accepted' ? 0 : 1}${w?.day ?? (w?.tone ? '' : '9')}`;
  };
  // Of two with the same day the older one: they come in the order in which they were changed last, and would jump.
  return (list: AppRow[]) => [...list].sort((a, b) => rank(a).localeCompare(rank(b)) || a.id - b.id);
}

const ICON = { soon: 'clock-countdown', late: 'warning-circle/fill', slow: 'hourglass-medium' } as const;
/** «31-dekabrgacha, 9 kun qoldi» */
export function Day({ when }: { when: When }) {
  return (
    <span className={`ap-day ${when.tone}`}>
      {when.tone && <Icon name={ICON[when.tone]} size={18} />}
      <span>{when.text}{when.left && <>, <span className="nowrap">{when.left}</span></>}</span>
    </span>
  );
}
