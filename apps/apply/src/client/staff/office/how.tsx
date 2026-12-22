// Steps to follow on somebody else's site, and the exact names to look for and to copy.
import { useRef, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { Connections } from '../../../shared/types';
import { api } from '../../api';
import { useApp, useT } from '../../context';
import { put, useAction } from '../../data';
import { links } from '../../i18n/office';
import { toast } from '../../ui/float';
import { Btn, CopyBtn, ErrorLine } from '../../ui/kit';
import { LINKS } from './troubles';

/** In the dictionary the names of buttons over there stand between **. */
const named = (s: string) => s.split('**').map((x, i) => (i % 2 ? <b key={i} translate="no">{x}</b> : x));

/** Whether it works, as a word with a shape, and one sentence about it. */
export const State = ({ tone, word, children }: { tone: 'ok' | 'off' | 'warn' | 'bad'; word: string; children: ReactNode }) => (
  <div className="of-state" tabIndex={-1}><span className={`mark ${tone}`}>{word}</span><p>{children}</p></div>
);
export const How = ({ children }: { children: ReactNode }) => <ol className="of-how">{children}</ol>;
export const Step = ({ say, children }: { say: string; children?: ReactNode }) => <li><p>{named(say)}</p>{children}</li>;
export const Said = ({ say }: { say: string }) => <p className="muted">{named(say)}</p>;

/**
 * Reads the connections anew after a change made at `from`. If the steps there have closed with it,
 * reading goes on at the answer, which stands above them.
 */
export async function renew(from: Element | null) {
  const part = from?.closest('section');
  const now = await api<Connections>('GET', LINKS);
  flushSync(() => put(LINKS, now));
  if (from?.isConnected) return now;
  const state = part?.querySelector<HTMLElement>('.of-state');
  state?.focus({ preventScroll: true });
  state?.scrollIntoView({ block: 'nearest' });
  return now;
}

/** To be put in over there exactly as it is. */
export function Value({ text }: { text: string }) {
  const t = useT(links);
  return <div className="of-value"><code translate="no">{text}</code><CopyBtn text={text} label={`${t('copy')}: ${text}`} /></div>;
}
export const Out = ({ to, children }: { to: string; children: ReactNode }) => <Btn kind="line" size="s" icon="arrow-up-right" href={to}>{children}</Btn>;

export const CLOUDFLARE = 'https://dash.cloudflare.com';
/** The keys of the app are kept at Cloudflare. Those made at the start are in a file of the owner's; `value` says where another one comes from. */
export function KeySteps({ names, value, works }: { names: string[]; value?: string; works: (c: Connections) => boolean }) {
  const t = useT(links);
  return (
    <>
      {!value && <Step say={t('cf_file')} />}
      <Step say={t('cf_open')}><Out to={CLOUDFLARE}>{t('cf_site')}</Out></Step>
      <Step say={t(names.length > 1 ? 'cf_names' : 'cf_name')}>
        {names.map((x) => <Value key={x} text={x} />)}
        {names.length === 1 && <p>{value ?? t('cf_value')}</p>}
      </Step>
      <Step say={t('cf_deploy')}><Look works={works} /></Step>
    </>
  );
}

/** Asks whether the change over there has arrived. An installed app has no button of the browser for that. */
export function Look({ works }: { works: (c: Connections) => boolean }) {
  const t = useT(links);
  const { reload } = useApp();
  const { busy, error, run } = useAction();
  const box = useRef<HTMLDivElement>(null);
  const look = () =>
    run(async () => {
      const now = await renew(box.current);
      await reload();
      toast(t(works(now) ? 'on' : 'cf_not_yet'), { tone: works(now) ? 'ok' : 'warn' });
    });
  return <div ref={box} className="stack g12 of-start"><Btn kind="soft" size="s" icon="arrow-clockwise" busy={busy} onClick={() => void look()}>{t('cf_check')}</Btn><ErrorLine error={error} /></div>;
}
