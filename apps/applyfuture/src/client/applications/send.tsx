// The last look before an application goes: exactly what is sent, and to whom.
import type { AppDetail } from '../../shared/types';
import type { Status } from '../../shared/status';
import { api, ApiError } from '../api';
import { useApp } from '../context';
import { useProfile } from '../matches';
import { isBroken } from '../papers/plan';
import { Link } from '../router';
import { Sheet } from '../ui/float';
import { Btn, ErrorLine, Facts, Icon } from '../ui/kit';
import { Said, saidOf } from './answer';
import { useChange } from './change';
import { fillIn } from './fields';
import { Programme } from './panel';
import { groupsOf, useItemName } from './papers';
import { useWords, whereOf } from './words';

export function SendSheet({ a, onClose, onSent, onRefused }: { a: AppDetail; onClose: () => void; onSent: (to: Status) => Promise<void>; /** Something is missing after all, or it has gone already: the page now says what. */ onRefused: () => Promise<void> }) {
  const t = useWords()(a);
  const { online } = useApp();
  const name = useItemName();
  const { busy, error, change } = useChange();
  const person = useProfile().data?.profile.person;
  const again = a.status === 'fix';
  const said = saidOf(a);
  const goes = a.items.filter((i) => i.doc_id && !isBroken(i));
  const later = a.items.filter((i) => i.required && i.later && !i.doc_id && !i.staff);
  const send = () => change(async () => {
    let to: Status;
    try {
      to = (await api<{ status: Status }>('POST', `/applications/${a.id}/submit`, { term: a.term })).status;
    } catch (e) {
      if (e instanceof ApiError && ['blocked', 'changed'].includes(e.code)) return onRefused();
      throw e;
    }
    await onSent(to);
  });
  return (
    <Sheet
      title={t(again ? 'resend_q' : 'send_q')} onClose={onClose}
      foot={<><Btn kind="line" onClick={onClose}>{t('cancel')}</Btn><Btn icon="paper-plane-tilt" busy={busy} disabled={!online} onClick={() => void send()}>{t(again ? 'resend' : 'send_btn')}</Btn></>}
    >
      <div className="stack g20">
        <div className="ap-head"><Programme a={a} uni /></div>
        {said && <Said e={said} />}
        <Facts items={[
          [t('send_name'), person ? <>{person.surname} {person.given}<small className="ap-check">{t('send_check')} <Link className="link" to={fillIn('person', a.id)}>{t('correct')}</Link></small></> : '…'],
          [t('f_major'), a.major],
          [t('f_note'), a.student_note && <span className="ap-note">{a.student_note}</span>],
        ]} />
        <section className="stack g8">
          <h3 className="h3">{t('send_docs', { n: goes.length })}</h3>
          <ul className="ap-goes">
            {groupsOf(goes).map(([i, ...parts]) => <li key={i.key}><Icon name="check" size={18} /><span>{name(i)}{parts.map((x) => <small key={x.key}>{name(x, true)}</small>)}</span></li>)}
          </ul>
          {later.length > 0 && <p className="small muted">{t('send_later', { docs: later.map((i) => name(i)).join(', ') })}</p>}
        </section>
        <p>{t('send_how', { where: whereOf(t, a) })}</p>
        <ErrorLine error={error} />
        {!online && <p className="muted">{t('send_online')}</p>}
      </div>
    </Sheet>
  );
}
