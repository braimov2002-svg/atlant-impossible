// The first page of the catalog's desk: what waits, how far we are in all, and country by country in the order of their waves.
import { useState } from 'react';
import type { DataCountry, DataDesk } from '../../../shared/types';
import { useApp, useMe } from '../../context';
import { useGet } from '../../data';
import { line } from '../../places/words';
import { go, Link, setQuery, useRoute } from '../../router';
import { Btn, CopyBtn, Empty, Flag, Icon, Meter, Page, Row, Rows, Section, Show } from '../../ui/kit';
import { useMedia } from '../../ui/media';
import { useWords } from './facts';
import { allLack, coverOf, isEmpty, lacksOf, reportOf, StateMark, sumOf } from './lists/country';
import { CountrySheet } from './lists/country-form';

export default function Overview() {
  const { t } = useWords();
  const admin = useMe().role === 'admin';
  const { query } = useRoute();
  const q = useGet<DataDesk>('/data');
  /** Somebody comes from a wish of a student with the country it needs. */
  const asked = query.get('add');
  const [adding, setAdding] = useState(false);
  const code = asked && !q.data?.countries.some((c) => c.code === asked) ? asked : '';
  return (
    <Page title={t('catalog')} actions={<Btn kind="line" size="s" icon="clipboard-text" to="/staff/data/log">{t('log')}</Btn>}>
      <Show q={q} lines={10}>
        {({ countries, queue }) => (!countries.length ? (
          <Empty icon="globe" title={t('dl_no_countries')} action={admin && <Btn icon="plus" onClick={() => setAdding(true)}>{t('dl_add_country')}</Btn>}>{t(admin ? 'dl_no_countries_text' : 'dl_ask_admin')}</Empty>
        ) : (
          <>
            <Waiting queue={queue} empty={countries.every((c) => !c.institutions)} />
            <Progress list={countries} />
            <Section title={t('dl_by_country')} action={admin && <Btn kind="soft" size="s" icon="plus" onClick={() => setAdding(true)}>{t('dl_add_country')}</Btn>}><Countries list={countries} /></Section>
          </>
        ))}
      </Show>
      {admin && q.data && (adding || code) && (
        <CountrySheet
          key={code} all={q.data.countries} code={code}
          onClose={() => {
            setAdding(false);
            if (asked) setQuery({ add: null });
          }}
        />
      )}
    </Page>
  );
}

const LINES = [['drafts', '/staff/data/queue'], ['old', '/staff/data/queue?kind=old'], ['reports', '/staff/data/reports']] as const;

