// The fields of the editor: each knows its place in the document, says what is wrong when it is left, and can be led to.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { tashkentToday } from '../../../shared/dates';
import { CURRENCIES, TEACH_LANGS, type Currency, type TeachLang, type Text3 } from '../../../shared/names';
import { monthNames } from '../../../shared/notify';
import { useApp, useFmt, useT } from '../../context';
import { unis } from '../../i18n/universities';
import { useWide } from '../../places/wide';
import { NumberField } from '../../ui/fields';
import { Btn, Choice, DateField, Field, Fold, Icon, Input, Select, TextArea, type Option } from '../../ui/kit';
import { moneyOf, spokenIn, useDraft } from './draft';

/** The field at `path`. A line of the list of mistakes leads here (see `reach`). */
export function At({ path, children }: { path: string; children: (error: string | undefined) => ReactNode }) {
  const { errorAt, left } = useDraft();
  return (
    // Only the window has lost the focus (to look something up elsewhere): the field was not left.
    <div className="un-at" data-at={path} onBlur={(e) => e.target !== document.activeElement && !e.currentTarget.contains(e.relatedTarget) && left(path)}>
      {children(errorAt(path))}
    </div>
  );
}
/** What is wrong where no single field can say it. */
export const Wrong = ({ children }: { children: ReactNode }) => <span className="field-error"><Icon name="warning-circle/fill" size={18} />{children}</span>;
/** Puts the cursor into the field at `path`, or into the nearest thing around it that is on the page. */
export function reach(path: string) {
  for (let p = path, last = ''; p !== last; last = p, p = p.replace(/(\.[^.[\]]+|\[\d+\])$/, '')) {
    const el = document.querySelector<HTMLElement>(`[data-at="${p}"] :is(input, select, textarea, button)`);
    if (!el) continue;
    for (let d = el.closest('details'); d; d = d.parentElement!.closest('details')) d.open = true;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'center' });
    return;
  }
}

export function Line({ path, value, onChange, ...rest }: { path: string; label: string; hint?: string; value: string | null | undefined; onChange: (v: string) => void; optional?: boolean; maxLength?: number; placeholder?: string; type?: string; inputMode?: 'url'; lang?: string }) {
  return <At path={path}>{(error) => <Input {...rest} error={error} value={value ?? ''} onChange={onChange} autoComplete="off" />}</At>;
}
export function Num({ path, value, onChange, ...rest }: { path: string; label: string; hint?: string; unit?: string; value: number | null | undefined; onChange: (n: number | null) => void; whole?: boolean; optional?: boolean }) {
  return <At path={path}>{(error) => <NumberField {...rest} error={error} value={value ?? null} onChange={onChange} />}</At>;
}
export function Pick({ path, ...rest }: { path: string; label: string; hint?: string; options: Option[]; value: string; onChange: (v: string) => void; empty?: string | false; optional?: boolean }) {
  return <At path={path}>{(error) => <Select {...rest} error={error} />}</At>;
}
export function One<V extends string>({ path, ...rest }: { path: string; label: string; hint?: string; options: { value: V; label: ReactNode }[]; value: V | ''; onChange: (v: V) => void }) {
  return <At path={path}>{(error) => <Choice {...rest} error={error} />}</At>;
}

/**
 * A text in three languages. Uzbek stands first; the other two stand next to it where
 * there is room, and are folded away on a phone.
 */
