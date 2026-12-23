// Checked, or no time is left for that, and now it is up to the student: how to submit the application at the university's own door. First the day,
// then the steps; the next one stands open, the others are a press away.
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { daysBetween, tashkentToday } from '../../shared/dates';
import { useApp, useFmt } from '../context';
import { Btn, Fold, Icon } from '../ui/kit';
import { smooth, useMedia } from '../ui/media';
import { Panel, type Frame } from './panel';
import type { PaperActs } from './papers';
import { useSteps, type StepKey } from './steps';
import { useTicks } from './ticks';
import { useWords, whereOf } from './words';
import '../css/guide.css';

type Props = Omit<Frame, 'sure'> & { acts: Pick<PaperActs, 'open'> };

export function SubmitGuide({ acts, ...frame }: Props) {
  const { a, ask } = frame;
  const t = useWords()(a);
  const f = useFmt();
  const { online } = useApp();
  const today = tashkentToday();
  const { url } = a.apply;
  const left = a.close_on ? daysBetween(today, a.close_on) : -1;
  const day = f.day(a.close_on);
  const sent = () => frame.tell('sent');
  const steps = <Steps {...{ a, acts, ask, sent }} />;

  if (a.close_on && a.close_sure && left < 0) {
    return (
      <div className="gd">
        <Panel {...frame} bare title={t('over_big', { day })} text={t('over_text')}>
          <div className="ap-do">
            <Btn size="l" icon="check" disabled={!online} onClick={sent}>{t('sent_btn')}</Btn>
            {url && <Btn size="l" kind="line" icon="globe-simple" href={url}>{t('open_page')}</Btn>}
            <Btn size="l" kind="line" icon="chat-circle-text" onClick={ask}>{t('ask')}</Btn>
          </div>
          {!online && <p>{t('online_only')}</p>}
        </Panel>
        <div className="gd-late"><Fold title={t('over_steps')}>{steps}</Fold></div>
      </div>
    );
  }
  // A day that is only expected and has passed says nothing any more.
  const known = left >= 0;
  const near = known && a.close_sure && left < 2;
  const rounds = a.full_program.intakes.filter((i) => i.term === a.term);
  const opens = (rounds.find((i) => i.close === a.close_on) ?? rounds[0])?.open;
  const title = !known ? t('by_soon') : near && !left ? t('by_today') : t(a.close_sure ? 'by' : 'by_about', { day });
  const text = [
    a.status === 'submitted' ? t('lead_early', { where: whereOf(t, a) }) : t(`lead_${a.program.method || 'open'}`), known && a.program.method === 'post' && t('post_note'), opens && opens > today && t('opens_note', { day: f.day(opens) }),
    !known ? t('no_day_note') : !a.close_sure ? t('about_note') : near && t('hurry_note'),
  ];
  return (
    <div className="gd">
      <Panel {...frame} bare title={<>{title} {known && <span className="gd-left">{near ? t(left ? 'left_tomorrow' : 'left_today') : f.until(a.close_on!)}</span>}</>} text={text.filter(Boolean).join(' ')} />
      {steps}
    </div>
  );
}

/** Not checked yet, and little time is left: the same steps for those who will not wait for us. */
export function Ahead({ a, acts, ask, tell, open }: Pick<Props, 'a' | 'acts' | 'ask' | 'tell'> & { open: boolean }) {
  const t = useWords()(a);
  return <div className="gd gd-late" id="ap-ahead"><Fold title={t('ahead')} open={open}><Steps {...{ a, acts, ask }} sent={() => tell('sent')} narrow /></Fold></div>;
}

