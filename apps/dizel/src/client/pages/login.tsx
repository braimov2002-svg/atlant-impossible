import { useState, type FormEvent } from 'react';
import type { Lang } from '../../shared/types';
import { api } from '../api';
import { errorText, translator } from '../i18n';
import { Field, Icon, LangSwitch, Logo } from '../ui';

/** Sign-in; on the very first visit it creates the head of the warehouse's account (the top role) instead. */
export function LoginPage({ setup, lang, setLang, onDone }: {
  setup: boolean; lang: Lang; setLang: (l: Lang) => void; onDone: () => void;
}) {
  const t = translator(lang);
  const [f, setF] = useState({ login: '', name: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('POST', setup ? '/auth/setup' : '/auth/login', { ...f, lang });
      onDone();
    } catch (err) {
      setError(errorText(err, t));
      setBusy(false);
    }
  };
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  return (
    <div className="login">
      <div className="login-art" role="img" aria-label={t('app')}>
        <div className="login-title">
          <Logo height={44} />
          <h1>Yoqilg'i-moylash<br />materiallari</h1>
          <p>{t('slogan')}</p>
        </div>
        <div className="login-pic" />
      </div>
      <div className="login-box">
        <form onSubmit={submit}>
          <div className="line" style={{ alignItems: 'center' }}>
            <div>
              <h2 style={{ margin: 0 }}>{setup ? t('setup_title') : t('sign_in')}</h2>
              <p className="muted">{t('company')}</p>
            </div>
            <LangSwitch lang={lang} setLang={setLang} />
          </div>
          {setup && <p className="muted">{t('setup_hint')}</p>}
          {setup && (
            <Field label={t('full_name')}>
              <input name="name" value={f.name} onChange={set('name')} required autoComplete="name" />
            </Field>
          )}
          <Field label={t('login')}>
            <input name="login" value={f.login} onChange={set('login')} required autoCapitalize="none" autoCorrect="off" autoComplete="username" />
          </Field>
          <Field label={t('password')} hint={setup ? t('password_hint') : undefined}>
            <input name="password" type="password" value={f.password} onChange={set('password')} required
              autoComplete={setup ? 'new-password' : 'current-password'} />
          </Field>
          {error && <p className="err" role="alert">{error}</p>}
          <button type="submit" className="btn primary big-btn" disabled={busy}>{t(setup ? 'create_first' : 'sign_in')}</button>
          <p className="muted center">{t('stay_signed_in')}</p>
          <a className="btn ghost" href="#/install"><Icon name="phone" size={18} /> {t('install')}</a>
        </form>
      </div>
    </div>
  );
}
