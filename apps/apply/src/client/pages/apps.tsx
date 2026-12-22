import type { AppRow } from '../../shared/types';
import { Others } from '../applications/others';
import { AppLine } from '../applications/row';
import { turnOf, useWhen } from '../applications/when';
import { useT } from '../context';
import { useGet } from '../data';
import { applications } from '../i18n/applications';
import { setQuery, useRoute } from '../router';
import { Btn, Fold, Page, Rows, Section, Show } from '../ui/kit';
import { Steps } from '../ui/line';
import '../css/applications.css';

export default function Apps() {
  const t = useT(applications);
  const q = useGet<{ applications: AppRow[] }>('/applications');
  if (q.data && !q.data.applications.length) return <None />;
  return (
    <Page title={t('apps')} actions={q.data && <Btn kind="soft" size="s" icon="plus" to="/universities">{t('new_app')}</Btn>}>
      <Show q={q} lines={8}>{({ applications: list }) => <List list={list} />}</Show>
    </Page>
  );
}

/** What waits for the student comes first, then a place that is theirs, then the others by whose turn it is. */
const GROUPS = [['student', 'turn_student'], ['won', 'won'], ['staff', 'turn_staff'], ['university', 'turn_university'], ['shut', 'shut']] as const;
type Group = (typeof GROUPS)[number][0] | 'nobody';
/** A draft for a closed intake is moved to the next one by itself; what came back waits for the student's choice. */
const groupOf = (a: AppRow): Group => (a.shut === 'closed' && a.status === 'draft' ? 'shut' : a.status === 'enrolled' ? 'won' : turnOf(a));

function List({ list }: { list: AppRow[] }) {
  const t = useT(applications);
  const when = useWhen();
  // A place already offered comes before everything else, then the nearest day.
  const rank = (a: AppRow) => `${a.status === 'accepted' ? 0 : 1}${when(a)?.day ?? '9'}`;
  const at = (g: Group) => list.filter((a) => groupOf(a) === g).sort((a, b) => rank(a).localeCompare(rank(b)));
  const rows = (some: AppRow[]) => <div className="ap-list"><Rows>{some.map((a) => <AppLine key={a.id} a={a} />)}</Rows></div>;
  const mine = at('student').length;
  const over = at('nobody');
  const ended = over.length === list.length;
  const { query } = useRoute();
  const says = mine ? 'waiting' : at('staff').length + at('university').length ? 'nothing_now' : at('won').length ? 'won' : 'none_open';
  return (
    <>
      <div className="ap-top">
        <h2 className="answer">{t(says, { n: mine })}</h2>
        {says === 'nothing_now' && <p className="lead muted">{t('nothing_now_text')}</p>}
        {says === 'none_open' && <Btn size="l" to="/universities">{t('choose_uni')}</Btn>}
      </div>
      {GROUPS.map(([g, name]) => at(g).length > 0 && <Section key={g} title={name !== says && t(name)}>{rows(at(g))}</Section>)}
      {over.length > 0 && (
        // The address remembers it: whoever comes back from one of them finds the list as it was left.
        <div onToggle={ended ? undefined : (e) => setQuery({ over: (e.target as HTMLDetailsElement).open ? '1' : null })}>
          <Fold title={t('over', { n: over.length })} open={ended || query.has('over')}>{rows(over)}</Fold>
        </div>
      )}
    </>
  );
}

function None() {
  const t = useT(applications);
  const steps = ['choose', 'docs', 'send', 'answer'] as const;
  return (
    <Page
      title={t('apps')}
      aside={<Section title={t('how')}><Steps label={t('how')} steps={steps.map((k, i) => ({ title: t(`how_${k}`), text: t(`how_${k}_text`), state: i ? 'next' : 'now' }))} /></Section>}
    >
      <div className="ap-top">
        <h2 className="answer">{t('empty')}</h2>
        <p className="lead muted">{t('empty_text')}</p>
        <Btn size="l" to="/universities">{t('choose_uni')}</Btn>
      </div>
      <Others />
    </Page>
  );
}
