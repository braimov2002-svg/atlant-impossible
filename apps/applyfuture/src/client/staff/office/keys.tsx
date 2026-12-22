// Keys copied from Google or Resend. The server tries them first and keeps only what works.
import { useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { api, ApiError } from '../../api';
import { useApp, useErrorText, useT } from '../../context';
import { useAction } from '../../data';
import { links } from '../../i18n/office';
import { confirm, toast, useUnsaved } from '../../ui/float';
import { Btn, ErrorLine, stopAtWrong } from '../../ui/kit';
import { renew } from './how';
import { LINKS, mailProven } from './troubles';

type What = 'mail' | 'google';

/** `wrong` answers a code of i18n/errors.ts for what cannot be right, so that nothing is sent for it. */
export function useKeys<K extends string>(what: What, wrong: Record<K, (v: string) => string | false>, done?: () => void) {
  const t = useT(links);
  const say = useErrorText();
  const { reload } = useApp();
  const { busy, error, run, clear } = useAction();
  const [typed, setTyped] = useState<Partial<Record<K, string>>>({});
  const [tried, setTried] = useState(false);
  useUnsaved(Object.values(typed).some(Boolean));
  const of = (k: K) => (typed[k] ?? '').trim();
  const send = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    flushSync(() => setTried(true));
    if (stopAtWrong(form)) return;
    void run(async () => {
      await api('PUT', `${LINKS}/${what}`, Object.fromEntries((Object.keys(wrong) as K[]).map((k) => [k, of(k)])));
      if (what === 'mail') mailProven();
      setTyped({});
      setTried(false);
      done?.();
      toast(t(`${what}_connected`));
      await renew(form);
      await reload();
    });
  };
  return {
    form: { noValidate: true, autoComplete: 'off', onSubmit: send },
    input: (k: K) => {
      const code = wrong[k](of(k));
      return {
        value: typed[k] ?? '', onChange: (v: string) => { if (error) clear(); setTyped({ ...typed, [k]: v }); }, error: tried && code && say(new ApiError(code, 400)),
        maxLength: 200, autoComplete: 'off', autoCapitalize: 'none', spellCheck: false,
      };
    },
    button: <><Btn type="submit" busy={busy}>{t('try')}</Btn><Refused error={error} /></>,
  };
}

/** In small the words of the service itself: somebody who knows it can tell more from them. */
export function Detail({ error }: { error: unknown }) {
  const t = useT(links);
  const text = error instanceof ApiError && error.data.detail;
  return typeof text === 'string' && text ? <p className="small muted of-any">{t('said', { text })}</p> : null;
}
const Refused = ({ error }: { error: unknown }) => (error ? <div className="stack g8"><ErrorLine error={error} /><Detail error={error} /></div> : null);

/** Takes off what was connected in the app. Keys that stand at Cloudflare are changed there. */
export function Drop({ what, own }: { what: What; own: boolean }) {
  const t = useT(links);
  const { reload } = useApp();
  const { busy, error, run } = useAction();
  const box = useRef<HTMLDivElement>(null);
  if (!own) return <p className="muted">{t('by_dev')}</p>;
  const drop = async () => {
    if (!(await confirm({ title: t(`${what}_drop_q`), text: t(`${what}_drop_text`), yes: t('drop_yes'), danger: true }))) return;
    void run(async () => {
      await api('DELETE', `${LINKS}/${what}`);
      toast(t('dropped'));
      await renew(box.current);
      await reload();
    });
  };
  return <div ref={box} className="stack g12 of-start"><Btn kind="danger" size="s" busy={busy} onClick={() => void drop()}>{t(`${what}_drop`)}</Btn><ErrorLine error={error} /></div>;
}
