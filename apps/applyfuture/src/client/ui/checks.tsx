// "Can I get in?", point by point: what the official page asks for, how it stands, where it is written,
// and what to do next. The sentences come from say.ts; the list, the card, an application and our staff
// all show them with the pieces of this file.
import type { ReactNode } from 'react';
import type { Fact, Proof, Source, University } from '../../shared/catalog';
import type { Check, Group, Judged, State } from '../../shared/judge';
import type { Question } from '../../shared/profile';
import { useFmt } from '../context';
import { askFor, named, useSay } from '../say';
import { Link } from '../router';
import type { IconName } from './icons';
import { Btn, Fold, Icon } from './kit';

const LETTER: Record<Group, ReactNode> = { a: 'A', b: 'B', c: 'C', no: <Icon name="minus" size={16} /> };
/** How many programmes stand at a letter. A new number comes in from below: that is how one sees which of them an answer has moved. */
export function GroupCount({ n, className }: { /** Left out while it is being counted. */ n: number | undefined; className: string }) {
  const f = useFmt();
  return <span className={`letter-n ${className}`}>{n === undefined ? <span className="skeleton" /> : <span key={n}>{f.num(n)}</span>}</span>;
}
/** The letter of the group on its colour. The words always stand beside it. */
export const GroupLetter = ({ group, big }: { group: Group; big?: boolean }) => <span className={`letter ${group}${big ? ' big' : ''}`} aria-hidden="true">{LETTER[group]}</span>;
/** "A You can apply now", "B Through an interview", "C 2 steps left" */
export function Verdict({ j, big }: { j: Pick<Judged, 'group' | 'via' | 'steps'>; big?: boolean }) {
  const say = useSay();
  return <span className={`verdict${big ? ' big' : ''}`}><GroupLetter group={j.group} big={big} />{say.verdict(j)}</span>;
}

/** Where a fact comes from: a link to the page, and the day somebody last looked. */
export function Origin({ proof, sources, term, named }: { proof: Proof | null | undefined; sources: Source[]; term?: Fact['term']; /** It need not be the page of whom it is about: its title stands there. */ named?: boolean }) {
  const { text, state, href, link } = useSay().told(proof, sources, term);
  return (
    <span className={`origin ${state}`}>
      {href && <a href={href} target="_blank" rel="noreferrer">{(named && sources[proof!.src]?.title) || link}<Icon name="arrow-up-right" size={14} /></a>}
      <span>{text}</span>
    </span>
  );
}

