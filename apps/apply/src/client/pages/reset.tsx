import { useState } from 'react';
import { Contacts } from '../account/contacts';
import { atDesk, NewPassword, useEnter, useForm, wrongPassword } from '../account/form';
import { Frame } from '../account/frame';
import { api } from '../api';
import type { PageProps } from '../app';
import { useApp, useT } from '../context';
import { forget } from '../data';
import { account } from '../i18n/account';
import { pushForget } from '../push';
import { go, Link } from '../router';
import { Btn, ErrorLine } from '../ui/kit';

export default function Reset({ params }: PageProps) {
  const { user, features } = useApp();
  const t = useT(account);
  const enter = useEnter();
  const [password, setPassword] = useState('');
  const f = useForm({ password: wrongPassword(password) }, async () => {
    await api('POST', '/auth/reset', { token: params.token, password });
    // Perhaps somebody else was signed in here; and the used link is no page to come back to.
    forget();
    pushForget(); // the server wakes no device any more until it is told again
    await go('/', { replace: true });
    await enter();
  });

  if (f.code === 'link_expired') {
    return (
      <Frame title={t('old_title')} lead={t(user ? 'old_in' : 'old_text')}>
        {user ? <Btn size="l" to="/settings">{t('to_settings')}</Btn> : features.mail ? <Btn size="l" to="/forgot">{t('old_btn')}</Btn> : <Contacts />}
        {!user && <Link className="link ac-link" to="/login">{t('back_in')}</Link>}
      </Frame>
    );
  }
  return (
    <Frame title={t('reset_title')} lead={t('reset_text')}>
      <form {...f.form}>
        <NewPassword label={t('new_password')} value={password} onChange={f.edit(setPassword)} error={f.error('password')} autoFocus={atDesk()} />
        <ErrorLine error={f.rest} />
        <Btn type="submit" size="l" full busy={f.busy}>{t('reset_btn')}</Btn>
      </form>
    </Frame>
  );
}