/** `sent` asks for the day and the number, and marks it. `narrow`: there is no room beside the steps. */
function Steps({ a, acts, ask, sent, narrow }: Pick<Props, 'a' | 'acts' | 'ask'> & { sent: () => void; narrow?: boolean }) {
  const t = useWords()(a);
  const { online } = useApp();
  const beside = useMedia('(min-width: 1280px)') && !narrow;
  const done = useTicks(`steps ${a.id}`);
  /** The step they opened themselves; '' closes them all. */
  const [picked, pick] = useState<StepKey | ''>();
  const titles = useRef(new Map<StepKey, HTMLButtonElement>());
  const column = useStaying();
  const steps = useSteps({ a, acts, ask, sent, beside, tick: (key) => tick(key, true) });
  const last = steps.length - 1;
  const next = steps.find((s, i) => i === last || !done.has(s.key))!.key;
  const now = picked ?? next;

  /** On to the next one, and to what lies ready for it. */
  const tick = (key: StepKey, on: boolean) => {
    flushSync(() => {
      done.tick(key, on);
      pick(undefined);
    });
    if (on) show(steps.find((s, i) => i === last || (s.key !== key && !done.has(s.key)))!.key);
  };
  const show = (key: StepKey) => {
    const title = titles.current.get(key);
    title?.focus({ preventScroll: true });
    if (beside) return document.getElementById(`gd-${key}`)?.scrollIntoView({ block: 'nearest', behavior: smooth() });
    const top = title?.getBoundingClientRect().top ?? 0;
    // What can be seen well already stays where it is.
    if (top < 60 || top > window.innerHeight * 0.6) title?.scrollIntoView({ behavior: smooth() });
  };

  return (
    <div className={`gd-body ${beside ? 'gd-two' : ''}`}>
      <div className="gd-steps" ref={column}>
        <ol className="gd-list">
          {steps.map((s, i) => {
            const open = s.key === now;
            const ticked = i < last && done.has(s.key);
            const dot = <span aria-hidden="true">{ticked ? <Icon name="check" size={18} /> : i + 1}</span>;
            return (
              <li key={s.key} className={`${ticked ? 'done' : s.key === next ? 'now' : ''} ${open ? 'open' : ''}`} aria-current={s.key === next ? 'step' : undefined}>
                {i === last ? <span className="gd-dot">{dot}</span> : (
                  <label className="gd-dot"><input type="checkbox" checked={ticked} onChange={(e) => tick(s.key, e.target.checked)} aria-label={t('tick_of', { step: s.title })} />{dot}</label>
                )}
                <h3 className={open ? 'h2' : 'h3'}>
                  <button
                    type="button" aria-expanded={open} ref={(el) => void (el ? titles.current.set(s.key, el) : titles.current.delete(s.key))}
                    onClick={() => { flushSync(() => pick(open ? '' : s.key)); if (!open) show(s.key); }}
                  >
                    {s.title}
                  </button>
                </h3>
                {open && (
                  <div className="gd-in">
                    {s.says.map((x, n) => x && (typeof x === 'string' ? <p key={n} className="prose">{x}</p> : <div key={n}>{x}</div>))}
                    {!beside && s.ready && <>{s.does}<div className="gd-ready">{s.ready}</div></>}
                    <div className="ap-do">{(beside || !s.ready) && s.does}{!ticked && s.end}</div>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
        <div className="gd-end">
          {now !== steps[last].key && <Btn kind="line" icon="check" disabled={!online} onClick={sent}>{t('sent_btn')}</Btn>}
          {now !== steps[last].key && !online && <p className="muted small">{t('online_only')}</p>}
          <p className="gd-lock"><Icon name="lock-simple" /><span>{t(a.program.method === 'email' || a.program.method === 'post' ? 'lock_mail' : 'lock')}</span></p>
          <p className="muted small">{t('ticks_here')}</p>
        </div>
      </div>
      {beside && <div className="stack g32">{steps.map((s) => s.ready && <div key={s.key} id={`gd-${s.key}`}>{s.ready}</div>)}</div>}
    </div>
  );
}

/** Tells the styles how high it is: only so can it stay in view, with its end when it is higher than the window. */
function useStaying() {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const watch = new ResizeObserver(([x]) => el.current?.style.setProperty('--h', `${x.borderBoxSize[0].blockSize}px`));
    if (el.current) watch.observe(el.current);
    return () => watch.disconnect();
  }, []);
  return el;
}