const LOOK: Record<State, IconName> = { met: 'check', way: 'swap', ask: 'question', lack: 'x', never: 'prohibit' };
type Where = Pick<University, 'sources' | 'country'>;
export interface ChecksProps {
  j: Judged;
  u: Where;
  /** What they have answered with «I don't know». */
  unsure?: Question[];
  /** Nobody has answered anything yet: then only the requirements stand here, without a verdict on each. */
  blank?: boolean;
  /** Our staff read about a student: nothing here for them to answer. */
  staff?: boolean;
  /** Takes what the person says of a condition in words; undefined: they take their answer back. */
  onFit?: (seal: string, fits: boolean | undefined) => void;
}
/** That the list is complete, and the institution recognised, is worth a line only where it is in doubt. */
export const shownOf = (j: Judged) => j.checks.filter((c) => (c.key !== 'complete' && c.key !== 'accreditation') || c.state !== 'met');
/** Every requirement, met or not. */
export function Checks({ j, u, unsure, blank, staff, onFit }: ChecksProps) {
  const say = useSay();
  const { t } = say;
  /** Whoever answers with the keyboard stays in the same place, although the buttons there are others now. */
  const fit = (seal: string, fits?: boolean) => {
    onFit!(seal, fits);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-fit="${seal}"] > button`)?.focus({ preventScroll: true }));
  };
  const point = (c: Check, key: string | number, name: string, more?: ReactNode, origin = true) => {
    // The calendar and what nobody has determined are the same for everybody.
    // And what is only recommended in words asks for nothing.
    const plain = (blank && c.key !== 'window' && c.why !== 'doubt') || (c.soft && c.why === 'note');
    const asks = !plain && !!onFit && !!c.seal && !c.soft;
    const open = asks && (c.why === 'note' || c.why === 'cert_course' || c.why === 'onsite');
    const there = c.why === 'onsite';
    const have = plain || (open && c.why === 'note') ? '' : say.have(c, unsure);
    // A condition of no usual kind has taken its name from the note.
    const note = c.key === 'other' ? named(say.f.text(c.note))[1] : say.f.text(c.note);
    // There is time enough for these papers, but they are not there: nothing to put a tick at.
    const prepare = c.why === 'to_prepare';
    return (
      <li key={key} className={plain ? 'plain' : prepare ? 'prepare' : c.state}>
        <span className="check-dot">{!plain && <Icon name={prepare ? 'files' : c.why === 'last' ? 'clock' : LOOK[c.state]} size={16} />}</span>
        <span className="check-body">
          <b>{name}{!plain && !prepare && <span className="sr">, {t(c.why === 'last' ? 'last' : c.state)}</span>}</b>
          {c.soft && <span className="check-have">{say.f.upper(t('soft'))}</span>}
          {note && <span className="check-note">{note}</span>}
          {have && <span className="check-have">{have}</span>}
          {!plain && !staff && c.question && <Link className="link" to={askFor(c.question)}>{t(`q_${c.question}`)}</Link>}
          {asks && (
            <span className="check-fit" data-fit={c.seal}>
              {open ? (
                <>
                  <span>{t(there ? 'there_ask' : 'fit_ask')}</span>
                  <Btn kind="soft" size="s" onClick={() => fit(c.seal!, true)}>{t(there ? 'there_yes' : 'fit_yes')}</Btn>
                  <Btn kind="line" size="s" onClick={() => fit(c.seal!, false)}>{t('fit_no')}</Btn>
                </>
              ) : <button type="button" className="link" onClick={() => fit(c.seal!)}>{t('fit_change')}</button>}
            </span>
          )}
          {more}
          {origin && c.proof && c.why !== 'doubt' && <Origin proof={c.proof} sources={u.sources} />}
          {origin && c.proof && c.why === 'doubt' && c.proof.src >= 0 && u.sources[c.proof.src] && (
            <span className="origin"><a href={u.sources[c.proof.src].url} target="_blank" rel="noreferrer">{say.told(c.proof, u.sources).link}<Icon name="arrow-up-right" size={14} /></a></span>
          )}
        </span>
      </li>
    );
  };
  return (
    <ul className="checks" aria-label={t('list')}>
      {shownOf(j).map((c, i) => {
        const ways = c.ways ?? [];
        if (ways.length < 2) return point(c, i, say.need(c, j, u.country));
        // Several ways lead in: they stand together, the nearest first, each with its own page. Whoever has one needs no other.
        const has = blank || c.state !== 'met' ? ways : ways.filter((w) => w.state === 'met');
        const other = ways.filter((w) => !has.includes(w));
        const list = (some: Check[]) => <ul className="checks inner">{some.map((w, n) => point(w, n, c.key === 'language' ? say.way(w) : say.need(w, j, u.country)))}</ul>;
        return point({ ...c, key: 'language', why: 'fine', question: undefined, proof: null, note: undefined, seal: undefined }, i, t(c.key === 'language' ? 'n_language' : 'n_group'), (
          <>
            <span className="check-have">{t('or_ways')}</span>
            {list(has)}
            {other.length > 0 && <Fold title={t('more_ways', { n: other.length })}>{list(other)}</Fold>}
          </>
        ));
      })}
    </ul>
  );
}

/**
 * What is left to do, the most useful first. `apply` puts the page's own button in place of that step, and `onRead`
 * leads to the conditions where they stand on the same page.
 */
export function Steps({ j, u, apply, staff, onRead }: { j: Judged; u: University; apply?: ReactNode; staff?: boolean; onRead?: () => void }) {
  const say = useSay();
  return (
    <ol className="todo">
      {say.acts(j, u).map((a, i) => (
        <li key={i}>
          <span className="todo-body">
            <b>{a.title}</b>
            {a.text && <span className="check-have">{a.text}</span>}
            {a.kind === 'apply' ? apply : a.kind === 'read' && onRead ? <Btn kind="soft" size="s" onClick={onRead}>{say.t('t_answer')}</Btn> : staff && a.kind === 'tell' ? null : a.to ? <Btn kind="soft" size="s" to={a.to}>{a.label}</Btn> : a.href ? <Btn kind="line" size="s" href={a.href}>{a.label}</Btn> : null}
          </span>
        </li>
      ))}
    </ol>
  );
}
