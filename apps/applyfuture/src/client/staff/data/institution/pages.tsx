// The facts by the official page they are from, the way a moderator works: open a page, compare its rows one after
// the other, go on to the next page.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { FACT_TABLES, TABLES } from '../../../../shared/facts';
import type { DataSource } from '../../../../shared/types';
import { useRoute } from '../../../router';
import { Btn, Empty, Icon } from '../../../ui/kit';
import { AddFact, AutoCount, byPage, FactGroup, isAutoOnly, isOpen, isOpened, keyOf, sameRows, SourceSheet, useDesk, type FromPage } from '../facts';
import { useSteps } from './head';
import { Two, useTwo } from './two';
import { deskOf, NOWHERE } from './way';

interface Group extends FromPage {
  key: string;
  /** How many of its facts wait for somebody. */
  left: number;
  /** How many only a program has checked. */
  auto: number;
}

export function Pages({ split }: { split: boolean }) {
  const desk = useDesk();
  const { institution, sources, facts, words: { t } } = desk;
  const { id } = institution!.place;
  const { query } = useRoute();
  const { pane, choose } = useTwo(split);
  const [sheet, setSheet] = useState<DataSource | 'new' | null>(null);

  const groups = useMemo((): Group[] => {
    const some = byPage(desk, facts);
    const all = [...sources.map((source) => some.find((g) => g.source === source) ?? { source, facts: [] }), ...some.filter((g) => !g.source)];
    return all.map((g) => ({ ...g, key: g.source ? String(g.source.id) : NOWHERE, left: g.facts.filter(isOpen).length, auto: g.facts.filter(isAutoOnly).length }));
  }, [facts, sources]); // eslint-disable-line react-hooks/exhaustive-deps
  // A page that waited when one came keeps its place at the top once it is done.
  const waited = useRef(new Set<string>());
  for (const g of groups) if (g.left) waited.current.add(g.key);
  const first = groups.filter((g) => waited.current.has(g.key));
  const rest = groups.filter((g) => !waited.current.has(g.key));
  const [begin] = useState(() => (first[0] ?? rest[0])?.key);

  const fact = query.get('fact');
  const at = (key: string | null | undefined) => groups.find((g) => g.key === key);
  const open = (fact ? groups.find((g) => g.facts.some((x) => keyOf(x) === fact)) : undefined) ?? at(query.get('source')) ?? (split ? (at(begin) ?? first[0] ?? rest[0]) : undefined);
  const to = (g: Group) => deskOf(id, { source: g.key });
  const n = open ? first.indexOf(open) : -1;
  const next = [...first.slice(n + 1), ...first.slice(0, Math.max(n, 0))].find((g) => g.left);

  // One goes on with the page that was just added.
  const known = useRef(sources);
  useEffect(() => {
    const fresh = sources.find((s) => !known.current.some((k) => k.id === s.id));
    known.current = sources;
    if (fresh && sheet === 'new') choose(deskOf(id, { source: String(fresh.id) }), true);
  }, [sources]); // eslint-disable-line react-hooks/exhaustive-deps

  const item = (g: Group) => ({
    key: g.key, to: to(g), title: g.source?.title ?? t('no_source'),
    sub: (
      <>
        {g.left ? <b className="di-left">{t('facts_left', { n: g.left })}</b> : !g.facts.length ? t('i_no_facts') : g.auto ? null : waited.current.has(g.key) ? <span className="di-done"><Icon name="check-circle/fill" size={18} />{t('facts_none')}</span> : t('i_n_facts', { n: g.facts.length })}
        {g.auto > 0 && <AutoCount n={g.auto} />}
        {g.left > 0 && g.source && isOpened(g.source) && <span>{t('i_opened')}</span>}
      </>
    ),
  });
  const add = <Btn kind="quiet" size="s" icon="plus" onClick={() => setSheet('new')}>{t('i_add_page')}</Btn>;
  return (
    <>
      {groups.length ? (
        <Two
          split={split} label={t('i_pages_list')} open={open?.key} name={open?.source?.title ?? t('no_source')} choose={choose} foot={add}
          parts={[{ items: first.map(item) }, { title: first.length ? t('i_settled') : undefined, items: rest.map(item) }]}
        >
          {open && <OnePage key={`${open.key} ${fact ?? ''}`} box={pane} group={open} fact={fact} next={next} onNext={() => next && choose(to(next))} onSource={() => setSheet(open.source)} />}
        </Two>
      ) : (
        <Empty icon="link" title={t('i_empty')} action={<div className="cluster"><Btn icon="plus" onClick={() => setSheet('new')}>{t('i_add_page')}</Btn><Btn kind="line" to="/staff/data/import">{t('im_open')}</Btn></div>}>{t('i_empty_text')}</Empty>
      )}
      {sheet && <SourceSheet source={sheet === 'new' ? undefined : sheet} onClose={() => setSheet(null)} />}
    </>
  );
}

