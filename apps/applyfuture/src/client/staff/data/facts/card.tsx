// A fact beside the words of the page it was taken from: what a moderator compares, hundreds of times a day.
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import { cleanFact, type FactRow, type FactTable } from '../../../../shared/facts';
import type { DataFact, DataSource } from '../../../../shared/types';
import { useMe } from '../../../context';
import { confirm as ask, Menu } from '../../../ui/float';
import { Btn, Icon, Mark } from '../../../ui/kit';
import { isOpened, keyOf, useDesk, type Desk } from './desk';
import { SourceBar } from './source';
import { isOld, useWords, type Around, type Change } from './words';

// --- without a desk around: also for the log and for reports ---------------------------

/** A row in words, on one or two short lines. `mixed`: rows of other tables stand beside it, so it says what it is of. */
export function FactLine({ table, row, around, mixed, nameId }: { table: FactTable; row: FactRow; around?: Around; mixed?: boolean; nameId?: string }) {
  const w = useWords();
  const x = w.words(table, row, around);
  return (
    <div className="da-words">
      <p className="da-name" id={nameId}>{mixed && <span className="da-about">{x.about}</span>}<b>{x.name}</b></p>
      {x.value && <p className={x.unsaid ? 'da-value da-unsaid' : 'da-value'}>{w.f.upper(x.value)}</p>}
      {x.more.map(([label, value]) => <p className="small" key={label}><span className="muted">{label}:</span> {value}</p>)}
      {x.scope && <p className="da-scope"><Icon name="user" size={16} />{x.scope}</p>}
      {x.note && <p className="small da-note">{x.note}</p>}
      {x.lacks && <p className="small da-lacks"><Icon name="translate" size={16} />{x.lacks}</p>}
    </div>
  );
}

