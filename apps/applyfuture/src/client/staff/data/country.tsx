// One country: its official list and how much of it is entered, what students see of it, its institutions, its visa rules.
import { useEffect, useRef, useState } from 'react';
import { tashkentToday } from '../../../shared/dates';
import { findUniversities } from '../../../shared/search';
import type { DataCountry, DataDesk, DataPlace, DataSource } from '../../../shared/types';
import type { PageProps } from '../../app';
import { api, ApiError } from '../../api';
import { useErrorText, useMe } from '../../context';
import { useAction, useGet } from '../../data';
import { line } from '../../places/words';
import { go, Link, setQuery, useRoute } from '../../router';
import { confirm, Menu, Sheet, toast } from '../../ui/float';
import { NumberField } from '../../ui/fields';
import { Btn, Empty, ErrorLine, Flag, Input, Meter, Page, Row, Rows, SearchBox, Select, Show, Tabs, Tag } from '../../ui/kit';
import { useMedia } from '../../ui/media';
import { AddFact, byPage, FactGroup, FactsDesk, hostOf, SourceSheet, useCountry, useDesk, useWords } from './facts';
import { NOWHERE } from './institution/way';
import { StateMark } from './lists/country';
import { CountrySheet, settle } from './lists/country-form';
import { useForm } from './lists/form';
import { isReady, PlaceMark, stateOf, todoOf } from './lists/place';
import { PlaceSheet } from './lists/place-form';
import { None, press } from './lists/table';

export default function CountryPage({ params }: PageProps) {
  const code = params.country.toUpperCase();
  const { t, f } = useWords();
  const admin = useMe().role === 'admin';
  const { query } = useRoute();
  const q = useCountry(code);
  const places = useGet<{ institutions: DataPlace[] }>(`/data/institutions?country=${code}`);
  const all = useGet<DataDesk>(admin ? '/data' : null).data?.countries;
  const [editing, setEditing] = useState(false);
  const wide = useMedia('(min-width: 600px)');
  const part = query.get('part') === 'visa' ? 'visa' : 'places';
  const country = q.data?.country;
  const log = `/staff/data/log?country=${code}`;
  if (!country && q.error instanceof ApiError && q.error.status === 404) {
    return (
      <Page title={f.country(code)} back="/staff/data">
        <Empty icon="globe" title={t('dl_no_country')} action={admin && /^[A-Z]{2}$/.test(code) && <Btn icon="plus" to={`/staff/data?add=${code}`}>{t('dl_add_country')}</Btn>}>{t(admin ? 'dl_no_country_text' : 'dl_ask_admin')}</Empty>
      </Page>
    );
  }
  return (
    <Page
      title={country ? f.text(country.name) : f.country(code)} back="/staff/data"
      lead={country && <span className="dl-about"><Flag country={code} />{t('dl_wave', { n: country.wave })}, {country.currency}, {country.zone.replaceAll('_', ' ')}</span>}
      actions={wide ? (
        <><Btn kind="line" size="s" icon="clipboard-text" to={log}>{t('dl_log')}</Btn>{admin && <Btn kind="line" size="s" icon="pencil-simple" disabled={!country || !all} onClick={() => setEditing(true)}>{t('edit')}</Btn>}</>
      ) : (
        <Menu label={t('more_actions')} items={[{ label: t('dl_log'), icon: 'clipboard-text', run: () => void go(log) }, ...(country && all ? [{ label: t('edit'), icon: 'pencil-simple' as const, run: () => setEditing(true) }] : [])]} />
      )}
    >
      <Show q={q} lines={10}>
        {(x) => (
          <FactsDesk of={x}>
            <div className="dl-two"><OfficialList country={x.country} /><Seen country={x.country} /></div>
            <Tabs
              label={f.text(x.country.name)} value={part} onChange={(k) => setQuery({ part: k === 'visa' ? k : null })}
              tabs={[{ key: 'places', label: t('dl_places'), count: places.data?.institutions.length }, { key: 'visa', label: t('all_country_visa_rules'), count: x.visa.length }]}
            />
            {part === 'visa' ? <Visa /> : <Show q={places} lines={6}>{({ institutions }) => <Places list={institutions} country={x.country} />}</Show>}
          </FactsDesk>
        )}
      </Show>
      {editing && country && all && <CountrySheet all={all} country={country} onClose={() => setEditing(false)} />}
    </Page>
  );
}

