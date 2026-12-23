// "Where can I apply?" – how many universities in which countries, then these universities one by one, each under the
// best its programmes can offer; the filters in the address, and a way on for everybody. The rules are in shared/judge.ts,
// shared/find.ts and shared/standing.ts, what the address says in study/address.ts.
import { useEffect, useMemo, useRef, useState } from 'react';
import { activeKeys, conditional, NO_FILTER, openQuestions, results, wishesOf, type Found } from '../../shared/find';
import type { Catalog } from '../../shared/types';
import type { Country } from '../../shared/names';
import type { Profile } from '../../shared/profile';
import { coursesOf, universitiesFor, universitiesOf, type UniversityFound } from '../../shared/standing';
import { AutoNote, proofsIn } from '../auto';
import { useApp, useT } from '../context';
import { useGiven } from '../given';
import { study } from '../i18n/study';
import { useCatalog, useChances, useChancesIn, useUnread } from '../matches';
import { Missing, NotHere } from '../places/ask';
import { Star, useSaved } from '../places/saved';
import { Link, setQuery, useRoute } from '../router';
import { askFor, useSay } from '../say';
import { addressOf, hrefOf, inOrder, isWished, opensWith, PART, SORTS, universitiesIn, viewOf, type Wanted } from '../study/address';
import { awaited, Awaited, Coverage, Soon, useTelling } from '../study/countries';
import { Active, Filters, keyText } from '../study/filters';
import { Hidden, Lands, OtherLands, Stand, useHeadline } from '../study/lands';
import { Legend, Letters, LIST } from '../study/letters';
import { More } from '../study/more';
import { FoundList, FoundRow, programPath } from '../study/row';
import { UniRow } from '../study/uni';
import { Sheet } from '../ui/float';
import { Banner, Btn, Empty, Estimate, Icon, Page, SearchBox, Select, Show, Skeleton } from '../ui/kit';
import { useMedia } from '../ui/media';
import '../css/study.css';

export default function Study() {
  const t = useT(study);
  const { user } = useApp();
  const { all, catalog, profile, told, error, reload } = useChances();
  return (
    <Page title={t('study')} actions={user && user.role !== 'student' ? <Btn kind="line" size="s" to="/staff/data/preview">{t('as_student')}</Btn> : told && all && <Btn kind="line" size="s" to="/study/answers">{t('my_answers')}</Btn>}>
      {all && catalog ? <Results {...{ all, catalog, profile, told }} /> : error ? <Show q={{ data: undefined, error, loading: false, reload }}>{() => null}</Show> : <Loading />}
    </Page>
  );
}

function Loading() {
  const t = useT(study);
  return (
    <>
      <div className="stack g20" role="status" aria-label={t('loading')}><span className="skeleton rs-load-answer" /><div className="rs-load-lands"><span className="skeleton" /><span className="skeleton" /><span className="skeleton" /></div></div>
      <div aria-hidden="true"><Skeleton rows={5} /></div>
    </>
  );
}

const flat = (all: Found[], f: Wanted['f']) => Object.values(results(all, f).groups).flat();

