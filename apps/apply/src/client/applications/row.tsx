// One application in the list: what to do or to wait for, by when, and how far it has come.
import { readyFrom } from '../../shared/match';
import { missingFor } from '../../shared/profile';
import type { Status } from '../../shared/status';
import type { AppRow } from '../../shared/types';
import { useFmt, useT } from '../context';
import { applications } from '../i18n/applications';
import { useProfile } from '../matches';
import { Row, StatusMark } from '../ui/kit';
import { Route } from '../ui/line';
import { Tile } from '../ui/tile';
import { Day, isOver, useWhen } from './when';

const WHAT: Partial<Record<Status, keyof typeof applications>> = {
  fix: 'w_fix', submitted: 'w_check', preparing: 'w_prepare', sent: 'w_answer', mailed: 'w_answer', review: 'w_answer', interview: 'w_interview', waitlist: 'w_place', accepted: 'w_offer',
};

export function AppLine({ a }: { a: AppRow }) {
  const t = useT(applications);
  const f = useFmt();
  const profile = useProfile().data?.profile;
  const early = a.status === 'draft' && !a.shut && !!profile && a.term < readyFrom(a.program, profile);
  const when = useWhen()(early ? { ...a, blocks: ['too_early'] } : a);
  const left = a.docs.total - a.docs.done;
  const lacks = profile ? missingFor(profile, { level: a.program.level, country: a.university.country }).length : 0;
  const what = a.shut ? t(a.shut === 'gone' ? 'w_gone' : 'w_closed')
    : early ? t('early_big')
    : a.status === 'draft' ? t(left ? 'w_papers' : lacks ? 'fields_big' : 'w_send', { n: left || lacks })
    : isOver(a) && a.status === 'interview' ? t('w_answer')
    : WHAT[a.status] && t(WHAT[a.status]!);
  return (
    <Row
      to={`/apps/${a.id}`} lead={<Tile word={a.university.slug} size={56} />} title={a.university.name} sub={<>{f.text(a.program.name)}, <span className="nowrap">{f.term(a.term)}</span></>}
      end={
        <span className="ap-row">
          {(what || when) && <span className="ap-what">{what && <b>{what}</b>}{when && <Day when={when} />}</span>}
          <span className="ap-state">
            <span className="ap-mark"><StatusMark status={a.status} />{a.status === 'draft' && <span className="tab-num muted">{t('papers_part', a.docs)}</span>}</span>
            {a.turn !== 'nobody' && <Route line={a.line} shape="mini" />}
          </span>
        </span>
      }
    />
  );
}
