// Where notifications come: by email, on this device, or only in the app.
import { useEffect, useState, type ReactNode } from 'react';
import { api, ApiError } from '../api';
import { useApp, useErrorText, useMe, useT } from '../context';
import { useAction } from '../data';
import { desktop } from '../desktop';
import { settings } from '../i18n/settings';
import { pushStart, pushState, pushStop, type PushState } from '../push';
import { Link } from '../router';
import { Btn, ErrorLine, Icon, Switch } from '../ui/kit';

export function Tell() {
  const { features } = useApp();
  const t = useT(settings);
  return (
    <>
      {features.mail && <ByEmail />}
      {desktop ? <p>{t('program_tells')}</p> : features.push && <Device pushKey={features.push} />}
      {!desktop && !features.mail && !features.push && <><p>{t('in_app')}</p><p><Link className="link" to="/notifications">{t('in_app_open')}</Link></p></>}
    </>
  );
}

/** Not possible as things are: what to do about it stands where the switch would be. */
const Later = ({ title, children }: { title: string; children: ReactNode }) => <div className="stack g4"><b>{title}</b><p className="field-hint">{children}</p></div>;

function ByEmail() {
  const { reload } = useApp();
  const me = useMe();
  const t = useT(settings);
  const [on, setOn] = useState(me.mail_on);
  const { busy, error, run } = useAction();
  const flip = (mail_on: boolean) =>
    run(async () => {
      setOn(mail_on);
      await api('POST', '/auth/me', { mail_on }).catch((e: unknown) => {
        setOn(!mail_on);
        throw e;
      });
      await reload();
    });
  if (!me.email_verified) return <Later title={t('by_email')}>{t('confirm_first')}</Later>;
  return (
    <div className="stack g4">
      <Switch label={t('by_email')} hint={me.email} checked={on} disabled={busy} onChange={(v) => void flip(v)} />
      <ErrorLine error={error} />
    </div>
  );
}

const installed = () => window.matchMedia('(display-mode: standalone)').matches;
const apple = () => /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function Device({ pushKey }: { pushKey: string }) {
  const t = useT(settings);
  const text = useErrorText();
  const [state, setState] = useState<PushState>();
  const { busy, error, run } = useAction();
  useEffect(() => {
    const look = () => void pushState().then(setState, () => setState('none'));
    look();
    window.addEventListener('focus', look); // back from the settings of the browser
    return () => window.removeEventListener('focus', look);
  }, []);
  const flip = (on: boolean) =>
    run(async () => {
      if (!on) return void (await pushStop(), setState('off'));
      // Without its worker the browser would never answer.
      if (!(await navigator.serviceWorker.getRegistration())) throw new Error('no worker');
      setState(await pushStart(pushKey));
    });
  if (!state) return null;
  if (state === 'denied') return <Later title={t('device')}>{t(installed() ? 'device_denied_app' : 'device_denied')}</Later>;
  if (state === 'none') return <Later title={t('device')}>{apple() && !installed() ? <>{t('device_iphone')} <Link className="link" to="/install">{t('install')}</Link></> : t('device_none')}</Later>;
  return (
    <div className="stack g4">
      <Switch label={t('device')} hint={t('device_hint')} checked={state === 'on'} disabled={busy} onChange={(on) => void flip(on)} />
      {error != null && <p className="field-error" role="alert"><Icon name="warning-circle/fill" size={18} />{error instanceof ApiError ? text(error) : t('device_failed')}</p>}
    </div>
  );
}

/** The address and whether it is confirmed; the letter for it, where letters can be sent. */
export function Address() {
  const { features, reload } = useApp();
  const me = useMe();
  const t = useT(settings);
  const [sent, setSent] = useState(false);
  const { busy, error, run } = useAction();
  const open = features.mail && !me.email_verified;
  useEffect(() => {
    if (!open) return;
    const look = () => void (document.hidden || reload()); // the link in the letter was opened elsewhere
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [open, reload]);
  return (
    <div className="stack g12">
      <p className="cluster lead"><span>{me.email}</span>{me.email_verified && <span className="mark ok">{t('confirmed')}</span>}</p>
      {open && (
        <>
          <p role="status">{t(sent ? 'confirm_sent' : 'confirm_why')}</p>
          <ErrorLine error={error} />
          <p><Btn kind={sent ? 'line' : 'main'} icon="envelope-simple" busy={busy} onClick={() => void run(async () => { await api('POST', '/auth/verify/send'); setSent(true); })}>{t(sent ? 'confirm_again' : 'confirm_send')}</Btn></p>
        </>
      )}
    </div>
  );
}
