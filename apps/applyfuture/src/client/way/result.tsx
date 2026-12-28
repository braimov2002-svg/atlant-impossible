// The whole way at one look: every level with how many universities it has for them, the universities sorted by what still
// stands in between, and the steps that lead on. What is only unanswered never stands among what is really missing.
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { Country, Level } from '../../shared/names';
import { RANKING, rankOf } from '../../shared/ranking';
import { onCondition, type Budget, type LevelWays, type UniversityWay, type Way, type WayGroup, type WayStep } from '../../shared/ways';
import { AutoNote, proofsIn } from '../auto';
import { Pick, PickHint, usePicks } from '../choose/pick';
import { useFmt, useT } from '../context';
import { asked } from '../i18n/answers';
import { common } from '../i18n/common';
import { way } from '../i18n/way';
import { Link, setQuery, useRoute } from '../router';
import { small, useSay } from '../say';
import { useUnread } from '../matches';
import { programPath } from '../study/row';
import type { IconName } from '../ui/icons';
import { Banner, Btn, Estimate, Flag, Fold, Icon, Tabs, Tag, useCalm } from '../ui/kit';
import { Steps } from '../ui/line';
import { Tile } from '../ui/tile';
import { Choices } from './choices';
import { openLevel } from './store';
import type { MyWay } from './use';
import { useSaid, useStandText } from './words';

/** The groups as they stand on the page: what can be applied for only on a condition has its own heading. */
type Shown = WayGroup | 'condition';
const LOOK: Record<Shown, IconName> = { now: 'check', condition: 'swap', answers: 'question', waiting: 'clock', step: 'arrow-right', more: 'path', no: 'minus' };
const FIRST = 3;
/** Those that are not out of the question. */
export const openOf = (l: LevelWays) => l.universities - l.groups.no.length;

export function Result({ me, levels, level, head }: { me: MyWay; levels: LevelWays[]; level: LevelWays; /** The heading: the short answer above leads here. */ head: RefObject<HTMLHeadingElement | null> }) {
  const t = useT(way);
  const f = useFmt();
  const say = useSay();
  const c = useT(common);
  const said = useSaid();
  const calm = useCalm(said(level));
  const { now, answers, waiting, step, more } = level.groups;
  const shown = ([
    ['now', now.filter((u) => !onCondition(u.best))], ['condition', now.filter((u) => onCondition(u.best))], ['answers', answers], ['waiting', waiting], ['step', step], ['more', more],
  ] satisfies [Shown, UniversityWay[]][]).filter(([, list]) => list.length);
  const unread = useUnread().filter((k) => !me.profile.goals.countries.length || me.profile.goals.countries.includes(k));
  const closed = level.closed[0];
  const picks = usePicks();
  const ways = useRef<HTMLHeadingElement>(null);
  /** Come back for one more university: not to the field, to the results. */
  const come = useRoute().query.has('at');
  useEffect(() => {
    if (!come) return;
    // After the page itself has been put at its top (router.tsx).
    const timer = setTimeout(() => {
      setQuery({ at: null });
      head.current?.scrollIntoView({ block: 'start' });
      head.current?.focus({ preventScroll: true });
    });
    return () => clearTimeout(timer);
  }, [come]);
  return (
    <section className="wy-result" aria-busy={me.busy}>
      <h2 className="h1" ref={head} tabIndex={-1}>{t('result')}</h2>
      <Tabs<Level> label={t('levels')} value={level.level} onChange={openLevel} tabs={levels.map((l) => ({ key: l.level, label: f.upper(f.level(l.level)), count: openOf(l) }))} />
      <p className="sr" role="status">{calm}</p>
      {(shown.length > 0 || level.ways.length > 0) && <button type="button" className="link wy-jump" onClick={() => { ways.current?.scrollIntoView({ block: 'start' }); ways.current?.focus({ preventScroll: true }); }}><Icon name="path" size={18} />{t('to_way')}</button>}
      <div className="wy-both" role="tabpanel" aria-label={f.upper(f.level(level.level))}>
        <div className="wy-groups">
          {unread.length > 0
            ? <div className="wy-failed"><p>{t('unread', { x: unread.map(f.country).join(', ') })}</p><Btn kind="line" icon="arrow-clockwise" onClick={() => void me.reload()}>{c('retry')}</Btn></div>
            : <Choices {...{ me, level, head }} />}
          <WithinBudget level={level} most={me.profile.goals.budget} />
          {!level.open && closed && <Banner tone="warn">{t('closed', { x: small(say.need(closed.check)) })}</Banner>}
          {picks && shown.some(([g]) => g !== 'more') && <PickHint />}
          {shown.map(([g, list]) => <Group key={`${level.level} ${g}`} g={g} list={list} />)}
          {level.groups.no.length > 0 && <Fold title={`${t('g_no')}: ${level.groups.no.length}`}><p className="wy-hint">{t('g_no_text')}</p><List list={level.groups.no} /></Fold>}
          {level.hidden > 0 && <p className="wy-hint">{t('hidden', { n: level.hidden })}</p>}
          {shown.some(([, list]) => list.some((u) => rankOf(u.university)?.by === 'leiden')) && <p className="wy-hint">{t('rank_what', { of: f.num(RANKING.of) })}</p>}
          <AutoNote proofs={proofsIn(shown.flatMap(([, list]) => list.slice(0, FIRST).map((u) => u.best.found)))} />
          {level.universities > 0 && <Estimate />}
        </div>
        <Ways level={level} wanted={me.profile.goals.countries} head={ways} />
      </div>
    </section>
  );
}

