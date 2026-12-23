// The three letters with how many programmes stand at each: on the first page, where they move with the answers,
// and on a student's home page. Each leads to its own list; the lists themselves are in the results.
import type { Results } from '../../shared/find';
import '../css/letters.css';
import { Link } from '../router';
import { useSay } from '../say';
import { GroupCount, GroupLetter } from '../ui/checks';

const THREE = ['a', 'b', 'c'] as const;

export function Letters({ found, blank, tall, busy }: {
  /** Left out while they are being counted. */
  found: Results | undefined;
  /** The last answer is not counted yet. */
  busy?: boolean;
  /** There is nothing to count: only what each of them means. */
  blank?: boolean;
  /** On a computer one below the other, with what each of them means. */
  tall?: boolean;
}) {
  const { t } = useSay();
  return (
    <ul className={`ls${tall ? ' tall' : ''}${blank ? ' blank' : ''}`} aria-busy={busy || (!found && !blank)}>
      {THREE.map((g) => {
        const n = found?.groups[g].length;
        const inside = (
          <>
            <GroupLetter group={g} big />
            <b className="ls-name">{t(g)}</b>
            <span className="ls-text">{t(`${g}_text`)}</span>
            {!blank && <GroupCount className="ls-n" n={n} />}
          </>
        );
        return <li key={g}>{n && !blank ? <Link className="ls-one" to={`/study?group=${g}`}>{inside}</Link> : <div className="ls-one">{inside}</div>}</li>;
      })}
    </ul>
  );
}
