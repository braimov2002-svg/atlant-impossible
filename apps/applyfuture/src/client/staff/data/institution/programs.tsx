// The same facts by programme, in the order in which a student reads them: what is told of each, and what is still open.
import { useId, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { tashkentToday } from '../../../../shared/dates';
import { PROGRAM_TABLES, type FactTable } from '../../../../shared/facts';
import type { Level, Text3 } from '../../../../shared/names';
import type { DataFact, DataProgram, DataSource } from '../../../../shared/types';
import { Link, useRoute } from '../../../router';
import { Btn, Icon } from '../../../ui/kit';
import { AddFact, AutoCount, byPage, FactCard, isAutoOnly, isOpen, keyOf, OpenedLine, OpenPage, sameRows, useDesk } from '../facts';
import { Two, useTwo } from './two';
import { deskOf, gapsOf, WHOLE } from './way';

/** So many pages stand above the facts; the others are one press away. */
const PAGES = 3;
/** As on the page of a programme. */
const ORDER = ['admission_requirements', 'language_routes', 'required_documents', 'tuition_fees', 'scholarships', 'intakes'] as const satisfies readonly (typeof PROGRAM_TABLES)[number][];
const TABLES_READ: readonly FactTable[] = ['programs', ...ORDER];

export function Programs({ split }: { split: boolean }) {
  const desk = useDesk();
  const { institution, programs, facts, words: { t, f } } = desk;
  const { place, accreditations, shown } = institution!;
  const { query } = useRoute();
  const { pane, choose } = useTwo(split);
  const today = tashkentToday();
  const fact = query.get('fact');
  const gone = facts.find((x) => keyOf(x) === fact);
  const asked = gone ? String(desk.program(gone)?.id ?? WHOLE) : query.get('program');
  const [begin] = useState(() => String(programs[0]?.id ?? WHOLE));
  const known = (k: string | null) => k === WHOLE || programs.some((p) => String(p.id) === k);
  const open = known(asked) ? asked! : split ? (known(begin) ? begin : String(programs[0]?.id ?? WHOLE)) : undefined;
  const program = programs.find((p) => String(p.id) === open);
  const name = (p: DataProgram) => f.text(p.row.name as Text3);
  const to = (key: string) => deskOf(place.id, { view: 'programs', program: key });

  const left = (some: DataFact[]) => {
    const n = some.filter(isOpen).length;
    const auto = some.filter(isAutoOnly).length;
    return (n > 0 || auto > 0) && <>{n > 0 && <b className="di-left">{t('facts_left', { n })}</b>}{auto > 0 && <AutoCount n={auto} />}</>;
  };
  const items = programs.map((p) => {
    const told = shown.programs.find((x) => x.code === p.row.code);
    const n = told && gapsOf(told, today).length;
    return {
      key: String(p.id), to: to(String(p.id)), title: name(p),
      sub: (
        <>
          <span>{f.level(p.row.level as Level)}</span>
          {left(facts.filter((x) => desk.program(x) === p))}
          {n === undefined ? shown.programs.length > 0 && <span>{t('i_untold')}</span> : n > 0 && <span>{t('i_n_gaps', { n })}</span>}
        </>
      ),
    };
  });
  return (
    <Two
      split={split} label={t('all_programs')} open={open} name={program ? name(program) : t('whole_place')} choose={choose}
      parts={[{ items: [{ key: WHOLE, to: to(WHOLE), title: t('whole_place'), sub: left(accreditations) || t('i_n_facts', { n: accreditations.length }) }] }, { title: t('all_programs'), items }]}
      foot={<><AddFact tables={['programs']} kind="quiet" />{!programs.length && <p className="small muted">{t('i_programs_none')}</p>}</>}
    >
      {open && <OneProgram key={`${open} ${fact ?? ''}`} box={pane} program={program ?? null} fact={fact} />}
    </Two>
  );
}

/** `program` null: what holds for the whole institution. */
function OneProgram({ box, program, fact }: { box: RefObject<HTMLDivElement | null>; program: DataProgram | null; fact: string | null }) {
  const desk = useDesk();
  const { institution, facts, words: w } = desk;
  const { t, f } = w;
  const { place, accreditations, shown } = institution!;
  const mine = useMemo(() => (program ? facts.filter((x) => desk.program(x) === program) : accreditations), [facts, program]); // eslint-disable-line react-hooks/exhaustive-deps
  const told = program && shown.programs.find((x) => x.code === program.row.code);
  const gaps = told ? gapsOf(told, tashkentToday()) : [];
  /** What stands in this table: a row and the draft that would replace it from the same page are one; what waits comes first. */
  const of = (table: FactTable) => sameRows(byPage(desk, mine.filter((x) => x.table === table)).flatMap((g) => g.facts)).sort(([a], [b]) => Number(isOpen(b)) - Number(isOpen(a)));
  /** The pages to open, in the order in which their facts stand below. It stays the same while one fact after the other is confirmed. */
  const rank = (s: DataSource) => Math.min(...mine.filter((x) => x.source_id === s.id).map((x) => TABLES_READ.indexOf(x.table)));
  const pages = byPage(desk, mine.filter(isOpen)).flatMap((g) => g.source ?? []).sort((a, b) => rank(a) - rank(b));
  const [allPages, setAllPages] = useState(false);
  const shut = allPages || pages.length <= PAGES + 1 ? [] : pages.slice(PAGES);

  // Up and down lead from card to card, and a row that was dealt with by a key to the next that waits.
  const byKey = useRef(false);
  const go = (step: 1 | -1, waiting = false) => {
    const cards = [...box.current!.querySelectorAll<HTMLElement>('.da-card')];
    const now = cards.findIndex((c) => c.contains(document.activeElement));
    const next = step > 0 ? cards.slice(now + 1) : cards.slice(0, Math.max(now, 0)).reverse();
    const card = waiting ? next.find((c) => c.dataset.open) : next[0];
    card?.focus();
    card?.scrollIntoView({ block: 'nearest' });
    return !!card;
  };
  const keys = (e: KeyboardEvent) => {
    const from = e.target as HTMLElement;
    if (e.altKey || e.ctrlKey || e.metaKey || from.closest('input:not([type=checkbox]), textarea, select, dialog, [role=menu], [aria-haspopup]')) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') return void (go(e.key === 'ArrowDown' ? 1 : -1) && e.preventDefault());
    if (e.code !== 'KeyO') return;
    const card = from.closest<HTMLElement>('.da-card')?.dataset.card;
    const source = mine.find((x) => keyOf(x) === card)?.source_id;
    box.current!.querySelector<HTMLElement>(`${source ? `[data-page="${source}"] ` : ''}.da-open a`)?.click();
  };
  const id = useId();
  const cards = (table: FactTable) => of(table).map((set) => (
    <FactCard key={keyOf(set[0])} facts={set} mixed={false} quiet={shut.some((s) => s.id === set[0].source_id) ? undefined : id} onDone={() => byKey.current && void go(1, true)} />
  ));
  /** The pages these are from. Each leads there, to the first of them: beside it stand the words of the page. */
  const from = (some: DataFact[]) => {
    const list = byPage(desk, some).flatMap((g) => (g.source ? [{ ...g.source, first: g.facts[0] }] : []));
    return list.length > 0 && (
      <p className="small muted">
        {t('i_from_pages')}: {list.map((s, n) => <span key={s.id}>{n > 0 && ', '}<Link className="link di-from" to={deskOf(place.id, { source: String(s.id), fact: keyOf(s.first) })}>{s.title}</Link></span>)}
      </p>
    );
  };
  const several = new Set(mine.map((x) => x.source_id)).size > 1;
  /** The one page these are from: what is added beside them is most likely from there, too. */
  const only = (some: DataFact[]) => (new Set(some.map((x) => x.source_id)).size === 1 ? (some[0].source_id ?? undefined) : undefined);

  const jumped = useRef(false);
  const start = (el: HTMLDivElement | null) => {
    box.current = el;
    if (!el || !fact || jumped.current) return;
    jumped.current = true;
    const set = sameRows(mine).find((s) => s.some((x) => keyOf(x) === fact));
    const card = set && el.querySelector<HTMLElement>(`[data-card="${keyOf(set[0])}"]`);
    card?.focus({ preventScroll: true });
    card?.scrollIntoView({ block: 'center' });
  };
  return (
    <div className="di-one di-read" ref={start} tabIndex={-1} onKeyDownCapture={() => void (byKey.current = true)} onPointerDownCapture={() => void (byKey.current = false)} onKeyDown={keys}>
      <header className="di-read-head">
        <h3 className="h2">{program ? f.text(program.row.name as Text3) : t('whole_place')}</h3>
        {program && (
          <p className={gaps.length || !told ? 'di-gaps' : 'di-gaps ok'}>
            <Icon name={gaps.length || !told ? 'info/fill' : 'check-circle/fill'} size={20} />
            <span>{!told ? t('i_untold_text') : gaps.length ? t('i_gaps', { x: w.list(gaps.map((k) => t(`i_gap_${k}`)), 'w_and') }) : t('i_no_gaps_text')}</span>
          </p>
        )}
        {!several && !pages.length && from(mine)}
        {told && place.active && <Btn kind="line" size="s" icon="eye" to={`/u/${place.slug}/${told.code}`}>{t('i_program_as_students')}</Btn>}
      </header>
      {pages.length > 0 && (
        <div>
          <ul className="di-open" id={id} aria-label={t('i_pages_waiting')}>
            {/* The key O opens the page of a card also while it is folded away. */}
            {pages.map((s) => (
              <li key={s.id} data-page={s.id} hidden={shut.includes(s)}><div><b>{s.title}</b><OpenedLine source={s} /></div><OpenPage source={s} label={s.title} /></li>
            ))}
          </ul>
          {shut.length > 0 && <div className="di-more"><Btn kind="quiet" size="s" icon="caret-down" onClick={() => setAllPages(true)}>{t('i_more_pages', { n: shut.length })}</Btn></div>}
        </div>
      )}
      {(program ? (['programs', ...ORDER] as const) : (['accreditations'] as const)).map((table) => {
        const list = cards(table);
        const rows = mine.filter((x) => x.table === table);
        return (
          <section className="di-table" key={table} aria-labelledby={`di-${table}`}>
            <div className="di-table-head">
              <h4 id={`di-${table}`}>{table === 'programs' ? t('programs') : w.all(table)}</h4>
              {table !== 'programs' && <AddFact tables={[table]} parent={program?.id} source={only(rows) ?? only(mine)} kind="quiet" />}
              {several && from(rows)}
            </div>
            {list.length ? list : <p className="muted">{t(table === 'scholarships' ? 'i_none_scholarships' : table === 'accreditations' ? 'i_accreditation_none' : 'i_none')}</p>}
          </section>
        );
      })}
    </div>
  );
}
