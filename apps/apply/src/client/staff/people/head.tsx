// Who it is: how to reach them, and who of us looks after them.
import { Fragment, useRef, useState, type ReactNode } from 'react';
import type { StudentDetail } from '../../../shared/types';
import { api } from '../../api';
import { useFmt, useMe, useT } from '../../context';
import { invalidate, useAction } from '../../data';
import { people } from '../../i18n/people';
import { confirm, toast } from '../../ui/float';
import { Btn, CopyBtn, ErrorLine, Icon } from '../../ui/kit';
import type { IconName } from '../../ui/icons';
import { HandOver } from './admin';

/** A long address goes on in the next line after its @, not in the middle of a word. */
const address = (mail: string) => mail.split(/(?<=@)/).map((x, i) => <Fragment key={i}>{i > 0 && <wbr />}{x}</Fragment>);

export function Head({ s, talk }: { s: StudentDetail; /** The button to the conversation, where that does not stand beside the page. */ talk?: ReactNode }) {
  const t = useT(people);
  const f = useFmt();
  const { telegram } = s.profile.person;
  return (
    <div className="pp-head">
      <div>
        <ul className="pp-contacts">
          {s.phone ? <Contact icon="phone" what={t('phone')} copy={s.phone} href={`tel:${s.phone}`}>{f.phone(s.phone)}</Contact> : <li><Icon name="phone" size={20} /><span className="muted">{t('no_phone')}</span></li>}
          {telegram && <Contact icon="telegram-logo" what="Telegram" copy={`@${telegram}`} href={`https://t.me/${telegram}`}>@{telegram}</Contact>}
          <Contact icon="envelope-simple" what="Email" copy={s.email} href={`mailto:${s.email}`} sub={s.email_verified ? <><Icon name="check" size={16} />{t('mail_ok')}</> : <span className="pp-over">{t('mail_no')}</span>}>{address(s.email)}</Contact>
        </ul>
        {talk}
      </div>
      <div>
        <Keeper s={s} />
        <dl className="pp-bio">
          <div><dt>{t('seen')}</dt><dd>{s.seen_at ? f.ago(s.seen_at) : t('seen_never')}</dd></div>
          <div><dt>{t('since')}</dt><dd>{f.day(s.created_at)}</dd></div>
          <div><dt>{t('app_lang')}</dt><dd>{t(`lang_${s.lang}`)}</dd></div>
          {s.inbox && <div className="pp-inbox"><dt>{t('univ_mail')}</dt><dd><span>{address(s.inbox)}</span><CopyBtn text={s.inbox} label={t('copy_of', { what: t('univ_mail') })} /></dd></div>}
        </dl>
      </div>
    </div>
  );
}

function Contact({ icon, what, copy, href, sub, children }: { icon: IconName; what: string; copy: string; href: string; sub?: ReactNode; children: ReactNode }) {
  const t = useT(people);
  return (
    <li>
      <Icon name={icon} size={20} />
      <span className="grow"><a className="link" href={href} aria-label={`${what}: ${copy}`} {...(href.startsWith('https') && { target: '_blank', rel: 'noreferrer noopener' })}>{children}</a>{sub && <small>{sub}</small>}</span>
      <CopyBtn text={copy} label={t('copy_of', { what })} />
    </li>
  );
}

/** A student nobody has can be taken; one's own can be given back; the admin decides over everybody's. */
function Keeper({ s }: { s: StudentDetail }) {
  const t = useT(people);
  const me = useMe();
  const { busy, error, run } = useAction();
  const [hand, setHand] = useState(false);
  const mine = s.manager?.id === me.id;
  const admin = me.role === 'admin';
  const box = useRef<HTMLDivElement>(null);
  const set = (manager_id: number | null, told: string) =>
    run(async () => {
      // The button that was pressed goes away; whoever works with the keyboard stays here.
      box.current!.focus();
      try {
        await api('PATCH', `/staff/students/${s.id}`, { manager_id });
        toast(told);
      } finally {
        // Also when a colleague was quicker: then the page shows who it was.
        invalidate('/staff', '/applications', '/messages');
      }
    });
  const giveBack = async () => {
    if (await confirm({ title: t('give_q'), text: t(admin ? 'give_text_admin' : 'give_text'), yes: t('give_back') })) await set(null, t('given'));
  };
  return (
    <div className="pp-keeper" ref={box} tabIndex={-1}>
      <p><small>{t('keeper')}</small><b>{!s.manager ? t('keeper_none') : mine ? t('you') : s.manager.name}</b></p>
      <div className="cluster g8">
        {!s.manager && <Btn size="s" kind={admin ? 'line' : 'main'} busy={busy} onClick={() => void set(me.id, t('taken'))}>{t('take')}</Btn>}
        {mine && <Btn size="s" kind="line" busy={busy} onClick={() => void giveBack()}>{t('give_back')}</Btn>}
        {admin && <Btn size="s" kind="line" disabled={busy} onClick={() => setHand(true)}>{t(s.manager ? 'hand_over' : 'assign')}</Btn>}
      </div>
      {s.manager && !mine && !admin && <p className="small muted">{t('has_other')}</p>}
      <ErrorLine error={error} />
      {hand && <HandOver s={s} onClose={() => setHand(false)} />}
    </div>
  );
}
