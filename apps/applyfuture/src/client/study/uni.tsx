// One university in the results: how it stands with this person, the programme that stands best, and the others of the
// same place folded below it.
import { type ReactNode, useId } from 'react';
import { metBefore, type Found } from '../../shared/find';
import { opensOn, type UniversityFound } from '../../shared/standing';
import { useT } from '../context';
import { study } from '../i18n/study';
import { Link } from '../router';
import { useSay } from '../say';
import { GroupLetter, Verdict } from '../ui/checks';
import { Flag, Fold, Icon, Tag } from '../ui/kit';
import { Tile } from '../ui/tile';
import { StandingMark, useStanding } from './lands';
import { useProgramPath } from './row';

export function UniRow({ u: { university: u, standing, best, more }, end }: { u: UniversityFound; /** A star. */ end?: ReactNode }) {
  const id = useId();
  const t = useT(study);
  const name = useStanding();
  const programPath = useProgramPath();
  const say = useSay();
  const { f: fmt } = say;
  const first = say.acts(best, u)[0];
  const fits: [string, string] = [say.t('why_fits'), say.fits(best, ['window']).join(', ')];
  const lines: [string, string][] =
    standing === 'no' ? [[say.t('why_not'), say.lacks(best).join(', ')]]
    // Whoever met it all last time hears that too: it says more than the waiting.
    : standing === 'missing' ? [...(metBefore(best) ? [fits] : []), [say.t('what_lacks'), say.lacks(best).join(', ')], [say.t('next_step'), first.title]]
    // The day it waits for stands beside the price.
    : [fits, [say.t('next_step'), first.title]];
  return (
    <li className="fr un">
      <Tile word={u.slug} size={56} plain={standing === 'no'} />
      <div className="fr-who">
        <Link className="fr-title" to={programPath(best)} aria-describedby={id}>{u.name}</Link>
        <span className="fr-where"><Flag country={u.country} />{u.city}, {fmt.country(u.country)}{u.demo && <Tag>DEMO</Tag>}</span>
      </div>
      <p className={`un-state ${standing}`}><StandingMark s={standing} />{standing === 'condition' ? say.verdict(best) : name(standing)}</p>
      <div className="un-best">
        <span id={id} className="fr-program">{fmt.text(best.program.name)}<GroupLetter group={best.group} /></span>
        <Terms f={best} />
      </div>
      <div className="fr-say">{lines.map(([label, text]) => text && <p key={label}><span>{label}:</span> {text}</p>)}</div>
      {more.length > 0 && (
        <div className="un-more">
          <Fold title={t('more_here', { n: more.length })}>
            <ul>
              {more.map((x) => (
                <li key={x.base.code}>
                  <Link className="link" to={programPath(x)}>{fmt.text(x.program.name)}</Link>
                  <Verdict j={x} />
                  <Terms f={x} />
                </li>
              ))}
            </ul>
          </Fold>
        </div>
      )}
      {end && <div className="fr-end">{end}</div>}
    </li>
  );
}

/** What a year costs, and the day that counts: until when applications are taken, or from when. */
function Terms({ f }: { f: Found }) {
  const t = useT(study);
  const say = useSay();
  const { f: fmt } = say;
  const open = f.checks.find((c) => c.key === 'window');
  const opens = opensOn(f);
  const days = open?.why === 'open' ? f.days : null;
  // Two weeks are little time for papers.
  const soon = days !== null && days <= 14;
  return (
    <span className="un-terms">
      {f.price ? <b className="tab-num">{say.price(f.price)}</b> : <span className="muted">{say.price(null)}</span>}
      {open && <span className={soon ? 'soon' : undefined}>{soon && <Icon name="clock-countdown" size={18} />}{opens ? t('opens_on', { day: fmt.day(opens) }) : fmt.upper(say.brief(open))}{days !== null && days <= 60 && `, ${fmt.inDays(days)}`}</span>}
    </span>
  );
}
