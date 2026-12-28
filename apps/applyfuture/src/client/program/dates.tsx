// When: every round one can still make, and what is not published yet.
import type { ReactNode } from 'react';
import type { Intake } from '../../shared/catalog';
import { addDays } from '../../shared/dates';
import type { Found } from '../../shared/find';
import { byPost, isOpen, isSilent } from '../../shared/rounds';
import { useFmt, useT } from '../context';
import { program as words } from '../i18n/program';
import { isUnseenIntake, useSay } from '../say';
import { Origin } from '../ui/checks';
import { Facts, Icon } from '../ui/kit';
import { Part } from './part';

/** Those that are over are left out: nobody can do anything with them any more. */
export const roundsOf = (intakes: Intake[], today: string) =>
  intakes.filter((i) => isOpen(i, today)).sort((a, b) => a.term.localeCompare(b.term) || (a.close ?? '9999').localeCompare(b.close ?? '9999'));

export function Dates({ x, today }: { x: Found; today: string }) {
  const t = useT(words);
  const say = useSay();
  const f = useFmt();
  const { university: u, program: p } = x;
  const rounds = roundsOf(p.intakes, today);
  const day = (d: string | null | undefined): ReactNode => (d ? f.day(d) : <span className="pg-open">{t('not_published')}</span>);
  const now = x.checks.find((c) => c.key === 'window');
  const close = (i: Intake): ReactNode =>
    !i.close ? (i.rolling ? t('no_last_day') : day(null)) : (
      <span className="pg-value">
        <span>{f.day(i.close)}</span>
        {/* Far away, the number of days says nothing. */}
        {i.close >= today && i.close <= addDays(today, 60) && <small className={i.close <= addDays(today, 14) ? 'pg-old' : undefined}>{f.upper(f.until(i.close))}</small>}
      </span>
    );
  return (
    <Part id="dates" title={t('dates')} brief={!now || now.why === 'no_dates' ? t('not_published') : f.upper(say.brief(now))}>
      {rounds.length > 0 ? (
        <ul className="pg-rounds">
          {rounds.map((i, n) => (
            <li key={n}>
              <h3 className="h3">{t('round', { term: f.term(i.term) })}</h3>
              {/* One sentence says as much as five empty lines. */}
              {isSilent(i) ? <p className="muted">{isUnseenIntake(i) ? `${say.t('h_dates_unchecked')}.` : t('round_silent')}</p> : (
                <Facts items={[
                  [t('d_open'), !(i.rolling && !i.open) && day(i.open)],
                  [t(i.soft && i.close ? 'd_soft' : 'd_close'), close(i)],
                  // Where scans are enough there is no such day to wait for.
                  [t(i.postmark ? 'd_posted' : 'd_docs'), (i.docs_by || byPost(p)) && day(i.docs_by)],
                  [t('d_result'), day(i.result)],
                  [t('d_start'), i.start ? f.day(i.start) : <span className="pg-open">{f.upper(t('start_month', { term: f.term(i.term) }))}</span>],
                ]} />
              )}
              {i.note && <p className="small pg-after">{f.text(i.note)}</p>}
              <p className="pg-after">{isUnseenIntake(i)
                ? <span className="origin"><a href={say.told(i.proof, u.sources).href ?? u.website} target="_blank" rel="noreferrer">{say.t('source')}<Icon name="arrow-up-right" size={14} /></a></span>
                : <Origin proof={i.proof} sources={u.sources} term={i.term} />}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="pg-hint">{p.intakes.length > 0 && `${t('rounds_over')} `}{say.t('h_no_dates')}.</p>
      )}
    </Part>
  );
}
