// Every university the app knows: what students see, and whose numbers have to be compared with the site.
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { findUniversities } from '../../shared/search';
import { qs } from '../api';
import { useFmt, useT } from '../context';
import { places } from '../i18n/places';
import { unis } from '../i18n/universities';
import { useCatalog } from '../matches';
import { useWide } from '../places/wide';
import { line, whole } from '../places/words';
import { Link, setQuery, useRoute } from '../router';
import { Menu, toast } from '../ui/float';
import { Btn, Empty, Flag, IconBtn, Page, SearchBox, Show, Tabs, Tag } from '../ui/kit';
import { useMedia } from '../ui/media';
import { Tile } from '../ui/tile';
import { Check } from './universities/check';
import { Import } from './universities/import';
import { Checked, mustCheck, useUniversities, type UniLine } from './universities/list';
import { useNext } from './universities/next';
import '../css/universities.css';

const NEW = '/staff/catalog/new';

export default function Catalog() {
  const t = useT(unis);
  const roomy = useMedia('(min-width: 640px)');
  const q = useUniversities();
  const [loading, setLoading] = useState(false);
  const file = useRef<HTMLAnchorElement>(null);
  const load = () => setLoading(true);
  return (
    <Page
      title={t('catalog')}
      actions={(
        <>
          {roomy ? <Btn kind="soft" size="s" icon="plus" to={NEW}>{t('new_uni')}</Btn> : <IconBtn icon="plus" label={t('new_uni')} to={NEW} />}
          <Menu label={t('file')} items={[{ label: t('import'), icon: 'upload-simple', run: load }, { label: t('export'), icon: 'download-simple', run: () => file.current!.click() }]} />
          <a ref={file} href="/api/admin/catalog/export" download hidden />
        </>
      )}
    >
      <Show q={q} lines={10}>
        {({ universities }) => (universities.length ? <List all={universities} /> : (
          <Empty icon="buildings" title={t('seen_none')} action={<div className="cluster"><Btn icon="upload-simple" onClick={load}>{t('import')}</Btn><Btn kind="line" to={NEW}>{t('new_uni')}</Btn></div>}>{t('seen_none_text')}</Empty>
        ))}
      </Show>
      {loading && <Import onClose={() => setLoading(false)} />}
    </Page>
  );
}

const SHOW = { all: () => true, confirm: mustCheck, hidden: (u: UniLine) => !u.active, edited: (u: UniLine) => u.edited };
type Which = keyof typeof SHOW;
/** Where students already apply, a wrong date does the most harm. */
const byNeed = (a: UniLine, b: UniLine) => b.applications - a.applications || a.checked_at.localeCompare(b.checked_at) || a.name.localeCompare(b.name);

