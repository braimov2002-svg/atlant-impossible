// What waits to be compared with its page, by institution and page: what is new, then what has grown old, the oldest first.
import { useMemo } from 'react';
import type { DataGroup } from '../../../shared/types';
import { qs } from '../../api';
import { useApp } from '../../context';
import { useGet } from '../../data';
import { line } from '../../places/words';
import { Link, setQuery, useRoute } from '../../router';
import { Btn, Empty, Flag, Page, Row, Rows, Select, Show, Tabs } from '../../ui/kit';
import { useMedia } from '../../ui/media';
import { hostOf, useWords } from './facts';
import { deskOf, NOWHERE } from './institution/way';
import { useDataDesk, useLand } from './lists/country';
import { press } from './lists/table';

type Kind = 'drafts' | 'old';
/** The server answers so many institutions at once; the next ones come when these are done. */
const AT_ONCE = 20;

export default function Queue() {
  const { t, f } = useWords();
  const { lang } = useApp();
  const { query } = useRoute();
  const desk = useDataDesk();
  const count = desk.data?.queue;
  const asked = query.get('kind');
  const country = query.get('country') ?? '';
  // Nothing new to compare: then the old ones are what waits.
  const kind: Kind = asked === 'old' || (!asked && count && !count.drafts && count.old) ? 'old' : 'drafts';
  const q = useGet<{ groups: DataGroup[] }>(asked || desk.data || desk.error ? `/data/queue${qs({ kind, country })}` : null);
  const countries = (desk.data?.countries ?? []).filter((c) => c.institutions || c.drafts || c.code === country);
  return (
    <Page title={t('dl_queue')} back="/staff/data">
      <Tabs
        label={t('dl_queue')} value={kind} onChange={(k) => setQuery({ kind: k })}
        tabs={[{ key: 'drafts', label: t('dl_q_drafts'), count: count?.drafts }, { key: 'old', label: t('dl_q_old'), count: count?.old }]}
      />
      <div className="stack g20">
        <p className="muted">{t(`dl_q_${kind}_text`)}</p>
        {countries.length > 1 && (
          <div className="dl-one">
            <Select
              label={t('countries')} empty={t('dl_every_country')} value={country} onChange={(c) => setQuery({ country: c })}
              options={countries.map((c) => ({ value: c.code, label: f.text(c.name) })).sort((a, b) => a.label.localeCompare(b.label, lang))}
            />
          </div>
        )}
        <Show q={q} lines={8}>
          {({ groups }) => (groups.length ? <Groups groups={groups} kind={kind} /> : (
            <Empty
              icon="check-circle" title={t(`dl_q_${kind}_none`)}
              action={country ? <Btn kind="line" size="s" onClick={() => setQuery({ country: null })}>{t('show_all')}</Btn> : count?.[kind === 'old' ? 'drafts' : 'old'] ? <Btn kind="line" size="s" onClick={() => setQuery({ kind: kind === 'old' ? 'drafts' : 'old' })}>{t(kind === 'old' ? 'dl_q_drafts' : 'dl_q_old')}</Btn> : <Btn kind="line" size="s" to="/staff/data">{t('i_to_catalog')}</Btn>}
            >
              {t(`dl_q_${kind}_none_text`)}
            </Empty>
          ))}
        </Show>
      </div>
    </Page>
  );
}

interface Place { key: string; name: string; to: string; country: string; pages: { key: string; to: string; group: DataGroup }[] }
/** The pages of one institution stand together, where the first of them came. */
function placesOf(groups: DataGroup[], visa: string): Place[] {
  const all = new Map<string, Place>();
  for (const g of groups) {
    const key = String(g.institution?.id ?? g.country);
    const place = all.get(key) ?? { key, name: g.institution?.name ?? visa, to: g.institution ? deskOf(g.institution.id) : `/staff/data/${g.country}?part=visa`, country: g.country, pages: [] };
    const source = g.source ? String(g.source.id) : NOWHERE;
    place.pages.push({ key: source, to: g.institution ? deskOf(g.institution.id, { source }) : `${place.to}&source=${source}`, group: g });
    all.set(key, place);
  }
  return [...all.values()];
}

function Groups({ groups, kind }: { groups: DataGroup[]; kind: Kind }) {
  const { t, f } = useWords();
  const land = useLand();
  const table = useMedia('(min-width: 1024px)');
  const places = useMemo(() => placesOf(groups, t('all_country_visa_rules')), [groups, t]);
  const head = (p: Place) => <span className="dl-at"><Link className="dl-name" to={p.to}>{p.name}</Link><span className="dl-land"><Flag country={p.country} />{land(p.country)}</span></span>;
  const title = ({ source }: DataGroup) => source?.title ?? t('no_source');
  const compared = (g: DataGroup) => (g.checked_at ? f.day(g.checked_at) : t('dl_never'));
  return (
    <>
      {table ? (
        <div className="dl-table dl-narrow">
          <table className="table" aria-label={t('sources')}>
            <thead><tr><th>{t('sources')}</th><th className="right">{t('dl_h_facts')}</th>{kind === 'old' && <th className="dl-lack">{t('dl_h_oldest')}</th>}</tr></thead>
            {places.map((p) => (
              <tbody key={p.key}>
                <tr className="dl-head"><th colSpan={3} scope="rowgroup">{head(p)}</th></tr>
                {p.pages.map(({ key, to, group }) => (
                  <tr key={key} onClick={press(to)}>
                    <td><Link className="dl-page" to={to}>{title(group)}</Link>{group.source && <span className="dl-under">{hostOf(group.source.url)}</span>}</td>
                    <td className="right">{f.num(group.rows)}</td>
                    {kind === 'old' && <td className="dl-lack">{compared(group)}</td>}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      ) : (
        <div className="stack g24">
          {places.map((p) => (
            <section key={p.key} aria-label={p.name}>
              <h2 className="h3 dl-wave">{head(p)}</h2>
              <Rows label={p.name}>
                {p.pages.map(({ key, to, group }) => (
                  <Row key={key} to={to} title={title(group)} sub={line([t('facts_left', { n: group.rows }), kind === 'old' && (group.checked_at ? t('compared', { day: compared(group) }) : t('dl_never'))])} />
                ))}
              </Rows>
            </section>
          ))}
        </div>
      )}
      {places.length >= AT_ONCE && <p className="muted">{t('dl_q_more')}</p>}
    </>
  );
}
