// "Can I get in?", point by point: what the official page asks for, how it stands, where it is written,
// and what to do next. The sentences come from say.ts; the list, the card, an application and our staff
// all show them with the pieces of this file.
import type { ReactNode } from 'react';
import type { Fact, Proof, Source, University } from '../../shared/catalog';
import type { Check, Group, Judged, State } from '../../shared/judge';
import type { Question } from '../../shared/profile';
import { askFor, named, useSay } from '../say';
import { Link } from '../router';
import type { IconName } from './icons';
import { Btn, Icon } from './kit';

const LETTER: Record<Group, ReactNode> = { a: 'A', b: 'B', c: 'C', no: <Icon name="minus" size={16} /> };
/** The letter of the group on its colour. The words always stand beside it. */
export const GroupLetter = ({ group, big }: { group: Group; big?: boolean }) => <span className={`letter ${group}${big ? ' big' : ''}`} aria-hidden="true">{LETTER[group]}</span>;
/** "A You can apply now", "B Through an interview", "C 2 steps left" */
export function Verdict({ j, big }: { j: Pick<Judged, 'group' | 'via' | 'steps'>; big?: boolean }) {
  const say = useSay();
  return <span className={`verdict${big ? ' big' : ''}`}><GroupLetter group={j.group} big={big} />{say.verdict(j)}</span>;
}

/** Where a fact comes from: a link to the page, and the day somebody last looked. */
export function Origin({ proof, sources, term }: { proof: Proof | null | undefined; sources: Source[]; term?: Fact['term'] }) {
  const { text, state, href, link } = useSay().told(proof, sources, term);
  return (
    <span className={`origin ${state}`}>
      {href && <a href={href} target="_blank" rel="noreferrer">{link}<Icon name="arrow-up-right" size={14} /></a>}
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
}
/** Every requirement, met or not. That the list is complete, and the institution recognised, is worth a line only where it is in doubt. */
export function Checks({ j, u, unsure, blank, staff }: ChecksProps) {
  const say = useSay();
  const { t } = say;
  const point = (c: Check, key: string | number, name: string, more?: ReactNode, origin = true) => {
    // The calendar and what nobody has determined are the same for everybody.
    const plain = blank && c.key !== 'window' && c.why !== 'doubt';
    const have = plain ? '' : say.have(c, unsure);
    // A condition of no usual kind has taken its name from the note.
    const note = c.key === 'other' ? named(say.f.text(c.note))[1] : say.f.text(c.note);
    // There is time enough for these papers, but they are not there: nothing to put a tick at.
    const prepare = c.why === 'to_prepare';
    return (
      <li key={key} className={plain ? 'plain' : prepare ? 'prepare' : c.state}>
        <span className="check-dot">{!plain && <Icon name={prepare ? 'files' : LOOK[c.state]} size={16} />}</span>
        <span className="check-body">
          <b>{name}{!plain && !prepare && <span className="sr">, {t(c.state)}</span>}</b>
          {c.soft && <span className="check-have">{say.f.upper(t('soft'))}</span>}
          {note && <span className="check-note">{note}</span>}
          {have && <span className="check-have">{have}</span>}
          {!plain && !staff && c.question && <Link className="link" to={askFor(c.question)}>{t(`q_${c.question}`)}</Link>}
          {more}
          {origin && c.proof && c.why !== 'doubt' && <Origin proof={c.proof} sources={u.sources} />}
          {origin && c.proof && c.why === 'doubt' && c.proof.src >= 0 && u.sources[c.proof.src] && (
            <span className="origin"><a href={u.sources[c.proof.src].url} target="_blank" rel="noreferrer">{say.told(c.proof, u.sources).link}<Icon name="arrow-up-right" size={14} /></a></span>
          )}
        </span>
      </li>
    );
  };
  const shown = j.checks.filter((c) => (c.key !== 'complete' && c.key !== 'accreditation') || c.state !== 'met');
  return (
    <ul className="checks" aria-label={t('list')}>
      {shown.map((c, i) => {
        const ways = c.key === 'language' ? c.ways ?? [] : [];
        if (ways.length < 2) return point(c, i, say.need(c, j, u.country));
        // Several ways lead in: they stand together, the nearest first, each with its own page.
        return point({ ...c, why: 'fine', question: undefined, proof: null, note: undefined }, i, t('n_language'), (
          <>
            <span className="check-have">{t('or_ways')}</span>
            <ul className="checks inner">{ways.map((w, n) => point(w, n, say.way(w)))}</ul>
          </>
        ));
      })}
    </ul>
  );
}

/** What is left to do, the most useful first. `apply` puts the page's own button in place of that step. */
export function Steps({ j, u, apply, staff }: { j: Judged; u: University; apply?: ReactNode; staff?: boolean }) {
  const say = useSay();
  return (
    <ol className="todo">
      {say.acts(j, u).map((a, i) => (
        <li key={i}>
          <span className="todo-body">
            <b>{a.title}</b>
            {a.text && <span className="check-have">{a.text}</span>}
            {a.kind === 'apply' ? apply : staff && a.kind === 'tell' ? null : a.to ? <Btn kind="soft" size="s" to={a.to}>{a.label}</Btn> : a.href ? <Btn kind="line" size="s" icon="arrow-up-right" href={a.href}>{a.label}</Btn> : null}
          </span>
        </li>
      ))}
    </ol>
  );
}
