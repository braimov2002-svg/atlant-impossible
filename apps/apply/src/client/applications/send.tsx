// The last look before an application goes: exactly what is sent, and to whom.
import type { AppDetail } from '../../shared/types';
import { api, ApiError } from '../api';
import { useFmt, useT } from '../context';
import { invalidate, useAction } from '../data';
import { applications } from '../i18n/applications';
import { useProfile } from '../matches';
import { isBroken } from '../papers/plan';
import { Link } from '../router';
import { Sheet } from '../ui/float';
import { Btn, ErrorLine, Facts, Icon } from '../ui/kit';
import { Tile } from '../ui/tile';
import { Said, saidOf } from './answer';
import { useItemName } from './papers';

export function SendSheet({ a, onClose, onSent, onBlocked }: { a: AppDetail; onClose: () => void; onSent: () => Promise<void>; /** Something is missing after all: the page now says what. */ onBlocked: () => void }) {
  const t = useT(applications);
  const f = useFmt();
  const name = useItemName();
  const { busy, error, run } = useAction();
  const person = useProfile().data?.profile.person;
  const again = a.status === 'fix';
  const said = saidOf(a);
  const goes = a.items.filter((i) => i.doc_id && !isBroken(i));
  const later = a.items.filter((i) => i.required && i.later && !i.doc_id && !i.staff);
  const send = () => run(async () => {
    try {
      await api('POST', `/applications/${a.id}/submit`, { term: a.term });
    } catch (e) {
      if (!(e instanceof ApiError) || !['blocked', 'changed'].includes(e.code)) throw e;
      invalidate();
      return onBlocked();
    }
    await onSent();
  });
  return (
    <Sheet
      title={t(again ? 'resend_q' : 'send_q')} onClose={onClose}
      foot={<><Btn kind="line" onClick={onClose}>{t('cancel')}</Btn><Btn icon="paper-plane-tilt" busy={busy} onClick={() => void send()}>{t(again ? 'resend' : 'send_btn')}</Btn></>}
    >
      <div className="stack g20">
        {said && <Said e={said} />}
        <div className="ap-head"><Tile word={a.university.slug} size={56} /><span><b>{a.university.name}</b><span>{f.text(a.program.name)}, {f.term(a.term)}</span></span></div>
        <Facts items={[
          [t('send_name'), person && <>{person.surname} {person.given}<small className="ap-check">{t('send_check')} <Link className="link" to="/profile/person">{t('send_correct')}</Link></small></>],
          [t('f_major'), a.major],
          [t('f_note'), a.student_note],
        ]} />
        <section className="stack g8">
          <h3 className="h3">{t('send_docs', { n: goes.length })}</h3>
          <ul className="ap-goes">{goes.map((i) => <li key={i.key}><Icon name="check" size={18} />{name(i)}</li>)}</ul>
          {later.length > 0 && <p className="small muted">{t('send_later', { docs: later.map((i) => name(i)).join(', ') })}</p>}
        </section>
        <p>{t('send_how')}</p>
        <ErrorLine error={error} />
      </div>
    </Sheet>
  );
}
