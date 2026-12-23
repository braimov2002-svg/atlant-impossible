// "Where can I apply?" – every programme under one of three letters, the filters in the address, and a way on for
// everybody. The rules are in shared/judge.ts and shared/find.ts, what the address says in study/address.ts.
import { useEffect, useMemo, useRef, useState } from 'react';
import { activeKeys, NO_FILTER, results, ripe, wishesOf, type Found } from '../../shared/find';
import type { Catalog } from '../../shared/types';
import type { Country } from '../../shared/names';
import type { Profile } from '../../shared/profile';
import { useApp, useT } from '../context';
import { study } from '../i18n/study';
import { useCatalog, useChances, useChancesIn } from '../matches';
import { Missing, NotHere } from '../places/ask';
import { Star, useSaved } from '../places/saved';
import { setQuery, useRoute } from '../router';
import { useSay } from '../say';
import { addressOf, GROUPS, inOrder, opensWith, PART, SORTS, viewOf, type Wanted } from '../study/address';
import { awaited, Awaited, Coverage, Soon, useTelling } from '../study/countries';
import { Active, Filters, keyText } from '../study/filters';
import { Legend, Letters, LIST, tabOf } from '../study/letters';
import { More } from '../study/more';
import { FoundList, FoundRow } from '../study/row';
import { Sheet } from '../ui/float';
import { Banner, Btn, Empty, Estimate, Page, SearchBox, Select, Show, Skeleton } from '../ui/kit';
import { useMedia } from '../ui/media';
import '../css/study.css';

export default function Study() {
  const t = useT(study);
  const { all, catalog, profile, told, error, reload } = useChances();
  return (
    <Page title={t('study')} actions={told && all && <Btn kind="line" size="s" to="/study/answers">{t('my_answers')}</Btn>}>
      {all && catalog ? <Results {...{ all, catalog, profile, told }} /> : error ? <Show q={{ data: undefined, error, loading: false, reload }}>{() => null}</Show> : <Loading />}
    </Page>
  );
}

function Loading() {
  const t = useT(study);
  return (
    <>
      <div className="stack g20" role="status" aria-label={t('loading')}><span className="skeleton rs-load-answer" /><span className="skeleton rs-load-letters" /></div>
      <div aria-hidden="true"><Skeleton rows={5} /></div>
    </>
  );
}

const flat = (all: Found[], f: Wanted['f']) => Object.values(results(all, f).groups).flat();