export function Words({ path, label, hint, value, onChange, short, optional }: { path: string; label: string; hint?: string; value: Text3 | null | undefined; onChange: (x: Text3) => void; /** one line */ short?: boolean; optional?: boolean }) {
  const t = useT(unis);
  const wide = useWide();
  const x = value ?? { uz: '' };
  const field = (l: 'uz' | 'ru' | 'en', name: ReactNode, says?: string) => (
    <At key={l} path={`${path}.${l}`}>
      {(error) => {
        const props = { label: name, hint: says, error, lang: l, value: x[l] ?? '', onChange: (v: string) => onChange({ ...x, [l]: v }) };
        return short ? <Input {...props} autoComplete="off" /> : <TextArea {...props} rows={3} />;
      }}
    </At>
  );
  if (wide) {
    return (
      <fieldset className="un-words">
        <legend className="field-label">{label}{optional && <small> ({t('optional')})</small>}</legend>
        {(['uz', 'ru', 'en'] as const).map((l) => field(l, t(`in_${l}`)))}
        {hint && <p className="field-hint">{hint}</p>}
      </fieldset>
    );
  }
  const [ru, en] = [!!x.ru?.trim(), !!x.en?.trim()];
  return (
    <div className="un-words">
      {field('uz', <>{label}{optional && <small> ({t('optional')})</small>}</>, hint)}
      {(x.uz.trim() || ru || en) && (
        <Fold title={<>{t('others')} <small className="muted">{t(ru && en ? 'others_all' : ru || en ? 'others_one' : 'others_none')}</small></>}>
          <div className="stack">{field('ru', t('in_ru'))}{field('en', t('in_en'))}</div>
        </Fold>
      )}
    </div>
  );
}

/** Many short names, one on each line. `flow`: one after another with commas, where no name has a comma in it. */
export function Names({ path, label, hint, value, onChange, flow }: { path: string; label: string; hint: string; value: string[]; onChange: (list: string[]) => void; flow?: boolean }) {
  /** What is being typed, with its empty lines. */
  const [raw, setRaw] = useState<string | null>(null);
  const type = (s: string) => {
    setRaw(s);
    onChange(s.split(flow ? /[,;\n]/ : '\n').map((x) => x.trim()).filter(Boolean));
  };
  return <At path={path}>{(error) => <TextArea label={label} optional hint={hint} error={error} rows={4} spellCheck={false} value={raw ?? value.join(flow ? ', ' : '\n')} onChange={type} onBlur={() => setRaw(null)} />}</At>;
}

/** Languages: those of this country at hand, all others at a press. */
export function Langs({ path, label, hint, value, onChange, optional }: { path: string; label: string; hint: string; value: TeachLang[]; onChange: (list: TeachLang[]) => void; optional?: boolean }) {
  const t = useT(unis);
  const f = useFmt();
  const { u } = useDraft();
  const [all, setAll] = useState(false);
  const near = (Object.keys(TEACH_LANGS) as TeachLang[]).filter((l) => all || l === 'en' || l === spokenIn(u.country) || value.includes(l));
  const name = (l: TeachLang) => f.teach(l).replace(/^./, (c) => c.toUpperCase());
  return (
    <div className="stack g4">
      <At path={path}>{(error) => <Choice many label={label} hint={hint} error={error} optional={optional} value={value} onChange={onChange} options={near.map((l) => ({ value: l, label: name(l) }))} />}</At>
      {!all && <Btn kind="quiet" size="s" className="un-more" onClick={() => setAll(true)}>{t('other_lang')}</Btn>}
    </div>
  );
}

export function CurrencyOf({ path, value, onChange }: { path: string; value: Currency; onChange: (c: Currency) => void }) {
  const t = useT(unis);
  return <Pick path={`${path}.currency`} label={t('l_currency')} empty={false} value={value} onChange={(v) => onChange(v as Currency)} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />;
}
type Sum = { amount: number; currency: Currency } | null | undefined;
/** An amount and its currency; without a number there is no amount. */
export function Money({ path, label, hint, value, onChange }: { path: string; label: string; hint: string; value: Sum; onChange: (x: Sum) => void }) {
  const { u } = useDraft();
  const { amount = null, currency = moneyOf(u.country) } = value ?? {};
  return (
    <div className="un-money">
      <Num path={`${path}.amount`} label={label} hint={hint} value={amount} onChange={(n) => onChange({ amount: n as number, currency })} />
      <CurrencyOf path={path} value={currency} onChange={(c) => onChange({ amount: amount as number, currency: c })} />
    </div>
  );
}

