// At most three short questions, one at a time: first what their own words left open, then what decides most programmes
// of the level that is shown. Each one can be passed over, and the results below follow every answer.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Profile, Question } from '../../shared/profile';
import { withFacts, type Ask, type Fact } from '../../shared/tell';
import { decisive, type LevelWays } from '../../shared/ways';
import { settled } from '../answers/steps';
import { useErrorText, useT } from '../context';
import { common } from '../i18n/common';
import { way } from '../i18n/way';
import { toast } from '../ui/float';
import { Btn } from '../ui/kit';
import { changeOf, chipsOf } from './facts';
import { later } from './later';
import { settle, useLeft } from './store';
import type { MyWay } from './use';
import { isYesNo, useAskText } from './words';

export const Ordinary = later(() => import('./ordinary').then((m) => m.Ordinary));
export const MOST = 3;
/** A certificate, the studies and the level change everything: what was said of them unclearly is cleared up in any case. */
const BASIC: Question[] = ['certs', 'education', 'level'];

export interface Item { question: Question; ask?: Ask; /** How many programmes wait for the answer. */ n: number }
/** Nothing is known yet (somebody has only said what they are aiming for): then these lead on. */
const START: Question[] = ['education', 'level'];
const blank = (level: LevelWays | undefined, counted: Profile) => !level && !chipsOf(counted).length;
/** How many programmes wait for each answer. */
const waiting = (level: LevelWays | undefined, counted: Profile) => {
  const open = level ? decisive([level], counted, 99) : [];
  return { open, n: (q: Question) => open.find((x) => x.question === q)?.programs ?? 0 };
};
/** What is worth asking next. What is unclear and decides nothing is not asked; the page says that it was not counted. */
export function nextItem(asks: Ask[], done: readonly string[], level: LevelWays | undefined, me: Pick<MyWay, 'counted'>): Item | null {
  if (done.length >= MOST) return null;
  const { open, n } = waiting(level, me.counted);
  const none = blank(level, me.counted);
  const all: (Item & { weight: number })[] = [
    ...asks.map((ask) => ({ question: ask.question, ask, n: n(ask.question), weight: BASIC.includes(ask.question) ? 1e6 : none ? 1 : n(ask.question) + 0.5 * Number(n(ask.question) > 0) })),
    ...(none ? START.filter((q) => !done.includes(q)).map((question, i) => ({ question, n: 0, weight: 0.5 - i / 10 })) : []),
    ...open.filter((x) => !done.includes(x.question)).map((x) => ({ question: x.question, n: x.programs, weight: x.programs })),
  ];
  return all.filter((x) => x.weight > 0).sort((a, b) => b.weight - a.weight)[0] ?? null;
}

/** What was said unclearly and is not going to be asked: the page names it, for it counts nowhere. */
export function leftOut(asks: Ask[], done: readonly string[], level: LevelWays | undefined, me: Pick<MyWay, 'counted'>): Ask[] {
  if (done.length >= MOST) return asks;
  // While the programmes are still being counted, nobody knows what will be asked.
  if (!level) return [];
  const { n } = waiting(level, me.counted);
  return asks.filter((a) => !BASIC.includes(a.question) && !n(a.question));
}

export function Asks({ me, level }: { me: MyWay; level: LevelWays | undefined }) {
  const t = useT(way);
  const left = useLeft();
  const next = useMemo(() => nextItem(left.asks, left.done, level, me), [left.asks, left.done, level, me.counted]); // eslint-disable-line react-hooks/exhaustive-deps
  // The question that is being answered stays until they go on, although it is open no longer.
  const [held, setHeld] = useState<{ at: string; item: Item } | null>(null);
  const at = `${left.round} ${left.done.length}`;
  const item = held?.at === at ? held.item : me.busy ? null : next;
  useEffect(() => {
    if (item && held?.at !== at) setHeld({ at, item });
  }, [item, at, held]);
  // An answer being given just now is not left out, although it decides nothing more.
  const out = leftOut(left.asks, left.done, level, me).filter((a) => a !== item?.ask);
  return (
    <>
      {item && <One key={at} item={item} me={me} nth={left.done.length + 1} />}
      {out.length > 0 && <p className="wy-hint wy-out">{t('not_taken', { list: out.map((a) => `«${a.from.text}»`).join(', ') })}</p>}
    </>
  );
}

function One({ item: { question, ask, n }, me, nth }: { item: Item; me: MyWay; nth: number }) {
  const t = useT(way);
  const c = useT(common);
  const errorText = useErrorText();
  const { title, option } = useAskText();
  const box = useRef<HTMLElement>(null);
  const [plain, setPlain] = useState(!ask?.options.length);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    // Whoever has pressed «next» goes on here with the keyboard too.
    if (nth > 1) box.current?.focus({ preventScroll: true });
  }, [nth]);
  useEffect(() => {
    if (plain && ask?.options.length) box.current?.focus({ preventScroll: true });
  }, [plain]); // eslint-disable-line react-hooks/exhaustive-deps
  const on = () => settle(question, ask);
  async function take(x: Fact) {
    setBusy(true);
    try {
      await me.tell(changeOf(me.profile, withFacts([x], me.profile)));
      on();
    } catch (e) {
      setBusy(false);
      toast(errorText(e), { tone: 'bad' });
    }
  }
  const no = ask && (isYesNo(ask) || (ask.why === 'have_or_want' && ask.options.length === 1));
  const exam = ask?.test;
  const said = settled(me.profile, question);
  return (
    <section className="wy-ask panel" ref={box} tabIndex={-1} aria-label={t('ask_head', { n: nth, m: MOST })}>
      <p className="wy-hint">{t('ask_head', { n: nth, m: MOST })}{n > 0 && <>. {t('ask_many', { n })}</>}</p>
      {ask && <p>{t('ask_said', { x: ask.from.text })}</p>}
      {ask && !plain ? (
        <>
          <h3 className="h2">{title(ask)}</h3>
          <div className="wy-options">
            {ask.options.map((x, i) => <Btn key={i} kind="line" disabled={busy} onClick={() => void take(x)}>{option(ask, x)}</Btn>)}
            <Btn kind="line" disabled={busy} onClick={() => (no ? on() : setPlain(true))}>{no ? t('ask_no') : ask.why === 'other_certs' ? c('yes') : t('ask_other')}</Btn>
          </div>
          <div><Btn kind="quiet" onClick={on}>{t('ask_skip')}</Btn></div>
        </>
      ) : (
        <>
          <Ordinary q={question} me={me} test={exam} />
          <div className="wy-do"><Btn kind={said ? 'main' : 'soft'} onClick={on}>{t(said ? 'ask_next' : 'ask_skip')}</Btn></div>
        </>
      )}
    </section>
  );
}