function List({ all }: { all: UniLine[] }) {
  const t = useT(unis);
  const w = useT(places);
  const f = useFmt();
  const wide = useWide();
  const { query } = useRoute();
  const words = query.get('q') ?? '';
  const country = query.get('country') ?? '';
  const asked = query.get('show') ?? '';
  const show = (Object.hasOwn(SHOW, asked) ? asked : 'all') as Which;

  const known = useCatalog().data?.universities;
  /** To be found by every spelling a student may type. */
  const list = useMemo(() => {
    const more = new Map(known?.map((u) => [u.id, u]));
    return all.map((u) => ({ ...u, name_local: more.get(u.id)?.name_local, aliases: more.get(u.id)?.aliases ?? [] }));
  }, [all, known]);
  const near = (words.trim() ? findUniversities(words, list) : list).filter((u) => !country || u.country === country);
  const shown = near.filter(SHOW[show]);
  const countries = [...new Set(all.map((u) => u.country))].map((c) => ({ c, name: f.country(c), n: all.filter((u) => u.country === c).length })).sort((a, b) => a.name.localeCompare(b.name));
  // Found ones stand by closeness, those to be confirmed by need, all others by country.
  const lands = words.trim() || show === 'confirm' ? [] : countries.map(({ c, name }) => ({ c, name, list: shown.filter((u) => u.country === c) })).filter((x) => x.list.length > 0);
  const flat = lands.length ? lands.flatMap((x) => x.list) : show === 'confirm' && !words.trim() ? shown.sort(byNeed) : shown;

  const seen = all.filter((u) => u.active).length;
  const wait = all.filter(mustCheck).sort(byNeed);
  /** Compared one after another, in the order in which they stood when it began. */
  const [run, setRun] = useState<{ list: UniLine[]; at: number } | null>(null);
  const next = () => {
    if (run!.at + 1 < run!.list.length) return setRun({ ...run!, at: run!.at + 1 });
    if (run!.list.length > 1) toast(t('q_all'));
    setRun(null);
  };
  const from = useNext(!!run, '.un-open');
  const check = (u: UniLine) => {
    from(flat.findIndex((x) => x.id === u.id));
    setRun({ list: [u], at: 0 });
  };
  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    if (words.trim()) document.querySelector<HTMLElement>('.un-open')?.focus();
  };

  const rows = (some: UniLine[], label?: string) => <ul className="rows" aria-label={label}>{some.map((u) => <Line key={u.id} u={u} bare={!!label} wide={wide} onCheck={() => check(u)} />)}</ul>;
  const add = <Btn kind="line" icon="plus" to={`${NEW}${qs({ name: words.trim() || undefined, country: country || undefined })}`}>{t('new_uni')}</Btn>;
  return (
    <div className="stack g24">
      <div className="un-lead">
        <div>
          <h2 className="h2">{seen ? t('seen', { n: seen }) : t('seen_none')}</h2>
          {seen > 0 && <p className="muted">{wait.length ? t('wait', { n: wait.length }) : t('wait_none')}</p>}
        </div>
        {wait.length > 0 && <Btn onClick={() => setRun({ list: wait, at: 0 })}>{t('start')}</Btn>}
      </div>
      <div className="stack g12">
        <div className="un-find">
          <form onSubmit={onSearch}><SearchBox label={w('search')} value={words} onChange={(q) => setQuery({ q })} /></form>
          <select className="input" aria-label={w('country')} value={country} onChange={(e) => setQuery({ country: e.target.value })}>
            <option value="">{t('any_country')}</option>
            {countries.map(({ c, name, n }) => <option key={c} value={c}>{name} ({n})</option>)}
          </select>
        </div>
        <Tabs label={t('show')} value={show} onChange={(k) => setQuery({ show: k === 'all' ? null : k })} tabs={(Object.keys(SHOW) as Which[]).map((key) => ({ key, label: t(key), count: near.filter(SHOW[key]).length }))} />
        {show === 'edited' && shown.length > 0 && <p className="muted">{t('edited_text')}</p>}
        {lands.length ? lands.map(({ c, name, list }) => (
          <section key={c}>
            <h3 className="h3 un-land"><Flag country={c} />{name} <small>{list.length}</small></h3>
            {rows(list, name)}
          </section>
        )) : flat.length ? rows(flat)
          : words.trim() || country ? <Empty icon="magnifying-glass" title={t('none_found')} action={<div className="cluster"><Btn kind="soft" onClick={() => setQuery({ q: null, country: null })}>{w('clear_filter')}</Btn>{add}</div>}>{t('none_found_text')}</Empty>
            : show === 'confirm' ? <Empty icon="check-circle" title={t('none_confirm')}>{t('wait_none')}</Empty>
              : <Empty icon={show === 'hidden' ? 'eye-slash' : 'pencil-simple'} title={t(`none_${show as 'hidden' | 'edited'}`)}>{t(`none_${show as 'hidden' | 'edited'}_text`)}</Empty>}
      </div>
      {run && <Check id={run.list[run.at].id} name={run.list[run.at].name} left={run.list.length - run.at - 1} onNext={next} onClose={() => setRun(null)} />}
    </div>
  );
}

/** `bare`: the country already stands above. */
function Line({ u, bare, wide, onCheck }: { u: UniLine; bare: boolean; wide: boolean; onCheck: () => void }) {
  const t = useT(unis);
  const f = useFmt();
  const place = [u.city, !bare && f.country(u.country)];
  const counts = [u.programs ? whole(t('n_programs', { n: u.programs })) : t('no_programs'), u.applications > 0 && whole(t('n_apps', { n: u.applications }))];
  return (
    <li className="un-line">
      <Tile word={u.slug} size={44} />
      <span className="row-main">
        <Link className="row-title un-open" to={`/staff/catalog/${u.id}`}>{u.name}</Link>
        <span className="row-sub">{line(wide ? place : [...place, ...counts])}</span>
        {!u.active && <span><Tag>{t('not_shown')}</Tag></span>}
      </span>
      {wide && <span className="row-sub">{line(counts)}</span>}
      <Checked u={u} />
      {mustCheck(u) && <Btn kind="soft" size="s" icon="check" aria-label={`${t('check')}: ${u.name}`} onClick={onCheck}>{t('check')}</Btn>}
    </li>
  );
}
