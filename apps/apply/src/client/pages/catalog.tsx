// «Which universities can I get into?» – the answer, then the list it comes from.
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { tashkentToday } from '../../shared/dates';
import type { Profile } from '../../shared/profile';
import { findUniversities } from '../../shared/search';
import { levelOf, matchAll, tally, unlocks, type Match, type Unlock } from '../../shared/suggest';
import { useApp, useFmt, useT } from '../context';
import { useGuest } from '../guest';
import { places } from '../i18n/places';
import { useCatalog, useMatches } from '../matches';
import { Answers, toldBy } from '../places/answers';
import { Missing, NotHere } from '../places/ask';
import { Chosen, Filters, type FiltersProps } from '../places/filters';
import { Place } from '../places/row';
import { Star, useSaved } from '../places/saved';
import { useWide } from '../places/wide';
import { CAN, canApply, narrow, NO_FILTER, opens, opensLater, PART, sorted, wishOf, type Wish } from '../places/wish';
import { useWords } from '../places/words';
import { Link, setQuery, useRoute } from '../router';
import { Sheet } from '../ui/float';
import { Btn, Choice, Empty, Estimate, Icon, Page, Rows, SearchBox, Section, Show, Skeleton } from '../ui/kit';
import '../css/places.css';

const SORTS = { '': 'sort_chance', price: 'sort_price', date: 'sort_date' } as const;
/** The order of matchAll: open doors, closed ones, too little known, not yet. */
const GROUPS: string[][] = [CAN, ['wait'], ['info'], ['no']];

export default function Universities() {
  const { user } = useApp();
  const t = useT(places);
  const { query } = useRoute();
  const wish = useMemo(() => wishOf(query), [query]);
  const guest = useGuest();
  const { catalog, profile, list: ready, error, reload } = useMatches({}, user ? undefined : (guest ?? undefined));
  const saved = useSaved();
  const wide = useWide();
  const [sheet, setSheet] = useState<'filters' | 'answers' | null>(null);

  const { level, countries, field, teach, budget } = wish;
  const few = !!(level || countries.length || field || teach || budget);
  const [all, rest, unpriced = 0] = useMemo(() => {
    if (!ready || !catalog) return [];
    const today = tashkentToday();
    const want = { level: level || undefined, countries, field: field || undefined };
    const chosen = matchAll(narrow(catalog, { teach, budget }), profile, today, want);
    const ids = new Set(chosen.map((m) => m.university.id));
    const left = (list: Match[]) => list.filter((m) => !ids.has(m.university.id));
    return [
      chosen,
      // Somebody may look for a university by name that has nothing at their level.
      left(matchAll(catalog, profile, today, { level: 'all' })),
      budget ? left(matchAll(narrow(catalog, { teach, budget: 0 }), profile, today, want)).filter((m) => m.options.some((o) => o.usd === null)).length : 0,
    ];
  }, [ready, catalog, profile, level, countries.join(), field, teach, budget]);

  const waits = wish.saved && saved && !saved.ids ? saved : null;
  const list = !all || !rest || waits ? undefined : wish.saved && saved ? [...all, ...(few ? [] : rest)].filter((m) => saved.ids!.includes(m.university.id)) : all;
  const blank = (!!user && user.role !== 'student') || !all?.some((m) => m.best.ev.verdict !== 'info');
  const inside = list && wish.open && !blank ? list.filter(canApply) : list;
  const filters: FiltersProps = { wish, catalog, level: levelOf(profile), budget: profile.goals.budget };
  const failed = error ?? waits?.error;

  /** On a computer Enter goes on to the first one found; a phone only puts its keyboard away (SearchBox). */
  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    if (wish.q.trim()) document.querySelector<HTMLElement>('.pl-open')?.focus();
  };

  const clear = <Btn kind={wide ? 'line' : 'quiet'} onClick={() => setQuery(NO_FILTER)}>{t('clear_filter')}</Btn>;
  // The column keeps its place while the list is on its way: nothing jumps when it comes.
  const column = wide && (!!list || !failed);
  return (
    <Page title={t('universities')}>
      <div className={column ? 'with-aside pl-ahead pl-around' : 'pl-find'}>
        <form onSubmit={onSearch}><SearchBox label={t('search')} value={wish.q} onChange={(q) => setQuery({ q, n: null })} /></form>
        {column && <aside className="aside" aria-label={t('filter')}><div className="pl-column stack g24">{list ? <><Filters {...filters} />{few && clear}</> : <Skeleton lines={8} />}</div></aside>}
        <div className="pl-find">
          <Show q={{ data: list, error: failed, loading: !list, reload: async () => void (await Promise.all([reload(), waits?.reload()])) }} lines={8}>
            {(whole) => wish.q.trim()
              ? <Found wish={wish} list={inside!} rest={[...all!, ...rest!]} blank={blank} few={few || wish.saved || wish.open} />
              : <List {...{ wish, profile, few, blank, wide, unpriced }} list={whole} onFilter={() => setSheet('filters')} onTell={() => setSheet('answers')} />}
          </Show>
        </div>
      </div>
      {sheet === 'answers' && <Answers onClose={() => setSheet(null)} />}
      {sheet === 'filters' && (
        <Sheet
          title={t('filter')} onClose={() => setSheet(null)}
          foot={(
            <div className="pl-foot">
              {few && clear}
              <Btn disabled={!inside?.length} onClick={() => setSheet(null)}>{inside?.length ? t('see_n', { n: inside.length }) : t('nothing')}</Btn>
            </div>
          )}
        >
          <Filters {...filters} />
        </Sheet>
      )}
    </Page>
  );
}