/** The work of today. What does not wait is left out; the answered reports stay in reach. */
function Waiting({ queue, empty }: { queue: DataDesk['queue']; empty: boolean }) {
  const { t, f } = useWords();
  const lines = LINES.filter(([key]) => queue[key]);
  return (
    <Section title={t('dl_waits')} action={!queue.reports && <Link className="link" to="/staff/data/reports?show=done">{t('dl_answered_link')}</Link>}>
      {lines.length ? (
        <ul className="dl-waits">
          {lines.map(([key, to]) => (
            <li key={key}>
              <Link className="dl-wait" to={to}>
                <b className="tab-num">{f.num(queue[key])}</b>
                <span className="stack g4"><span className="row-title">{t(`dl_wait_${key}`, { n: queue[key] })}</span><span className="row-sub">{t(`dl_wait_${key}_text`)}</span></span>
                <Icon name="caret-right" size={18} />
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="muted">{t(empty ? 'dl_wait_empty' : 'dl_wait_none')}</p>}
    </Section>
  );
}

/** The answer to "how far are we?": what is entered, what of it is confirmed, what is missing. */
function Progress({ list }: { list: DataCountry[] }) {
  const words = useWords();
  const { t, f } = words;
  const all = sumOf(list);
  const lacks = allLack(list, words);
  return (
    <Section title={t('dl_far')} action={<CopyBtn text={reportOf(list, words)}>{t('dl_copy_report')}</CopyBtn>}>
      <div className="panel dl-far">
        <div>
          <p className="dl-sum"><b className="figure">{f.num(all.institutions)}</b> {t('dl_sum_places', { n: all.institutions })}</p>
          {all.lists > 0 && <Meter value={all.entered} max={all.listed} label={t('dl_of_lists', { x: all.entered, n: all.listed, m: all.lists })} />}
          <p>{all.lists ? t('dl_of_lists', { x: all.entered, n: all.listed, m: all.lists }) : t('dl_no_lists')}</p>
          <p className="muted">{t('dl_published_seen', { n: all.published, m: all.active })}</p>
        </div>
        <div>
          <p className="dl-sum"><b className="figure">{f.num(all.programs)}</b> {t('dl_sum_programs', { n: all.programs })}</p>
          {all.programs > 0 && <Meter value={all.confirmed} max={all.programs} label={t('dl_confirmed_of', { n: all.programs, x: all.confirmed })} />}
          <p>{all.programs ? t('dl_confirmed_of', { n: all.programs, x: all.confirmed }) : t('dl_no_programs_yet')}</p>
        </div>
        <div>
          <h3 className="h3">{t('dl_lacks')}</h3>
          {lacks.length ? <ul className="dl-lacks">{lacks.map((x) => <li key={x}>{x}</li>)}</ul> : <p>{t('dl_lacks_none')}</p>}
        </div>
      </div>
    </Section>
  );
}

// --- country by country -----------------------------------------------------------

function useWaves(list: DataCountry[]) {
  const { lang } = useApp();
  const { f } = useWords();
  const waves = [...new Set(list.map((c) => c.wave))].sort((a, b) => a - b);
  return waves.map((n) => [n, list.filter((c) => c.wave === n).sort((a, b) => f.text(a.name).localeCompare(f.text(b.name), lang))] as const);
}
const Countries = ({ list }: { list: DataCountry[] }) => (useMedia('(min-width: 1024px)') ? <Table list={list} /> : <Lines list={list} />);

const None = () => <><span className="muted" aria-hidden="true">–</span><span className="sr">0</span></>;

function Table({ list }: { list: DataCountry[] }) {
  const words = useWords();
  const { t, f } = words;
  const waves = useWaves(list);
  const n = (x: number) => (x ? f.num(x) : <None />);
  return (
    <div className="dl-table">
      <table className="table">
        <thead>
          <tr>
            <th>{t('countries')}</th><th className="dl-room">{t('f_state')}</th><th>{t('dl_h_list')}</th><th className="right dl-room">{t('dl_h_published')}</th><th className="right">{t('all_programs')}</th><th className="right">{t('s_confirmed')}</th>
            <th className="dl-lack">{t('dl_lacks')}</th><th className="right dl-room">{t('dl_h_watching')}</th>
          </tr>
        </thead>
        {waves.map(([wave, countries]) => (
          <tbody key={wave}>
            <tr className="dl-head"><th colSpan={8} scope="rowgroup">{t('dl_wave', { n: wave })}</th></tr>
            {countries.map((c) => {
              const to = `/staff/data/${c.code}`;
              return (
                // The name is the link; a press anywhere else in the line does the same, unless words are being selected.
                <tr
                  key={c.code} onClick={(e) => {
                    if ((e.target as Element).closest('a') || getSelection()?.toString()) return;
                    e.ctrlKey || e.metaKey ? window.open(to) : void go(to);
                  }}
                >
                  <td><Link className="dl-name" to={to}><Flag country={c.code} />{f.text(c.name)}</Link><span className="dl-tight"><StateMark state={c.state} /></span></td>
                  <td className="dl-room"><StateMark state={c.state} /></td>
                  <td>
                    {c.list.count !== null
                      ? <span className="dl-cover"><span className="tab-num">{t('dl_x_of', { n: f.num(c.list.count), x: f.num(c.institutions) })}</span><Meter value={c.institutions} max={c.list.count} label={coverOf(c, words)} /></span>
                      : c.institutions ? f.num(c.institutions) : <None />}
                  </td>
                  <td className="right dl-room">{n(c.published)}</td>
                  <td className="right">{n(c.programs)}</td>
                  <td className="right">{n(c.confirmed)}</td>
                  <td className="dl-lack">{line(lacksOf(c, words)) || <None />}</td>
                  <td className="right dl-room">{n(c.watching)}</td>
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
    </div>
  );
}

function Lines({ list }: { list: DataCountry[] }) {
  const words = useWords();
  const { t, f } = words;
  return (
    <div className="stack g24">
      {useWaves(list).map(([wave, countries]) => (
        <div key={wave}>
          <h3 className="h3 dl-wave">{t('dl_wave', { n: wave })}</h3>
          <Rows label={t('dl_wave', { n: wave })}>
            {countries.map((c) => (
              <Row
                key={c.code} to={`/staff/data/${c.code}`} lead={<Flag country={c.code} />} title={f.text(c.name)} end={<StateMark state={c.state} />}
                sub={!isEmpty(c) && line([coverOf(c, words), c.institutions > 0 && t('dl_published_n', { n: c.published })])}
              >
                {c.programs > 0 && <span className="row-sub">{t('dl_programs_n', { n: c.programs, m: c.confirmed })}</span>}
                {lacksOf(c, words).length > 0 && <span className="row-sub">{t('dl_lacks')}: {lacksOf(c, words).join(', ')}</span>}
                {c.watching > 0 && <span className="row-sub">{t('dl_watching_n', { n: c.watching })}</span>}
              </Row>
            ))}
          </Rows>
        </div>
      ))}
    </div>
  );
}
