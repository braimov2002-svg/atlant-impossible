import { useEffect, useState } from 'react';
import { Frame } from '../account/frame';
import { api, ApiError } from '../api';
import type { PageProps } from '../app';
import { useApp, useErrorText, useMe, useT } from '../context';
import { useAction } from '../data';
import { account } from '../i18n/account';
import { go, Link } from '../router';
import { Btn, ErrorLine, Spinner } from '../ui/kit';

/** The link works once; drawing the page twice must not use it twice. */
const asked = new Map<string, Promise<unknown>>();
const confirmed = (token: string) => asked.get(token) ?? asked.set(token, api('POST', '/auth/verify', { token })).get(token)!;

export default function Verify({ params: { token } }: PageProps) {
  const { features, reload, signOut } = useApp();
  const me = useMe();
  const t = useT(account);
  const say = useErrorText();
  const [state, setState] = useState<'busy' | 'done' | ApiError>('busy');
  const again = useAction();
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (state !== 'busy') return;
    confirmed(token).then(
      () => (setState('done'), void reload()),
      (e: ApiError) => (asked.delete(token), setState(e)),
    );
  }, [state, token, reload]);

  const onwards = <Btn size="l" to="/">{t('go_home')}</Btn>;
  if (state === 'busy') return <Frame title={t('verify_busy')}><Spinner size={40} /></Frame>;
  // The link was opened a second time, or the address was confirmed in another way.
  if (state === 'done' || (state.code === 'link_expired' && me.email_verified)) return <Frame title={t('verify_title')} lead={t('verify_text')}>{onwards}</Frame>;
  // Somebody else is signed in here: the owner of the address signs in and comes back to the link.
  if (state.code === 'other_account') {
    const leave = async () => {
      await signOut();
      await go(`/login?next=${encodeURIComponent(`/verify/${token}`)}`);
    };
    return <Frame title={t('verify_failed')} lead={say(state)}><Btn size="l" icon="sign-out" onClick={() => void leave()}>{t('sign_out')}</Btn></Frame>;
  }
  if (state.code !== 'link_expired') {
    return <Frame title={t('verify_failed')} lead={say(state)}><Btn size="l" icon="arrow-clockwise" onClick={() => setState('busy')}>{t('retry')}</Btn></Frame>;
  }
  if (sent) return <Frame title={t('sent_title')} lead={t('verify_sent', { email: me.email })}>{onwards}</Frame>;
  return (
    <Frame title={t('old_title')} lead={t('verify_old')}>
      {features.mail ? (
        <>
          <Btn size="l" busy={again.busy} onClick={() => void again.run(async () => (await api('POST', '/auth/verify/send'), setSent(true)))}>{t('verify_again')}</Btn>
          <ErrorLine error={again.error} />
          <Link className="link ac-link" to="/">{t('go_home')}</Link>
        </>
      ) : onwards}
    </Frame>
  );
}