/** Also where our staff look at them with rows that are not confirmed yet (staff/data/preview.tsx). */
export function Results({ all, catalog, profile, told }: { all: Found[]; catalog: Catalog; profile: Profile; told: boolean }) {
  const t = useT(study);
  const say = useSay();
  const { f: fmt } = say;
  const headline = useHeadline();
  const { user } = useApp();
  const { query } = useRoute();
  const saved = useSaved();
  const given = useGiven();
  const cat = useCatalog();
  const unread = useUnread();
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
  const proofs = useMemo(() => proofsIn(found), [found]);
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

  const ahead = chosen.length > 0 && chosen.length === f.countries.length;
  /** One country is open: it is a page of its own. */
  const place = f.countries.length === 1 && !ahead ? f.countries[0] : null;
  // Another country is another page: whoever uses the keys goes on from its heading.
  const top = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const onOpen = () => void (moved.current = true);
  useEffect(() => {
    if (moved.current) top.current?.focus({ preventScroll: true });
    moved.current = false;
  }, [place]);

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

  const none = !groups.a.length && !groups.b.length;
  const filters = activeKeys(f).filter((k) => k !== 'q').length + Number(view.saved) + Number(!!unlock);
  /** They are no longer the ones from the questionnaire, and there are some to go back to. */
  const changed = !view.wishes && activeKeys(wishes).length > 0 && (!isWished(f, wishes) || view.saved || !!unlock);
  const q = f.q.trim();
  const outside = q && filters ? flat(all, { ...NO_FILTER, q }).length - total : 0;
  const unpriced = f.price === null ? 0 : flat(pool, { ...f, price: null }).filter((x) => !x.price).length;
  const failed = open.filter((k) => unread.includes(k.code));
  const nothing = q ? t('not_found', { q }) : t('nothing');

  // The answer on top does not move with what is typed below it, and one country does not empty the others.
  const everywhere = plain ? [] : universitiesFor(pool, { ...f, q: '', countries: [] });
  const isHere = (code: Country) => !f.countries.length || f.countries.includes(code);
  const here = everywhere.filter((u) => isHere(u.university.country));
  /** Those that are missing in this answer. */
  const lost = failed.filter((k) => isHere(k.code));
  const to = (code: Country | null) => hrefOf({ f: { ...f, q: '', countries: code ? [code] : [] }, saved: view.saved, unlock }, wishes, view.sort, given?.page);
  const bare = (code: Country) => hrefOf({ f: { ...NO_FILTER, countries: [code], levels: f.levels, fields: f.fields }, saved: view.saved, unlock }, wishes, view.sort, given?.page);
  const has = (code: Country) => everywhere.some((u) => u.university.country === code);
  const cards = open.filter((k) => isHere(k.code) && (has(k.code) || (!view.saved && !unlock)));

  const { group } = view;
  const chosenOnes = group ? groups[group] : found;
  // The same rule as on top, also for one letter or a name: a course that only prepares for the field stands apart, below.
  const mine = plain ? [] : universitiesIn(universitiesOf(chosenOnes, f), view.sort);
  const courses = plain ? [] : universitiesIn(coursesOf(chosenOnes, f), view.sort);
  const unis = [...mine, ...courses];
  const list = plain ? inOrder(inOrder(found, 'price'), view.sort || 'date') : [];
  const count = plain ? list.length : unis.length;
  const shown = Math.min(count, view.n);

  const head = headline(here, f, place ? nameOf(place) : '');
  const [title, text, over] = ((): [string, string?, string?] => {
    if (ahead) {
      const names = (some: typeof chosen) => some.map((k) => fmt.text(k.name)).join(', ');
      return chosen.every((k) => k.state === 'soon') ? [t('soon_x', { x: names(chosen) })] : [t('checking_x', { x: names(chosen.filter((k) => k.state === 'open')) })];
    }
    if (plain) return [t('in_list', { n: all.length, k: new Set(all.map((x) => x.university.country)).size })];
    if (!here.length) {
      if (lost.length) return place ? [nameOf(place), t('land_failed')] : [t('failed', { x: lost.map((k) => fmt.text(k.name)).join(', ') }), t('land_failed')];
      const n = coursesOf(flat(pool, { ...f, q: '' }), f).length;
      return [n ? t('only_courses', { n }) : t('nothing'), n ? t('only_courses_text') : undefined, place ? nameOf(place) : undefined];
    }
    if (unlock) return [t('opens', { x: keyText(unlock, fmt), n: Object.values(results(pool, { ...f, q: '' }).groups).flat().length }), t('opens_text')];
    return [head.title, lost.length ? `${head.text} ${t('not_counted', { x: lost.map((k) => fmt.text(k.name)).join(', ') })}` : head.text, view.saved ? t('only_saved') : head.over];
  })();
  /** What the list below holds; without answers it says so only once something was looked for. */
  const hits = plain ? (ahead || (!q && !filters) ? '' : total ? t('found', { n: total }) : nothing) : mine.length ? t('found_u', { n: mine.length }) : count ? t('courses_u', { n: count }) : total ? t('none_here') : q ? nothing : '';
  /** The answer that would settle most; «I do not know» is an answer too. */
  const answered = plain || ahead ? [] : flat(pool, { ...f, q: '' });
  const first = openQuestions(answered).find((x) => !profile.extra.unsure.includes(x.question));
  /** What the institutions ask in words of their own is answered at the programme. Our staff have no such page in their preview. */
  const own = given ? [] : conditional(answered);
  const [nearest] = own;
  const terms = nearest && own.length > (first?.count ?? 0) ? { n: own.length, x: nearest.university.name, to: programPath(nearest) } : null;
  // One that touches hardly anything is not the question that matters most: it stands among the ways on.
  const ask = !terms && first && first.count * 10 >= answered.length ? first : undefined;

  const more = () => {
    setQuery({ n: String(view.n + PART) });
    // The button moves away from under the keyboard: it goes on at the first new one.
    setTimeout(() => document.querySelectorAll<HTMLElement>(`#${LIST} .fr-title`)[shown]?.focus({ preventScroll: true }));
  };
  const line = (u: UniversityFound) => <UniRow key={u.university.id} u={u} end={given ? given.end(u.university) : saved && <Star id={u.university.id} name={u.university.name} saved={saved} leaves={view.saved} />} />;
  const clear = () => change({ f: { ...NO_FILTER, q: f.q }, saved: false, unlock: null });
  const controls = <Filters w={view} all={all} change={change} saved={saved ? (ids?.length ?? 0) + away : null} nameOf={nameOf} />;
  /** Nothing to apply to now, and no question that would change it, or only because of the start they chose: then the ways on are open. */
  const wide = none && ((!ask && !terms) || !!start?.a);
  const ways = <More {...{ pool, list: found, w: view, plain, start, change, nameOf }} steps={!plain && (none || group === 'c')} skip={ask?.question} folded={!plain && total > 0 && (wide ? 'open' : true)} />;

  return (
    <>
      {failed.length > 0 && (
        <Banner tone="warn" title={t('failed', { x: failed.map((k) => fmt.text(k.name)).join(', ') })} action={<Btn kind="line" size="s" icon="arrow-clockwise" onClick={() => void cat.reload()}>{t('retry')}</Btn>}>{t('failed_text')}</Banner>
      )}
      <div className="stack g24">
        <div className="stack g12">
          {place && <Link className="link rs-all" to={to(null)} onClick={onOpen}><Icon name="arrow-left" size={20} />{t('all_countries')}</Link>}
          {over && <p className="rs-over">{over}</p>}
          <h2 ref={top} tabIndex={-1} className="answer rs-answer">{title}</h2>
          {text && <p className="lead">{text}</p>}
        </div>
        {chosen.length > 0 && <Awaited countries={ahead ? chosen : chosen.filter((k) => k.state === 'soon')} telling={telling} />}
        {plain ? !staff && <Invite title={t('ask_title')} text={t('ask_text')} /> : !ahead && (
          <>
            {place ? here.length > 0 && <Stand list={here} /> : cards.length > 0 && <Lands all={pool} f={f} list={everywhere} countries={cards} {...{ to, bare, unread, onOpen, telling }} />}
            {terms && (
              <section className="rs-key">
                <Icon name="lightbulb" size={26} />
                <div><h3 className="h3">{t('conditions')}</h3><p>{t('conditions_text', { n: terms.n, x: terms.x })}</p></div>
                <Btn to={terms.to}>{t('conditions_btn')}</Btn>
              </section>
            )}
            {ask && (
              <section className="rs-key">
                <Icon name="lightbulb" size={26} />
                <div><p className="small">{t('key_question')}</p><h3 className="h3">{say.t(`q_${ask.question}`)}</h3><p>{t('open_n', { n: ask.count })}</p></div>
                <Btn to={(given?.ask ?? askFor)(ask.question)} aria-label={`${say.t('t_answer')}: ${say.t(`q_${ask.question}`)}`}>{say.t('t_answer')}</Btn>
              </section>
            )}
          </>
        )}
        {!plain && f.countries.length > 0 && <OtherLands list={everywhere} countries={open.filter((k) => !isHere(k.code))} to={to} onOpen={onOpen} />}
        {!plain && !ahead && !unlock && <Hidden all={pool} f={f} end={<Btn kind="soft" size="s" onClick={() => change({ f: { ...NO_FILTER, countries: f.countries, levels: f.levels, fields: f.fields } })}>{t('show_hidden')}</Btn>} />}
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
          {/* On a phone what is typed shows its result at once, above the keyboard: the button still says how many filters are on. */}
          {(beside || !q) && <Active w={view} wishes={view.wishes} change={change} nameOf={nameOf}>
            {(filters > 1 || changed) && (
              <>
                {changed && <Btn kind="quiet" size="s" onClick={() => change({ f: wishes, saved: false, unlock: null })}>{t('my_wishes')}</Btn>}
                {filters > 1 && <Btn kind="quiet" size="s" onClick={clear}>{t('clear_all')}</Btn>}
              </>
            )}
          </Active>}
          {outside > 0 && <p>{t('outside', { n: outside })} <button type="button" className="link" onClick={() => change({ f: { ...NO_FILTER, q: f.q }, saved: false, unlock: null })}>{t('search_all')}</button></p>}
          {view.saved && away > 0 && <p className="muted">{t('away', { n: away })}. {t('away_text')}</p>}
        </div>
        {beside && (
          <aside className="rs-side" aria-label={t('filters')}>
            {/* Whoever uses the keys need not go through all of them. */}
            {shown > 0 && <Btn size="s" className="rs-past" onClick={() => document.querySelector<HTMLElement>(`#${LIST} .fr-title`)?.focus()}>{t('to_results')}</Btn>}
            {controls}
          </aside>
        )}
        <div id={LIST} className="rs-list">
          {!plain && total > 0 && (!q || group) && <Letters counts={{ a: groups.a.length, b: groups.b.length, c: groups.c.length, no: groups.no.length }} value={group} onChange={(g) => setQuery({ group: g, n: null })} />}
          {!plain && group && <p className="muted">{say.t(`${group}_text`)}</p>}
          {!plain && total > 0 && !q && ways}
          <div className="rs-hits" role="status">{hits && <h2 className="h2 rs-answer">{hits}</h2>}</div>
          <AutoNote proofs={proofs} />
          {!total ? (q && !outside ? <Missing name={q} /> : ways) : (
            <>
              {shown > 0 && (
                <FoundList label={plain ? hits || title : t('list')}>
                  {plain
                    ? list.slice(0, shown).map((x) => <FoundRow key={`${x.university.id} ${x.base.code}`} f={x} plain end={given ? given.end(x.university) : saved && <Star id={x.university.id} name={x.university.name} saved={saved} leaves={view.saved} />} />)
                    : (mine.length ? mine : courses).slice(0, shown).map(line)}
                </FoundList>
              )}
              {mine.length > 0 && courses.length > 0 && shown > mine.length && (
                <>
                  <div className="stack g4"><h2 className="h2">{t('courses_u', { n: courses.length })}</h2><p className="muted">{t('courses_text')}</p></div>
                  <FoundList label={t('courses_u', { n: courses.length })}>{courses.slice(0, shown - mine.length).map(line)}</FoundList>
                </>
              )}
              {count > shown && <Btn kind="line" full onClick={more}>{t('show_more')}</Btn>}
              {unpriced > 0 && <p className="small muted">{t('unpriced', { n: unpriced })}</p>}
              {!plain && <Estimate />}
            </>
          )}
        </div>
      </div>
      {!staff && (total > 0 || !q) && <NotHere name={q} />}
      {cover}
      {coming}
      {telling.sheet}
      {sheet && !beside && (
        <Sheet tall title={t('filters')} onClose={() => setSheet(false)} foot={<Btn full disabled={!total} onClick={() => setSheet(false)}>{!total ? t('show_none') : plain ? t('show_n', { n: total }) : t('show_u', { n: mine.length || count })}</Btn>}>
          <p className="sr" role="status">{!total ? t('show_none') : plain ? t('found', { n: total }) : t('found_u', { n: mine.length || count })}</p>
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
