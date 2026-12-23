import { useEffect, useState } from 'react';
import { Contacts } from '../account/contacts';
import { atDesk, NewPassword, orIn, useEnter, useForm, wrongPassword } from '../account/form';
import { Frame } from '../account/frame';
import { api, ApiError } from '../api';
import type { PageProps } from '../app';
import { useApp, useErrorText, useT } from '../context';
import { forget, useAction } from '../data';
import { account } from '../i18n/account';
import { pushForget } from '../push';
import { go, Link } from '../router';
import { Btn, ErrorLine, Spinner } from '../ui/kit';

export default function Reset({ params: { token } }: PageProps) {
  const { user, features } = useApp();
  const t = useT(account);
  const say = useErrorText();
  const enter = useEnter();
  const [password, setPassword] = useState('');
  // Nobody thinks up a password only to hear that the link was too old.
  const { run, error } = useAction();
  const [whose, setWhose] = useState('');
  const look = () => void run(async () => setWhose((await api<{ email: string }>('POST', '/auth/reset/check', { token })).email));
  useEffect(look, [token]);
  const f = useForm({ password: wrongPassword(password) }, async (tried) => {
    await api('POST', '/auth/reset', { token, password }).catch(orIn(tried, 'link_expired', whose, password));
    // Perhaps somebody else was signed in here; and the used link is no page to come back to.
    forget();
    pushForget(); // the server wakes no device any more until it is told again
    await go('/', { replace: true });
    await enter();
  });

  if (f.code === 'link_expired' || (error instanceof ApiError && error.code === 'link_expired')) {
    return (
      <Frame title={t('old_title')} lead={t(user ? 'old_in' : 'old_text')}>
        {user ? <Btn size="l" to="/settings">{t('to_settings')}</Btn> : features.mail ? <Btn size="l" to="/forgot">{t('old_btn')}</Btn> : <Contacts />}
        {!user && <Link className="link ac-link" to="/login">{t('back_in')}</Link>}
      </Frame>
    );
  }
  if (error) return <Frame title={t('reset_title')} lead={say(error)}><Btn size="l" icon="arrow-clockwise" onClick={look}>{t('retry')}</Btn></Frame>;
  if (!whose) return <Frame title={t('reset_title')}><Spinner size={40} /></Frame>;
  return (
    <Frame title={t('reset_title')} lead={t('reset_text', { email: whose })}>
      <form {...f.form}>
        {/* So that the browser keeps the new password with the right account. */}
        <input type="email" autoComplete="username" value={whose} readOnly hidden />
        <NewPassword label={t('new_password')} value={password} onChange={f.edit(setPassword)} error={f.error('password')} autoFocus={atDesk()} />
        <ErrorLine error={f.rest} />
        <Btn type="submit" size="l" full busy={f.busy}>{t('reset_btn')}</Btn>
      </form>
    </Frame>
  );
}
