// One control for each kind of field in the tables of facts. What is chosen from, how far a number goes and what
// has to be there comes from TABLES; here is only how it is best entered.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { addMonths, tashkentToday } from '../../../../shared/dates';
import { cleanFact, COMMON_FIELDS, TABLES, type FactTable, type FieldSpec, type Raw } from '../../../../shared/facts';
import { CITIZENSHIPS, SECTIONS, TEACH_LANGS, TESTS, type Lang, type Section, type TeachLang, type TestKey, type Text3 } from '../../../../shared/names';
import { SCALE_ORDER, SCALES, type Scale } from '../../../../shared/profile';
import { Btn, Choice, DateField, Field, Icon, IconBtn, Input, Select, TextArea, Tick, type FieldProps } from '../../../ui/kit';
import { NumberField } from '../../../ui/fields';
import { specOf, useWords, type AnyTable } from './words';

export interface Control {
  table: AnyTable;
  /** The row as it stands in the form. */
  raw: Raw;
  set: (some: Raw) => void;
  /** What is wrong with a field, once it is time to say so. */
  error: (k: string) => string | undefined;
  /** Languages this institution teaches in: offered before all others. */
  near: TeachLang[];
  /** The language courses one can come to first, by their codes. */
  courses?: Record<string, string>;
  /** Applications hold on to the code of a programme. */
  fixed?: boolean;
  /** A field was left: from now on a mistake in it is told, not while it is being typed. */
  onLeft?: (k: string) => void;
}

/** In this order one fills them in; those not named follow as the table has them. */
const ORDER: Partial<Record<AnyTable, string[]>> = {
  programs: ['name', 'level', 'months', 'teach', 'fields', 'majors', 'method', 'apply_url', 'code'],
  intakes: ['term', 'opens', 'closes', 'rolling', 'soft', 'docs_by', 'postmark', 'result_on', 'starts_on'],
  tuition_fees: ['kind', 'amount_min', 'amount_max', 'currency', 'year', 'per'],
  country_visa_rules: ['kind', 'amount', 'currency', 'levels'],
};
/** Short enough to stand two in a row. */
const HALF = new Set(['level', 'months', 'opens', 'closes', 'docs_by', 'result_on', 'starts_on', 'valid_from', 'valid_until', 'amount', 'amount_min', 'amount_max', 'currency', 'year', 'test', 'min_total', 'issued_from', 'max_months', 'qs_rank', 'city', 'country']);
const UNITS: Record<string, 'u_months' | 'u_years'> = { 'programs.months': 'u_months', 'years.min': 'u_years', 'age.min': 'u_years', 'age.max': 'u_years', 'gap.max': 'u_years', 'work.years': 'u_years', 'certificate.max_months': 'u_months', 'conditional.max_months': 'u_months' };
/** The table's own fields; of a page that does not say it only what tells the row apart. */
export function fieldsFor(table: AnyTable, raw: Raw): string[] {
  const all = Object.keys(specOf(table, raw.kind)).filter((k) => !['note', 'quote', 'said', 'citizenship'].includes(k) && (k !== 'term' || table === 'intakes') && k !== 'seen_at' && k !== 'demo');
  const own = raw.said === false ? all.filter((k) => ['kind', 'type', 'body', 'term'].includes(k)) : all;
  const first = ORDER[table] ?? [];
  return [...first.filter((k) => own.includes(k)), ...own.filter((k) => !first.includes(k))].filter((k) => k !== 'sections' || !!TESTS[raw.test as TestKey]?.section);
}
/** Another kind keeps what means the same there. */
export const withKind = (table: AnyTable, raw: Raw, kind: string): Raw => {
  const [was, now] = [specOf(table, raw.kind), specOf(table, kind)];
  // "At least 12" years of schooling are not an age.
  const kept = (k: string) => was[k] && now[k] && (table !== 'admission_requirements' || k === 'mandatory' || k in COMMON_FIELDS);
  return { ...Object.fromEntries(Object.entries(raw).filter(([k]) => kept(k))), kind };
};

