// One application in a line: whose it is, where it goes, what is to be done with it and by when.
import { daysBetween, tashkentToday } from '../../../shared/dates';
import { senderOf } from '../../../shared/status';
import type { AppRow, Person } from '../../../shared/types';
import { isOver, msOf, wasSent } from '../../applications/when';
import { useFmt, useMe, useT } from '../../context';
import { desk } from '../../i18n/desk';
import { Link } from '../../router';
import type { IconName } from '../../ui/icons';
import { Avatar, Icon } from '../../ui/kit';
import { Tile } from '../../ui/tile';

type Key = keyof typeof desk;
export interface Todo {
  text: string;
  /** late: we are too late ourselves; soon: today, tomorrow, or somebody has to be asked. */
  tone: '' | 'soon' | 'late';
  icon: IconName;
}

/** We still have to take the originals of this one to the post office. */
export const mustPost = (a: AppRow) => a.status === 'sent' && senderOf(a.university.submit) === 'us' && a.line.some((s) => s.key === 'mailed' && s.state === 'next');
/** Up to here everything depends on us and the student. */
export const isOurs = (a: AppRow) => ['draft', 'submitted', 'fix', 'preparing'].includes(a.status) && !wasSent(a);
/** Checked by us, and the rest is the student's: they submit it, the university answers them, and nothing of it is a task of ours. */
export const isTheirs = (a: AppRow) => senderOf(a.university.submit) === 'student' && a.turn !== 'staff' && (a.status === 'preparing' || !isOurs(a));
/** The list of the queue it stands in, as the server's FILTERS have it. */
export const listOf = (a: AppRow) => (a.turn === 'staff' ? 'work' : a.turn === 'nobody' ? 'done' : a.turn === 'student' && a.status !== 'interview' ? 'student' : 'university');

export function useTodo() {
  const t = useT(desk);
  const f = useFmt();
  const today = tashkentToday();
  const todo = (a: AppRow): Todo => {
    const theirs = isTheirs(a);
    const by = (day: string | null | undefined, key: 'check' | 'send' | 'fix' | 'draft' | 'own' | 'answer' | 'offer'): Todo => {
      if (!day) return { text: t(`${key}_none`), tone: '', icon: 'hourglass-medium' };
      const left = daysBetween(today, day);
      const ours = key === 'check' || key === 'send';
      if (left < 0) return { text: t(`${key}_late`, { day: f.day(day), n: -left }), tone: ours ? 'late' : 'soon', icon: 'warning-circle/fill' };
      const text = ours && left < 2 ? t(`${key}_${left ? 'tomorrow' : 'today'}` as Key) : t(key === 'own' && !a.close_sure ? 'own_about' : `${key}_by`, { day: f.day(day) });
      return left < 2 && key !== 'answer' ? { text, tone: 'soon', icon: 'clock-countdown' } : { text, tone: '', icon: 'calendar-blank' };
    };
    const stands: Todo = { text: `${f.status(a.status)}, ${f.day(a.updated_at)}`, tone: '', icon: a.turn !== 'nobody' ? 'hourglass-medium' : a.status === 'enrolled' ? 'check-circle/fill' : 'x-circle' };
    // The student asks the university themselves: we have nothing to find out.
    if (theirs && (a.status === 'interview' ? !a.interview_at || isOver(a) : a.turn === 'university' && (!a.expected_on || a.expected_on < today))) return stands;
    switch (a.status) {
      case 'draft': return a.shut ? { text: t(`draft_${a.shut}`), tone: '', icon: 'hourglass-medium' } : by(a.send_by, 'draft');
      case 'submitted': return by(a.due?.on, 'check');
      // A day that was only expected and has passed says nothing.
      case 'preparing': return theirs ? by(a.close_sure || (a.close_on ?? '') >= today ? a.close_on : null, 'own') : by(a.due?.on, 'send');
      case 'fix': return by(wasSent(a) ? null : a.send_by, 'fix');
      case 'interview': {
        if (!a.interview_at) return { text: t('interview_none'), tone: 'soon', icon: 'warning-circle/fill' };
        if (isOver(a)) return { text: t('interview_over'), tone: 'soon', icon: 'question/fill' };
        const near = daysBetween(today, tashkentToday(new Date(msOf(a.interview_at)))) < 2;
        return { text: t('interview_on', { when: f.moment(a.interview_at) }), tone: near ? 'soon' : '', icon: near ? 'clock-countdown' : 'calendar-blank' };
      }
      case 'accepted': return by(a.offer_until, 'offer');
      case 'sent': return mustPost(a) ? { text: t('post_now'), tone: 'soon', icon: 'package' } : by(a.expected_on, 'answer');
      case 'mailed':
      case 'review':
      case 'waitlist': return by(a.expected_on, 'answer');
      default: return stands;
    }
  };
  return (a: AppRow): Todo => {
    const { text, tone, icon } = todo(a);
    // No day of theirs is one that we have to keep.
    return isTheirs(a) ? { text, tone: '', icon: tone ? 'calendar-blank' : icon } : { text, tone, icon };
  };
}

export function Due({ a }: { a: AppRow }) {
  const { text, tone, icon } = useTodo()(a);
  return <span className={`dk-due ${tone}`}><Icon name={icon} size={18} />{text}</span>;
}

/** Who keeps the case; an empty place where nobody does. */
export function Keeper({ p }: { p: Person | null }) {
  const t = useT(desk);
  const { id } = useMe();
  const text = !p ? t('keeper_none') : p.id === id ? t('keeper_me') : t('keeper_is', { name: p.name });
  return <span className="dk-keeper" title={text}>{p ? <Avatar name={p.name} size={28} /> : <Icon name="user-plus" size={16} />}<span className="sr">{text}</span></span>;
}

/** `open`: the case stands beside the list or not; left out where the line leads to a page of its own. */
export function CaseRow({ a, to, open }: { a: AppRow; to: string; open?: boolean }) {
  return (
    <li>
      <Link className="row dk-row" to={to} aria-current={open || undefined}>
        <Tile word={a.university.slug} size={44} />
        <span className="row-main"><span className="row-title">{a.student?.name}</span><span className="row-sub">{a.university.name}</span></span>
        <Due a={a} />
        <Keeper p={a.staff} />
        {open === undefined && <Icon name="caret-right" size={18} />}
      </Link>
    </li>
  );
}