/** What the money they can pay means here, in one line; nothing is taken out of the list for it. */
export function useBudgetText() {
  const t = useT(way);
  const f = useFmt();
  return ({ within, above, unknown }: Budget, most: number) => {
    const x = f.money(most, 'USD');
    return [within ? t('budget', { x, n: within }) : t('budget_none', { x }), above && t('budget_above', { n: above }), unknown && t('budget_unknown', { n: unknown }), (above || unknown) && t('budget_all')].filter(Boolean).join(' ');
  };
}
function WithinBudget({ level: { budget }, most }: { level: LevelWays; most: number | null }) {
  const text = useBudgetText();
  return budget && most !== null && budget.within + budget.above + budget.unknown > 0 ? <p className="wy-hint" data-budget>{text(budget, most)}</p> : null;
}

function Group({ g, list }: { g: Shown; list: UniversityWay[] }) {
  const t = useT(way);
  return (
    <section className={`wy-group ${g}`} data-group={g}>
      <h3 className="h2"><span className="wy-mark"><Icon name={LOOK[g]} size={16} /></span>{t(`g_${g}`)}<span className="wy-n">{list.length}</span></h3>
      <p className="wy-hint">{t(`g_${g}_text`)}</p>
      <List list={list} />
    </section>
  );
}
function List({ list }: { list: UniversityWay[] }) {
  const t = useT(way);
  const box = useRef<HTMLUListElement>(null);
  const [all, setAll] = useState(false);
  return (
    <>
      <ul className="wy-list" ref={box}>{(all ? list : list.slice(0, FIRST)).map((u) => <Uni key={u.university.id} u={u} />)}</ul>
      {!all && list.length > FIRST && (
        <div><Btn kind="line" size="s" onClick={() => { setAll(true); requestAnimationFrame(() => box.current?.querySelectorAll<HTMLElement>('.wy-name')[FIRST]?.focus()); }}>{t('more_unis', { n: list.length - FIRST })}</Btn></div>
      )}
    </>
  );
}
function Uni({ u }: { u: UniversityWay }) {
  const t = useT(way);
  const say = useSay();
  const stand = useStandText();
  const { f } = say;
  const { university: x, best } = u;
  const rank = rankOf(x);
  const { text, also, asks, note, instead } = stand(u);
  const picks = usePicks(u.group);
  return (
    <li className="wy-uni">
      <Tile word={x.slug} size={48} plain={u.group === 'no'} />
      <div>
        <Link className="wy-name" to={programPath(best.found)}>{x.name}</Link>
        <span className="wy-place"><Flag country={x.country} />{x.city}, {f.country(x.country)}{rank && `, ${t(rank.by === 'qs' ? 'rank_qs' : 'rank_leiden', { n: f.num(rank.world), year: RANKING.year })}`}{x.demo && <Tag>DEMO</Tag>}</span>
        <span className="wy-program">{f.text(best.found.program.name)}. <span className="muted">{say.price(best.found.price)}</span></span>
        <span className="wy-stand"><Icon name={LOOK[u.group === 'now' && onCondition(best) ? 'condition' : u.group]} size={18} /><span>{f.upper(text)}{asks && <small>{asks}</small>}{note && <small>{note}</small>}{instead && <small>{instead}</small>}{also > 0 && <small>{t('r_also', { n: also })}</small>}</span></span>
      </div>
      {picks && <Pick u={u} />}
    </li>
  );
}

// --- the way in steps ---------------------------------------------------------