// --- the official list -----------------------------------------------------------

function OfficialList({ country }: { country: DataCountry }) {
  const { t, f } = useWords();
  const errorText = useErrorText();
  const admin = useMe().role === 'admin';
  const { busy, run } = useAction();
  const [editing, setEditing] = useState(false);
  const { list, institutions, published, active } = country;
  const named = !!(list.name || list.url);
  /** Somebody has looked at the list and it says the same. */
  const still = () =>
    run(async () => {
      try {
        await api('PATCH', `/data/countries/${country.code}`, { was: country.updated_at, list_count: list.count });
        toast(t('dl_list_checked'), { tone: 'ok' });
      } catch (e) {
        toast(errorText(e), { tone: 'bad' });
      }
      await settle();
    });
  return (
    <section className="panel dl-box" aria-labelledby="dl-list">
      <div className="split"><h2 className="h3" id="dl-list">{t('dl_list')}</h2>{admin && named && <Btn kind="quiet" size="s" onClick={() => setEditing(true)} aria-label={`${t('correct')}: ${t('dl_list')}`}>{t('correct')}</Btn>}</div>
      {list.count !== null ? (
        <>
          <p className="dl-sum"><b className="figure">{f.num(institutions)}</b> {t('dl_of_list', { n: list.count })}</p>
          <Meter value={Math.min(institutions, list.count)} max={list.count} label={t('dl_cover', { n: list.count, x: institutions })} />
          {institutions > list.count && <p>{t('dl_list_less')}</p>}
        </>
      ) : institutions > 0 && <p className="dl-sum"><b className="figure">{f.num(institutions)}</b> {t('dl_sum_places', { n: institutions })}</p>}
      {institutions > 0 && <p>{t('dl_published_seen', { n: published, m: active })}</p>}
      {named ? (
        <>
          <p className="small muted">
            {list.url ? <a className="link" href={list.url} target="_blank" rel="noreferrer">{list.name || hostOf(list.url)}</a> : list.name}
            {list.url && list.name && ` (${hostOf(list.url)})`}{list.at && `, ${t('dl_list_at', { day: f.day(list.at) })}`}
          </p>
          {list.count === null && <p>{t('dl_list_no_count')}</p>}
          {admin && list.count !== null && list.at !== tashkentToday() && <div><Btn kind="line" size="s" icon="check" busy={busy} onClick={() => void still()}>{t('dl_list_still', { n: list.count })}</Btn></div>}
        </>
      ) : (
        <>
          <p>{t('dl_list_none')}</p>
          {admin ? <div><Btn kind="line" size="s" icon="plus" onClick={() => setEditing(true)}>{t('dl_list_name')}</Btn></div> : <p className="small muted">{t('dl_list_admin')}</p>}
        </>
      )}
      {editing && <ListSheet country={country} onClose={() => setEditing(false)} />}
    </section>
  );
}

function ListSheet({ country, onClose }: { country: DataCountry; onClose: () => void }) {
  const { t } = useWords();
  const { list } = country;
  const { value, set, bad, busy, error, body, leave, send } = useForm({ name: list.name, url: list.url, count: list.count }, (v) => ({
    name: !v.name.trim() && t('x_required'), url: !/^https?:\/\/[^\s/]+\.[^\s/]+/.test(v.url.trim()) && t('x_link'),
  }));
  const save = () =>
    send(async (tried) => {
      await api('PATCH', `/data/countries/${country.code}`, { was: country.updated_at, list_name: value.name.trim(), list_url: value.url.trim(), list_count: value.count, tried });
      await settle();
      toast(t('saved'), { tone: 'ok' });
      onClose();
    });
  return (
    <Sheet title={t('dl_list')} onClose={() => leave(onClose)} foot={<Btn busy={busy} onClick={save}>{t('save')}</Btn>}>
      <div className="stack g20" ref={body}>
        <p className="muted">{t('dl_list_what')}</p>
        <Input label={t('f_list_name')} error={bad('name')} maxLength={200} autoComplete="off" value={value.name} onChange={(name) => set({ name })} data-first />
        <Input label={t('f_list_url')} error={bad('url')} type="url" inputMode="url" autoComplete="off" placeholder="https://" value={value.url} onChange={(url) => set({ url })} />
        <NumberField label={t('f_list_count')} hint={t('dl_h_list_count')} optional whole value={value.count} onChange={(count) => set({ count })} />
        <ErrorLine error={error} />
      </div>
    </Sheet>
  );
}

