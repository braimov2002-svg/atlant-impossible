// What comes after an answer: the way into the university, or to the others.
import { tashkentToday } from '../../shared/dates';
import { closeOf } from '../../shared/match';
import type { AppDetail, AppRow } from '../../shared/types';
import { useFmt, useT } from '../context';
import { useGet } from '../data';
import { applications } from '../i18n/applications';
import { useMatches } from '../matches';
import { Link } from '../router';
import { Estimate, Flag, Row, Rows, Section, Signal } from '../ui/kit';
import { Steps } from '../ui/line';
import { Tile } from '../ui/tile';
import { useItemName } from './papers';

/** Three that would take the student as things stand, none of which has had an application yet. */
export function Others() {
  const t = useT(applications);
  const f = useFmt();
  const { list } = useMatches();
  const apps = useGet<{ applications: AppRow[] }>('/applications').data?.applications;
  if (!list || !apps) return null;
  const known = new Set(apps.map((a) => a.university.id));
  const open = list.filter((m) => !known.has(m.university.id) && ['safe', 'good', 'hard'].includes(m.best.ev.verdict)).slice(0, 3);
  if (!open.length) return null;
  const today = tashkentToday();
  return (
    <Section title={t('rejected_next')} action={<Link className="link nowrap" to="/universities">{t('show_all')}</Link>}>
      <Rows>
        {open.map(({ university: u, best: { program, ev } }) => {
          const close = closeOf(ev.intake, today);
          return (
            <Row
              key={u.id} to={`/u/${u.slug}`} lead={<Tile word={u.slug} size={56} />} title={u.name} end={<span className="ap-chance"><Signal verdict={ev.verdict} /></span>}
              sub={<><Flag country={u.country} /> {[u.city, program.level === 'foundation' && f.level('foundation').toLowerCase(), close && t(ev.intake!.sure ? 'until' : 'until_about', { day: f.day(close) })].filter(Boolean).join(', ')}</>}
            />
          );
        })}
      </Rows>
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