/** `part`: only what tells the row apart from the others (its kind, its paper, its start), or only what is said of it. */
export function FactFields({ control, part }: { control: Control; part?: 'what' | 'said' }) {
  const what = fieldsFor(control.table, { ...control.raw, said: false });
  const keys = fieldsFor(control.table, control.raw).filter((k) => !part || what.includes(k) === (part === 'what'));
  return keys.length ? <div className="da-fields"><div className="da-fields-in">{keys.map((k) => <Cell key={k} k={k} control={control} />)}</div></div> : null;
}
/** One field in its place, by itself: for the note, the quote, the scope. */
export function Cell({ k, control }: { k: string; control: Control }) {
  const half = HALF.has(k) || (['exam', 'age'].includes(control.raw.kind as string) && (k === 'min' || k === 'max'));
  return (
    // The window losing the focus is not the field being left.
    <div className={half ? undefined : 'whole'} data-field={k} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget) && document.hasFocus()) control.onLeft?.(k); }}>
      <FactField k={k} control={control} />
    </div>
  );
}

/** Whether the row would be refused without it: of two ages one is enough, whichever it is. */
const isNeeded = (table: AnyTable, k: string, raw: Raw) => !!specOf(table, raw.kind)[k].must || (table in TABLES && cleanFact(table as FactTable, { ...raw, [k]: null }).problems.includes(`${k}:required`));