/** Field by field, what was there and what comes in its place. */
export function ChangeList({ changes, plain, heads }: { changes: Change[]; /** Two versions side by side, neither of them the old one: theirs and mine. */ plain?: boolean; /** For a change that lies behind us: before and after. */ heads?: readonly [string, string] }) {
  const { t } = useWords();
  const [Was, Now] = plain ? (['span', 'span'] as const) : (['del', 'ins'] as const);
  return (
    <dl className="da-changes" aria-label={t(plain ? 'clash' : 'changes')}>
      <div className="da-changes-head"><dt><span className="sr">{t('changes')}</span></dt><dd>{heads?.[0] ?? t(plain ? 'clash_theirs' : 'was')}</dd><dd>{heads?.[1] ?? t(plain ? 'clash_mine' : 'will_be')}</dd></div>
      {changes.map((c) => (
        <div key={c.key}>
          <dt>{c.label}</dt>
          <dd><Was>{c.was || t('nothing')}</Was></dd>
          <dd><Now>{c.now || t('nothing')}</Now></dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Draft, confirmed on … by …, the page does not say, out of date: in words, and who wrote it down. What waits for
 * somebody stands out, and so does what only a program has checked; what is settled is told quietly (`plain`: always as a sign with its picture).
 */
export function Standing({ fact, plain }: { fact: DataFact; plain?: boolean }) {
  const w = useWords();
  const s = w.standing(fact);
  if (!plain && !isOpen(fact) && !fact.auto) return <p className="small muted">{s.text}{fact.state === 'confirmed' || !s.detail ? ' ' : ', '}{s.detail}</p>;
  return (
    <p className="da-standing">
      <Mark tone={s.tone} icon={s.icon}>{s.text}</Mark>
      <span className="small muted">{fact.state === 'draft' && `${w.drafted(fact.drafted_by)}, `}{s.detail}</span>
    </p>
  );
}

/** How many of them no person has confirmed yet, apart from those that wait to be compared. */
export function AutoCount({ n }: { n: number }) {
  const { t } = useWords();
  return <span className="da-auto"><Icon name="gear" size={18} />{t('facts_auto', { n })}</span>;
}

export function Quote({ text, lang }: { text: string; lang?: string | null }) {
  const { t } = useWords();
  return text ? <blockquote className="da-quote" lang={lang ?? undefined}><span className="sr">{t('quote')}: </span>{text}</blockquote> : <p className="da-quote none">{t('no_quote')}</p>;
}

// --- one fact with everything one does with it --------------------------------------------

/** A row waits for somebody: it is a draft, or has grown old. */
export const isOpen = (x: DataFact) => x.state === 'draft' || isOld(x);
/** Only a program has compared it: it waits for nobody, and a person may still confirm it. */
export const isAutoOnly = (x: DataFact) => x.auto && !isOpen(x);
/** Whether "the page does not say" makes sense of it: of a way beside others, or of a scholarship, one only says that it is gone. */
export const canBeSilent = (x: DataFact, desk: Pick<Desk, 'program'>) =>
  x.table !== 'programs' && x.table !== 'scholarships' && !(x.table === 'language_routes' && (desk.program(x)?.facts.filter((y) => y.table === 'language_routes' && y.id !== x.replaces_id && y.replaces_id !== x.id && y.id !== x.id && y.row.term === x.row.term && y.row.citizenship === x.row.citizenship).length ?? 0) > 0);

/**
 * One row, or the same row of several programmes: all that is done here is done with each of them.
 * `quiet`: the id of the line above that says already that the page has to be opened.
 */
export function FactCard({ facts, quiet, mixed = true, tick, current, onFocus, onDone }: {
  facts: DataFact[];
  quiet?: string;
  mixed?: boolean;
  tick?: { on: boolean; set: (on: boolean) => void };
  /** Tab leads to this card of the list; without it, to every card. */
  current?: boolean;
  onFocus?: () => void;
  /** After a press that has dealt with it: the list may go on to the next. */
  onDone?: () => void;
}) {
  const desk = useDesk();
  const { words: w, around } = desk;
  const { t } = w;
  const me = useMe();
  const id = useId();
  const box = useRef<HTMLElement>(null);
  const [x] = facts;
  const source = desk.source(x);
  const old = desk.old(x);
  const changes = useMemo(() => (old ? w.changes(x.table, old.row, x.row, around) : []), [old, x, w, around]);
  const waiting = desk.waiting(x);
  const trouble = desk.trouble(x);
  const problems = useMemo(() => cleanFact(x.table, x.row).problems.map((p) => w.problem(x.table, p, x.row)), [x, w]);
  const refused = facts.map(desk.refused).find(Boolean) ?? '';
  const busy = facts.some(desk.isBusy);
  const silent = canBeSilent(x, desk);
  const name = w.words(x.table, x.row, around).name;
  const draft = x.state === 'draft';
  const mayDrop = x.table !== 'programs' || draft || me?.role === 'admin';
  const open = isOpen(x);
  const auto = isAutoOnly(x);
  const stands = w.standing(x);
  const blocked = !!trouble;
  /** Something was asked of a settled row that has to wait for its page. */
  const [nudged, setNudged] = useState(false);
  const why = trouble && !(trouble === 'wrong' && problems.length) && (nudged || (open && !(quiet && trouble === 'not_opened'))) ? w.refusal(trouble) : '';
  /** Pressed: the button may be gone in a moment, so the card itself keeps the focus and the keys go on working. */
  const hold = () => box.current?.focus({ preventScroll: true });
  const confirm = () => {
    if (busy) return;
    if (blocked) return setNudged(true);
    hold();
    onDone?.();
    void desk.confirm(facts);
  };
  const unsaid = async () => {
    if (!silent || busy) return;
    if (blocked) return setNudged(true);
    // Whatever is written down there goes with it: that takes more than one press.
    if (x.row.said !== false && !(await ask({ title: t('unsaid_ask', { x: name }), text: t('unsaid_text'), yes: t('unsaid') }))) return;
    hold();
    onDone?.();
    void desk.unsaid(facts);
  };
  const correct = () => !busy && desk.edit(facts.map((y) => desk.waiting(y) ?? y));
  const drop = () => void desk.drop(facts);

  const onKeyDown = (e: KeyboardEvent) => {
    // Only on the card and its buttons: a letter typed into a field is a letter.
    if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest('input:not([type=checkbox]), textarea, select, [role=menu]')) return;
    const run = { KeyC: confirm, KeyE: correct, KeyN: unsaid, KeyX: tick && (() => tick.set(!tick.on)), KeyO: source ? () => box.current?.closest('.da-group')?.querySelector<HTMLElement>('.da-open a')?.click() : undefined }[e.code];
    if (!run) return;
    e.preventDefault();
    run();
  };
  const again = { label: t(x.row.said === false ? 'confirm_unsaid' : 'confirm_again'), icon: 'check' as const, run: confirm };
  const say = silent && x.row.said !== false && trouble !== 'past' && { label: t('unsaid'), icon: 'question' as const, run: unsaid };
  const outdate = !draft && x.state !== 'outdated' && { label: t('outdate'), icon: 'calendar-x' as const, run: () => void desk.outdate(facts) };
  const erase = mayDrop && { label: t(old ? 'drop_change' : 'drop_fact'), icon: 'trash' as const, run: drop, bad: true };
  /** Beside "confirm" and "correct" a waiting row shows the third answer there is: the page does not say it, or it has no place here. */
  const third = !open ? null : say || (draft || trouble === 'past' ? erase : null);
  const rest = [!open && !auto && again, third !== say && say, outdate, third !== erase && erase].filter((i) => !!i);
  return (
    <article
      ref={box} className={open ? 'da-card open' : 'da-card'} tabIndex={current === false ? -1 : 0} aria-labelledby={`${id}n`} aria-describedby={`${id}s`} aria-busy={busy || undefined}
      data-card={keyOf(x)} data-open={open || undefined} onFocus={onFocus} onKeyDown={onKeyDown}
    >
      {tick ? (
        <label className="da-tick"><input type="checkbox" checked={tick.on} disabled={blocked || busy} onChange={(e) => tick.set(e.target.checked)} aria-label={t('tick_one', { x: name })} /></label>
      ) : (
        <span className={`da-sign ${stands.tone}`}><Icon name={stands.icon === 'check-circle' ? 'check-circle/fill' : stands.icon} size={24} /></span>
      )}
      <div className="da-body">
        <FactLine table={x.table} row={x.row} around={around} mixed={mixed} nameId={`${id}n`} />
        {!(x.row.said === false && !x.row.quote) && <Quote text={(x.row.quote as string) ?? ''} lang={source?.language} />}
        {changes.length > 0 && <ChangeList changes={changes} />}
        <div className="da-end">
          <div className="da-state" id={`${id}s`}>
            <Standing fact={x} />
            {waiting && <p className="small da-waits"><Icon name="pencil-simple" size={16} />{t('waits')}</p>}
            {open && problems.map((p) => <p className="field-error" key={p.key + p.text}><Icon name="warning-circle/fill" size={18} />{p.label}: {p.text}</p>)}
            {why && <p className="small da-why" role={nudged ? 'alert' : undefined}><Icon name="lock-simple" size={16} />{why}</p>}
            {refused && <p className="field-error" role="alert"><Icon name="warning-circle/fill" size={18} />{refused}</p>}
          </div>
          <div className={auto ? 'da-actions three' : 'da-actions'}>
            {open && <Btn size="s" icon="check" busy={busy} disabled={blocked && !busy} onClick={confirm} aria-describedby={blocked ? [quiet, `${id}s`].filter(Boolean).join(' ') : undefined}>{draft ? t('confirm') : again.label}</Btn>}
            {auto && <Btn size="s" kind="line" icon="check" busy={busy} onClick={confirm}>{t('confirm')}</Btn>}
            <Btn size="s" kind={open || auto ? 'line' : 'quiet'} icon="pencil-simple" busy={!open && !auto && busy} disabled={(open || auto) && busy} onClick={correct}>{t('correct')}</Btn>
            {third && <Btn size="s" kind="line" icon={third === erase ? 'trash' : undefined} disabled={(third === say && blocked) || busy} onClick={third.run}>{third.label}</Btn>}
            {rest.length > 0 && <Menu label={`${t('more_actions')}: ${name}`} items={rest} />}
          </div>
        </div>
      </div>
    </article>
  );
}

// --- everything from one page -----------------------------------------------------------------

/** Rows that hold the same in several programmes of one guide are read, and dealt with, once. */
export function sameRows(facts: DataFact[]): DataFact[][] {
  const sets = new Map<string, DataFact[]>();
  for (const x of facts) {
    const key = x.table === 'programs' || x.replaces_id ? keyOf(x) : JSON.stringify([x.table, x.source_id, x.state, x.checked_at, x.auto, x.row]);
    sets.set(key, [...(sets.get(key) ?? []), x]);
  }
  return [...sets.values()];
}
export interface FromPage {
  source: DataSource | null;
  facts: DataFact[];
}
/** Facts by the page they are from. A row and the draft that would replace it from the same page are one: the draft shows both. */
export function byPage(desk: Pick<Desk, 'sources' | 'waiting'>, facts: DataFact[]): FromPage[] {
  const shown = facts.filter((x) => desk.waiting(x)?.source_id !== x.source_id || !desk.waiting(x));
  const groups = [...desk.sources, null].map((source) => ({ source, facts: shown.filter((x) => x.source_id === (source?.id ?? null)) }));
  return groups.filter((g) => g.facts.length);
}

/**
 * What was taken from one page: its head with the way to it, then every fact, by programme. The ticked ones are confirmed together.
 * `only` 'open': those that wait for somebody; the ones dealt with here stay until the page is left.
 */
export function FactGroup({ ref, source, facts, only, onSource }: FromPage & { ref?: Ref<HTMLElement>; only?: 'open'; /** Correct the page itself. */ onSource?: () => void }) {
  const desk = useDesk();
  const { words: w } = desk;
  const { t, f } = w;
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [at, setAt] = useState('');
  const seen = useRef(new Set<string>());
  for (const x of facts) {
    if (!isOpen(x)) continue;
    seen.current.add(keyOf(x));
    // Once confirmed, the row it replaces goes on under its own number.
    if (x.replaces_id) seen.current.add(keyOf({ table: x.table, id: x.replaces_id }));
  }
  const sets = sameRows(only ? facts.filter((x) => seen.current.has(keyOf(x))) : facts);
  /** By programme: those of one, those of several, those of the whole institution. */
  const parts = new Map<string, { title: ReactNode; sets: DataFact[][] }>();
  for (const set of sets) {
    const programs = [...new Map(set.map((x) => desk.program(x)).filter((p) => !!p).map((p) => [p.id, p])).values()];
    const names = programs.map((p) => f.text(p.row.name as never));
    const key = programs.map((p) => p.id).join();
    const title = !programs.length ? (desk.institution ? t('whole_place') : f.country(desk.country)) : names.length === 1 ? names[0] : <>{t('same_in', { n: names.length })}<span className="small muted">{names.join(', ')}</span></>;
    parts.set(key, { title, sets: [...(parts.get(key)?.sets ?? []), set] });
  }
  const left = facts.filter((x) => isOpen(x) && !desk.isBusy(x));
  const auto = facts.filter(isAutoOnly).length;
  const ready = left.filter((x) => !desk.trouble(x));
  const chosen = ready.filter((x) => ticked.has(keyOf(x)));
  const past = !source || isOpened(source) ? left.filter(desk.past) : [];
  const flip = (set: DataFact[], on: boolean) => setTicked((old) => new Set(on ? [...old, ...set.map(keyOf)] : [...old].filter((k) => !set.some((x) => keyOf(x) === k))));
  const first = sets[0] ? keyOf(sets[0][0]) : '';
  const here = sets.some((s) => keyOf(s[0]) === at) ? at : first;

  /** The next card, or, `open`, the next one that waits; the last one stays where it is. */
  const go = (step: 1 | -1, open = false) => {
    const cards = [...list.current!.querySelectorAll<HTMLElement>('.da-card')];
    const now = cards.findIndex((c) => c.contains(document.activeElement));
    const next = cards.slice(step > 0 ? now + 1 : 0, step > 0 ? undefined : Math.max(now, 0));
    const to = open ? next.find((c) => c.dataset.open) : step > 0 ? next[0] : next.at(-1);
    to?.focus();
    to?.scrollIntoView({ block: 'nearest' });
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || e.altKey || e.ctrlKey || e.metaKey || (e.target as HTMLElement).closest('[role=menu], [aria-haspopup]')) return;
    e.preventDefault();
    go(e.key === 'ArrowDown' ? 1 : -1);
  };
  /** Confirming with a key leads on to the next that waits; a press of a button leaves the eyes, and the page, where they are. */
  const byKey = useRef(false);
  useEffect(() => {
    const el = list.current!;
    const key = (e: globalThis.KeyboardEvent) => void (byKey.current = e.type === 'keydown');
    const point = () => void (byKey.current = false);
    el.addEventListener('keydown', key, true);
    el.addEventListener('pointerdown', point, true);
    return () => {
      el.removeEventListener('keydown', key, true);
      el.removeEventListener('pointerdown', point, true);
    };
  }, []);

  return (
    <section ref={ref} className="da-group" aria-labelledby={`${id}t`}>
      <SourceBar source={source} titleId={`${id}t`} whyId={`${id}w`} onCorrect={source ? onSource : undefined} calm={!left.length} />
      <p className="da-left small">
        <span className="da-counts">
          {left.length ? <b>{t('facts_left', { n: left.length })}</b> : !auto && <span className="muted">{t('facts_none')}</span>}
          {auto > 0 && <AutoCount n={auto} />}
        </span>
        {left.length > 0 && source && (
          <span className="da-keys" aria-hidden>
            <span>{t('keys')}:</span> <kbd>↓</kbd> {t('key_next')}{' '}
            {isOpened(source) ? <><kbd>C</kbd> {t('confirm').toLowerCase()} <kbd>E</kbd> {t('correct').toLowerCase()} <kbd>N</kbd> {t('w_unsaid')} <kbd>X</kbd> {t('key_tick')}</> : <><kbd>O</kbd> {t('open_page').toLowerCase()}</>}
          </span>
        )}
      </p>
      <div ref={list} onKeyDown={onKeyDown}>
        {[...parts].map(([key, part]) => (
          <div className="da-part" key={key || 'all'}>
            <h4 className="da-part-title">{part.title}</h4>
            {part.sets.map((set) => {
              const k = keyOf(set[0]);
              return (
                <FactCard
                  key={k} facts={set} quiet={`${id}w`} current={k === here} onFocus={() => setAt(k)} onDone={() => byKey.current && go(1, true)}
                  tick={left.some((x) => set.includes(x)) ? { on: set.every((x) => ticked.has(keyOf(x))) && chosen.length > 0, set: (on) => flip(set, on) } : undefined}
                />
              );
            })}
          </div>
        ))}
      </div>
      {ready.length > 1 && (
        <div className={`da-foot ${chosen.length ? 'on' : ''}`}>
          <label className="tick"><input type="checkbox" checked={chosen.length === ready.length} onChange={(e) => flip(ready, e.target.checked)} /><span className="tick-body">{t('tick_all')}</span></label>
          <Btn size="s" icon="check" disabled={!chosen.length} onClick={() => (setTicked(new Set()), void desk.confirm(chosen))}>{chosen.length ? t('confirm_ticked', { n: chosen.length }) : t('confirm')}</Btn>
        </div>
      )}
      {past.length > 1 && ready.length < 2 && (
        <div className="da-foot">
          <span className="small">{t('past_left')}</span>
          <Btn size="s" kind="line" icon="trash" onClick={() => void desk.drop(past)}>{t('drop_past', { n: past.length })}</Btn>
        </div>
      )}
    </section>
  );
}
