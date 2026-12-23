// One form for every table of facts: what the page says, beside the page's own words. It opens with
// desk.edit(facts) and desk.add(tables, …); FactsDesk shows it.
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { cleanFact, lacksProof, TABLES, type FactRow, type FactTable, type Raw } from '../../../../shared/facts';
import type { TeachLang, Text3 } from '../../../../shared/names';
import type { DataFact } from '../../../../shared/types';
import { ApiError } from '../../../api';
import { useAction } from '../../../data';
import { Sheet, useUnsaved } from '../../../ui/float';
import { Banner, Btn, Choice, ErrorLine, Icon, Select, stopAtWrong, Tick } from '../../../ui/kit';
import { ChangeList, FactLine } from './card';
import { isOpened, keyOf, parentsOf, Stopped, useCountry, useDesk, type Editing } from './desk';
import { Cell, FactFields, fieldsFor, type Control } from './fields';
import { EMPTY, OpenedLine, OpenPage, SourceFields, useSourceFields } from './source';
import { extrasOf } from './words';

const slug = (s: string) => s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-+$/, '');
/** An emptied field is as good as one nobody has touched. */
const text = (x: unknown) => JSON.stringify(x, (_, v: unknown) => (v === null || v === '' ? undefined : v));
/** Where typing begins. */
const FIRST = '.da-fields :is(input, select, textarea):not(:disabled)';

