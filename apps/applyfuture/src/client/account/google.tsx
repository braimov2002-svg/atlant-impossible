import { useState } from 'react';
import { useApp, useT } from '../context';
import { desktop } from '../desktop';
import { account } from '../i18n/account';
import { phone } from '../phone';
import { throughGoogle } from '../phone-app';
import { Banner, Btn } from '../ui/kit';

/** Google's own sign in Google's own colours, as they ask for it. */
const Sign = () => (
  <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

/** Why the server sends people back without having signed them in (src/server/google.ts). */
export const NOT_IN = ['google_denied', 'google_failed', 'inactive'];

/** Nothing where Google is not switched on. `or`: a form for the same follows below; `apart`: in a window of its own, this one stays. */
export function Google({ next, or, apart }: { next: string; or?: boolean; apart?: boolean }) {
  const { features, lang } = useApp();
  const t = useT(account);
  const [away, setAway] = useState(false);
  if (!features.google) return null;
  const inside = <><Sign /><span>{t('google')}</span></>;
  // Google refuses to open inside other programs: ours asks the ordinary browser and waits.
  const open = () => {
    phone ? void throughGoogle(next, lang) : desktop!.google(next);
    setAway(true);
  };
  return (
    <>
      {away ? (
        <Banner icon="hourglass" title={t('google_away')} action={<><Btn kind="line" size="s" onClick={open}>{t('google_again')}</Btn><Btn kind="quiet" size="s" onClick={() => setAway(false)}>{t('cancel')}</Btn></>}>
          {t('google_away_text')}
        </Banner>
      ) : desktop || phone ? (
        <button type="button" className="btn line l full" onClick={open}>{inside}</button>
      ) : (
        <a className="btn line l full" target={apart ? '_blank' : undefined} href={`/api/auth/google/start?${new URLSearchParams({ next, lang })}`}>{inside}</a>
      )}
      {apart && !desktop && !phone && <p className="muted">{t('google_apart')}</p>}
      {or && <p className="ac-or">{t('or')}</p>}
    </>
  );
}
