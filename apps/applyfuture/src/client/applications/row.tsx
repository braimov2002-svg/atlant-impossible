// One application in the list: what to do or to wait for, by when, and how far it has come.
import { missingFor } from '../../shared/profile';
import { readyFrom } from '../../shared/rounds';
import type { Status } from '../../shared/status';
import type { AppRow } from '../../shared/types';
import { useFmt } from '../context';
import type { applications } from '../i18n/applications';
import { useProfile } from '../matches';
import { Row, StatusMark } from '../ui/kit';
import { Route } from '../ui/line';
import { Tile } from '../ui/tile';
import { Day, isLastDay, turnOf, useWhen, wasSent } from './when';
import { isOwn, useWords } from './words';

const WHAT: Partial<Record<Status, keyof typeof applications>> = { fix: 'w_fix', submitted: 'w_own', preparing: 'w_own', interview: 'w_interview', accepted: 'w_offer' };

export function AppLine({ a }: { a: AppRow }) {
  const t = useWords()(a);
  const f = useFmt();
  const profile = useProfile().data?.profile;
  const early = a.status === 'draft' && !a.shut && !!profile && a.term < readyFrom(a.program, profile);
  const when = useWhen()(early ? { ...a, blocks: ['too_early'] } : a);
  const left = a.docs.total - a.docs.done;
  const lacks = profile ? missingFor(profile, { level: a.program.level, country: a.university.country }).length : 0;
  const late = when?.tone === 'late';
  // Where somebody else is at work, its state and the day say enough.
  const what = a.shut ? t(a.shut === 'gone' ? 'w_gone' : a.shut === 'hidden' ? 'w_hidden' : a.status === 'fix' ? 'closed_big' : 'w_closed')
    : early ? t('early_big')
    : a.status === 'draft' ? t(left ? 'w_papers' : lacks ? 'fields_big' : isLastDay(a) ? 'w_last' : 'w_send', { n: left || lacks })
    : turnOf(a) === 'student' && t(late && a.status === 'accepted' ? 'offer_late_big' : late && a.status !== 'fix' ? 'w_missed' : isOwn(a) && a.status === 'fix' && wasSent(a) ? 'w_asked' : WHAT[a.status]!);
  return (
    <Row
      to={`/apps/${a.id}`} lead={<Tile word={a.university.slug} size={56} />} title={a.university.name} sub={<>{f.text(a.program.name)}{a.term && <>, <span className="nowrap">{f.term(a.term)}</span></>}</>}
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