export function FactField({ k, control }: { k: string; control: Control }) {
  const w = useWords();
  const { t, f } = w;
  const { table, raw, set, near } = control;
  const s: FieldSpec | undefined = specOf(table, raw.kind)[k];
  if (!s) return null;
  const v = raw[k];
  const put = (x: unknown) => set({ [k]: x });
  const base = { label: w.field(table, k, raw.kind), hint: w.hint(table, k, raw.kind), error: control.error(k) };
  const p = { ...base, optional: !isNeeded(table, k, raw) };
  const text = typeof v === 'string' ? v : '';
  const of = s.of ?? [];
  switch (s.kind) {
    case 'text':
      if (k === 'course') {
        return <Select {...p} empty={t('no_program_course')} value={text} onChange={(x) => put(x || null)} options={Object.entries(control.courses ?? {}).map(([value, label]) => ({ value, label }))} />;
      }
      return <Input {...p} hint={k === 'code' && control.fixed ? t('x_code:fixed') : p.hint} disabled={k === 'code' && control.fixed} autoComplete="off" spellCheck={k === 'code' ? false : undefined} maxLength={s.max ?? 200} value={text} onChange={put} />;
    case 'link': return <Input {...p} type="url" inputMode="url" autoComplete="off" placeholder="https://" value={text} onChange={put} />;
    case 'long': return <TextArea {...p} rows={5} maxLength={s.max} value={text} onChange={put} />;
    case 'text3': return <Words3 {...p} long={k === 'note' || k === 'about'} value={v as Text3 | null} onChange={put} />;
    case 'words': return <Lines {...p} value={(v as string[] | null) ?? []} onChange={put} />;
    case 'number':
      if (k === 'min_total' || (k === 'min' && raw.kind === 'exam')) return <Score {...p} optional={false} test={raw.test as TestKey | undefined} value={v as number | null} onChange={put} />;
      if (k === 'year') return <Years {...p} value={v as number | null} onChange={put} />;
      return <NumberField {...p} value={(v as number | null) ?? null} onChange={put} money={k.startsWith('amount')} whole={!k.startsWith('amount')} unit={UNITS[`${raw.kind ?? table}.${k}`] ? t(UNITS[`${raw.kind ?? table}.${k}`]) : undefined} />;
    case 'day': return <DateField {...p} value={text} onChange={(x) => put(x || null)} />;
    case 'month': return <Months {...p} value={text} onChange={put} />;
    case 'flag': return <Tick checked={s.yes ? v !== false : v === true} onChange={put} hint={base.hint} error={base.error}>{base.label}</Tick>;
    case 'yesno':
      return <Choice {...base} value={v === true ? 'yes' : v === false ? 'no' : 'unsaid'} onChange={(x) => put(x === 'unsaid' ? null : x === 'yes')} options={[{ value: 'yes', label: t('yes') }, { value: 'no', label: t('no') }, { value: 'unsaid', label: t('v_unsaid') }]} />;
    case 'country': return <Citizens {...p} optional={false} value={text} onChange={put} />;
    case 'marks': return <Marks {...base} value={v as Record<string, number> | null | undefined} onChange={put} />;
    case 'parts': return <Parts {...p} test={raw.test as TestKey} value={(v as Record<string, number> | null) ?? {}} onChange={put} />;
    case 'many':
      if (of.length > 30) return <Langs {...p} near={near} value={(v as TeachLang[] | null) ?? []} onChange={put} />;
      return <Choice {...p} many value={(v as string[] | null) ?? []} onChange={put} options={of.map((x) => ({ value: x, label: w.option(table, k, x) }))} />;
    default: {
      const choose = (x: string) => (k === 'kind' ? set(withKind(table, raw, x)) : k === 'test' ? set({ test: x || null, [raw.kind === 'exam' ? 'min' : 'min_total']: null, sections: null }) : put(x || null));
      // What cannot be entered (yet) is offered only where it stands already.
      const options = arrange(k, of.filter((x) => x && (x !== 'any' || raw.said === false) && (x !== 'api' || x === text)), near).map((x) => ({ value: x, label: f.upper(w.option(table, k, x)) }));
      // A few short ones are seen at once; many, and long ones, are quicker to find in a list.
      if (options.length > 6 || options.map((o) => o.label).join('').length > 130 || k === 'level' || k === 'currency' || k === 'language' || k === 'test') return <Select {...p} empty={s.must ? undefined : t('v_unsaid')} value={text} onChange={choose} options={options} />;
      // Who submits is never open: where nobody has said, it is the student. And what is no exam is an interview.
      const none = s.must || k === 'submit' || k === 'form' ? [] : [{ value: '', label: w.value(table, k, { ...raw, [k]: null }) || t('v_unsaid') }];
      return <Choice {...base} value={k === 'form' ? text || 'interview' : text} onChange={choose} options={k === 'covers' || k === 'place' || k === 'method' ? [...options, ...none] : [...none, ...options]} />;
    }
  }
}
/** What is likely here comes first: the tests of the languages taught, then the rest. */
function arrange(k: string, of: string[], near: TeachLang[]): string[] {
  const first = k === 'test' ? of.filter((x) => near.includes(TESTS[x as TestKey].lang as TeachLang)) : k === 'language' ? near.filter((x) => of.includes(x)) : [];
  return [...first, ...of.filter((x) => !first.includes(x))];
}

// --- the controls ------------------------------------------------------------------