const MINE = FACT_TABLES.filter((x) => TABLES[x].parent !== 'country');

/** One page with everything taken from it: what waits comes first, the rest is shown when it is asked for. */
function OnePage({ box, group: { source, facts, left }, fact, next, onNext, onSource }: {
  box: RefObject<HTMLDivElement | null>;
  group: Group;
  /** The one to go to. */
  fact: string | null;
  next: Group | undefined;
  onNext: () => void;
  onSource: () => void;
}) {
  const desk = useDesk();
  const { programs, words: { t } } = desk;
  /** After the last page: what else keeps students from seeing it. */
  const [step] = useSteps();
  const waited = useRef(new Set<string>());
  for (const x of facts) {
    if (!isOpen(x)) continue;
    waited.current.add(keyOf(x));
    // Once confirmed, the row it replaces goes on under its own number.
    if (x.replaces_id) waited.current.add(keyOf({ table: x.table, id: x.replaces_id }));
  }
  const quiet = facts.filter((x) => !waited.current.has(keyOf(x)));
  const [all, setAll] = useState(!waited.current.size || quiet.some((x) => keyOf(x) === fact));
  const done = waited.current.size > 0 && !left;

  useEffect(() => {
    const set = fact && sameRows(facts).find((s) => s.some((x) => keyOf(x) === fact));
    const card = set && box.current!.querySelector<HTMLElement>(`[data-card="${keyOf(set[0])}"]`);
    if (!card) return;
    card.focus({ preventScroll: true });
    card.scrollIntoView({ block: 'center' });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // The last row is dealt with: the keyboard goes on to the next page.
  const was = useRef(left);
  useEffect(() => {
    const end = was.current > 0 && !left && document.activeElement?.closest('.da-card') && box.current!.contains(document.activeElement);
    was.current = left;
    if (!end) return;
    const button = box.current!.querySelector<HTMLElement>('.di-after .btn');
    button?.focus({ preventScroll: true });
    button?.scrollIntoView({ block: 'nearest' });
  }, [left]);

  // Within its list the group itself follows the arrows; here is what comes before its first row and after its last.
  const before = useRef<Element | null>(null);
  const keys = (e: KeyboardEvent) => {
    const from = e.target as HTMLElement;
    if (e.altKey || e.ctrlKey || e.metaKey || document.activeElement !== before.current || from.closest('input:not([type=checkbox]), textarea, select, dialog, [role=menu], [aria-haspopup]')) return;
    const card = from.closest('.da-card');
    const find = (what: string) => box.current!.querySelector<HTMLElement>(what);
    if (e.code === 'KeyO' && !card) return (e.preventDefault(), find('.da-open a')?.click());
    if (e.key !== 'ArrowDown' || from.closest('.di-after')) return;
    const to = card ? find('.di-after .btn') : (find('.da-card[data-open]') ?? find('.da-card'));
    if (!to) return;
    e.preventDefault();
    to.focus();
    to.scrollIntoView({ block: 'nearest' });
  };
  return (
    <div className="di-one" ref={box} tabIndex={-1} onKeyDownCapture={() => void (before.current = document.activeElement)} onKeyDown={keys}>
      <FactGroup source={source} facts={facts} only={all ? undefined : 'open'} onSource={onSource} />
      <div className="di-more">
        {!all && quiet.length > 0 && <Btn kind="quiet" size="s" icon="eye" onClick={() => setAll(true)}>{t('i_show_settled', { n: quiet.length })}</Btn>}
        <AddFact kind="quiet" tables={programs.length ? MINE : ['accreditations', 'programs']} source={source?.id} />
      </div>
      {done && (
        <div className="panel ok di-after" role="status">
          <Icon name="check-circle/fill" size={26} />
          <div className="stack g4">
            <b>{t(next ? 'i_page_done' : desk.facts.some(isAutoOnly) ? 'i_all_auto' : 'i_all_done')}</b>
            {next ? <p className="small">{next.source?.title ?? t('no_source')}: {t('facts_left', { n: next.left })}</p> : step && <p className="small">{step.key !== 'publish' && t('i_still_need', { x: step.title.toLowerCase() })} {step.text}</p>}
          </div>
          {next ? <Btn size="s" onClick={onNext}>{t('i_next_page')}</Btn> : step?.way}
        </div>
      )}
    </div>
  );
}
