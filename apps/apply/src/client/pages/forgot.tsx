import { Contacts } from '../account/contacts';
import { atDesk, useForm, useKept, useWay, wrongEmail } from '../account/form';
import { Frame } from '../account/frame';
import { Google } from '../account/google';
import { api } from '../api';
import { useApp, useT } from '../context';
import { account } from '../i18n/account';
import { Link, setQuery, useRoute } from '../router';
import { toast } from '../ui/float';
import { Btn, ErrorLine, Input, Section } from '../ui/kit';

export default function Forgot() {
  const { features, org } = useApp();
  const t = useT(account);
  const { next, to } = useWay();
  const { query } = useRoute();
  const [email, setEmail] = useKept('email');
  // In the address: whoever goes to the mailbox and comes back finds this page as it was.
  const sent = query.has('sent') && !wrongEmail(email);
  const f = useForm({ email: wrongEmail(email) }, async () => {
    await api('POST', '/auth/forgot', { email });
    if (sent) toast(t('sent_done'));
    setQuery({ sent: sent ? 'again' : '1' });
  });
  const back = <Link className="link ac-link" to={to('/login')}>{t('back_in')}</Link>;
  const ask = t(org.phone || org.telegram || org.email ? 'forgot_ask' : 'forgot_ask_none');

  if (!features.mail) {
    // Nothing can be mailed: our staff make the link.
    return (
      <Frame title={t('forgot_title')} lead={ask}>
        <Contacts />
        {features.google && <><p>{t('forgot_google')}</p><Google next={next} /></>}
        {back}
      </Frame>
    );
  }
  if (sent) {
    return (
      <Frame title={t('sent_title')} lead={t('sent_text', { email: email.trim() })}>
        <p>{t('sent_spam')}</p>
        <form {...f.form}>
          <ErrorLine error={f.rest} />
          <div className="cluster"><Btn type="submit" kind="soft" busy={f.busy}>{t('sent_again')}</Btn><Btn kind="quiet" onClick={() => setQuery({ sent: null })}>{t('sent_other')}</Btn></div>
        </form>
        {/* The server does not say when it has sent enough of them for now: another way has to stand here. */}
        {query.get('sent') === 'again' && <Section title={t('sent_none')}><div className="stack g12"><p>{ask}</p><Contacts /></div></Section>}
        {back}
      </Frame>
    );
  }
  return (
    <Frame title={t('forgot_title')} lead={t('forgot_text')}>
      <form {...f.form}>
        <Input name="email" label={t('email')} type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={200} value={email} onChange={f.edit(setEmail)} error={f.error('email')} autoFocus={atDesk()} />
        <ErrorLine error={f.rest} />
        <Btn type="submit" size="l" full busy={f.busy}>{t('forgot_btn')}</Btn>
      </form>
      {features.google && <><p>{t('forgot_google')}</p><Google next={next} /></>}
      {back}
    </Frame>
  );
}