/** Only a few are worth reading: the nearest come first. */
const SHOWN = 2;
const FOLDED = 8;
function Ways({ level, wanted, head }: { level: LevelWays; /** The countries they have named. */ wanted: Country[]; head: RefObject<HTMLHeadingElement | null> }) {
  const t = useT(way);
  const { now, answers, waiting } = level.groups;
  const clear = [...now, ...answers, ...waiting];
  const [near, far] = [level.ways.slice(0, clear.length ? SHOWN : SHOWN + 1), level.ways.slice(clear.length ? SHOWN : SHOWN + 1)];
  // The way for the other kind of school certificate is no longer one of the same: whoever wants that country has to see it, and it is never cut off.
  const other = far.filter((w) => w.indirect);
  const seen = other.filter((w) => w.steps.some((s) => s.kind === 'enter' && s.at.some((u) => wanted.includes(u.university.country))));
  const first = [...near, ...seen];
  const rest = [...far.filter((w) => !w.indirect).slice(0, FOLDED), ...other.filter((w) => !seen.includes(w))];
  if (!clear.length && !first.length) return null;
  return (
    <section className="wy-ways">
      <h3 className="h1" ref={head} tabIndex={-1}>{t('way')}</h3>
      {clear.length > 0 && <Clear level={level} n={clear.length} />}
      {first.length > 0 && <p>{t(clear.length ? 'way_choose' : 'way_only')}</p>}
      {first.map((w, i) => <OneWay key={i} w={w} i={i + 1 + Number(clear.length > 0)} />)}
      {rest.length > 0 && <Fold title={t('way_more', { n: rest.length })}><div className="wy-rest">{rest.map((w, i) => <OneWay key={i} w={w} i={i + 1 + first.length + Number(clear.length > 0)} />)}</div></Fold>}
    </section>
  );
}
/** Nothing is known to be missing: what is left is to answer, to choose and to apply. */
function Clear({ level, n }: { level: LevelWays; n: number }) {
  const t = useT(way);
  const name = useT(asked);
  const say = useSay();
  const { now, answers, waiting } = level.groups;
  const open = level.questions.slice(0, 3).map((q) => small(name(q.question)));
  // Where an answer may still turn out not to suit: the certificate that is named most often.
  const else_ = new Map<string, number>();
  for (const u of [...answers, ...waiting]) if (u.best.exam && u.best.asks.length) { const x = say.act({ kind: 'certificate', checks: [u.best.exam] }, u.university).title; else_.set(x, (else_.get(x) ?? 0) + 1); }
  const [most] = [...else_].sort((a, b) => b[1] - a[1]);
  const steps = [
    ...(open.length ? [{ title: t('s_answer'), text: `${say.f.upper(open.join(', '))}${most ? `. ${t('way_else', { x: small(most[0]) })}` : ''}` }] : []),
    { title: t('s_choose') },
    { title: t(now.length || (answers.length && !waiting.length) ? 's_apply' : 's_wait') },
  ];
  return (
    <div className="wy-way first">
      <p><b>{t('way_first')}.</b> {t(now.length === n ? 'way_now' : 'way_clear', { n })}</p>
      <Steps label={t('way_first')} steps={steps.map((s, i) => ({ ...s, state: i ? 'next' : 'now' }))} />
    </div>
  );
}
function OneWay({ w, i }: { w: Way; i: number }) {
  const t = useT(way);
  const say = useSay();
  const { f } = say;
  const level = (l: Level) => f.upper(f.level(l));
  const step = (s: WayStep): { title: string; text?: ReactNode } => {
    switch (s.kind) {
      case 'course': return { title: t(s.optional ? 's_course_free' : 's_course', { lang: f.teach(s.lang) }), text: <Names at={s.at} /> };
      case 'foundation': return { title: t(w.indirect ? 's_college' : 's_foundation'), text: <Names at={s.at} /> };
      case 'certificate': return { title: say.act({ kind: 'certificate', checks: [s.check] }).title, text: s.check.have !== undefined && s.check.test ? t('s_have', { x: f.result(s.check.test, s.check.have) }) : undefined };
      case 'degree': return { title: t('s_degree', { level: level(s.level) }), text: <Names at={s.at} /> };
      case 'enter': return { title: t('s_enter', { level: level(s.level) }), text: <Names at={s.at} /> };
    }
  };
  return (
    <div className="wy-way">
      <p><b>{t('way_n', { i })}.</b> {t('way_opens', { n: w.programs })}</p>
      {w.indirect && <p>{t('way_indirect')}</p>}
      <Steps label={t('way_n', { i })} steps={w.steps.map((s, k) => ({ ...step(s), state: k ? 'next' : 'now' }))} />
      {w.last > 0 && <p className="wy-hint small">{t('way_last', { n: w.last })}</p>}
    </div>
  );
}
function Names({ at }: { at: UniversityWay[] }) {
  const t = useT(way);
  const c = useT(common);
  const [all, setAll] = useState(false);
  const some = all ? at : at.slice(0, 2);
  return (
    <span className="wy-names">
      {some.map((u) => <Link key={u.university.id} className="link" to={programPath(u.best.found)}>{u.university.name}</Link>)}
      {at.length > some.length && <button type="button" className="link" aria-label={`${c('show_more')}: ${at.length - some.length}`} onClick={() => setAll(true)}>{t('more_unis', { n: at.length - some.length })}</button>}
    </span>
  );
}
