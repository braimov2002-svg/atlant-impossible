// An answer has changed since it was begun, or the university asks for more now: better said before it is sent than after.
import { useMemo } from 'react';
import type { AppDetail } from '../../shared/types';
import { useT } from '../context';
import { applications } from '../i18n/applications';
import { useChancesIn, usePerson, useWhole } from '../matches';
import { useSay } from '../say';
import { Banner, Btn } from '../ui/kit';
import { cardOf } from './facts';

export function Unmet({ a }: { a: AppDetail }) {
  const t = useT(applications);
  const say = useSay();
  const { profile } = usePerson();
  const forThis = useMemo(() => ({ ...profile, goals: { ...profile.goals, term: a.term } }), [profile, a.term]);
  const found = useChancesIn(useWhole(a.university), forThis).all?.find((x) => x.base.code === a.program.code);
  // How the papers and the days stand this page says itself.
  const checks = found?.checks.filter((c) => (c.state === 'lack' || c.state === 'never') && c.key !== 'papers' && c.key !== 'window') ?? [];
  if (!found || !checks.length || found.group === 'a' || found.group === 'b') return null;
  return (
    <Banner tone="warn" title={t('unmet', { list: say.lacks({ ...found, checks }).join(', ') })} action={<Btn kind="line" size="s" to={cardOf(a)}>{t('sources')}</Btn>}>
      {t('unmet_text')}
    </Banner>
  );
}
