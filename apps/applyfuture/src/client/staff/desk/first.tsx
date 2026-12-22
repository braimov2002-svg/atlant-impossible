// The agency's first day: what to do before the first application comes.
import { useState, type ReactNode } from 'react';
import { site } from '../../phone';
import { tashkentToday } from '../../../shared/dates';
import type { CatalogUniversity, TeamMember } from '../../../shared/types';
import { useApp, useFmt, useT } from '../../context';
import { useGet } from '../../data';
import { desk } from '../../i18n/desk';
import { useCatalog } from '../../matches';
import { Link } from '../../router';
import { Btn, CopyBtn, Row, Rows, Section, Show } from '../../ui/kit';
import { Steps } from '../../ui/line';
import { Tile } from '../../ui/tile';
import { CompareSheet } from './uni';

interface Props { students: number; /** Once everything is set up. */ otherwise: ReactNode }

export function FirstDay(p: Props) {
  const team = useGet<{ team: TeamMember[] }>('/admin/team');
  const catalog = useCatalog();
  return <Show q={team} lines={9}>{({ team: people }) => <Show q={catalog} lines={9}>{({ universities }) => <Begin {...p} people={people.length} unis={universities} />}</Show>}</Show>;
}

/** The same day for whoever does not set up the agency. */
export function FirstDayStaff() {
  const t = useT(desk);
  const open = (useCatalog().data?.universities ?? []).filter((u) => !u.checked_by);
  return (
    <div className="dk-first">
      <section className="dk-answer dk-calm">
        <h2 className="answer">{t('none_all')}</h2>
        <p className="lead">{t('none_all_text')}{open.length > 0 && ` ${t('first_meanwhile')}`}</p>
      </section>
      <Soonest list={open} />
    </div>
  );
}

function Begin({ students, otherwise, people, unis }: Props & { people: number; unis: CatalogUniversity[] }) {
  const t = useT(desk);
  const { org } = useApp();
  const open = unis.filter((u) => !u.checked_by);
  const steps = [
    { key: 'agency', done: !!org.name && !!(org.phone || org.telegram || org.email), to: '/staff/agency' },
    { key: 'team', done: people > 1, to: '/staff/team' },
    { key: 'unis', done: !open.length, to: '/staff/catalog' },
    { key: 'invite', done: students > 0, to: '' },
  ] as const;
  type Step = (typeof steps)[number];
  const now = steps.find((s) => !s.done);
  if (!now) return otherwise;
  const text = ({ key }: Step) => `${t(`first_${key}_text`)}${key === 'unis' ? ` ${t('first_unis_n', { n: unis.length - open.length, total: unis.length })}` : ''}`;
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
              text: s.done ? t('first_done') : s !== now && <>{text(s)}<span className="dk-first-act">{s.to ? <Link className="link" to={s.to}>{t(`first_${s.key}_btn`)}</Link> : <CopyBtn text={site()}>{t('first_invite_btn')}</CopyBtn>}</span></>,
            }))}
          />
        </Section>
        <Soonest list={open} />
      </div>
    </div>
  );
}

const FEW = 5;
/** To be compared first: where somebody may have to apply soonest. */
function Soonest({ list }: { list: CatalogUniversity[] }) {
  const t = useT(desk);
  const f = useFmt();
  const [open, setOpen] = useState<CatalogUniversity>();
  const today = tashkentToday();
  const first = list
    .flatMap((u) => u.programs.flatMap((p) => p.intakes.flatMap(({ close, sure, soft }) => (close && !soft && close >= today ? { u, close, sure } : []))))
    .sort((a, b) => a.close.localeCompare(b.close))
    .filter(({ u }, i, all) => all.findIndex((x) => x.u === u) === i)
    .slice(0, FEW);
  if (!first.length) return null;
  return (
    <Section title={t('first_see')}>
      <p className="muted dk-hint">{t('first_see_text')}</p>
      <Rows>{first.map(({ u, close, sure }) => <Row key={u.id} onClick={() => setOpen(u)} lead={<Tile word={u.slug} />} title={u.name} sub={`${t('w_closes')}: ${sure ? '' : `${t('about_date')} `}${f.day(close)}`} />)}</Rows>
      {open && <CompareSheet id={open.id} name={open.name} onClose={() => setOpen(undefined)} />}
    </Section>
  );
}