// --- what students see of it --------------------------------------------------------

function Seen({ country }: { country: DataCountry }) {
  const { t, f } = useWords();
  const errorText = useErrorText();
  const admin = useMe().role === 'admin';
  const { busy, run } = useAction();
  const { state, active, watching } = country;
  const x = f.text(country.name);
  const turn = async (to: DataCountry['state']) => {
    const text = to === 'open'
      ? [t(active ? 'dl_open_now' : country.published ? 'dl_open_soon' : 'dl_open_empty', { n: active }), watching > 0 && t(active ? 'dl_open_told' : 'dl_open_told_later', { n: watching })]
      : [active > 0 && t('dl_close_text', { n: active }), t(to === 'soon' ? 'dl_see_soon' : 'dl_see_hidden')];
    if (!(await confirm({ title: t(`dl_${to}_ask`, { x }), text: text.filter(Boolean).join(' '), yes: t(`dl_to_${to}`) }))) return;
    await run(async () => {
      try {
        await api('PATCH', `/data/countries/${country.code}`, { was: country.updated_at, state: to });
        toast(t(`dl_${to}_done`, { x }), { tone: 'ok' });
      } catch (e) {
        toast(errorText(e), { tone: 'bad' });
      }
      await settle();
    });
  };
  return (
    <section className="panel dl-box" aria-labelledby="dl-seen">
      <div className="split"><h2 className="h3" id="dl-seen">{t('dl_seen')}</h2><StateMark state={state} /></div>
      <p>{state === 'open' ? t(active ? 'dl_see_open' : 'dl_see_none', { n: active }) : t(`dl_see_${state}`)}</p>
      {watching > 0 && <p>{t('dl_asked', { n: watching })}{state === 'open' && !active && ` ${t('dl_asked_wait')}`}</p>}
      {admin ? (
        <div className="cluster">
          {state !== 'open' && <Btn kind="soft" size="s" busy={busy} onClick={() => void turn('open')}>{t('dl_to_open')}</Btn>}
          {state !== 'soon' && <Btn kind="line" size="s" busy={busy} onClick={() => void turn('soon')}>{t('dl_to_soon')}</Btn>}
          {state !== 'hidden' && <Btn kind="line" size="s" busy={busy} onClick={() => void turn('hidden')}>{t('dl_to_hidden')}</Btn>}
        </div>
      ) : <p className="small muted">{t('dl_seen_admin')}</p>}
    </section>
  );
}

// --- its institutions ----------------------------------------------------------------

const AT_ONCE = 50;
const SHOWN = ['todo', 'ready', 'published', 'draft', 'hidden'] as const;
type Shown = (typeof SHOWN)[number];

