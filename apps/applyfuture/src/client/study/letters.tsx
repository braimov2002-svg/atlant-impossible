// The three letters, and «not possible for now» as a quieter fourth: how many programmes stand where. They are the
// tabs of the list below them. Before anything is answered there are no numbers yet, only what each will mean.
import type { KeyboardEvent } from 'react';
import type { Group } from '../../shared/judge';
import { useSay } from '../say';
import { useT } from '../context';
import { study } from '../i18n/study';
import { GroupCount, GroupLetter } from '../ui/checks';
import { GROUPS } from './address';

/** The list the letters open. */
export const LIST = 'results';
export const tabOf = (g: Group) => `${LIST}-${g}`;

export function Letters({ counts, value, onChange }: { counts: Record<Group, number>; value: Group; onChange: (g: Group) => void }) {
  const t = useT(study);
  const say = useSay();
  /** Nothing was found at all: they stay where they are, or the page would jump while somebody types. */
  const still = !GROUPS.some((g) => counts[g]);
  /** One stop for the keyboard; the arrows go from one to the next. */
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const at = GROUPS.indexOf(value);
    const to = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: -1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = GROUPS[(to + GROUPS.length) % GROUPS.length];
    onChange(next);
    document.getElementById(tabOf(next))?.focus();
  };
  return (
    <div className="rs-letters">
      <div role="tablist" aria-label={t('groups')} onKeyDown={onKeyDown}>
        {GROUPS.map((g) => (
          <button key={g} id={tabOf(g)} type="button" role="tab" className={g} disabled={still} aria-selected={!still && g === value} aria-controls={LIST} tabIndex={g === value ? 0 : -1} onClick={() => onChange(g)}>
            <GroupLetter group={g} big={g !== 'no'} />
            <GroupCount className="rs-count" n={counts[g]} />
            <span className="rs-means">{say.t(g)}</span>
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
