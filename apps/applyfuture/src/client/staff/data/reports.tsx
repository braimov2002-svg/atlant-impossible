// What students and guests say is wrong, from all institutions: the longest waiting first, each beside the facts it is about.
import { useState } from 'react';
import { REPORT_PARTS, type DataReport } from '../../../shared/types';
import { qs } from '../../api';
import { useT } from '../../context';
import { useGet } from '../../data';
import { program } from '../../i18n/program';
import { line } from '../../places/words';
import { Link, pageOf, setQuery, useRoute } from '../../router';
import { Btn, Empty, Mark, Page, Pager, Show, Tabs } from '../../ui/kit';
import { FactsDesk, useInstitution, useWords } from './facts';
import { OneReport } from './institution/reports';
import { deskOf } from './institution/way';
import { useDataDesk } from './lists/country';

/** So many with their facts at once: each brings its whole institution along. */
const PART = 5;
interface Answer { reports: DataReport[]; more: boolean }

export default function Reports() {
  const { t } = useWords();
  const { query } = useRoute();
  const done = query.get('show') === 'done';
  const page = pageOf(query);
  const desk = useDataDesk();
  const q = useGet<Answer>(`/data/reports${qs({ state: done ? 'done' : 'open', page: page > 1 ? page : undefined })}`);
  return (
    <Page title={t('dl_reports')} back="/staff/data">
      <Tabs
        label={t('dl_reports')} value={done ? 'done' : 'open'} onChange={(k) => setQuery({ show: k === 'done' ? k : null, page: null })}
        tabs={[{ key: 'open', label: t('dl_r_open'), count: desk.data?.queue.reports }, { key: 'done', label: t('dl_r_done') }]}
      />
      <Show q={q} lines={8}>
        {({ reports, more }) => (
          <>
            {!reports.length ? <Empty icon="megaphone" title={t(done ? 'dl_r_none_done' : 'dl_r_none')}>{!done && t('dl_r_none_text')}</Empty> : done ? <Answered list={reports} /> : <Open list={reports} />}
            <Pager page={page} more={more} onTurn={(n) => setQuery({ page: n > 1 ? String(n) : null })} />
          </>
        )}
      </Show>
    </Page>
  );
}

function Open({ list }: { list: DataReport[] }) {
  const { t } = useWords();
  const [most, setMost] = useState(PART);
  const some = list.slice(0, most);
  // Several about one institution stand together, where the first of them came.
  const places = [...new Set(some.map((r) => r.institution.id))];
  return (
    <div className="stack g32">
      {places.map((id) => <OfPlace key={id} reports={some.filter((r) => r.institution.id === id)} />)}
      {list.length > most && <div><Btn kind="line" onClick={() => setMost(most + PART)}>{t('dl_more', { n: list.length - most })}</Btn></div>}
    </div>
  );
}
function OfPlace({ reports }: { reports: DataReport[] }) {
  const { t } = useWords();
  const { institution } = reports[0];
  const q = useInstitution(institution.id);
  return (
    <section className="stack g12 dl-reports" aria-label={institution.name}>
      <div className="split"><h2 className="h2">{institution.name}</h2><Link className="link nowrap" to={deskOf(institution.id)}>{t('dl_w_open')}</Link></div>
      <Show q={q} lines={6}>{(x) => <FactsDesk of={x}><div className="stack g20">{reports.map((r) => <OneReport key={r.id} report={r} />)}</div></FactsDesk>}</Show>
    </section>
  );
}

function Answered({ list }: { list: DataReport[] }) {
  const { t, f } = useWords();
  const part = useT(program);
  return (
    <ul className="rows dl-answered">
      {list.map((r) => (
        <li key={r.id}>
          <div className="dl-title">
            <span className="stack g4">
              <Link className="dl-page" to={deskOf(r.institution.id)}>{r.institution.name}</Link>
              <span className="row-sub">{line([REPORT_PARTS.includes(r.part) && part(`r_${r.part}`), r.program_name ? f.text(r.program_name) : r.program])}</span>
            </span>
            <Mark tone={r.state === 'fixed' ? 'ok' : 'off'} icon={r.state === 'fixed' ? 'check-circle' : 'check'}>{t(r.state === 'fixed' ? 'dl_r_fixed' : 'dl_r_right')}</Mark>
          </div>
          <blockquote>{r.text}</blockquote>
          <p className="small muted">{r.student ?? t('dl_guest')}, {f.day(r.created_at)}</p>
          <p>{r.answer}</p>
          <p className="small muted">{r.answered_by ?? t('dl_nobody')}, {f.day(r.answered_at)}</p>
        </li>
      ))}
    </ul>
  );
}
