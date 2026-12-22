// The post of the app: through a Gmail of its own, or from its own domain through Resend.
import { useState } from 'react';
import type { Connections } from '../../../shared/types';
import { wrongEmail } from '../../account/form';
import { api, ApiError } from '../../api';
import { useErrorText, useFmt, useMe, useT } from '../../context';
import { invalidate, useAction } from '../../data';
import { links } from '../../i18n/office';
import { Banner, Btn, Choice, ErrorLine, Fold, Input } from '../../ui/kit';
import { How, Out, State, Step, Value } from './how';
import { Detail, Drop, useKeys } from './keys';
import { LINKS, mailProven } from './troubles';

/** What a test letter brought, and when; `why` if it did not go out. */
type Answer = { at: string; why?: ApiError };
const at = () => new Date().toISOString().slice(0, 19).replace('T', ' ');

export function Mail({ c, refused }: { c: Connections['mail']; /** When the service last sent us away. */ refused: string | null }) {
  const t = useT(links);
  const f = useFmt();
  const me = useMe();
  const say = useErrorText();
  const { busy, error, run } = useAction();
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [times, setTimes] = useState(0);
  // Before a connection is kept, the server has sent a test letter over it.
  const connected = () => {
    setAnswer({ at: at() });
    setTimes(times + 1);
  };
  if (!c.on) {
    return (
      <>
        <State tone="off" word={t('off')}>{t('mail_off')}</State>
        <Fold title={t('how')}><Connect done={connected} /></Fold>
      </>
    );
  }
  const test = () =>
    run(async () => {
      try {
        await api('POST', '/admin/mail-test');
        mailProven();
        setAnswer({ at: at() });
      } catch (why) {
        if (!(why instanceof ApiError) || !['mail_refused', 'mail_failed'].includes(why.code)) throw why;
        setAnswer({ at: at(), why });
      } finally {
        invalidate(LINKS);
      }
    });
  const why = answer?.why;
  // The last letter tells more than an older notice.
  const since = answer ? why?.code === 'mail_refused' && answer.at : refused;
  return (
    <>
      <div className="stack g8" role="status">
        {since
          ? <State tone="bad" word={t('mail_bad')}>{t(c.via === 'gmail' ? 'mail_bad_text' : 'mail_bad_key', { day: f.moment(since) })}</State>
          : why ? <State tone="bad" word={t('mail_bad')}>{say(why)}</State>
          : <State tone="ok" word={t('on')}>{t('mail_on', { from: /<(.+)>/.exec(c.from)?.[1] ?? c.from })}</State>}
        <Detail error={why} />
      </div>
      {c.full && !since && <p>{t('mail_full')}</p>}
      {c.queued > 0 && <p className="muted">{t(since ? 'mail_waiting' : 'mail_queued', { n: c.queued })}</p>}
      {c.failed > 0 && <p className="muted">{t('mail_failed', { n: c.failed })}</p>}
      <div className="stack g12">
        <div><Btn kind="line" size="s" icon="paper-plane-tilt" busy={busy} onClick={() => void test()}>{t('mail_test')}</Btn></div>
        <div role="status">{answer && !why && <Banner tone="ok">{t('mail_tested', { email: me.email })}</Banner>}</div>
        <ErrorLine error={error} />
      </div>
      {/* A new one: open while something is wrong, closed again once it is put right. */}
      <Fold key={`${!!since} ${times}`} title={t(since ? 'again' : 'change')} open={!!since}>
        <div className="stack g24">{c.own && <Connect via={c.via} done={connected} />}<Drop what="mail" own={c.own} /></div>
      </Fold>
    </>
  );
}

function Connect({ via, done }: { via?: Connections['mail']['via']; done: () => void }) {
  const t = useT(links);
  const [way, setWay] = useState<'gmail' | 'resend'>(via === 'resend' ? 'resend' : 'gmail');
  return (
    <div className="stack g24">
      <Choice label={t('mail_way')} hint={t(`way_${way}_is`)} value={way} onChange={setWay} options={(['gmail', 'resend'] as const).map((value) => ({ value, label: t(`way_${value}`) }))} />
      {/* Both stay: a look at the other way loses nothing that was typed. */}
      <div hidden={way !== 'gmail'}><Gmail done={done} /></div>
      <div hidden={way !== 'resend'}><Resend done={done} /></div>
    </div>
  );
}

function Gmail({ done }: { done: () => void }) {
  const t = useT(links);
  const me = useMe();
  const { form, input, button } = useKeys('mail', {
    user: wrongEmail,
    // Google shows it in groups of four letters.
    password: (v) => !/^[a-z]{16}$/i.test(v.replace(/\s/g, '')) && 'invalid:gmail_password',
  }, done);
  return (
    <form {...form}>
      <How>
        <Step say={t('gm_1')} />
        <Step say={t('gm_2')}><Out to="https://myaccount.google.com/signinoptions/twosv">{t('open_twosv')}</Out></Step>
        <Step say={t('gm_3')}><Value text="ApplyFuture" /><Out to="https://myaccount.google.com/apppasswords">{t('open_app_pass')}</Out><p>{t('gm_3_after')}</p></Step>
        <Step say={t('gm_4', { email: me.email })}>
          <Input label={t('gm_user')} type="email" placeholder="applyfuture.uz@gmail.com" {...input('user')} />
          <Input label={t('gm_password')} placeholder="abcd efgh ijkl mnop" {...input('password')} />
          {button}
        </Step>
      </How>
    </form>
  );
}

function Resend({ done }: { done: () => void }) {
  const t = useT(links);
  const me = useMe();
  const { form, input, button } = useKeys('mail', { key: (v) => !/^re_\w+$/.test(v) && 'invalid:mail_key', from: wrongEmail }, done);
  return (
    <form {...form}>
      <How>
        <Step say={t('re_1')}><Out to="https://resend.com">{t('open_site', { site: 'Resend' })}</Out></Step>
        <Step say={t('re_2')} />
        <Step say={t('re_3')} />
        <Step say={t('re_4', { email: me.email })}>
          <Input label={t('re_key')} hint={t('re_key_hint')} {...input('key')} />
          <Input label={t('re_from')} hint={t('re_from_hint')} type="email" {...input('from')} />
          {button}
        </Step>
      </How>
    </form>
  );
}