type Of<V> = FieldProps & { value: V; onChange: (v: V) => void };
/** Several inputs under one name. */
function Several({ label, hint, error, optional, children }: FieldProps & { children: ReactNode }) {
  const { t } = useWords();
  const id = useId();
  return (
    <fieldset className="field" aria-describedby={[hint && `${id}h`, error && `${id}e`].filter(Boolean).join(' ') || undefined}>
      <legend className="field-label">{label}{optional && <small> ({t('optional')})</small>}</legend>
      {children}
      {error ? <p className="field-error" id={`${id}e`}><Icon name="warning-circle/fill" size={18} />{error}</p> : null}
      {hint && <p className="field-hint" id={`${id}h`}>{hint}</p>}
    </fieldset>
  );
}
const WRITTEN: Lang[] = ['en', 'ru', 'uz'];
/** The same in three languages, English first: most pages are in English. */
export function Words3({ value, onChange, long, ...rest }: Of<Text3 | null> & { long?: boolean }) {
  const { t, f } = useWords();
  const set = (l: Lang, s: string) => {
    const next = { ...value, [l]: s } as Text3;
    onChange(WRITTEN.some((x) => next[x]?.trim()) ? next : null);
  };
  return (
    <Several {...rest}>
      <div className="da-three">
        {WRITTEN.map((l) => {
          // Without an Uzbek text the English one was put in its place: that is no translation to go on with.
          const shown = l === 'uz' && value?.uz && (value.uz === value.en || value.uz === value.ru) ? '' : (value?.[l] ?? '');
          const props = { label: f.upper(t(`l_${l}`)), value: shown, onChange: (s: string) => set(l, s), lang: l, maxLength: 1500, 'aria-invalid': !!rest.error || undefined };
          return long ? <TextArea key={l} {...props} rows={3} /> : <Input key={l} {...props} autoComplete="off" />;
        })}
      </div>
    </Several>
  );
}
/** One a line. What is being typed stays as it is typed, empty lines and all. */
export function Lines({ value, onChange, ...rest }: Of<string[]>) {
  const [raw, setRaw] = useState(value.join('\n'));
  const sent = useRef(value.join('\n'));
  useEffect(() => {
    if (value.join('\n') !== sent.current) setRaw((sent.current = value.join('\n')));
  }, [value]);
  const type = (s: string) => {
    setRaw(s);
    const list = s.split('\n').map((x) => x.trim()).filter(Boolean);
    sent.current = list.join('\n');
    onChange(list);
  };
  return <TextArea {...rest} rows={Math.min(8, Math.max(3, raw.split('\n').length))} value={raw} onChange={type} />;
}
export function Langs({ value, onChange, near, ...rest }: Of<TeachLang[]> & { near: TeachLang[] }) {
  const { t, f } = useWords();
  const [shown, setShown] = useState<TeachLang[]>(() => [...new Set([...near, ...value])]);
  const others = (Object.keys(TEACH_LANGS) as TeachLang[]).filter((l) => !shown.includes(l));
  return (
    <div className="stack g8">
      <Choice {...rest} many value={value} onChange={onChange} options={shown.map((l) => ({ value: l, label: f.upper(f.teach(l)) }))} />
      <Select
        label={<span className="small muted">{t('other_langs')}</span>} value="" onChange={(l) => { if (l) { setShown([...shown, l as TeachLang]); onChange([...value, l as TeachLang]); } }}
        options={others.map((l) => ({ value: l, label: f.upper(f.teach(l)) }))}
      />
    </div>
  );
}
/** The month in which studies begin: the ones to come, and the one that was there. */
export function Months({ value, onChange, ...rest }: Of<string>) {
  const { t, f } = useWords();
  const now = `${tashkentToday().slice(0, 7)}-01`;
  const months = Array.from({ length: 30 }, (_, n) => addMonths(now, n).slice(0, 7));
  return <Select {...rest} empty={rest.optional ? t('any_term') : undefined} value={value} onChange={onChange} options={[...new Set([...(value ? [value] : []), ...months])].sort().map((m) => ({ value: m, label: f.upper(f.term(m)) }))} />;
}
function Years({ value, onChange, ...rest }: Of<number | null>) {
  const { t } = useWords();
  const now = Number(tashkentToday().slice(0, 4));
  const years = [...new Set([...(value ? [value] : []), now - 1, now, now + 1, now + 2])].sort();
  return <Select {...rest} empty={t('v_unsaid')} value={value ? String(value) : ''} onChange={(y) => onChange(y ? Number(y) : null)} options={years.map((y) => ({ value: String(y), label: String(y) }))} />;
}
/** Whom it is for: everybody, or the citizens of one country. Ours and its neighbours first. */
function Citizens({ value, onChange, ...rest }: Of<string>) {
  const { t, f } = useWords();
  const near = ['UZ', 'KZ', 'KG', 'TJ', 'TM'];
  const all = [...near, ...CITIZENSHIPS.filter((c) => !near.includes(c)).sort((a, b) => f.country(a).localeCompare(f.country(b)))];
  return <Select {...rest} empty={t('everybody')} value={value} onChange={onChange} options={all.map((c) => ({ value: c, label: t('citizens_of', { country: f.country(c) }) }))} />;
}
/** Levels are chosen, scores are typed. */
const isLevels = (test: TestKey) => TESTS[test].step === 1 && TESTS[test].max - TESTS[test].min < 10;
export function Score({ test, value, onChange, ...rest }: Of<number | null> & { test?: TestKey }) {
  const { t, f } = useWords();
  if (!test) return <Input {...rest} hint={undefined} disabled value="" onChange={() => {}} />;
  const { min, max, step } = TESTS[test];
  if (isLevels(test)) {
    const list = Array.from({ length: max - min + 1 }, (_, n) => min + n);
    return <Select {...rest} value={value === null || value === undefined ? '' : String(value)} onChange={(x) => onChange(x ? Number(x) : null)} options={list.map((n) => ({ value: String(n), label: f.score(test, n) }))} />;
  }
  return <NumberField {...rest} hint={rest.error ? undefined : t('h_score', { min: f.score(test, min), max: f.score(test, max) })} value={value ?? null} onChange={onChange} whole={step >= 1} placeholder={f.num(max, 1)} />;
}
const PARTS = Object.keys(SECTIONS) as Section[];
export function Parts({ test, value, onChange, ...rest }: Of<Record<string, number> | null> & { test: TestKey }) {
  const { t, f } = useWords();
  const of = value ?? {};
  const set = (k: Section, n: number | null) => {
    const next = Object.fromEntries(PARTS.flatMap((x) => { const m = x === k ? n : of[x]; return m === null || m === undefined ? [] : [[x, m]]; }));
    onChange(Object.keys(next).length ? next : null);
  };
  const known = PARTS.map((x) => of[x]).filter((n) => n !== undefined);
  return (
    <Several {...rest}>
      <div className="da-four">{PARTS.map((x) => <NumberField key={x} label={f.section(x)} value={of[x] ?? null} onChange={(n) => set(x, n)} whole={TESTS[test].step >= 1} />)}</div>
      {known.length > 0 && known.length < 4 && new Set(known).size === 1 && (
        <div><Btn size="s" kind="quiet" onClick={() => onChange(Object.fromEntries(PARTS.map((x) => [x, known[0]])))}>{t('same_parts', { x: f.score(test, known[0]) })}</Btn></div>
      )}
    </Several>
  );
}
/** The lowest average, on each scale the page names. `null`: the page says that there is none; nothing typed is not the same. */
export function Marks({ value, onChange, ...rest }: Of<Record<string, number> | null | undefined>) {
  const { t, f } = useWords();
  const of = value ?? {};
  const [shown, setShown] = useState<Scale[]>(() => { const used = SCALE_ORDER.filter((s) => of[s] !== undefined); return used.length ? used : ['100']; });
  const set = (s: Scale, n: number | null) => onChange(Object.fromEntries([...Object.entries(of).filter(([k]) => k !== s), ...(n === null ? [] : [[s, n]])]));
  return (
    <Several {...rest} hint={value === null ? undefined : rest.hint}>
      {value !== null && <div className="stack g12">
        {shown.map((s) => (
          <div className="da-mark" key={s}>
            <NumberField label={f.name(SCALES[s].names)} value={of[s] ?? null} onChange={(n) => set(s, n)} unit={`/ ${SCALES[s].max}`} />
            {shown.length > 1 && <IconBtn icon="x" label={`${t('drop_fact')}: ${f.name(SCALES[s].names)}`} onClick={() => { set(s, null); setShown(shown.filter((x) => x !== s)); }} />}
          </div>
        ))}
        <Field label={<span className="small muted">{t('on_more')}</span>}>
          {(ids) => (
            <select className="input" {...ids} value="" onChange={(e) => setShown([...shown, e.target.value as Scale])}>
              <option value="">{t('choose')}</option>
              {SCALE_ORDER.filter((s) => !shown.includes(s)).map((s) => <option key={s} value={s}>{f.name(SCALES[s].names)}</option>)}
            </select>
          )}
        </Field>
      </div>}
      <Tick checked={value === null} onChange={(none) => onChange(none ? null : {})}>{t('no_minimum')}</Tick>
    </Several>
  );
}