interface ListProps { wish: Wish; list: Match[]; profile: Profile; few: boolean; blank: boolean; wide: boolean; /** How many the price limit leaves out only because their price is not known. */ unpriced: number; onFilter: () => void; onTell: () => void }
function List({ wish, list, profile, few, blank, wide, unpriced, onFilter, onTell }: ListProps) {
  const { user } = useApp();
  const t = useT(places);
  const f = useFmt();
  const keys = blank ? [] : unlocks(list);
  const key = keys.find((u) => u.test === wish.unlock);
  const shown = sorted(key ? list.filter((m) => opens(m, key)) : wish.open && !blank ? list.filter(canApply) : list, wish.sort);
  const part = shown.slice(0, wish.shown);
  const mixed = !!wish.sort || blank || !!key;
  // The answer above is the heading of the first ones; the others are told apart by their own.
  const [first, ...others] = mixed ? [part] : GROUPS.map((is) => part.filter((m) => is.includes(m.best.ev.verdict))).filter((some) => some.length);
  const lines = (some: Match[]) => (
    <>
      {!mixed && some[0]?.best.ev.verdict === 'no' && keys[0] && (
        <Link className="pl-key" to={`/universities?unlock=${keys[0].test}`} onClick={(e) => { e.preventDefault(); setQuery({ unlock: keys[0].test, open: null, n: null }); window.scrollTo(0, 0); }}>
          <Icon name="key" size={26} /><b>{t('unlock', { test: f.result(keys[0].test, keys[0].min), n: keys[0].count })}</b><Icon name="caret-right" size={18} />
        </Link>
      )}
      <Lines list={some} blank={blank} code={few} kept={wish.saved} />
    </>
  );
  const more = () => {
    setQuery({ n: String(wish.shown + PART) });
    // The button moves away from under the keyboard: it goes on at the first new one.
    setTimeout(() => document.querySelectorAll<HTMLElement>('.pl-open')[part.length]?.focus({ preventScroll: true }));
  };
  return (
    <>
      <Answer {...{ wish, few, list, profile, blank, onTell, keys }} unlock={key} />
      {(!wide || shown.length > 0 || wish.open || wish.saved) && (
        <div className="stack g8">
          <Tools {...{ wish, wide, onFilter, blank }} none={!shown.length} can={!blank && list.some(canApply)} />
          {!!first?.length && lines(first)}
        </div>
      )}
      {others.map((some) => <Section key={some[0].university.id} title={t(`g_${some[0].best.ev.verdict as 'wait' | 'info' | 'no'}`)}>{lines(some)}</Section>)}
      {shown.length > part.length && <Btn kind="line" full onClick={more}>{t('show_more')}</Btn>}
      {unpriced > 0 && !wish.saved && <p className="small muted">{t('unpriced', { n: unpriced })}</p>}
      {wish.saved && !few && !list.length && <Empty icon="star" title={t('no_saved')} action={<Btn kind="line" onClick={() => setQuery({ saved: null })}>{t('see_all')}</Btn>}>{t('no_saved_text')}</Empty>}
      {(!user || user.role === 'student') && !wish.saved && <NotHere />}
    </>
  );
}

