// The three letters, and «not possible for now» as a quieter fourth: what each of them means, and how many programmes
// have it. A press leaves only these in the list below, a second one takes it off again.
import type { Group } from '../../shared/judge';
import { useT } from '../context';
import { study } from '../i18n/study';
import { useSay } from '../say';
import { GroupCount, GroupLetter } from '../ui/checks';
import { GROUPS } from './address';

/** The list of the page. */
export const LIST = 'results';

export function Letters({ counts, value, onChange }: { counts: Record<Group, number>; value: Group | ''; onChange: (g: Group | null) => void }) {
  const t = useT(study);
  const say = useSay();
  return (
    <div className="rs-letters">
      <p className="small muted" id="rs-by">{t('groups')}</p>
      <div role="group" aria-labelledby="rs-by">
        {GROUPS.map((g) => (
          // One that has nothing stays in place: it says what the others are not.
          <button key={g} id={`${LIST}-${g}`} type="button" className={g} disabled={!counts[g] && g !== value} aria-pressed={g === value} onClick={() => onChange(g === value ? null : g)}>
            <GroupLetter group={g} />
            <span className="rs-means">{g === 'c' ? t('c_here') : say.t(g)}</span>
            <GroupCount className="rs-count" n={counts[g]} />
          </button>
        ))}
      </div>
    </div>
  );
}

/** The letters without numbers, for somebody who has not answered anything yet. */
export function Legend() {
  const say = useSay();
  return (
    <ul className="rs-legend">
      {(['a', 'b', 'c'] as const).map((g) => <li key={g}><GroupLetter group={g} big /><b>{say.t(g)}</b></li>)}
    </ul>
  );
}
