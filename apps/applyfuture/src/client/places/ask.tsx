// A university we do not have yet: one press asks our staff for it.
import { useState } from 'react';
import { fold } from '../../shared/search';
import type { UniRequest } from '../../shared/types';
import { api } from '../api';
import { useApp, useT } from '../context';
import { invalidate, useAction, useGet } from '../data';
import { study } from '../i18n/study';
import { Btn, ErrorLine, Icon } from '../ui/kit';
import '../css/study.css';

/** Where our staff are asked for a university. A visitor's wish waits there until they have signed up. */
export const askAt = (name: string, visitor: boolean) => {
  const at = `/requests?name=${encodeURIComponent(name)}`;
  return visitor ? `/register?next=${encodeURIComponent(at)}` : at;
};

/** Under a heading that says that nothing was found. */
export function Missing({ name }: { name: string }) {
  const { user } = useApp();
  const t = useT(study);
  const mine = useGet<{ requests: UniRequest[] }>(user?.role === 'student' ? '/requests' : null);
  const act = useAction();
  // Until the list of requests is read again nothing but this knows that it is on its way.
  const [sent, setSent] = useState<string | null>(null);
  const same = (other: string) => fold(other) === fold(name);
  const ask = () =>
    act.run(async (tried) => {
      try {
        await api('POST', '/requests', { name, tried });
        setSent(name);
      } finally {
        // Also when no answer came: it may have arrived all the same.
        invalidate('/requests');
      }
    });
  // Our staff would only ask themselves.
  if (user && user.role !== 'student') return null;
  if ((sent !== null && same(sent)) || mine.data?.requests.some((r) => r.status === 'open' && same(r.name))) {
    return (
      <div className="rs-missing" role="status">
        <h2 className="h2">{t('asked')}</h2>
        <p className="lead">{t('asked_text', { q: name })}</p>
        <Btn kind="line" to="/requests">{t('my_requests')}</Btn>
      </div>
    );
  }
  return (
    <div className="rs-missing">
      <p className="lead">{t('none_text')}{!user && ` ${t('none_guest')}`}</p>
      {user ? <Btn size="l" busy={act.busy} disabled={mine.loading} onClick={ask}>{t('ask_it')}</Btn> : <Btn size="l" to={askAt(name, true)}>{t('ask_it')}</Btn>}
      <ErrorLine error={act.error} />
    </div>
  );
}

/** After the list, for those who have not found theirs. */
export function NotHere({ name = '' }: { name?: string }) {
  const { user } = useApp();
  const t = useT(study);
  return (
    <div className="rs-ask">
      <Icon name="list-magnifying-glass" size={28} />
      <p><b>{t('end_title')}</b><span className="muted">{t('end_text')}</span></p>
      <Btn kind="line" to={askAt(name, !user)}>{t('end_btn')}</Btn>
    </div>
  );
}
