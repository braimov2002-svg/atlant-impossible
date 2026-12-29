// Telling about oneself and getting the whole way: the field, what was understood, up to three questions, the result.
// The first page for visitors and a student's home page both begin with it.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { HeldPapers } from '../choose/keep';
import { ChoiceBar, usePicks } from '../choose/pick';
import { useApp, useT } from '../context';
import { common } from '../i18n/common';
import { way } from '../i18n/way';
import { Banner, Btn, ErrorLine, Icon, Skeleton } from '../ui/kit';
import { Asks, Ordinary } from './asks';
import { Fix, Known, Wishes } from './known';
import { Result } from './result';
import { useLeft } from './store';
import { TellBox } from './tell';
import type { MyWay } from './use';
import { useSaid } from './words';
import '../css/answers.css';
import '../css/way.css';

export { useMyWay, type MyWay } from './use';

/** Leads there with the eyes and with the keyboard. */
export function goTo(to: HTMLElement | null | undefined): void {
  to?.focus({ preventScroll: true });
  to?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
/** Once the page has nothing else to do. Safari cannot tell. */
function whenIdle(run: () => void): () => void {
  if (!window.requestIdleCallback) {
    const timer = setTimeout(run, 1500);
    return () => clearTimeout(timer);
  }
  const id = requestIdleCallback(run, { timeout: 3000 });
  return () => cancelIdleCallback(id);
}

export function WholeWay({ me, children }: { me: MyWay; /** Stands above the field while nothing has been told. */ children?: ReactNode }) {
  const t = useT(way);
  const c = useT(common);
  const { user } = useApp();
  const left = useLeft();
  const some = me.chips.length > 0;
  const picks = usePicks();
  const { levels } = me;
  const level = levels?.find((l) => l.level === left.level) ?? levels?.[0];
  /** Only what is unclear, or what they aim for: there is nothing to count yet, but it was read. */
  const only = !some && (left.asks.length > 0 || left.without.length > 0);
  const head = useRef<HTMLHeadingElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const result = useRef<HTMLHeadingElement>(null);
  const said = useSaid();
  // What is new stands below the field: the page goes there once it is drawn.
  const [arrive, setArrive] = useState(0);
  useEffect(() => {
    if (!arrive) return;
    goTo(head.current ?? box.current?.querySelector<HTMLElement>('.wy-only, .wy-ask'));
  }, [arrive]);
  // The questions and corrections come with a press: fetched now, they are there without a connection too.
  const told = some || only;
  useEffect(() => {
    if (told) return whenIdle(() => { Ordinary.ready(); Fix.ready(); });
  }, [told]);
  const field = <TellBox key="field" me={me} onTold={() => setArrive((n) => n + 1)} />;
  const asks = told && <Asks me={me} level={level} />;
  return (
    // Whoever begins to write is asked something next: the question then comes together with the result, and pushes nothing down.
    <div className={`wy${some ? ' told' : ''}`} ref={box} onFocus={Ordinary.ready}>
      {!some && children}
      {some && <Known me={me} head={head} onForget={() => requestAnimationFrame(() => box.current?.querySelector('textarea')?.focus())} />}
      {some && level && (
        <p className="wy-short"><span>{level.universities ? said(level) : t('none')}</span> <button type="button" className="link" onClick={() => goTo(result.current)}><Icon name="list" size={18} />{t('to_result')}</button></p>
      )}
      {field}
      {only && <section className="wy-only" tabIndex={-1} aria-label={t('known')}><Wishes me={me} /><p>{t('wish_more')}</p></section>}
      <HeldPapers />
      {asks}
      {some && (
        me.failed && !levels
          ? <div className="wy-failed"><ErrorLine error={me.failed} /><Btn kind="line" icon="arrow-clockwise" onClick={() => void me.reload()}>{c('retry')}</Btn></div>
          : !levels || !level
            ? levels ? <Banner title={t('first_day')}>{t('first_day_text')}</Banner> : <div role="status" aria-label={t('counting')}><Skeleton lines={6} /></div>
            : <Result {...{ me, levels, level }} head={result} />
      )}
      {some && (
        <div className="wy-exact">
          <div><h3 className="h2">{t('exact')}</h3><p className="wy-hint">{t('exact_text')}</p></div>
          <div className="wy-do"><Btn kind="line" to="/study/answers">{t('exact_go')}</Btn><Btn kind={user ? 'line' : 'soft'} to="/study">{t('see_all')}</Btn></div>
        </div>
      )}
      {picks && <ChoiceBar />}
    </div>
  );
}
