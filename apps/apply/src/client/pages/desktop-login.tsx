import { useEffect } from 'react';
import { Frame } from '../account/frame';
import { useT } from '../context';
import { account } from '../i18n/account';
import { useRoute } from '../router';
import { Btn } from '../ui/kit';

/** The last stop in the ordinary browser: hands the sign-in over to our program (apps/apply-desktop). */
export default function DesktopLogin() {
  const t = useT(account);
  const code = useRoute().query.get('code');
  const link = code && `atlant-apply://login?code=${encodeURIComponent(code)}`;
  useEffect(() => {
    if (link) location.href = link;
  }, [link]);
  if (!link) return <Frame title={t('desk_none')} lead={t('desk_none_text')}><Btn kind="soft" size="l" to="/">{t('desk_here')}</Btn></Frame>;
  return (
    <Frame title={t('desk_title')} lead={t('desk_text')}>
      <a className="btn l" href={link}>{t('desk_btn')}</a>
      <p>{t('desk_close')}</p>
      <p className="small muted">{t('desk_late')}</p>
    </Frame>
  );
}