/** A day. One that was begun and left half typed stops the saving: it must not get lost without a word. */
export function Day({ path, label, hint, value, onChange }: { path: string; label: string; hint?: string; value: string | null | undefined; onChange: (day: string | null) => void }) {
  const { hold } = useDraft();
  const box = useRef<HTMLDivElement>(null);
  const day = value ?? '';
  useEffect(() => hold(path, null), [day]);
  const look = () => hold(path, !day && [...box.current!.querySelectorAll<HTMLInputElement>('.date-parts > *')].some((x) => x.value) ? 'e_half' : null);
  return (
    <div ref={box} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && look()}>
      <At path={path}>{(error) => <DateField label={label} hint={hint} error={error} value={day} onChange={(v) => onChange(v || null)} />}</At>
    </div>
  );
}
/** 'YYYY-MM', or '' until both are chosen. */
export function Month({ path, label, value, onChange }: { path: string; label: string; value: string; onChange: (term: string) => void }) {
  const { lang } = useApp();
  const t = useT(unis);
  const [parts, setParts] = useState({ y: value.slice(0, 4), m: value.slice(5) });
  const now = Number(tashkentToday().slice(0, 4));
  const years = [...new Set([...(parts.y ? [parts.y] : []), ...Array.from({ length: 4 }, (_, i) => String(now + i))])].sort();
  const change = (next: typeof parts) => {
    setParts(next);
    onChange(next.y && next.m ? `${next.y}-${next.m}` : '');
  };
  return (
    <At path={path}>
      {(error) => (
        <Field label={label} error={error}>
          {(ids) => (
            <div className="un-month">
              <select className="input" {...ids} value={parts.m} onChange={(e) => change({ ...parts, m: e.target.value })}>
                <option value="">{t('month')}</option>
                {monthNames(lang).map((name, i) => <option key={name} value={String(i + 1).padStart(2, '0')}>{name}</option>)}
              </select>
              <select className="input" aria-label={`${label}: ${t('year')}`} value={parts.y} onChange={(e) => change({ ...parts, y: e.target.value })}>
                <option value="">{t('year')}</option>
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
          )}
        </Field>
      )}
    </At>
  );
}

// --- what opens ----------------------------------------------------------

/** One line of a list (a source, a paper, an intake) that opens in its place. */
export function Item({ path, title, sub, mark, children, drop, onDrop }: { path: string; title: ReactNode; sub?: ReactNode; mark?: ReactNode; children: ReactNode; /** Text of the button that takes it out. */ drop: string; onDrop: () => void }) {
  const { open, flip, cut, problems, errorAt } = useDraft();
  const t = useT(unis);
  const on = open.includes(path);
  const wrong = !on && problems.some((x) => x.path === path || x.path.startsWith(`${path}.`));
  // What belongs to none of its fields.
  const own = errorAt(path) ?? errorAt(`${path}.type`);
  const out = () => {
    cut(path.replace(/\[\d+\]$/, ''));
    onDrop();
  };
  return (
    <li className="un-item" data-at={path} data-on={on || undefined}>
      <button type="button" className="un-item-head" aria-expanded={on} onClick={() => flip(path)}>
        <span className="row-main"><span className="row-title">{title}</span>{!on && sub && <span className="row-sub">{sub}</span>}</span>
        {wrong ? <Wrong>{t('has_wrong')}</Wrong> : mark}
        <Icon name="caret-down" size={18} />
      </button>
      {on && <div className="un-item-body stack g20">{own && <Wrong>{own}</Wrong>}{children}<Btn kind="quiet" size="s" icon="trash" className="un-drop" onClick={out}>{drop}</Btn></div>}
    </li>
  );
}
/** Chooses what is added to a list and adds it at a press. */
export function AddBy({ label, options, button, onAdd }: { label: string; options: Option[]; button: string; onAdd: (value: string) => void }) {
  const [value, setValue] = useState('');
  return (
    <div className="un-add-by">
      <Select label={label} value={value} onChange={setValue} options={options} />
      <Btn kind="line" icon="plus" disabled={!value} onClick={() => { onAdd(value); setValue(''); }}>{button}</Btn>
    </div>
  );
}