function Lines({ list, blank, code, kept }: { list: Match[]; blank: boolean; code: boolean; kept?: boolean }) {
  const t = useT(places);
  const { data: catalog } = useCatalog();
  const words = useWords(catalog?.rates);
  const saved = useSaved();
  return (
    <div className="pl-list">
      <Rows label={t('universities')}>
        {list.map((m) => (
          <Place
            key={m.university.id} m={m} words={words} plain={blank} query={code ? `?p=${m.best.program.code}` : ''}
            star={saved && <Star id={m.university.id} name={m.university.name} saved={saved} leaves={kept} />}
          />
        ))}
      </Rows>
    </div>
  );
}

/** The question of the page answered in one sentence, for exactly the universities listed below it. */
function Answer({ wish, few, list, profile, blank, unlock, keys, onTell }: Pick<ListProps, 'wish' | 'few' | 'list' | 'profile' | 'blank' | 'onTell'> & { unlock?: Unlock; keys: Unlock[] }) {
  const { user } = useApp();
  const t = useT(places);
  const f = useFmt();
  const guest = useGuest();
  if (!list.length) return wish.saved && !few ? null : <Part title={t('nothing')} text={t('nothing_text')} actions={<Btn kind="line" onClick={() => setQuery(NO_FILTER)}>{t('clear_filter')}</Btn>} />;
  if (user && user.role !== 'student') return <Part title={t('in_list', { n: list.length, k: new Set(list.map((m) => m.university.country)).size })} />;
  if (unlock) {
    const late = list.filter((m) => opensLater(m, unlock)).length;
    const some = keys.filter((u, i) => i < 4 || u === unlock);
    return (
      <Part
        title={t('unlock', { test: f.result(unlock.test, unlock.min), n: unlock.count })} text={`${t('unlock_text')}${late ? ` ${t('unlock_late', { n: late })}` : ''}`} estimate
        actions={(
          <>
            {some.length > 1 && <Choice label={t('unlock_other')} hideLabel options={some.map((u) => ({ value: u.test, label: <>{f.result(u.test, u.min)} <span className="pl-n">+{u.count}</span></> }))} value={unlock.test} onChange={(test) => setQuery({ unlock: test, n: null })} />}
            <Btn kind="line" onClick={() => setQuery({ unlock: null, n: null })}>{t('see_all')}</Btn>
          </>
        )}
      />
    );
  }

  const n = tally(list);
  const can = n.safe + n.good + n.hard;
  const asks = new Set(list.flatMap((m) => (m.best.ev.verdict === 'info' ? m.best.ev.checks.filter((c) => c.state === 'info').map((c) => (c.key === 'language' ? 'certs' : 'study')) : [])));
  const total = list.length;
  if (blank && !user && !guest) return <Part title={t('guest_title')} text={t('guest_text', { total })} actions={<Btn size="l" onClick={onTell}>{t('guest_btn')}</Btn>} />;
  if (blank) {
    const both = asks.size > 1;
    return (
      <Part
        title={t(both ? 'ask_both' : asks.has('certs') ? 'ask_certs' : 'ask_study')}
        text={`${t('ask_text', { total })}${asks.has('certs') ? ` ${t('ask_no_cert')}` : ''}`}
        actions={!user ? <Btn size="l" onClick={onTell}>{t('guest_go_on')}</Btn> : (
          <>
            {asks.has('study') && <Btn size="l" to="/profile/study">{t('btn_study')}</Btn>}
            {asks.has('certs') && <Btn size="l" kind={both ? 'line' : 'main'} to="/profile/certs">{t('btn_certs')}</Btn>}
          </>
        )}
      />
    );
  }
  // «I can apply» is pressed, and there is nothing of the kind: no list stands below.
  const bare = wish.open && !can;
  const title = can ? t(wish.saved ? 'can_saved' : 'can', { total, n: can }) : n.wait ? t('can_wait', { n: n.wait }) : t(few || wish.saved ? 'can_none_few' : 'can_none');
  const text = [can > 0 && n.wait > 0 && t('more_wait', { n: n.wait }), n.info > 0 && t('more_info', { n: n.info }), !can && !n.wait && !bare && t('can_none_text')].filter(Boolean).join(' ');
  return (
    <Part title={title} text={text} estimate actions={bare && <Btn kind="line" onClick={() => setQuery({ open: null, n: null })}>{t('see_all')}</Btn>}>
      <p className="small muted">
        {toldBy(profile, wish.level || levelOf(profile), t, f)}{'. '}
        {user ? <Link className="link pl-tap" to="/profile">{t('change')}</Link> : <button type="button" className="link pl-tap" onClick={onTell}>{t('change')}</button>}
      </p>
    </Part>
  );
}
const Part = ({ title, text, actions, estimate, children }: { title: string; text?: string; actions?: ReactNode; estimate?: boolean; children?: ReactNode }) => (
  <section className="pl-answer">
    <h2 className="answer">{title}</h2>
    {text && <p className="lead">{text}</p>}
    {actions && <div className="cluster">{actions}</div>}
    {(children || estimate) && <div className="stack g4">{children}{estimate && <Estimate />}</div>}
  </section>
);