function Results({ all, catalog, profile, told }: { all: Found[]; catalog: Catalog; profile: Profile; told: boolean }) {
  const t = useT(study);
  const say = useSay();
  const { f: fmt } = say;
  const { user } = useApp();
  const { query } = useRoute();
  const saved = useSaved();
  const cat = useCatalog();
  const telling = useTelling(catalog.countries);
  const [sheet, setSheet] = useState(false);
  // Beside the filters the lines of the list still have to have room for their wide form.
  const beside = useMedia(user ? '(min-width: 1280px)' : '(min-width: 1024px)');
  const staff = !!user && !saved;
  /** Nobody has answered anything: then no programme has a letter. */
  const plain = !told;

  const wishes = useMemo(() => (told ? wishesOf(profile) : NO_FILTER), [told, profile]);
  const view = useMemo(() => {
    const v = viewOf(query, wishes);
    // A link sent by somebody who keeps things, or has answers, to somebody who does not.
    return { ...v, saved: v.saved && !!saved, unlock: plain ? null : v.unlock };
  }, [query, wishes, !saved, plain]);
  const { f, unlock } = view;
  const { ids, away = 0 } = saved ?? {};
  const poolOf = (w: Wanted, from = all) => {
    const kept = w.saved ? from.filter((x) => ids?.includes(x.university.id)) : from;
    return w.unlock ? opensWith(kept, w.unlock) : kept;
  };
  const pool = useMemo(() => poolOf(view), [all, view.saved, unlock, ids]);
  const { groups, total } = useMemo(() => results(pool, f), [pool, f]);
  const found = useMemo(() => Object.values(groups).flat(), [groups]);
  // The start they wish for stands in no filter, but keeps programmes away like one: what there is with any other.
  const { term } = profile.goals;
  const free = useMemo(() => ({ ...profile, goals: { ...profile.goals, term: '' } }), [profile]);
  const anytime = useChancesIn({ ...cat, data: term ? cat.data : undefined }, free).all;
  const start = useMemo(() => {
    const other = anytime && results(poolOf(view, anytime), f).groups;
    return other && { a: Math.max(0, other.a.length - groups.a.length), b: Math.max(0, other.b.length - groups.b.length) };
  }, [anytime, view, ids, groups]);

  const nameOf = (code: Country) => fmt.text(catalog.countries.find((k) => k.code === code)?.name) || fmt.country(code);
  const change = (next: Partial<Wanted>) => {
    const w: Wanted = { f, saved: view.saved, unlock, ...next };
    // An open group that loses its last programme would look as if there were none at all.
    const shut = view.group && !results(poolOf(w), w.f).groups[view.group].length;
    setQuery({ ...addressOf(w, wishes), ...(shut ? { group: null } : {}) });
  };

  const waiting = catalog.countries.filter(awaited);
  const chosen = waiting.filter((k) => f.countries.includes(k.code));
  const open = catalog.countries.filter((k) => k.state === 'open');
  const coming = <Soon countries={waiting.filter((k) => !chosen.includes(k) && k.state === 'soon')} telling={telling} />;
  const cover = <Coverage countries={open.filter((k) => !f.countries.length || f.countries.includes(k.code))} />;

  if (waiting.length === catalog.countries.length) {
    return (
      <>
        <div className="stack g16">
          <h2 className="answer">{t('wait_title')}</h2>
          <p className="lead">{t('wait_text')}</p>
          {told && <p className="lead">{t('wait_told')}</p>}
        </div>
        <Awaited countries={waiting.filter((k) => k.state === 'open' || chosen.includes(k))} telling={telling} />
        {plain && !staff && <Invite title={t('wait_which')} text={t('wait_ask')} />}
        {coming}
        <Coverage countries={open} />
        {!staff && <NotHere />}
        {telling.sheet}
      </>
    );
  }
  if (view.saved && !ids) return saved?.error ? <Show q={{ data: undefined, error: saved.error, loading: false, reload: saved.reload }}>{() => null}</Show> : <Loading />;
  if (view.saved && !ids!.length) {
    return <Empty icon="star" title={away ? t('away', { n: away }) : t('no_saved')} action={<Btn kind="line" onClick={() => change({ saved: false })}>{t('show_all')}</Btn>}>{t(away ? 'away_text' : 'no_saved_text')}</Empty>;
  }

  const group = view.group || (GROUPS.find((g) => groups[g].length) ?? 'a');
  const next = GROUPS.find((g) => groups[g].length);
  const list = plain ? inOrder(inOrder(found, 'price'), view.sort || 'date') : inOrder(groups[group], view.sort);
  const part = list.slice(0, view.n);
  const none = !groups.a.length && !groups.b.length;
  const filters = activeKeys(f).filter((k) => k !== 'q').length + Number(view.saved) + Number(!!unlock);
  /** They are no longer the ones from the questionnaire, and there are some to go back to. */
  const changed = !view.wishes && activeKeys(wishes).length > 0;
  const q = f.q.trim();
  const outside = q && filters ? flat(all, { ...NO_FILTER, q }).length - total : 0;
  const unpriced = f.price === null ? 0 : flat(pool, { ...f, price: null }).filter((x) => !x.price).length;
  const failed = cat.error ? open.filter((k) => k.entered && !all.some((x) => x.university.country === k.code)) : [];

  const ahead = chosen.length > 0 && chosen.length === f.countries.length;
  const nothing = q ? t('not_found', { q }) : t('nothing');
  const [title, text] = ((): [string, string?] => {
    if (ahead) return chosen.every((k) => k.state === 'soon') ? [t('soon_x', { x: chosen.map((k) => fmt.text(k.name)).join(', ') })] : [t('wait_title')];
    if (plain) return [t('in_list', { n: all.length, k: new Set(all.map((x) => x.university.country)).size })];
    if (!total) return [nothing];
    if (unlock) return [t('opens', { x: keyText(unlock, fmt), n: total }), t('opens_text')];
    if (groups.a.length) return [t('can', { n: groups.a.length })];
    if (groups.b.length) return [t('can_b', { n: groups.b.length })];
    const waits = ripe(groups.c);
    if (waits) return [t('ripe', { n: waits.n }), waits.day ? t('ripe_day', { day: fmt.day(waits.day) }) : say.t('t_next_round_text')];
    return groups.c.length ? [t('can_c', { n: Math.min(...groups.c.map((x) => x.steps.length)) })] : [t('can_no')];
  })();

  /** Without answers the heading stays what it is: the list says itself what was found. */
  const hits = !plain || ahead || (!q && !filters) ? '' : total ? t('found', { n: total }) : nothing;

  const more = () => {
    setQuery({ n: String(view.n + PART) });
    // The button moves away from under the keyboard: it goes on at the first new one.
    setTimeout(() => document.querySelectorAll<HTMLElement>(`#${LIST} .fr-title`)[part.length]?.focus({ preventScroll: true }));
  };
  const clear = () => change({ f: { ...NO_FILTER, q: f.q }, saved: false, unlock: null });
  const controls = <Filters w={view} all={all} change={change} saved={saved ? (ids?.length ?? 0) + away : null} nameOf={nameOf} />;
  const steps = !none && group === 'c';
  /** Nothing to apply to now, and only because of the start they chose. */
  const elsewhen = !groups.a.length && !!start?.a;
  const above = none || steps || elsewhen;
  const ways = <More {...{ pool, list: found, w: view, plain, steps, start, change, nameOf }} first={above} />;

  return (
    <>
      {failed.length > 0 && (
        <Banner tone="warn" title={t('failed', { x: failed.map((k) => fmt.text(k.name)).join(', ') })} action={<Btn kind="line" size="s" icon="arrow-clockwise" onClick={() => void cat.reload()}>{t('retry')}</Btn>}>{t('failed_text')}</Banner>
      )}
      <div className="stack g20">
        <div role={plain ? undefined : 'status'}><h2 className="answer rs-answer">{title}</h2></div>
        {text && <p className="lead">{text}</p>}
        {chosen.length > 0 && <Awaited countries={chosen} telling={telling} />}
        {plain ? !staff && <Invite title={t('ask_title')} text={t('ask_text')} /> : !ahead && <Letters counts={{ a: groups.a.length, b: groups.b.length, c: groups.c.length, no: groups.no.length }} value={group} onChange={(g) => setQuery({ group: g, n: null })} />}
      </div>
      <div className={`rs-body${beside ? ' beside' : ''}`}>
        <div className="rs-tools">
          <div className="rs-line">
            <Search q={f.q} onChange={(q) => change({ f: { ...f, q } })} />
            <div className="rs-order">
              <Select label={t('sort')} empty={plain ? false : t('sort_best')} value={view.sort || (plain ? 'date' : '')} onChange={(sort) => setQuery({ sort, n: null })} options={SORTS.map((s) => ({ value: s, label: t(`sort_${s}`) }))} />
              {!beside && <Btn kind="line" icon="sliders-horizontal" aria-label={filters ? t('filters_on', { n: filters }) : undefined} onClick={() => setSheet(true)}>{t('filters')}{filters > 0 && <span className="rs-n">{filters}</span>}</Btn>}
            </div>
          </div>
          <Active w={view} wishes={view.wishes} change={change} nameOf={nameOf}>
            {(filters > 1 || changed) && (
              <>
                {changed && <Btn kind="quiet" size="s" onClick={() => change({ f: wishes, saved: false, unlock: null })}>{t('my_wishes')}</Btn>}
                {filters > 1 && <Btn kind="quiet" size="s" onClick={clear}>{t('clear_all')}</Btn>}
              </>
            )}
          </Active>
          {outside > 0 && <p>{t('outside', { n: outside })} <button type="button" className="link" onClick={() => change({ f: { ...NO_FILTER, q: f.q }, saved: false, unlock: null })}>{t('search_all')}</button></p>}
          {view.saved && away > 0 && <p className="muted">{t('away', { n: away })}. {t('away_text')}</p>}
        </div>
        {beside && (
          <aside className="rs-side" aria-label={t('filters')}>
            {/* Whoever uses the keys need not go through all of them. */}
            {part.length > 0 && <Btn size="s" className="rs-past" onClick={() => document.querySelector<HTMLElement>(`#${LIST} .fr-title`)?.focus()}>{t('to_results')}</Btn>}
            {controls}
          </aside>
        )}
        <div id={LIST} className="rs-list" {...(plain || !total ? {} : { role: 'tabpanel', 'aria-labelledby': tabOf(group) })}>
          {plain && <div className="rs-hits" role="status">{hits && <h2 className="h2 rs-answer">{hits}</h2>}</div>}
          {!total ? (q && !outside ? <Missing name={q} /> : ways) : (
            <>
              {!plain && !unlock && (list.length ? <p className="muted">{say.t(`${group}_text`)}</p> : (
                <div className="cluster">{t('none_here')}{next && <Btn kind="line" size="s" onClick={() => setQuery({ group: next, n: null })}>{t('see_group', { x: next === 'no' ? `«${say.t('no')}»` : next.toUpperCase() })}</Btn>}</div>
              ))}
              {!plain && above && ways}
              {part.length > 0 && (
                <FoundList label={plain ? hits || title : say.t(group)}>
                  {part.map((x) => <FoundRow key={`${x.university.id} ${x.base.code}`} f={x} plain={plain} end={saved && <Star id={x.university.id} name={x.university.name} saved={saved} leaves={view.saved} />} />)}
                </FoundList>
              )}
              {list.length > part.length && <Btn kind="line" full onClick={more}>{t('show_more')}</Btn>}
              {unpriced > 0 && <p className="small muted">{t('unpriced', { n: unpriced })}</p>}
              {!plain && <Estimate />}
              {!plain && !above && ways}
            </>
          )}
        </div>
      </div>
      {!staff && (total > 0 || !q) && <NotHere name={q} />}
      {cover}
      {coming}
      {telling.sheet}
      {sheet && !beside && (
        <Sheet tall title={t('filters')} onClose={() => setSheet(false)} foot={<Btn full disabled={!total} onClick={() => setSheet(false)}>{total ? t('show_n', { n: total }) : t('show_none')}</Btn>}>
          <p className="sr" role="status">{total ? t('found', { n: total }) : t('show_none')}</p>
          {controls}
        </Sheet>
      )}
    </>
  );
}

