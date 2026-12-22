import { useEffect, useState } from 'react';
import { Consent, useEnter, useForm } from '../account/form';
import { Frame } from '../account/frame';
import { api } from '../api';
import { nextOf } from '../app';
import { useApp, useMe, useT } from '../context';
import { account } from '../i18n/account';
import { go, useRoute } from '../router';
import { Btn, Choice, ErrorLine, Input } from '../ui/kit';

/** Signed in, but not agreed yet: through Google, made by the admin, or the texts have changed. */
export default function Welcome() {
  const me = useMe();
  const { lang, setLang, signOut } = useApp();
  const t = useT(account);
  const enter = useEnter();
  const { query } = useRoute();
  const next = nextOf(query);
  const [name, setName] = useState(me.name);
  const [consent, setConsent] = useState(false);
  const f = useForm({ name: !name.trim() && 'required:name', consent: !consent && 'consent' }, async () => {
    // The app keeps the language of people who have not agreed to itself.
    await api('POST', '/auth/me', { lang });
    await api('POST', '/auth/consent', { name });
    await enter();
  });
  useEffect(() => {
    if (me.consent) void go(next, { replace: true });
  }, [me.consent, next]);
  const leave = async () => {
    await signOut();
    // On the way out the app still sees somebody who has not agreed, and leads them back here.
    await go('/', { replace: true });
  };
  return (
    <Frame title={t('wel_title')} lead={t('wel_text')}>
      <form {...f.form}>
        <Input name="name" label={t('name')} hint={t(me.role === 'student' ? 'name_hint' : 'name_hint_staff')} autoComplete="name" autoCapitalize="words" spellCheck={false} maxLength={80} value={name} onChange={f.edit(setName)} error={f.error('name')} />
        <Choice label={t('wel_lang')} hint={t('wel_lang_hint')} value={lang} onChange={setLang} options={[{ value: 'uz', label: 'O‘zbekcha' }, { value: 'ru', label: <span lang="ru">Русский</span> }, { value: 'en', label: 'English' }]} />
        <Consent checked={consent} onChange={setConsent} wrong={!!f.error('consent')} />
        <ErrorLine error={f.rest} />
        <Btn type="submit" size="l" full busy={f.busy}>{t('next')}</Btn>
      </form>
      <p>{t('wel_as', { email: me.email })} <button type="button" className="link ac-link" onClick={() => void leave()}>{t('sign_out')}</button></p>
    </Frame>
  );
}
