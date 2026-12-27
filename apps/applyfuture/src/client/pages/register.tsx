import { useState } from 'react';
import { atDesk, Consent, NewPassword, orIn, useEnter, useForm, useKept, useWay, wrongEmail, wrongPassword } from '../account/form';
import { Frame } from '../account/frame';
import { Google } from '../account/google';
import { api } from '../api';
import { joining } from '../choose/device';
import { useApp, useT } from '../context';
import { useGuest } from '../guest';
import { account } from '../i18n/account';
import { Link } from '../router';
import { toast } from '../ui/float';
import { Btn, ErrorLine, Input } from '../ui/kit';

export default function Register() {
  const { features, lang } = useApp();
  const t = useT(account);
  const { next, to } = useWay();
  const enter = useEnter();
  const answers = useGuest();
  const [name, setName] = useKept('name');
  const [email, setEmail] = useKept('email');
  const [password, setPassword] = useState('');
  const [consent, setConsent] = useState(false);
  const f = useForm({ name: !name.trim() && 'required:name', email: wrongEmail(email), password: wrongPassword(password), consent: !consent && 'consent' }, async (tried) => {
    await api('POST', '/auth/register', { name, email, password, lang, consent }).catch(orIn(tried, 'email_taken', email, password));
    joining();
    await enter();
    if (features.mail) toast(t('reg_mail'));
  });
  return (
    <Frame title={t('reg_title')} lead={t(answers ? 'reg_guest' : next === '/' ? 'reg_text' : 'then')}>
      <p>{t('reg_have')} <Link className="link ac-link" to={to('/login')}>{t('sign_in')}</Link></p>
      <Google next={next} or />
      <form {...f.form}>
        <Input name="name" label={t('name')} hint={t('name_hint')} autoComplete="name" autoCapitalize="words" spellCheck={false} maxLength={80} value={name} onChange={f.edit(setName)} error={f.error('name')} autoFocus={atDesk()} />
        <Input name="email" label={t('email')} type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={200} value={email} onChange={f.edit(setEmail)} error={f.error('email')} />
        {f.code === 'email_taken' && <Btn kind="soft" to={to('/login')}>{t('reg_taken')}</Btn>}
        <NewPassword label={t('password')} value={password} onChange={f.edit(setPassword)} error={f.error('password')} />
        <Consent checked={consent} onChange={setConsent} wrong={!!f.error('consent')} />
        <ErrorLine error={f.rest} />
        <Btn type="submit" size="l" full busy={f.busy}>{t('register')}</Btn>
      </form>
    </Frame>
  );
}