function Places({ list, country }: { list: DataPlace[]; country: DataCountry }) {
  const words = useWords();
  const { t, f } = words;
  const { query } = useRoute();
  const table = useMedia('(min-width: 1024px)');
  const [adding, setAdding] = useState(false);
  const [most, setMost] = useState(AT_ONCE);
  const open = country.state === 'open';
  const typed = query.get('q') ?? '';
  const show = SHOWN.find((k) => k === query.get('show'));
  const is = (x: DataPlace, k: Shown) => (k === 'todo' ? todoOf(x, open, words).length > 0 : k === 'ready' ? isReady(x) : x.state === k);
  const some = SHOWN.map((k) => ({ value: k, n: list.filter((x) => is(x, k)).length })).filter((o) => o.n || o.value === show);
  const found = findUniversities(typed, show ? list.filter((x) => is(x, show)) : list);
  const part = found.slice(0, most);
  const add = <Btn size="s" icon="plus" onClick={() => setAdding(true)}>{t('dl_add_place')}</Btn>;
  const sheet = adding && <PlaceSheet country={country.code} onClose={() => setAdding(false)} />;
  if (!list.length) return <><Empty icon="buildings" title={t('dl_none_here')} action={<div className="cluster">{add}<Btn kind="line" size="s" to="/staff/data/import">{t('dl_import')}</Btn></div>}>{t('dl_none_here_text')}</Empty>{sheet}</>;
  return (
    <div className="stack g12">
      <div className="dl-tools">
        <SearchBox label={t('dl_find_place')} value={typed} onChange={(q) => setQuery({ q })} />
        <Select label={t('dl_filter')} empty={t('dl_show_all', { n: list.length })} value={show ?? ''} onChange={(k) => setQuery({ show: k })} options={some.map((o) => ({ value: o.value, label: t(`dl_show_${o.value}`, { n: o.n }) }))} />
        <div className="cluster">{add}<Btn kind="line" size="s" to="/staff/data/import">{t('dl_import')}</Btn></div>
      </div>
      {!found.length ? (
        <Empty icon="magnifying-glass" title={t('dl_not_found')} action={<Btn kind="line" size="s" onClick={() => setQuery({ q: null, show: null })}>{t('show_all')}</Btn>} />
      ) : table ? (
        <div className="dl-table">
          <table className="table" aria-label={t('dl_places')}>
            <thead><tr><th>{t('institutions')}</th><th>{t('f_state')}</th><th className="right">{t('all_programs')}</th><th className="right">{t('dl_h_checked')}</th><th className="dl-lack dl-room">{t('dl_h_oldest')}</th><th className="dl-lack">{t('dl_h_todo')}</th></tr></thead>
            <tbody>
              {part.map((x) => (
                <tr key={x.id} onClick={press(`/staff/data/u/${x.id}`)}>
                  <td><Link className="dl-name" to={`/staff/data/u/${x.id}`}>{x.name}</Link><span className="dl-under">{x.city}{x.demo && <> <Tag>DEMO</Tag></>}</span></td>
                  <td><PlaceMark state={stateOf(x, open)} /></td>
                  <td className="right">{f.num(x.programs)}</td>
                  <td className="right">{f.num(x.confirmed)}</td>
                  <td className="dl-lack dl-room">{x.checked_at ? f.day(x.checked_at) : t('dl_never')}</td>
                  <td className="dl-lack">{line(todoOf(x, open, words)) || <None says={t('dl_t_none')} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Rows label={t('dl_places')}>
          {part.map((x) => (
            <Row
              key={x.id} to={`/staff/data/u/${x.id}`} title={<span className="dl-title"><span>{x.name}</span><PlaceMark state={stateOf(x, open)} /></span>}
              sub={<>{line([x.city, x.programs > 0 && t('dl_programs_n', { n: x.programs, m: x.confirmed })])}{x.demo && <> <Tag>DEMO</Tag></>}</>}
            >
              {todoOf(x, open, words).length > 0 && <span className="row-sub">{t('dl_h_todo')}: {todoOf(x, open, words).join(', ')}</span>}
            </Row>
          ))}
        </Rows>
      )}
      {found.length > most && <div><Btn kind="line" onClick={() => setMost(most + AT_ONCE)}>{t('dl_more', { n: found.length - most })}</Btn></div>}
      {sheet}
    </div>
  );
}

// --- its visa rules --------------------------------------------------------------------

function Visa() {
  const desk = useDesk();
  const { facts, sources, words: { t } } = desk;
  const [page, setPage] = useState<DataSource | 'new' | null>(null);
  /** The queue leads to one page of the many that stand here. */
  const asked = useRoute().query.get('source');
  const came = useRef<HTMLElement>(null);
  useEffect(() => void came.current?.scrollIntoView(), [asked]);
  const some = byPage(desk, facts);
  // A page nothing is entered from yet has its place in the list too: it was added to be read.
  const groups = [...some, ...sources.filter((s) => !some.some((g) => g.source === s)).map((source) => ({ source, facts: [] }))];
  const add = <div className="cluster"><AddFact tables={['country_visa_rules']} /><Btn kind="line" size="s" icon="link" onClick={() => setPage('new')}>{t('add_source')}</Btn></div>;
  return (
    <div className="stack g24">
      {groups.length ? (
        <>
          <h2 className="sr">{t('all_country_visa_rules')}</h2>
          <p className="muted">{t('dl_visa_text')}</p>
          {add}
          {groups.map((g) => {
            const key = g.source ? String(g.source.id) : NOWHERE;
            return <FactGroup key={key} ref={key === asked ? came : undefined} {...g} onSource={() => setPage(g.source)} />;
          })}
        </>
      ) : <Empty icon="identification-card" title={t('dl_no_visa')} action={add}>{t('dl_no_visa_text')}</Empty>}
      {page && <SourceSheet source={page === 'new' ? undefined : page} onClose={() => setPage(null)} />}
    </div>
  );
}
