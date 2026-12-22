// The numbers A, B and C, which move with every answer: beside the questions on a computer, above the
// menu on a phone. Where there is nothing to count yet it says so instead.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { results, wishesOf, type Found } from '../../shared/find';
import type { Group } from '../../shared/judge';
import { QUESTIONS } from '../../shared/profile';
import { useFmt, useT } from '../context';
import { answers } from '../i18n/answers';
import { judge } from '../i18n/judge';
import { useChances } from '../matches';
import { useDraft } from '../profile/draft';
import { awaited } from '../study/countries';
import { GroupLetter } from '../ui/checks';
import { Btn, IconBtn } from '../ui/kit';
import { answered, askedBy, NOTHING, type Asked } from './steps';
import '../css/answers.css';

const LETTERS = ['a', 'b', 'c'] as const;
export interface Tally {
  /** `empty`: no institution at all. `soon`: none yet in any of the countries that are wished for. */
  is: 'loading' | 'failed' | 'empty' | 'soon' | 'there';
  groups: Record<Group, Found[]>;
  /** The names of those countries. */
  soon: string;
  /** Nothing has been answered: whatever the numbers say, they say nothing about anybody yet. */
  blank: boolean;
  asked: Asked;
  reload: () => Promise<void>;
}
const NONE: Tally['groups'] = { a: [], b: [], c: [], no: [] };
export function useTally(): Tally {
  // Half a number that is being typed is counted as the one before.
  const { sure: p } = useDraft();
  const { all, catalog, error, reload } = useChances(p);
  const f = useFmt();
  return useMemo(() => {
    const none = { groups: NONE, soon: '', blank: !QUESTIONS.some((q) => answered(p, q)), asked: NOTHING, reload };
    if (!all || !catalog) return { ...none, is: error ? 'failed' : 'loading' };
    if (!all.length) return { ...none, is: 'empty' };
    const { countries } = p.goals;
    const here = new Set(catalog.countries.filter((k) => !awaited(k)).map((k) => k.code));
    if (countries.length && !countries.some((c) => here.has(c))) return { ...none, is: 'soon', soon: countries.map(f.country).join(', ') };
    return { ...none, is: 'there', groups: results(all, wishesOf(p)).groups, asked: askedBy(all, p) };
  }, [all, catalog, error, reload, p, f]);
}

/** What stood there for a moment without a change: a screen reader need not hear every number on the way. */
function useCalm(text: string) {
  const [calm, setCalm] = useState(text);
  useEffect(() => {
    const id = setTimeout(setCalm, 1200, text);
    return () => clearTimeout(id);
  }, [text]);
  return calm;
}
/** All of it in one sentence, for whoever does not see it. Once on a page. */
function Spoken({ tally: { is, groups: g, soon } }: { tally: Tally }) {
  const t = useT(answers);
  const text = is === 'there' ? t('tally_sr', { a: g.a.length, b: g.b.length, c: g.c.length }) : is === 'empty' ? t('empty') : is === 'soon' ? `${t('none_there')}. ${t('none_there_text', { names: soon })}` : is === 'failed' ? `${t('tally_failed')}. ${t('tally_failed_text')}` : '';
  return <p className="sr" role="status">{useCalm(text)}</p>;
}
/** The number of one letter. A new one comes in anew: the eye finds what has changed. */
function N({ tally: { is, groups }, g }: { tally: Tally; g: Group }) {
  const f = useFmt();
  const n = is === 'loading' ? '–' : f.num(groups[g].length);
  return <b key={n} className="an-n">{n}</b>;
}

/** The three numbers alone, in one line; nothing where there is nothing to count. */
export function Three({ tally }: { tally: Tally }) {
  const say = useT(judge);
  if (tally.is !== 'there' && tally.is !== 'loading') return null;
  return <ul className="an-three" aria-busy={tally.is === 'loading'}>{LETTERS.map((g) => <li key={g}><GroupLetter group={g} /><N tally={tally} g={g} /><span className="sr">{say(g)}</span></li>)}</ul>;
}

/** Beside the questions. */
export function TallyPanel({ tally, brief, action, children }: { tally: Tally; /** The numbers in one line, without a word on each letter. */ brief?: boolean; /** The way on. */ action?: ReactNode; children?: ReactNode }) {
  const { is, groups: { a, b, c, no }, soon, blank, reload } = tally;
  const n = a.length + b.length + c.length;
  const nothing = !n && !no.length;
  const t = useT(answers);
  const say = useT(judge);
  const word = (title: string, text: string) => <div className="stack g4"><p><b>{title}</b></p><p className="small muted">{text}</p></div>;
  return (
    <section className="panel an-panel">
      <h2 className="h3">{t('tally')}</h2>
      <Spoken tally={tally} />
      {brief ? <Three tally={tally} /> : (is === 'there' || is === 'loading') && (
        <ul className="an-rows" aria-busy={is === 'loading'}>
          {LETTERS.map((g) => <li key={g}><GroupLetter group={g} /><N tally={tally} g={g} /><span>{say(g)}</span></li>)}
        </ul>
      )}
      {is === 'there' && (!brief || nothing) && <p className="small muted">{nothing ? t('tally_none') : blank ? t('tally_blank', { n: n + no.length }) : no.length ? t('tally_no', { n: no.length }) : t('tally_moves')}</p>}
      {is === 'empty' && word(t('empty'), t('empty_text'))}
      {is === 'soon' && word(t('none_there'), t('none_there_text', { names: soon }))}
      {is === 'failed' && <>{word(t('tally_failed'), t('tally_failed_text'))}<div className="cluster"><Btn kind="line" size="s" icon="arrow-clockwise" onClick={() => void reload()}>{t('retry')}</Btn></div></>}
      {action}
      {children}
    </section>
  );
}

/** Above the menu, in one line. */
export function TallyBar({ tally, action, children }: { tally: Tally; action: ReactNode; /** What went wrong stands above the numbers. */ children?: ReactNode }) {
  const { is, reload } = tally;
  const t = useT(answers);
  return (
    <aside className="an-bar" aria-label={t('tally')}>
      <Spoken tally={tally} />
      {children}
      <div className="an-line">
        <Three tally={tally} />
        {is === 'empty' && <p className="an-word">{t('empty')}</p>}
        {is === 'soon' && <p className="an-word">{t('none_there')}</p>}
        {is === 'failed' && <><p className="an-word">{t('tally_failed')}</p><IconBtn icon="arrow-clockwise" label={t('retry')} onClick={() => void reload()} /></>}
        {action}
      </div>
    </aside>
  );
}
