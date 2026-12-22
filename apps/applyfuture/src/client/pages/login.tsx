import { useEffect, useState } from 'react';
import { Contacts } from '../account/contacts';
import { atDesk, useEnter, useForm, useKept, useWay, wrongEmail } from '../account/form';
import { Frame } from '../account/frame';
import { Google, NOT_IN } from '../account/google';
import { api, ApiError } from '../api';
import { useApp, useErrorText, useT } from '../context';
import { account } from '../i18n/account';
import { Link, setQuery, useRoute } from '../router';
import { Banner, Btn, ErrorLine, Input, Password } from '../ui/kit';

export default function Login() {
  const { features } = useApp();
  const t = useT(account);
  const say = useErrorText();
  const { query } = useRoute();
  const { next, to } = useWay();
  const enter = useEnter();
  const [email, setEmail] = useKept('email');
  const [password, setPassword] = useState('');
  /** Why it did not work with Google, and how often one has come back so. Said once: it must not stand there again after a reload. */
  const [{ came, times }, setCame] = useState<{ came?: string; times: number }>({ times: 0 });
  const error = query.get('error');
  useEffect(() => {
    if (!error) return;
    setCame((x) => ({ came: NOT_IN.find((y) => y === error), times: x.times + 1 }));
    setQuery({ error: null });
  }, [error]);
  const f = useForm({ email: wrongEmail(email), password: !password && 'required:password' }, async () => {
    await api('POST', '/auth/login', { email, password });
    await enter();
  });
  return (
    <Frame title={t('in_title')} lead={next !== '/' && t('then')}>
      <p>{t('in_none')} <Link className="link ac-link" to={to('/register')}>{t('register')}</Link></p>
      {features.setup && <Banner title={t('in_setup')} icon="key" action={<Btn kind="line" size="s" to="/setup">{t('in_setup_btn')}</Btn>}>{t('in_setup_text')}</Banner>}
      {came && (came === 'inactive' || !f.tried) && <Banner tone="bad" title={say(new ApiError(came, 0))}>{came === 'inactive' && <Contacts />}</Banner>}
      <Google key={times} next={next} or />
      <form {...f.form}>
        <Input name="email" label={t('email')} type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={200} value={email} onChange={f.edit(setEmail)} error={f.error('email')} autoFocus={!email && atDesk()} />
        <Password name="password" label={t('password')} maxLength={200} value={password} onChange={f.edit(setPassword)} error={f.error('password')} autoFocus={!!email && atDesk()} />
        <Link className="link ac-link" to={to('/forgot')}>{t('in_forgot')}</Link>
        <ErrorLine error={f.rest} />
        {f.code === 'inactive' && <Contacts />}
        <Btn type="submit" size="l" full busy={f.busy}>{t('sign_in')}</Btn>
      </form>
    </Frame>
  );
}
