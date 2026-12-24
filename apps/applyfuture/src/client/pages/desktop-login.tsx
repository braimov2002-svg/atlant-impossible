import { useEffect } from 'react';
import { Frame } from '../account/frame';
import { NOT_IN } from '../account/google';
import { ApiError } from '../api';
import { useErrorText, useT } from '../context';
import { account } from '../i18n/account';
import { useRoute } from '../router';
import { Btn } from '../ui/kit';

/** The last stop in the ordinary browser: hands the sign-in over to our program (apps/applyfuture-desktop), or the news that it did not work out. */
export default function DesktopLogin() {
  const t = useT(account);
  const say = useErrorText();
  const { query } = useRoute();
  const code = query.get('code');
  const why = NOT_IN.find((x) => x === query.get('error'));
  const link = code ? `applyfuture://login?code=${encodeURIComponent(code)}` : why && `applyfuture://login?error=${why}`;
  useEffect(() => {
    if (!link) return;
    const hand = () => void (location.href = link);
    if (document.readyState === 'complete') return hand();
    // Called while the page is still loading, Firefox stops loading it.
    window.addEventListener('load', hand, { once: true });
    return () => window.removeEventListener('load', hand);
  }, [link]);
  if (!link) return <Frame title={t('desk_none')} lead={t('desk_none_text')}><Btn kind="soft" size="l" to="/">{t('desk_here')}</Btn></Frame>;
  return (
    <Frame title={t(code ? 'desk_title' : 'desk_bad')} lead={code ? t('desk_text') : say(new ApiError(why!, 0))}>
      <a className="btn l" href={link}>{t('desk_btn')}</a>
      <p>{t('desk_close')}</p>
      {code && <p className="small muted">{t('desk_late')}</p>}
    </Frame>
  );
}
