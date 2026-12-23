// Which step comes next: what the university has said, or any other status.
import { canMove, needsWhy, senderOf, STATUSES, type Status } from '../../../shared/status';
import type { AppDetail } from '../../../shared/types';
import { wasSent } from '../../applications/when';
import { useT } from '../../context';
import { desk } from '../../i18n/desk';
import { Sheet } from '../../ui/float';
import type { IconName } from '../../ui/icons';
import { Icon, Row, Rows, StatusMark } from '../../ui/kit';
import { isTheirs } from './words';

/** Nothing goes back to being a draft. */
export type Step = Exclude<Status, 'draft'>;
interface Props { a: AppDetail; onPick: (to: Step) => void; onClose: () => void }

const ANSWERS = [['review', 'magnifying-glass'], ['interview', 'video-camera'], ['fix', 'files'], ['accepted', 'check-circle'], ['waitlist', 'hourglass'], ['rejected', 'x-circle']] as const satisfies [Step, IconName][];

export function AnswerSheet({ a, onPick, onClose }: Props) {
  const t = useT(desk);
  return (
    <Sheet title={t('answer_q')} onClose={onClose}>
      <Rows>{ANSWERS.filter(([to]) => canMove(a.status, to)).map(([to, icon]) => <Row key={to} onClick={() => onPick(to)} lead={<Icon name={icon} size={26} />} title={t(`a_${to}`)} sub={t(`a_${to}_text`)} />)}</Rows>
    </Sheet>
  );
}

/** Those that are not our step, or out of the usual order, need a reason, which stands in the history. */
export function OtherSheet({ a, onPick, onClose }: Props) {
  const t = useT(desk);
  const all = (Object.keys(STATUSES) as Status[]).filter((s): s is Step => s !== 'draft' && s !== a.status);
  const usual = all.filter((s) => !needsWhy(a.status, s, senderOf(a.university.submit) === 'student', wasSent(a)));
  const list = (some: Step[]) => <Rows>{some.map((s) => <Row key={s} onClick={() => onPick(s)} title={<StatusMark status={s} />} />)}</Rows>;
  const now = <p className="cluster g8">{t('other_now')} <StatusMark status={a.status} /></p>;
  // What the student has marked is put right, whatever is right: there is no usual step for that.
  if (isTheirs(a)) return <Sheet title={t('own_correct')} onClose={onClose}><div className="stack g20"><p>{t('own_text')}</p>{now}{list(all)}</div></Sheet>;
  return (
    <Sheet title={t('other')} onClose={onClose}>
      <div className="stack g24">
        {now}
        {usual.length > 0 && <section><h3 className="h3">{t('other_usual')}</h3>{list(usual)}</section>}
        <section><h3 className="h3">{t('other_odd')}</h3><p className="muted">{t('other_odd_text')}</p>{list(all.filter((s) => !usual.includes(s)))}</section>
      </div>
    </Sheet>
  );
}
