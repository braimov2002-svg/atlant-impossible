// The page where a moderator works through one institution: what keeps students from seeing it, its facts by the
// official page they are from or by programme, its general part, and what students say is wrong.
import type { PageProps } from '../../app';
import { ApiError } from '../../api';
import { setQuery, useRoute } from '../../router';
import { Btn, Empty, Page, Show, Tabs } from '../../ui/kit';
import { useMedia } from '../../ui/media';
import { FactsDesk, useDesk, useInstitution, useWords } from './facts';
import { General } from './institution/general';
import { Head, Steps } from './institution/head';
import { Pages } from './institution/pages';
import { Programs } from './institution/programs';
import { Reports } from './institution/reports';
import { deskOf, isThere, VIEWS, type View } from './institution/way';
import { useDataDesk } from './lists/country';

export default function Institution({ params }: PageProps) {
  const { t } = useWords();
  const q = useInstitution(params.id);
  useDataDesk();
  const { query } = useRoute();
  const split = useMedia('(min-width: 1200px)');
  const view = VIEWS.find((v) => v === query.get('view')) ?? 'pages';
  if (!q.data && q.error instanceof ApiError && (q.error.status === 404 || q.error.status === 400)) {
    return (
      <Page title={t('institutions')} back="/staff/data">
        <Empty icon="magnifying-glass" title={t('i_gone')} action={<Btn to="/staff/data">{t('i_to_catalog')}</Btn>}>{t('i_gone_text')}</Empty>
      </Page>
    );
  }
  const place = q.data?.place;
  /** One page or one programme has the whole screen: the way back leads to the list of them. */
  const inside = !split && !!q.data && isThere(q.data, view, query);
  return (
    <Page title={place?.name ?? t('institutions')} width="full" back={!place ? '/staff/data' : inside ? deskOf(place.id, { view }) : `/staff/data/${place.country}`}>
      <Show q={q} lines={10}>{(x) => <FactsDesk of={x}><Desk view={view} split={split} inside={inside} /></FactsDesk>}</Show>
    </Page>
  );
}

function Desk({ view, split, inside }: { view: View; split: boolean; inside: boolean }) {
  const { institution, words: { t } } = useDesk();
  const { place, reports } = institution!;
  const part = view === 'programs' ? <Programs split={split} /> : view === 'general' ? <General /> : view === 'reports' ? <Reports /> : <Pages split={split} />;
  const whole = (view === 'programs' || view === 'pages') && <h2 className="sr">{t(view === 'pages' ? 'i_by_page' : 'i_by_program')}</h2>;
  if (inside) return <>{whole}{part}</>;
  return (
    <>
      <Head />
      <Steps />
      <Tabs
        label={place.name} value={view} onChange={(k) => setQuery({ view: k === 'pages' ? null : k, source: null, program: null, fact: null })}
        tabs={[
          { key: 'pages', label: t('i_by_page') },
          { key: 'programs', label: t('i_by_program') },
          { key: 'general', label: t('i_general') },
          { key: 'reports', label: t('i_reports'), count: reports.length || undefined },
        ]}
      />
      <div className={view === 'general' || view === 'reports' ? 'stack g48 di-narrow' : undefined}>{whole}{part}</div>
    </>
  );
}