/** Over the list: the order, and where there is no filter column the way to the filters and what is chosen. */
function Tools({ wish, blank, wide, none, can, onFilter }: Pick<ListProps, 'wish' | 'blank' | 'wide' | 'onFilter'> & { /** Nothing is listed. */ none: boolean; /** Some doors are open. */ can: boolean }) {
  const t = useT(places);
  const saved = useSaved();
  const row = useRef<HTMLDivElement>(null);
  // Come back to by a link or a reload: the switch that is on must not lie beyond the edge of a phone.
  useEffect(() => {
    const on = [...(row.current?.querySelectorAll<HTMLElement>('[aria-pressed="true"]') ?? [])].at(-1);
    if (on) row.current!.scrollLeft = on.offsetLeft + on.offsetWidth + 16 - row.current!.clientWidth;
  }, []);
  const n = wish.countries.length + [wish.level, wish.budget, wish.teach, wish.field].filter(Boolean).length;
  const flip = (key: 'open' | 'saved') => (
    <button type="button" className="pl-chip" aria-pressed={wish[key]} onClick={() => setQuery({ [key]: wish[key] ? null : '1', unlock: null, n: null })}>
      {key === 'saved' && <Icon name={wish.saved ? 'star/fill' : 'star'} size={18} />}{t(`only_${key}`)}
    </button>
  );
  const sort = !none && (
    <select className={wide ? 'input pl-sort' : ''} aria-label={t('sort')} value={wish.sort} onChange={(e) => setQuery({ sort: e.target.value, n: null })}>
      {Object.entries(SORTS).map(([k, label]) => <option key={k} value={k}>{t(blank && !k ? 'sort_open' : label)}</option>)}
    </select>
  );
  return (
    <div ref={row} className="pl-tools">
      {!wide && <button type="button" className="pl-chip" onClick={onFilter}><Icon name="sliders-horizontal" size={18} />{t('filter')}{n > 0 && <span className="pl-n">{n}</span>}</button>}
      {/* A phone has no room for the words of the usual order: there it is only a sign. */}
      {wide ? sort : sort && <span className={`pl-chip pl-order ${wish.sort ? 'on' : ''}`}><Icon name="sort-ascending" size={20} />{wish.sort && t(SORTS[wish.sort])}{sort}</span>}
      {!wide && <Chosen wish={wish} />}
      {(can || wish.open) && flip('open')}
      {saved && (!none || wish.saved) && flip('saved')}
    </div>
  );
}

/** What the words typed find: in the chosen list first, then in the rest of the catalog. */
function Found({ wish, list, rest, blank, few }: { wish: Wish; list: Match[]; rest: Match[]; blank: boolean; few: boolean }) {
  const { user } = useApp();
  const t = useT(places);
  const ids = new Set(list.map((m) => m.university.id));
  const pool = [...list, ...rest.filter((m) => !ids.has(m.university.id))];
  const by = new Map(pool.map((m) => [m.university, m]));
  const hits = findUniversities(wish.q, [...by.keys()]).map((u) => by.get(u)!);
  if (!hits.length) return <Missing name={wish.q.trim().slice(0, 120)} />;
  const inside = few ? hits.filter((m) => ids.has(m.university.id)) : hits;
  const outside = few ? hits.filter((m) => !ids.has(m.university.id)) : [];
  return (
    <>
      <div className="stack">
        <p className="muted" role="status">{t('found', { n: hits.length })}</p>
        {inside.length > 0 && <Lines list={inside} blank={blank} code={few} />}
      </div>
      {outside.length > 0 && <Section title={t('found_outside')}><Lines list={outside} blank={blank} code={false} /></Section>}
      {!blank && <Estimate />}
      {(!user || user.role === 'student') && <NotHere name={wish.q.trim()} />}
    </>
  );
}
