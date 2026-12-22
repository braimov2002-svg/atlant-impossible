// What comes after an answer: the way into the university, or to the others.
import { NO_FILTER, results, wishesOf, type Found } from '../../shared/find';
import type { Profile } from '../../shared/profile';
import type { AppDetail, AppRow } from '../../shared/types';
import { useT } from '../context';
import { useGet } from '../data';
import { applications } from '../i18n/applications';
import { useChances } from '../matches';
import { Link } from '../router';
import { useSay } from '../say';
import { FoundList, FoundRow } from '../study/row';
import { Estimate, Section } from '../ui/kit';
import { Steps } from '../ui/line';
import { useItemName } from './papers';

const MANY = 3;
/** The best programme of each other institution: first what they said they want, then the same level anywhere. */
function pick(all: Found[], profile: Profile, known: Set<number>): Found[] {
  const wishes = wishesOf(profile);
  const lists = [wishes, { ...NO_FILTER, levels: wishes.levels }].map((f) => results(all, f).groups);
  const one = new Map<number, Found>();
  // Without anything open to them, what is nearest: it says which step is missing.
  for (const groups of [lists.flatMap((g) => [g.a, g.b]), lists.map((g) => g.c)]) {
    for (const f of groups.flat()) if (!known.has(f.university.id) && !one.has(f.university.id)) one.set(f.university.id, f);
    if (one.size) break;
  }
  return [...one.values()].slice(0, MANY);
}

/** Three that would take the student as things stand, or are the nearest to it; none of them has had an application yet. */
export function Others() {
  const t = useT(applications);
  const say = useSay();
  const { all, profile, told } = useChances();
  const apps = useGet<{ applications: AppRow[] }>('/applications').data?.applications;
  if (!all || !apps || !told) return null;
  const list = pick(all, profile, new Set(apps.map((a) => a.university.id)));
  if (!list.length) return null;
  return (
    <Section title={list[0].group === 'c' ? say.t('c') : t('fits')} action={<Link className="link nowrap" to="/study">{t('show_all')}</Link>}>
      <FoundList>{list.map((f) => <FoundRow key={f.university.id} f={f} />)}</FoundList>
      <Estimate />
    </Section>
  );
}

/** After a place is taken: only what holds everywhere, no country's visa rules. */
export function Afterwards({ a }: { a: AppDetail }) {
  const t = useT(applications);
  const name = useItemName();
  const wanted = a.items.filter((i) => i.after || (i.required && i.later && !i.doc_id));
  const steps = ['wait', 'pay', 'docs', 'visa'] as const;
  return (
    <Section title={t('after')}>
      <Steps
        label={t('after')}
        steps={steps.map((k, i) => ({ title: t(`after_${k}`), text: k === 'docs' && wanted.length ? t('after_docs_list', { docs: wanted.map((x) => name(x)).join(', ') }) : t(`after_${k}_text`), state: i ? 'next' : 'now' }))}
      />
    </Section>
  );
}
