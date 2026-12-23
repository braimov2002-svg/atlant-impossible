// The applications of one student, each a way into its case.
import { tashkentToday } from '../../../shared/dates';
import type { AppRow } from '../../../shared/types';
import { useFmt, useMe, useT } from '../../context';
import { people } from '../../i18n/people';
import { Icon, Row, Rows, StatusMark } from '../../ui/kit';
import { Route } from '../../ui/line';
import { Tile } from '../../ui/tile';
import { isNear, isOthers, oursFirst } from './next';

const TURNS: AppRow['turn'][] = ['student', 'university', 'nobody'];
/** What waits for us, then for the student, then for a university; drafts and finished ones last. */
function inOrder(apps: AppRow[], me: number) {
  const ours = oursFirst(apps, me);
  const at = (a: AppRow) => TURNS.indexOf(a.turn) * 2 + Number(a.status === 'draft') * 3;
  return [...ours, ...apps.filter((a) => !ours.includes(a)).sort((a, b) => at(a) - at(b))];
}

export function Apps({ apps, keeper }: { apps: AppRow[]; /** Who looks after the student: named above already. */ keeper: number | undefined }) {
  const t = useT(people);
  const f = useFmt();
  const me = useMe();
  const today = tashkentToday();
  /** What the student has to do with it. */
  const theirs = (a: AppRow) => {
    if (a.status === 'fix') return t('w_fix');
    if (a.status === 'accepted') return a.offer_until ? t(a.offer_until < today ? 'w_offer_late' : 'w_offer_day', { day: f.day(a.offer_until) }) : t('w_offer');
    if (a.status === 'preparing' && a.turn === 'student') return a.close_on && t(a.close_on < today ? 'w_draft_late' : 'w_draft', { day: f.day(a.close_on) });
    return isNear(a, today) && t(a.send_by! < today ? 'w_draft_late' : 'w_draft', { day: f.day(a.send_by) });
  };
  if (!apps.length) return <p className="muted">{t('apps_none')}</p>;
  return (
    <Rows>
      {inOrder(apps, me.id).map((a) => (
        <Row
          key={a.id} to={`/staff/queue/${a.id}`} lead={<Tile word={a.university.slug} size={56} />} title={a.university.name} sub={`${f.text(a.program.name)}, ${f.term(a.term)}`}
          end={<span className="pp-state"><StatusMark status={a.status} /><Route line={a.line} shape="mini" /></span>}
        >
          {a.due && <span className={`pp-due ${a.due.late ? 'late' : ''}`}><Icon name={a.due.late ? 'warning/fill' : 'clock-countdown'} size={18} />{t(`${a.due.late ? 'late' : 'due'}_${a.due.what}`, { day: f.day(a.due.on) })}</span>}
          {theirs(a) && <span className="pp-due"><Icon name="hourglass" size={18} />{theirs(a)}</span>}
          {a.shut && <span className="row-sub">{t(`shut_${a.shut}`)}</span>}
          {isOthers(a, me.id) && a.staff!.id !== keeper && <span className="row-sub">{t('app_keeper', { name: a.staff!.name })}</span>}
        </Row>
      ))}
    </Rows>
  );
}
