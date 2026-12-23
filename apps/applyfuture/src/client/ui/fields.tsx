// Fields for a number and for a moment.
import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type InputHTMLAttributes } from 'react';
import { isDay } from '../../shared/dates';
import { useFmt, useT } from '../context';
import { common } from '../i18n/common';
import { DateField, Field, Input, type FieldProps } from './kit';

/** «6,5» and «6.5» are both understood; null while there is nothing or not a number. */
export function NumberField({ value, onChange, whole, year, money, unit, ...rest }: FieldProps & {
  value: number | null;
  onChange: (n: number | null) => void;
  /** No parts: people, money. */
  whole?: boolean;
  /** Four digits without the mark that a sum of money gets between its thousands. */
  year?: boolean;
  /** A sum copied from a page: «43,000» and «43.000» are thousands, «43.50» is not. */
  money?: boolean;
  unit?: string;
} & Pick<InputHTMLAttributes<HTMLInputElement>, 'placeholder' | 'disabled' | 'autoComplete' | 'autoFocus'>) {
  const { num } = useFmt();
  /** What is being typed; null when the field is not in use. */
  const [raw, setRaw] = useState<string | null>(null);
  const digits = whole || year;
  const shown = value === null ? '' : value >= 1000 && !year ? num(value, 2) : String(value);
  const type = (typed: string) => {
    const s = typed.replace(digits ? /[^\d\s]/g : /[^\d\s.,]/g, '');
    setRaw(s);
    const n = Number((money ? s.replace(/[.,](?=\d{3}(?!\d))/g, '') : s).replace(/\s/g, '').replace(',', '.'));
    onChange(s.trim() === '' || Number.isNaN(n) ? null : n);
  };
  /** Reached with Tab, all of it is marked and typing replaces it. That outlives the text losing its spaces. Marked here, Safari no longer brings it into sight by itself. */
  const marked = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    marked.current?.select();
    marked.current?.scrollIntoView({ block: 'nearest' });
    marked.current = null;
  }, [raw]);
  const enter = ({ target: el }: FocusEvent<HTMLInputElement>) => {
    if (el.selectionStart === 0 && el.selectionEnd === el.value.length) marked.current = el;
    setRaw(value === null ? '' : String(value));
  };
  return (
    <Input
      {...rest} unit={unit} inputMode={digits ? 'numeric' : 'decimal'} autoComplete={rest.autoComplete ?? 'off'} value={raw ?? shown} onChange={type}
      onFocus={enter} onBlur={() => setRaw(null)}
    />
  );
}

const TASHKENT = 5 * 3600_000;
const split = (at: string) => {
  const t = Date.parse(`${at.replace(' ', 'T')}Z`);
  const s = Number.isNaN(t) ? '' : new Date(t + TASHKENT).toISOString();
  return { day: s.slice(0, 10), h: s.slice(11, 13), m: s.slice(14, 16) };
};
const two = (n: number) => String(n).padStart(2, '0');

/** A day and a time in Tashkent; the value is UTC as the server keeps it, '' until it is whole. */
export function MomentField({ label, hint, error, optional, value, onChange, onPart }: FieldProps & { value: string; onChange: (at: string) => void; /** Hears whether something stands there that is no moment yet. */ onPart?: (part: boolean) => void }) {
  const t = useT(common);
  const [parts, setParts] = useState(() => split(value));
  const sent = useRef(value);
  useEffect(() => {
    if (value !== sent.current) {
      sent.current = value;
      setParts(split(value));
    }
  }, [value]);
  const change = (some: Partial<typeof parts>) => {
    const next = { ...parts, ...some };
    setParts(next);
    const whole = isDay(next.day) && next.h !== '' && next.m !== '';
    const out = whole ? new Date(Date.parse(`${next.day}T${next.h}:${next.m}:00Z`) - TASHKENT).toISOString().slice(0, 19).replace('T', ' ') : '';
    onPart?.(!whole && !!(next.day || next.h));
    if (out !== sent.current) {
      sent.current = out;
      onChange(out);
    }
  };
  // A moment that does not fall on five minutes stays as it is.
  const minutes = [...new Set([...Array.from({ length: 12 }, (_, i) => two(i * 5)), ...(parts.m ? [parts.m] : [])])].sort();
  return (
    <div className="moment">
      <DateField label={label} optional={optional} value={parts.day} onChange={(day) => change({ day })} error={error} hint={hint} />
      <Field label={<>{t('time')} <small>({t('tashkent_time')})</small></>}>
        {(ids) => (
          <div className="time-parts">
            <select className="input" {...ids} value={parts.h} onChange={(e) => change({ h: e.target.value, m: parts.m || '00' })}>
              <option value="">–</option>
              {Array.from({ length: 24 }, (_, h) => <option key={h} value={two(h)}>{two(h)}</option>)}
            </select>
            <span aria-hidden="true">:</span>
            <select className="input" aria-label={t('minutes')} value={parts.m} onChange={(e) => change({ m: e.target.value })}>
              <option value="">–</option>
              {minutes.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
        )}
      </Field>
    </div>
  );
}
