import { useState } from 'react';
import { atDesk, NewPassword, orIn, useEnter, useForm, useKept, wrongEmail, wrongPassword } from '../account/form';
import { Frame } from '../account/frame';
import { api } from '../api';
import { useApp, useT } from '../context';
import { account } from '../i18n/account';
import { go } from '../router';
import { Btn, ErrorLine, Input, Section } from '../ui/kit';
import { Steps } from '../ui/line';

export default function Setup() {
  const { features, lang } = useApp();
  const t = useT(account);
  const enter = useEnter();
  const [code, setCode] = useState('');
  const [name, setName] = useKept('name');
  const [email, setEmail] = useKept('email');
  const [password, setPassword] = useState('');
  const f = useForm({ code: !code.trim() && 'required:code', name: !name.trim() && 'required:name', email: wrongEmail(email), password: wrongPassword(password) }, async (tried) => {
    await api('POST', '/auth/setup', { code, name, email, password, lang }).catch(orIn(tried, 'already_setup', email, password));
    await enter();
    await go('/staff/office', { replace: true });
  });

  if (!features.setup) return <Frame title={t('setup_over')} lead={t('setup_over_text')}><Btn size="l" to="/login">{t('sign_in')}</Btn></Frame>;
  return (
    <Frame title={t('setup_title')} lead={t('setup_text')}>
      <form {...f.form}>
        <Input label={t('setup_code')} hint={t('setup_code_hint')} autoComplete="off" autoCapitalize="none" spellCheck={false} value={code} onChange={f.edit(setCode)} error={f.error('code')} autoFocus={atDesk()} />
        <Input name="name" label={t('name')} autoComplete="name" autoCapitalize="words" spellCheck={false} maxLength={80} value={name} onChange={f.edit(setName)} error={f.error('name')} />
        <Input name="email" label={t('email')} type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={200} value={email} onChange={f.edit(setEmail)} error={f.error('email')} />
        <NewPassword label={t('password')} value={password} onChange={f.edit(setPassword)} error={f.error('password')} />
        <ErrorLine error={f.rest} />
        <Btn type="submit" size="l" full busy={f.busy}>{t('setup_btn')}</Btn>
      </form>
      <Section title={t('setup_next')}>
        <Steps label={t('setup_next')} steps={([1, 2, 3] as const).map((n) => ({ title: t(`setup_${n}`), text: t(`setup_${n}_text`), state: n === 1 ? 'now' : 'next' }))} />
      </Section>
    </Frame>
  );
}
