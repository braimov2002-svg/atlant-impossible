// One programme in a list: where it is, how it stands with this person and why, what it costs, until when.
// The results, the first page, an institution's page and the pages of our staff all show it this way.
import { useId, type ReactNode } from 'react';
import { metBefore, type Found } from '../../shared/find';
import { useGiven } from '../given';
import { useSay } from '../say';
import { Link } from '../router';
import { Verdict } from '../ui/checks';
import { Flag, Icon, Tag } from '../ui/kit';
import { Tile } from '../ui/tile';
import '../css/study.css';

export const programPath = (f: Pick<Found, 'university' | 'base'>) => `/u/${f.university.slug}/${f.base.code}`;
/** The same where the page that shows the results leads elsewhere. */
export const useProgramPath = () => useGiven()?.program ?? programPath;

export interface FoundRowProps {
  f: Found;
  /** Nobody has answered anything yet: then there is no letter, only what is the same for everybody. */
  plain?: boolean;
  /** On the page of the institution itself: the programme is the title, and the rest needs no saying. */
  inside?: boolean;
  /** What stands at the end of the line: a star, a button. */
  end?: ReactNode;
}
export function FoundRow({ f, plain, inside, end }: FoundRowProps) {
  const id = useId();
  const say = useSay();
  const { t, f: fmt } = say;
  const u = f.university;
  const pathOf = useProgramPath();
  const name = fmt.text(f.program.name);
  const open = f.checks.find((c) => c.key === 'window');
  const ways = f.checks.find((c) => c.key === 'language')?.ways ?? [];
  // Beside «open until», and not beside the day on which it opens, or a later start after a course.
  const days = open?.why === 'open' ? f.days : null;
  // Two weeks are little time for papers.
  const soon = days !== null && days <= 14;
  const first = say.acts(f, u)[0];
  const lines: [string, string][] = plain
    ? [[t('n_language'), say.asks(ways)]]
    : f.group === 'c'
      // Whoever met it all last time has nothing to do but wait: that they did says more than the waiting.
      ? [...(metBefore(f) ? [[t('why_fits'), say.fits(f).join(', ')] as [string, string]] : []), [t('what_lacks'), say.lacks(f).join(', ')], [t('next_step'), metBefore(f) ? '' : first.title]]
      : f.group === 'no'
        ? [[t('why_not'), say.lacks(f).join(', ')]]
        : [[t('why_fits'), say.fits(f, ['window']).join(', ')], [t('next_step'), first.kind === 'papers' ? first.title : '']];
  return (
    <li className={`fr${inside ? ' inside' : ''}`}>
      {!inside && <Tile word={u.slug} size={56} plain={!plain && f.group === 'no'} />}
      <div className="fr-who">
        {/* The link covers the whole line; what stands at its end lies above it. */}
        <Link className="fr-title" to={pathOf(f)} aria-describedby={inside ? undefined : id}>{inside ? name : u.name}</Link>
        {!inside && <span id={id} className="fr-program">{name}{u.demo && <Tag>DEMO</Tag>}</span>}
        {!inside && <span className="fr-where"><Flag country={u.country} />{u.city}, {fmt.country(u.country)}</span>}
      </div>
      <div className="fr-terms">
        {f.price ? <b className="tab-num">{say.price(f.price)}</b> : <span className="muted">{say.price(null)}</span>}
        {open && <span className={soon ? 'soon' : undefined}>{soon && <Icon name="clock-countdown" size={18} />}{fmt.upper(say.brief(open))}{days !== null && days <= 60 && `, ${fmt.inDays(days)}`}</span>}
      </div>
      <div className="fr-say">
        {!plain && <Verdict j={f} />}
        {lines.map(([label, text]) => text && <p key={label}><span>{label}:</span> {text}</p>)}
      </div>
      {end && <div className="fr-end">{end}</div>}
    </li>
  );
}

/** The list around the rows: they take their form from its width, wherever it stands. */
export const FoundList = ({ children, label }: { children: ReactNode; label?: string }) => <ul className="fr-list" aria-label={label}>{children}</ul>;
