// How the student stands with this programme as the catalog has it today, and which of its facts nobody has
// confirmed: it is us who submit the application, so whatever is in doubt is looked up before that.
import { useCallback, useMemo } from 'react';
import { findAll, type Found } from '../../../shared/find';
import type { Check } from '../../../shared/judge';
import type { Profile } from '../../../shared/profile';
import type { AppDetail, StudentDetail } from '../../../shared/types';
import { useT } from '../../context';
import type { Query } from '../../data';
import { desk } from '../../i18n/desk';
import { useCatalog } from '../../matches';
import { useSay } from '../../say';
import { Checks, Origin, Steps, Verdict } from '../../ui/checks';
import { Btn, Fold, Icon, Section, Show } from '../../ui/kit';
import { isOurs } from './words';

export interface Stand {
  found: Found;
  /** The rules have looked at the start of this application. Where that has closed they speak of the next one. */
  same: boolean;
  /** Confirmed by nobody, or too long ago. Each way to show the language is a fact of its own. */
  doubts: Check[];
}

/** Where the facts of a university are compared with its pages. */
export const factsOf = (a: AppDetail) => `/staff/data/u/${a.university.id}`;

/** Their profile the way this application has it: its start, and the papers that are with it. */
const asApplied = (p: Profile, a: AppDetail): Profile => ({
  ...p,
  goals: { ...p.goals, term: a.term },
  extra: { ...p.extra, ready: a.items.filter((i) => i.state === 'verified' || i.state === 'uploaded').map((i) => i.type) },
});

/** null: students do not find this programme in the catalog. Once the application has gone to the university, nothing is read. */
export function useStand(a: AppDetail, read: Query<StudentDetail>): Query<Stand | null> {
  const cat = useCatalog(isOurs(a) ? [a.university.country] : []);
  const who = read.data;
  const data = useMemo(() => {
    if (!cat.data || !who) return undefined;
    const uni = cat.data.universities.find((u) => u.id === a.university.id);
    const found = uni && findAll({ ...cat.data, universities: [uni] }, asApplied(who.profile, a)).find((x) => x.base.code === a.program.code);
    if (!found) return null;
    const facts = found.checks.flatMap((c) => (c.ways?.length ? c.ways : [c]));
    return { found, same: (found.intake?.term ?? '') === a.term, doubts: facts.filter((c) => c.doubt || c.why === 'doubt') };
  }, [cat.data, who, a]);
  const error = data === undefined ? cat.error ?? read.error : null;
  const { reload: again } = cat;
  const { reload: rest } = read;
  return { data, error, loading: data === undefined && !error, reload: useCallback(async () => void (await Promise.all([again(), rest()])), [again, rest]) };
}

export function StandPart({ a, q }: { a: AppDetail; q: Query<Stand | null> }) {
  const t = useT(desk);
  return (
    <Section title={t('stand')} id="dk-stand">
      <Show q={q} lines={4}>
        {(s) => (s ? <Points a={a} s={s} /> : (
          <div className="stack g12">
            <p className="muted">{t('stand_gone')}</p>
            <div><Btn kind="line" size="s" to={factsOf(a)}>{t('stand_open')}</Btn></div>
          </div>
        ))}
      </Show>
    </Section>
  );
}

function Points({ a, s: { found, same, doubts } }: { a: AppDetail; s: Stand }) {
  const t = useT(desk);
  const say = useSay();
  const uni = found.university;
  const all = same ? found : { ...found, checks: found.checks.filter((c) => c.key !== 'window') };
  return (
    <div className="stack g20">
      {same && <Verdict j={found} />}
      {same && found.group !== 'a' && <Steps j={found} u={uni} staff />}
      {doubts.length > 0 && (
        <div className="dk-doubts">
          <p className="dk-mind"><Icon name="warning/fill" size={20} /><b>{t('doubt_n', { n: doubts.length })}</b></p>
          <ul>{doubts.map((c, i) => <li key={i}><span>{say.need(c, found, uni.country)}</span><Origin proof={c.proof} sources={uni.sources} term={c.key === 'window' ? found.intake?.term : undefined} /></li>)}</ul>
          <div><Btn kind="line" size="s" to={factsOf(a)}>{t('doubt_btn')}</Btn></div>
        </div>
      )}
      <Fold title={t('stand_all')}><Checks j={all} u={uni} staff /></Fold>
    </div>
  );
}