/** Shown at once, searched a moment later: otherwise the page would move with every letter. */
function Search({ q, onChange }: { q: string; onChange: (q: string) => void }) {
  const t = useT(study);
  const [typed, setTyped] = useState(q);
  const sent = useRef(q);
  const timer = useRef(0);
  const latest = useRef(onChange);
  latest.current = onChange;
  useEffect(() => {
    // Changed from outside – taken off, or «back» – not by what is being typed here.
    if (q === sent.current) return;
    sent.current = q;
    setTyped(q);
  }, [q]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const send = (v: string) => {
    clearTimeout(timer.current);
    if (v === sent.current) return;
    sent.current = v;
    latest.current(v);
  };
  const type = (v: string) => {
    setTyped(v);
    clearTimeout(timer.current);
    if (v) timer.current = window.setTimeout(() => send(v), 250);
    else send(v);
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send(typed);
        // On a computer Enter goes on to the first one found; a phone only puts its keyboard away (SearchBox).
        if (typed.trim() && window.matchMedia('(pointer: fine)').matches) setTimeout(() => document.querySelector<HTMLElement>(`#${LIST} .fr-title`)?.focus());
      }}
    >
      <SearchBox label={t('search')} value={typed} onChange={type} />
    </form>
  );
}

/** The one invitation of the page: a few answers, and every programme gets its letter. */
function Invite({ title, text }: { title: string; text: string }) {
  const t = useT(study);
  const { user } = useApp();
  return (
    <section className="panel rs-invite">
      <h2 className="h2">{title}</h2>
      <p>{text}</p>
      <Legend />
      <div className="cluster rs-start">
        <Btn size="l" to="/study/answers">{t('start')}</Btn>
        {!user && <span className="small muted">{t('ask_guest')}</span>}
      </div>
    </section>
  );
}
