// The sheets of the settings: a new name, a password, deleting the account.
import { useState } from 'react';
import { isFinal } from '../../shared/status';
import type { AppRow, AuthState } from '../../shared/types';
import { api, ApiError, SIGNED_OUT, unsure } from '../api';
import { useApp, useErrorText, useMe, useT } from '../context';
import { forgetShared, useAction, useGet } from '../data';
import { errors } from '../i18n/errors';
import { settings } from '../i18n/settings';
import { pushStop } from '../push';
import { go } from '../router';
import { toast } from '../ui/float';
import { Banner, ErrorLine, Input, Password } from '../ui/kit';
import { FormSheet } from './sheet';

/** The words of an error that belongs to one field, or nothing. */
function useAt(error: unknown) {
  const text = useErrorText();
  return (...codes: string[]) => (error instanceof ApiError && codes.includes(error.code) ? text(error) : undefined);
}

export function NameSheet({ onClose }: { onClose: () => void }) {
  const { reload } = useApp();
  const me = useMe();
  const t = useT(settings);
  const [name, setName] = useState(me.name);
  const { busy, error, run } = useAction();
  const at = useAt(error);
  const send = () =>
    run(async () => {
      await api('POST', '/auth/me', { name });
      await reload();
      toast(t('saved'));
      onClose();
    });
  return (
    <FormSheet title={t('name_change')} yes={t('save')} busy={busy} onClose={onClose} onSend={send}>
      <Input label={t('name')} hint={t('name_staff')} autoComplete="name" value={name} onChange={setName} error={at('required:name')} />
      {!at('required:name') && <ErrorLine error={error} />}
    </FormSheet>
  );
}

export function PasswordSheet({ onClose }: { onClose: () => void }) {
  const { reload } = useApp();
  const me = useMe();
  const t = useT(settings);
  const e = useT(errors);
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [looked, setLooked] = useState(false);
  const { busy, error, run } = useAction();
  const at = useAt(error);
  const send = () => {
    setLooked(true);
    if (password.length < 8 || (me.has_password && !current)) return;
    void run(async (tried) => {
      await api('POST', '/auth/me', { password, ...(me.has_password && { current }) }).catch((e) => {
        // Sent once more because no answer came: the first time had arrived after all, and the new one holds already.
        if (!tried || !(e instanceof ApiError) || e.code !== 'bad_current') throw e;
        return api('POST', '/auth/me', { password, current: password }).catch(() => { throw e; });
      });
      await reload();
      toast(t(me.has_password ? 'password_changed' : 'password_ready'));
      onClose();
    });
  };
  const old = at('bad_current') ?? (looked && !current ? e('required') : undefined);
  const fresh = at('password_short', 'password_common') ?? (looked && password.length < 8 ? e('password_short') : undefined);
  return (
    <FormSheet title={t(me.has_password ? 'password_change' : 'password_set')} yes={t(me.has_password ? 'password_change' : 'save')} busy={busy} onClose={onClose} onSend={send}>
      {/* So that a password manager knows whose password this is. */}
      <input className="sr" type="text" autoComplete="username" value={me.email} readOnly tabIndex={-1} aria-hidden="true" />
      {me.has_password && <Password label={t('password_now')} value={current} onChange={setCurrent} error={old} />}
      <Password label={t('password_new')} hint={!fresh && t('password_rule')} autoComplete="new-password" value={password} onChange={setPassword} error={fresh} />
      {!at('bad_current', 'password_short', 'password_common') && <ErrorLine error={error} />}
    </FormSheet>
  );
}

export function DeleteSheet({ onClose }: { onClose: () => void }) {
  const me = useMe();
  const t = useT(settings);
  const e = useT(errors);
  // Whoever has not agreed to the terms (pages/welcome.tsx) is told nothing of them any more.
  const apps = useGet<{ applications: AppRow[] }>(me.consent ? '/applications' : null);
  const [typed, setTyped] = useState('');
  const [looked, setLooked] = useState(false);
  const { busy, error, run } = useAction();
  const at = useAt(error);
  const n = apps.data?.applications.filter((a) => !isFinal(a.status)).length ?? 0;
  const send = () => {
    setLooked(true);
    if (!typed) return;
    void run(async (tried) => {
      await api('POST', '/auth/delete', me.has_password ? { password: typed } : { confirm: typed.trim() }).catch(async (e) => {
        // Perhaps only the answer did not come: then nobody is signed in here any more.
        if (!(tried || unsure(e)) || (await api<AuthState>('GET', '/auth/state')).user) throw e;
      });
      // Its sign-in went with it. The page changes before this device is tidied up, or the sign-in page would open in between.
      window.dispatchEvent(new CustomEvent(SIGNED_OUT, { detail: 'gone' }));
      await go('/', { replace: true });
      toast(t('deleted'));
      await forgetShared().catch(() => {});
      await pushStop();
    });
  };
  const wrong = at('bad_current', 'bad_confirm');
  const field = { value: typed, onChange: setTyped, error: wrong ?? (looked && !typed ? e('required') : undefined) };
  return (
    <FormSheet danger title={t('delete')} yes={t('delete_now')} busy={busy} onClose={onClose} onSend={send}>
      <p>{t('delete_final')}</p>
      {n > 0 && <Banner tone="warn">{t('delete_apps', { n })}</Banner>}
      <div className="stack g4"><b>{t('goes')}</b><p>{t('goes_text')}</p></div>
      <div className="stack g4"><b>{t('stays')}</b><p>{t('stays_text')}</p></div>
      {me.has_password ? <Password label={t('type_password')} {...field} /> : <Input label={t('type_email')} placeholder={me.email} type="email" inputMode="email" autoComplete="off" {...field} />}
      {!wrong && <ErrorLine error={error} />}
    </FormSheet>
  );
}
