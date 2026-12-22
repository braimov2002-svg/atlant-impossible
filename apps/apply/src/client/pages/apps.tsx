import type { AppRow } from '../../shared/types';
import { AppLine } from '../applications/row';
import { turnOf, useWhen } from '../applications/when';
import { useT } from '../context';
import { useGet } from '../data';
import { applications } from '../i18n/applications';
import { Btn, Empty, Fold, Page, Rows, Section, Show } from '../ui/kit';
import { Steps } from '../ui/line';
import '../css/applications.css';

export default function Apps() {
  const t = useT(applications);
  const q = useGet<{ applications: AppRow[] }>('/applications');
  const some = !!q.data?.applications.length;
  return (
    <Page title={t('apps')} actions={some && <Btn kind="soft" size="s" icon="plus" to="/universities">{t('new_app')}</Btn>}>
      <Show q={q} lines={8}>{({ applications: list }) => (list.length ? <List list={list} /> : <None />)}</Show>
    </Page>
  );
}

/** Whose turn it is decides the order: what waits for the student comes first. */
const GROUPS = [['student', 'turn_student'], ['staff', 'turn_staff'], ['university', 'turn_university'], ['shut', 'shut'], ['won', 'won']] as const;
type Group = (typeof GROUPS)[number][0] | 'nobody';
const groupOf = (a: AppRow): Group => (a.shut ? 'shut' : a.status === 'enrolled' ? 'won' : turnOf(a));

function List({ list }: { list: AppRow[] }) {
  const t = useT(applications);
  const when = useWhen();
  // A place already offered comes before everything else, then the nearest day.
  const rank = (a: AppRow) => `${a.status === 'accepted' ? 0 : 1}${when(a)?.day ?? '9'}`;
  const at = (g: Group) => list.filter((a) => groupOf(a) === g).sort((a, b) => rank(a).localeCompare(rank(b)));
  const mine = at('student').length;
  const going = at('staff').length + at('university').length;
  const over = at('nobody');
  return (
    <>
      <div className="ap-top">
        <h2 className="answer">{mine ? t('waiting', { n: mine }) : t(going ? 'nothing_now' : 'none_open')}</h2>
        {!mine && going > 0 && <p className="lead muted">{t('nothing_now_text')}</p>}
        {!mine && !going && <Btn size="l" to="/universities">{t('choose_uni')}</Btn>}
      </div>
      {GROUPS.map(([g, name]) => at(g).length > 0 && (
        <Section key={g} title={t(name)}><div className="ap-list"><Rows>{at(g).map((a) => <AppLine key={a.id} a={a} />)}</Rows></div></Section>
      ))}
      {over.length > 0 && <Fold title={t('over', { n: over.length })} open={over.length === list.length}><div className="ap-list"><Rows>{over.map((a) => <AppLine key={a.id} a={a} />)}</Rows></div></Fold>}
    </>
  );
}

function None() {
  const t = useT(applications);
  const steps = ['choose', 'docs', 'send', 'answer'] as const;
  return (
    <div className="ap-none">
      <Empty icon="graduation-cap" title={t('empty')} action={<Btn size="l" to="/universities">{t('choose_uni')}</Btn>}>{t('empty_text')}</Empty>
      <Section title={t('how')}>
        <Steps label={t('how')} steps={steps.map((k, i) => ({ title: t(`how_${k}`), text: t(`how_${k}_text`), state: i ? 'next' : 'now' }))} />
      </Section>
    </div>
  );
}
