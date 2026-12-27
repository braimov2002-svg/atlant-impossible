import { useState } from 'react';
import type { AppRow } from '../../shared/types';
import { Others } from '../applications/others';
import { AppLine } from '../applications/row';
import { groupOf, useOrder, type Group } from '../applications/when';
import { isOwn } from '../applications/words';
import { SendAll, SendReady, useReady } from '../choose/send';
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
    <Page title={t('apps')} actions={q.data && <Btn kind="soft" size="s" icon="plus" to="/study">{t('new_app')}</Btn>}>
      <Show q={q} lines={8}>{({ applications: list }) => <List list={list} />}</Show>
    </Page>
  );
}

/** Those over stand below, folded. */
const GROUPS = [['student', 'turn_student'], ['won', 'won'], ['staff', 'turn_staff'], ['university', 'turn_university'], ['shut', 'shut']] as const;

function List({ list }: { list: AppRow[] }) {
  const t = useT(applications);
  const sorted = useOrder()(list);
  const at = (g: Group) => sorted.filter((a) => groupOf(a) === g);
  const rows = (some: AppRow[]) => <div className="ap-list"><Rows>{some.map((a) => <AppLine key={a.id} a={a} />)}</Rows></div>;
  const mine = at('student').length;
  const over = at('nobody');
  const ended = over.length === list.length;
  const { query } = useRoute();
  const ready = useReady(list);
  const [sending, setSending] = useState(false);
  const away = [...at('staff'), ...at('university')];
  /** What the university says about these it says to the student. */
  const theirs = at('university').filter(isOwn);
  const says = mine ? 'waiting' : away.length ? 'nothing_now' : at('won').length ? 'won' : at('shut').length ? 'shut_big' : 'none_open';
  return (
    <>
      <div className="ap-top">
        <h2 className="answer">{t(says, { n: mine || at('shut').length })}</h2>
        {says === 'nothing_now' && <p className="lead muted">{[theirs.length < away.length && t('nothing_now_text'), theirs.length > 0 && t('nothing_now_own')].filter(Boolean).join(' ')}</p>}
        {(says === 'none_open' || says === 'shut_big') && <Btn size="l" to="/study">{t('choose_uni')}</Btn>}
      </div>
      <SendReady ready={ready} onOpen={() => setSending(true)} />
      {sending && <SendAll apps={list} onClose={() => setSending(false)} />}
      {GROUPS.map(([g, name]) => at(g).length > 0 && <Section key={g} title={name !== says && !(g === 'shut' && says === 'shut_big') && t(name)}>{rows(at(g))}</Section>)}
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
  const steps = ['choose', 'docs', 'check', 'submit', 'answer'] as const;
  return (
    <Page
      title={t('apps')}
      aside={<Section title={t('how')}><Steps label={t('how')} steps={steps.map((k, i) => ({ title: t(`how_${k}`), text: t(`how_${k}_text`), state: i ? 'next' : 'now' }))} /></Section>}
    >
      <div className="ap-top">
        <h2 className="answer">{t('empty')}</h2>
        <p className="lead muted">{t('empty_text')}</p>
        <Btn size="l" to="/study">{t('choose_uni')}</Btn>
        <p className="muted">{t('empty_already')}</p>
      </div>
      <Others />
    </Page>
  );
}
