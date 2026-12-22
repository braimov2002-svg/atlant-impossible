// Our first day: what to do before the first application comes.
import type { ReactNode } from 'react';
import type { CatalogHead, Dashboard, TeamMember } from '../../../shared/types';
import { useApp, useT } from '../../context';
import { useGet } from '../../data';
import { desk } from '../../i18n/desk';
import { useHead } from '../../matches';
import { site } from '../../phone';
import { Link } from '../../router';
import { Btn, CopyBtn, Section, Show } from '../../ui/kit';
import { Steps } from '../../ui/line';
import { DataPart } from './data';

interface Props { d: Dashboard; /** Once everything is set up. */ otherwise: ReactNode }

/** For an administrator, who sets everything up. */
export function FirstDay(p: Props) {
  const team = useGet<{ team: TeamMember[] }>('/admin/team');
  const head = useHead();
  return <Show q={team} lines={9}>{({ team: people }) => <Show q={head} lines={9}>{(h) => <Begin {...p} people={people.length} head={h} />}</Show>}</Show>;
}

function Begin({ d, otherwise, people, head }: Props & { people: number; head: CatalogHead }) {
  const t = useT(desk);
  const { org } = useApp();
  const seen = head.countries.reduce((n, k) => n + k.entered, 0);
  const steps = [
    { key: 'office', done: !!org.name && !!(org.phone || org.telegram || org.email), to: '/staff/office' },
    { key: 'team', done: people > 1, to: '/staff/team' },
    { key: 'data', done: seen > 0, to: '/staff/data' },
    { key: 'invite', done: !!d.students, to: '' },
  ] as const;
  type Step = (typeof steps)[number];
  const now = steps.find((s) => !s.done);
  if (!now) return otherwise;
  const text = ({ key }: Step) => t(`first_${key}_text`);
  return (
    <div className="dk-today">
      <section className="panel brand dk-answer">
        <h2 className="answer">{t(`first_${now.key}`)}</h2>
        <p className="lead">{text(now)}</p>
        {now.to ? <Btn size="l" to={now.to}>{t(`first_${now.key}_btn`)}</Btn> : <CopyBtn text={site()} kind="main">{t('first_invite_btn')}</CopyBtn>}
      </section>
      <div className="dk-first">
        <Section title={t('first')}>
          <Steps
            label={t('first')}
            steps={steps.map((s) => ({
              title: t(`first_${s.key}`), state: s.done ? 'done' : s === now ? 'now' : 'next',
              text: s.done ? (s.key === 'data' ? t('first_data_done', { n: seen }) : t('first_done')) : s !== now && <>{text(s)}<span className="dk-first-act">{s.to ? <Link className="link" to={s.to}>{t(`first_${s.key}_btn`)}</Link> : <CopyBtn text={site()}>{t('first_invite_btn')}</CopyBtn>}</span></>,
            }))}
          />
        </Section>
        <DataPart data={d.data} />
      </div>
    </div>
  );
}