export function FactForm({ editing }: { editing: Editing }) {
  const desk = useDesk();
  const { words: w, close } = desk;
  const { t, f } = w;
  const first = 'facts' in editing ? editing.facts[0] : null;
  const tables: FactTable[] = 'facts' in editing ? [editing.facts[0].table] : editing.tables;
  const [table, setTable] = useState<FactTable>(tables[0]);
  const ofProgram = TABLES[table].parent === 'program';

  /** The rows this changes, as they are on the server; none: new ones. */
  const [facts, setFacts] = useState<DataFact[]>('facts' in editing ? editing.facts : []);
  const [programs, setPrograms] = useState<number[]>(() => ('facts' in editing ? [] : editing.parent ? [editing.parent] : desk.programs.length === 1 ? [desk.programs[0].id] : []));
  const parents = ofProgram ? programs : parentsOf(table, desk);
  // Only a price or a sum needs it, and an institution that has one already names its currency there.
  const money = 'currency' in TABLES[table].fields;
  const land = useCountry(money && !first && !desk.currency ? desk.country : null).data?.country.currency;
  const begin = useMemo((): Raw => (first ? { ...first.row } : money && (desk.currency ?? land) ? { currency: desk.currency ?? land } : {}), [first, land, money]); // eslint-disable-line react-hooks/exhaustive-deps
  const [typed, setTyped] = useState<Raw>({});
  /** What of it nobody typed: carried over from the last one, or taken over from a colleague. */
  const [given, setGiven] = useState<Raw>({});
  const raw: Raw = useMemo(() => ({ ...begin, ...typed }), [begin, typed]);
  /** For a recognition only a register will do: where there is none yet, one begins with adding it. */
  const register = table === 'accreditations';
  const pages = register && tables.length === 1 ? desk.sources.filter((s) => !lacksProof(table, s.kind)) : desk.sources;
  const [source, setSource] = useState<number | null>(first ? first.source_id : 'facts' in editing ? null : (editing.source ?? (pages.length === 1 ? pages[0].id : null)));
  const page = desk.source({ source_id: source });
  const [adding, setAdding] = useState(!pages.length);
  // The country has named its official list already: nobody types the address anew for each institution.
  const list = useCountry(register ? desk.country : null).data?.country.list;
  const fresh = useSourceFields(register ? { ...EMPTY, kind: 'register', ...(list?.url && !desk.sources.some((s) => s.url === list.url) && { url: list.url, title: list.name }) } : undefined);
  /** A page stands in its fields: the fact is from there, whether their own button was pressed or not. */
  const typing = adding && (fresh.dirty || (source === null && !!fresh.value.url));

  const [tried, setTried] = useState(false);
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const [told, setTold] = useState<string[]>([]);
  const [clash, setClash] = useState<{ theirs: FactRow } | 'gone' | null>(null);
  const [round, setRound] = useState(0);
  /** New ones are often entered one after the other. */
  const [more, setMore] = useState(false);
  const { busy, error, run } = useAction();
  const body = useRef<HTMLFormElement>(null);
  const free = useUnsaved(text(raw) !== text({ ...begin, ...given }) || (!!first && source !== first.source_id) || fresh.dirty);
  const leave = async () => (await free()) && close();

  // The code of a new programme follows its name until somebody types one.
  const isNew = !facts.length || (facts[0].state === 'draft' && !facts[0].replaces_id);
  const suggested = table === 'programs' && !facts.length ? slug([raw.level, (raw.name as Text3 | null)?.en].filter(Boolean).join(' ')) : '';
  const full: Raw = suggested && !typed.code ? { ...raw, code: suggested } : raw;
  const silent = full.said === false;
  const { row, problems: found } = useMemo(() => cleanFact(table, full), [table, text(full)]); // eslint-disable-line react-hooks/exhaustive-deps
  // Without a mark the row would say that none is asked for: that has to be meant.
  const problems = full.kind === 'grade' && !silent && full.on !== null && !Object.keys(full.on ?? {}).length ? [...found, 'on:required'] : found;
  /** Nothing is asked before it is clear what the row is about. */
  const known = !('kind' in TABLES[table].fields) || !!full.kind;
  const wrong = [...problems, ...told.filter((p) => !problems.includes(p))];
  const set = (some: Raw) => {
    setTyped((old) => ({ ...old, ...Object.fromEntries(Object.keys({ ...raw, ...old }).filter((k) => 'kind' in some && !(k in some)).map((k) => [k, undefined])), ...some }));
    setTold((old) => old.filter((p) => !Object.keys(some).includes(p.split(':')[0])));
  };
  // With a keyboard at hand one begins to type at once.
  useEffect(() => {
    if (window.matchMedia('(pointer: fine)').matches) requestAnimationFrame(() => body.current?.querySelector<HTMLElement>(FIRST)?.focus());
  }, []);
  const near = [...new Set([...desk.programs.flatMap((p) => (p.row.teach as TeachLang[] | null) ?? []), 'en' as const])];
  const control: Control = {
    table, raw: full, near, courses: desk.around.courses, fixed: table === 'programs' && !isNew, set,
    error: (k) => {
      const p = wrong.find((x) => x.startsWith(`${k}:`));
      // What is missing is told when one wants to save; what is typed wrong as soon as the field is left.
      return p && (tried || (left.has(k) && !p.endsWith(':required'))) ? w.problem(table, p, full).text : undefined;
    },
    onLeft: (k) => setLeft((old) => (old.has(k) ? old : new Set([...old, k]))),
  };

  const lacks = page && lacksProof(table, page.kind);
  const ready = !!page && !lacks && !typing && isOpened(page);
  const extras = extrasOf(table);
  const scope = [...(table !== 'intakes' && extras.includes('term') ? ['term'] : []), ...(extras.includes('citizenship') ? ['citizenship'] : [])];
  /** Mistakes for which no field is on the form: said at its end, so that nothing is refused without a word. */
  const shown = new Set([...fieldsFor(table, full), ...scope, 'quote', 'note']);
  const elsewhere = tried ? wrong.filter((p) => !shown.has(p.split(':')[0])).map((p) => w.problem(table, p, full)) : [];
  const save = (confirm: boolean) =>
    run(async (since) => {
      flushSync(() => (setTried(true), setTold([])));
      if (stopAtWrong(body.current!) || problems.length || (ofProgram && !facts.length && !parents.length)) return;
      const from = typing ? await addPage(since) : source;
      if (from === undefined) return;
      try {
        await desk.save({ table, facts, parents, source_id: from, row, confirm, tried: since });
      } catch (e) {
        if (!(e instanceof Stopped)) throw e;
        if (!facts.length && ofProgram) setPrograms(e.parents as number[]);
        const why = e.cause;
        const listed = !(why instanceof ApiError) ? [] : why.code === 'code_taken' ? ['code:taken'] : Array.isArray(why.data?.problems) ? (why.data.problems as string[]) : [];
        if (listed.length) return void (flushSync(() => setTold(listed)), stopAtWrong(body.current!));
        if (why instanceof ApiError && (why.code === 'changed' || (why.status === 404 && facts.length))) return void (await meet(e.facts));
        throw why;
      }
      if (!more || facts.length) return close();
      // The next one of the same guide: only what is said is new.
      anew({ term: raw.term, citizenship: raw.citizenship });
      requestAnimationFrame(() => body.current?.querySelector<HTMLElement>(FIRST)?.focus());
    });
  function anew(values: Raw) {
    setTyped(values);
    setGiven(values);
    setTold([]);
    setTried(false);
    setLeft(new Set());
    setRound((n) => n + 1);
  }
  /** Somebody was quicker. What was typed stays; what is there now stands beside it, and saving goes on from there. */
  async function meet(rest: DataFact[]) {
    const now = await desk.renew();
    const all = 'place' in now ? [...now.accreditations, ...now.programs.flatMap((p) => [p, ...p.facts])] : now.visa;
    const found = rest.flatMap((x) => all.filter((y) => keyOf(y) === keyOf(x)));
    if (!found.length) {
      const at = ofProgram ? desk.program(rest[0])?.id : undefined;
      setFacts([]);
      if (at) setPrograms([at]);
      return setClash('gone');
    }
    setFacts(found);
    setClash({ theirs: found[0].row });
  }
  const differs = clash && clash !== 'gone' ? w.changes(table, clash.theirs, row, desk.around) : [];

  const submit = (e: FormEvent) => {
    e.preventDefault();
    // A form inside another window over the page bubbles up to here.
    if (e.target === body.current) void save(ready);
  };
  /** Answers the new page; nothing, where something in its fields is wrong. */
  async function addPage(since?: number) {
    const page = fresh.check();
    if (!page) return void requestAnimationFrame(() => stopAtWrong(body.current!));
    try {
      const id = await desk.addSource(page, since);
      setSource(id);
      fresh.reset();
      setAdding(false);
      return id;
    } catch (e) {
      if (!fresh.take(e)) throw e;
    }
  }
  const title = first ? t('correct_x', { x: w.words(table, first.row, desk.around).name }) : tables.length > 1 ? t('add_fact') : t(`add_${table}`);
  const foot = (
    <>
      {ready && <Btn kind="line" disabled={busy} onClick={() => void save(false)}>{t('save_draft')}</Btn>}
      <Btn icon={ready ? 'check' : undefined} busy={busy} type="submit" form="da-form">{t(ready ? 'save_confirm' : 'save_draft')}</Btn>
    </>
  );
  return (
    <Sheet title={title} onClose={() => void leave()} wide tall foot={foot}>
      <form id="da-form" className="da-form" ref={body} onSubmit={submit} noValidate key={round}>
        {clash && (
          <div className="whole da-top">
            <Banner
              tone="warn" title={t(clash === 'gone' ? 'clash_gone' : 'clash')}
              action={clash !== 'gone' && (
                <>
                  <Btn size="s" kind="line" onClick={() => (anew({ ...clash.theirs }), setSource(facts[0].source_id), setClash(null))}>{t('clash_take')}</Btn>
                  <Btn size="s" kind="line" onClick={() => setClash(null)}>{t('clash_keep')}</Btn>
                </>
              )}
            >
              {clash !== 'gone' && (
                <>
                  <p>{t('clash_text')}</p>
                  <ChangeList changes={differs} plain />
                </>
              )}
            </Banner>
          </div>
        )}
        {facts.length > 1 && <div className="whole da-top"><Banner title={t('save_all', { n: facts.length })}>{facts.map((x) => f.text(desk.program(x)?.row.name as Text3)).filter(Boolean).join(', ')}</Banner></div>}

        <div className="da-pane">
          <h3 className="h3">{t('sheet_values')}</h3>
          {tables.length > 1 && !facts.length && (
            <Choice label={t('which_table')} value={table} onChange={(next) => (setTable(next), anew({ term: raw.term, citizenship: raw.citizenship }))} options={tables.map((x) => ({ value: x, label: t(x) }))} />
          )}
          {ofProgram && !facts.length && desk.programs.length > 1 && (
            <Choice
              many label={t('for_programs')} hint={t('h_for_programs')} error={tried && !parents.length ? t('x_choose_some') : undefined} value={programs.map(String)} onChange={(v) => setPrograms(v.map(Number))}
              options={desk.programs.map((p) => ({ value: String(p.id), label: f.text(p.row.name as Text3) }))}
            />
          )}
          <FactFields control={control} part="what" />
          {known && table !== 'programs' && table !== 'scholarships' && <Tick checked={silent} onChange={(on) => set({ said: !on })} hint={silent ? t('h_said_no') : undefined}>{t('said_no')}</Tick>}
          {known && <FactFields control={control} part="said" />}
          {known && <Cell k="note" control={control} />}
        </div>

        <div className="da-pane da-proof">
          <h3 className="h3">{t('sheet_proof')}</h3>
          {desk.sources.length > 0 && (
            <Select
              label={t('f_source')} value={source === null ? '' : String(source)} onChange={(v) => setSource(v ? Number(v) : null)}
              options={desk.sources.map((s) => ({ value: String(s.id), label: s.title }))}
            />
          )}
          {page && <div className="da-page"><OpenedLine source={page} /><OpenPage source={page} /></div>}
          {adding ? (
            <div className="da-new"><h4>{t('add_source')}</h4><SourceFields state={fresh} />
              <div className="cluster"><Btn kind="line" busy={busy} onClick={() => void run(addPage)}>{t('save_source')}</Btn>{desk.sources.length > 0 && <Btn kind="quiet" onClick={() => (fresh.reset(), setAdding(false))}>{t('cancel')}</Btn>}</div>
            </div>
          ) : (
            <div><Btn kind="quiet" size="s" icon="plus" onClick={() => setAdding(true)}>{t('add_source')}</Btn></div>
          )}
          <Cell k="quote" control={control} />
          {scope.length > 0 && <h3 className="h3">{t('sheet_scope')}</h3>}
          {scope.map((k) => <Cell key={k} k={k} control={control} />)}
          {!problems.length && (
            <div className="da-reads" aria-live="polite"><p className="small muted">{t('reads')}</p><FactLine table={table} row={row} around={desk.around} mixed /></div>
          )}
        </div>
        <div className="whole stack g12">
          {!facts.length && !clash && <Tick checked={more} onChange={setMore}>{t('then_more')}</Tick>}
          {!ready && <p className="small muted">{t(!page || typing ? 'confirm_after_choosing' : lacks ? `why_${lacks}` : 'confirm_after_opening')}</p>}
          {elsewhere.map((p) => <p className="field-error" role="alert" key={p.key + p.text}><Icon name="warning-circle/fill" size={18} />{p.label}: {p.text}</p>)}
          <ErrorLine error={error} />
        </div>
        {/* Enter in any field saves: the button itself stands in the foot of the sheet. */}
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}
