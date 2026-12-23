// The building blocks of every page. Open /gallery.html in development to see them all.
import {
  useEffect, useId, useLayoutEffect, useRef, useState,
  type ChangeEvent, type InputHTMLAttributes, type KeyboardEvent, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from 'react';
import { flushSync } from 'react-dom';
import { isDay } from '../../shared/dates';
import type { Country } from '../../shared/names';
import { monthNames } from '../../shared/notify';
import { STATUSES, type Status } from '../../shared/status';
import { useApp, useErrorText, useFmt, useT } from '../context';
import type { Query } from '../data';
import { dict } from '../i18n';
import { common } from '../i18n/common';
import { Link, back as goBack } from '../router';
import { ICONS, type IconName } from './icons';
import { toast } from './float';

const kit = dict({
  show_password: ["Parolni ko'rsatish", 'Показать пароль', 'Show the password'],
  hide_password: ['Parolni yashirish', 'Скрыть пароль', 'Hide the password'],
  dd: ['kun', 'день', 'day'],
  yyyy: ['yil', 'год', 'year'],
  whole_day: ["Kun, oy va yilni to'liq yozing.", 'Укажите день, месяц и год полностью.', 'Enter the day, the month and the year.'],
  no_such_day: ["Bunday sana yo'q. Kun va oyni tekshiring.", 'Такой даты нет. Проверьте день и месяц.', 'There is no such date. Check the day and month.'],
});

export type Tone = 'plain' | 'ok' | 'warn' | 'bad' | 'off';
const cx = (...names: unknown[]) => names.filter((x) => typeof x === 'string' && x).join(' ');

// --- pictures ------------------------------------------------------------

export function Icon({ name, size = 22, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg className={cx('icon', className)} width={size} height={size} viewBox="0 0 256 256" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}
export const Spinner = ({ size = 22 }: { size?: number }) => <span className="spin" style={{ width: size, height: size }} aria-hidden="true" />;
export const Flag = ({ country }: { country: Country }) => <img className="flag" src={`/flags/${country.toLowerCase()}.svg`} alt="" width={21} height={14} loading="lazy" />;
export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const letters = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  return <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.38 }} aria-hidden="true">{letters || '?'}</span>;
}
/** Red number on the bell or in the menu. */
export const Count = ({ n }: { n: number | undefined }) => (n ? <span className="count">{n > 99 ? '99+' : n}</span> : null);

// --- buttons -------------------------------------------------------------

export interface BtnProps {
  children: ReactNode;
  kind?: 'main' | 'soft' | 'line' | 'quiet' | 'danger';
  size?: 's' | 'm' | 'l';
  icon?: IconName;
  /** Shows that it is working and ignores further presses. */
  busy?: boolean;
  full?: boolean;
  disabled?: boolean;
  /** A page of the app. */
  to?: string;
  /** An address outside the app, or a file. */
  href?: string;
  download?: boolean | string;
  type?: 'button' | 'submit';
  form?: string;
  onClick?: () => void;
  className?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
  /** Where a press switches the button off: `disabled` would take the focus away from under the finger. */
  'aria-disabled'?: boolean;
}
export function Btn({ children, kind = 'main', size = 'm', icon, busy, full, disabled, to, href, download, type = 'button', form, onClick, className, ...aria }: BtnProps) {
  const cls = cx('btn', kind !== 'main' && kind, size !== 'm' && size, full && 'full', className);
  const inside = <>{busy ? <Spinner size={18} /> : icon && <Icon name={icon} size={size === 's' ? 19 : 21} />}<span>{children}</span></>;
  if (to && !disabled) return <Link className={cls} to={to} onClick={onClick} {...aria}>{inside}</Link>;
  if (href && !disabled) return <a className={cls} href={href} onClick={onClick} {...(download ? { download } : { target: '_blank', rel: 'noreferrer' })} {...aria}>{inside}</a>;
  return <button className={cls} type={type} form={form} disabled={disabled} aria-disabled={busy || undefined} aria-busy={busy || undefined} onClick={busy ? undefined : onClick} {...aria}>{inside}</button>;
}
/** A round button with only a picture; `label` is read aloud and shown on hover. */
export function IconBtn({ icon, label, to, href, download, onClick, count, disabled, size = 24, className, ...rest }: {
  icon: IconName; label: string; to?: string; href?: string; /** `href` is a file to keep: no window opens for it. */ download?: boolean; onClick?: () => void; count?: number; disabled?: boolean; size?: number; className?: string; 'aria-expanded'?: boolean; 'aria-pressed'?: boolean; 'aria-haspopup'?: 'menu'; 'aria-disabled'?: boolean;
}) {
  const inside = <><Icon name={icon} size={size} /><Count n={count} /></>;
  const props = { className: cx('icon-btn', className), 'aria-label': count ? `${label}: ${count}` : label, title: label, ...rest };
  if (to) return <Link to={to} onClick={onClick} {...props}>{inside}</Link>;
  if (href) return <a href={href} {...(download ? { download: '' } : { target: '_blank', rel: 'noreferrer' })} {...props}>{inside}</a>;
  return <button type="button" onClick={onClick} disabled={disabled} {...props}>{inside}</button>;
}
/** Copies `text` and says so. */
export function CopyBtn({ text, label, kind = 'quiet', children }: { text: string; label?: string; kind?: BtnProps['kind']; children?: ReactNode }) {
  const t = useT(common);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Older browsers and pages without permission: through a hidden field.
      const el = Object.assign(document.createElement('textarea'), { value: text });
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      el.remove();
    }
    // What fits into a line is named: many of these stand below one another.
    toast(text.length > 60 || text.includes('\n') ? t('copied') : `${t('copied')}: ${text}`);
  };
  return children ? <Btn kind={kind} size="s" icon="copy" onClick={copy}>{children}</Btn> : <IconBtn icon="copy" size={20} label={label ?? t('copy')} onClick={copy} />;
}

// --- text blocks ---------------------------------------------------------

export function Banner({ tone = 'plain', title, children, icon, action }: { tone?: Tone; title?: ReactNode; children?: ReactNode; icon?: IconName; action?: ReactNode }) {
  const mark: IconName = icon ?? (tone === 'ok' ? 'check-circle/fill' : tone === 'warn' ? 'warning/fill' : tone === 'bad' ? 'warning-circle/fill' : 'info/fill');
  return (
    <div className={cx('banner', tone)} role={tone === 'bad' ? 'alert' : undefined}>
      <Icon name={mark} size={24} />
      <div className="banner-body">
        {title && <b>{title}</b>}
        {children && <div>{children}</div>}
        {action && <div className="cluster">{action}</div>}
      </div>
    </div>
  );
}
/** What went wrong with a change, next to its button. */
export function ErrorLine({ error }: { error: unknown }) {
  const text = useErrorText();
  return error ? <p className="field-error" role="alert"><Icon name="warning-circle/fill" size={18} />{text(error)}</p> : null;
}
export function Empty({ icon, title, children, action }: { icon: IconName; title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <Icon name={icon} size={40} />
      <p className="h2">{title}</p>
      {children && <p className="muted">{children}</p>}
      {action}
    </div>
  );
}
/** The outline of what is coming: lines of words, or `rows` of a list that begin with a picture. */
export function Skeleton({ lines = 3, rows }: { lines?: number; rows?: number }) {
  const t = useT(common);
  const words = (n: number, from = 0) => Array.from({ length: n }, (_, i) => [92, 70, 84, 58][(from + i) % 4]).map((w, i) => <span key={i} className="skeleton" style={{ width: `min(${w}%, ${w * (rows ? 4 : 7)}px)` }} />);
  return (
    <div className={rows ? 'rows' : 'stack g12'} role="status" aria-label={t('loading')}>
      {rows ? Array.from({ length: rows }, (_, i) => <div key={i} className="row"><span className="skeleton pic" /><span className="stack g8 grow">{words(2, i)}</span></div>) : words(lines)}
    </div>
  );
}
/** What stood there for a moment without a change: a screen reader need not hear every number on the way. */
export function useCalm<T extends string>(text: T) {
  const [calm, setCalm] = useState(text);
  useEffect(() => {
    const id = setTimeout(setCalm, 1200, text);
    return () => clearTimeout(id);
  }, [text]);
  return calm;
}
/** Loading, trouble or the content of useGet. What was loaded before stays on screen when a refresh fails. `wait` is the outline of a page that is more than `lines` of words. */
export function Show<T>({ q, children, lines, wait }: { q: Query<T>; children: (data: T) => ReactNode; lines?: number; wait?: ReactNode }) {
  const t = useT(common);
  const text = useErrorText();
  if (q.data !== undefined) return <>{children(q.data)}</>;
  if (q.error) return <Banner tone="bad" title={text(q.error)} action={<Btn kind="line" size="s" icon="arrow-clockwise" onClick={() => void q.reload()}>{t('retry')}</Btn>} />;
  return wait || <Skeleton lines={lines ?? 4} />;
}

// --- lists ---------------------------------------------------------------

export const Rows = ({ children, label }: { children: ReactNode; label?: string }) => <ul className="rows" aria-label={label}>{children}</ul>;
/** One line of a list: a picture, two lines of words, something at the end. With `to` or `onClick` the whole line is pressed. */
export function Row({ to, onClick, lead, title, sub, end, children }: { to?: string; onClick?: () => void; lead?: ReactNode; title: ReactNode; sub?: ReactNode; end?: ReactNode; children?: ReactNode }) {
  const inside = (
    <>
      {lead}
      <span className="row-main">
        <span className="row-title">{title}</span>
        {sub && <span className="row-sub">{sub}</span>}
        {children}
      </span>
      {end}
      {(to || onClick) && <Icon name="caret-right" size={18} />}
    </>
  );
  return <li>{to ? <Link className="row" to={to}>{inside}</Link> : onClick ? <button type="button" className="row" onClick={onClick}>{inside}</button> : <div className="row">{inside}</div>}</li>;
}
/** Names and values in two columns; empty values are left out. */
export function Facts({ items }: { items: [label: ReactNode, value: ReactNode][] }) {
  return <dl className="facts">{items.filter(([, v]) => v !== null && v !== undefined && v !== '' && v !== false).map(([k, v], i) => <div key={i}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}

/** Words that open on a press. */
export function Fold({ title, open, children }: { title: ReactNode; open?: boolean; children: ReactNode }) {
  return <details className="fold" open={open}><summary><span>{title}</span><Icon name="caret-down" size={18} /></summary><div className="fold-body">{children}</div></details>;
}

// --- state of things -----------------------------------------------------

export const STATUS_TONE: Record<Status, Tone> = {
  draft: 'off', submitted: 'plain', fix: 'warn', preparing: 'plain', sent: 'plain', mailed: 'plain', review: 'plain', interview: 'plain', waitlist: 'warn',
  accepted: 'ok', enrolled: 'ok', declined: 'off', rejected: 'bad', withdrawn: 'off',
};
const STATUS_ICON: Record<Status, IconName> = {
  draft: 'pencil-simple', submitted: 'magnifying-glass', fix: 'warning', preparing: 'package', sent: 'paper-plane-tilt', mailed: 'envelope-simple', review: 'hourglass-medium', interview: 'video-camera', waitlist: 'clock',
  accepted: 'check-circle', enrolled: 'seal-check', declined: 'prohibit', rejected: 'x-circle', withdrawn: 'arrow-counter-clockwise',
};
const TONE_ICON: Record<Tone, IconName> = { plain: 'info', ok: 'check-circle', warn: 'warning', bad: 'x-circle', off: 'minus' };
/** A state as a sign and a word: never the colour alone. */
export const Mark = ({ tone = 'plain', icon, children }: { tone?: Tone; icon?: IconName; children: ReactNode }) => <span className={cx('mark', tone)}><Icon name={icon ?? TONE_ICON[tone]} size={16} />{children}</span>;
export function StatusMark({ status }: { status: Status }) {
  const f = useFmt();
  return <Mark tone={STATUS_TONE[status]} icon={STATUS_ICON[status]}>{f.name(STATUSES[status])}</Mark>;
}
/** Goes under every list or page with verdicts. */
export function Estimate() {
  const t = useT(common);
  return <p className="small muted">{t('estimate')}</p>;
}
export const Tag = ({ tone, children }: { tone?: Tone; children: ReactNode }) => <span className={cx('tag', tone)}>{children}</span>;
export function Meter({ value, max = 100, label }: { value: number; max?: number; label: string }) {
  const pct = max ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return <div className="meter" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={max} aria-label={label}><i style={{ width: `${pct}%` }} /></div>;
}

// --- filling in ----------------------------------------------------------

export interface FieldProps {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  /** Says "(ixtiyoriy)" next to the label. */
  optional?: boolean;
}
interface Ids { id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean; 'aria-required'?: boolean }
export function Field({ label, hint, error, optional, children }: FieldProps & { children: (ids: Ids) => ReactNode }) {
  const t = useT(common);
  const id = useId();
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{label}{optional && <small> ({t('optional')})</small>}</label>
      {children({ id, 'aria-describedby': cx(!!hint && `${id}h`, !!error && `${id}e`) || undefined, 'aria-invalid': !!error || undefined })}
      {error ? <p className="field-error" id={`${id}e`}><Icon name="warning-circle/fill" size={18} />{error}</p> : null}
      {hint && <p className="field-hint" id={`${id}h`}>{hint}</p>}
    </div>
  );
}
type Own<T> = Omit<T, 'value' | 'onChange' | 'size'> & { value: string; onChange: (value: string) => void };
export function Input({ label, hint, error, optional, unit, value, onChange, ...rest }: FieldProps & Own<InputHTMLAttributes<HTMLInputElement>> & { unit?: ReactNode }) {
  const props = { className: 'input', type: 'text', ...rest, value, onChange: (e: ChangeEvent<HTMLInputElement>) => onChange(e.target.value) };
  return <Field {...{ label, hint, error, optional }}>{(ids) => (unit ? <div className="with-unit"><input {...props} {...ids} /><span>{unit}</span></div> : <input {...props} {...ids} />)}</Field>;
}
export function TextArea({ label, hint, error, optional, value, onChange, ...rest }: FieldProps & Own<TextareaHTMLAttributes<HTMLTextAreaElement>>) {
  return <Field {...{ label, hint, error, optional }}>{(ids) => <textarea className="input" {...rest} {...ids} value={value} onChange={(e) => onChange(e.target.value)} />}</Field>;
}
export interface Option { value: string; label: string; disabled?: boolean }
export function Select({ label, hint, error, optional, options, empty, value, onChange, ...rest }: FieldProps & Own<SelectHTMLAttributes<HTMLSelectElement>> & { options: Option[]; /** Text of the "nothing chosen" line; false leaves it out. */ empty?: string | false }) {
  const t = useT(common);
  return (
    <Field {...{ label, hint, error, optional }}>
      {(ids) => (
        <select className="input" {...rest} {...ids} value={value} onChange={(e) => onChange(e.target.value)}>
          {empty !== false && <option value="">{empty ?? t('choose')}</option>}
          {options.map((o) => <option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>)}
        </select>
      )}
    </Field>
  );
}
export function Password({ label, hint, error, optional, value, onChange, ...rest }: FieldProps & Own<InputHTMLAttributes<HTMLInputElement>>) {
  const t = useT(kit);
  const [open, setOpen] = useState(false);
  return (
    <Field {...{ label, hint, error, optional }}>
      {(ids) => (
        <div className="with-icon">
          <input className="input" autoComplete="current-password" {...rest} {...ids} type={open ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} />
          <IconBtn icon={open ? 'eye-slash' : 'eye'} label={t(open ? 'hide_password' : 'show_password')} onClick={() => setOpen(!open)} />
        </div>
      )}
    </Field>
  );
}
/** Search box; `label` is only read aloud. */
export function SearchBox({ value, onChange, label, placeholder, autoFocus }: { value: string; onChange: (v: string) => void; label: string; placeholder?: string; autoFocus?: boolean }) {
  const t = useT(common);
  const field = useRef<HTMLInputElement>(null);
  return (
    <div className="with-icon" role="search">
      <Icon name="magnifying-glass" />
      <input
        ref={field} className="input" type="text" inputMode="search" enterKeyHint="search" aria-label={label} placeholder={placeholder ?? label} value={value} onChange={(e) => onChange(e.target.value)} autoFocus={autoFocus} autoComplete="off" spellCheck={false}
        // What was found is there already, behind the keyboard of the phone.
        onKeyDown={(e) => e.key === 'Enter' && window.matchMedia('(pointer: coarse)').matches && e.currentTarget.blur()}
      />
      {value && <IconBtn icon="x" size={18} label={t('clear')} onClick={() => { onChange(''); field.current!.focus(); }} />}
    </div>
  );
}

/**
 * Before a form is sent, after its mistakes were made visible: true when a field says that it is
 * wrong. The first of them gets the cursor. A half-typed date says so only once it is left.
 */
export function stopAtWrong(form: HTMLElement) {
  const here = document.activeElement;
  if (here instanceof HTMLElement && here.matches('input') && form.contains(here)) flushSync(() => here.blur());
  const field = form.querySelector<HTMLElement>('[aria-invalid="true"], .field:has(> .field-error) input');
  field?.focus({ preventScroll: true });
  field?.scrollIntoView({ block: 'center' }); // with its label above and what is wrong below
  return !!field;
}

/**
 * Day, month and year typed separately: the same on every phone and computer, and a
 * birth year is two taps instead of twenty. Answers 'YYYY-MM-DD', or '' until it is whole.
 */
export function DateField({ label, hint, error, optional, value, onChange, autoComplete }: FieldProps & { value: string; onChange: (day: string) => void; /** 'bday' */ autoComplete?: string }) {
  const { lang } = useApp();
  const t = useT(common);
  const k = useT(kit);
  const id = useId();
  const split = (v: string) => (isDay(v) ? { d: String(Number(v.slice(8))), m: String(Number(v.slice(5, 7))), y: v.slice(0, 4) } : { d: '', m: '', y: '' });
  const [parts, setParts] = useState(() => split(value));
  const [left, setLeft] = useState(false);
  const sent = useRef(value);
  useEffect(() => {
    // Changed from outside (loaded, cleared) – not by our own typing.
    if (value !== sent.current) {
      sent.current = value;
      setParts(split(value));
    }
  }, [value]);
  const whole = !!(parts.d && parts.m && parts.y.length === 4);
  const day = `${parts.y}-${parts.m.padStart(2, '0')}-${parts.d.padStart(2, '0')}`;
  const wrong = whole && !isDay(day);
  // Left with a part of it missing, the date is nothing yet: nobody should think it was kept.
  const half = left && !whole && !!(parts.d || parts.m || parts.y);
  const change = (next: typeof parts) => {
    setLeft(false);
    setParts(next);
    const v = `${next.y}-${next.m.padStart(2, '0')}-${next.d.padStart(2, '0')}`;
    const out = isDay(v) ? v : '';
    if (out !== sent.current) {
      sent.current = out;
      onChange(out);
    }
  };
  const digits = (v: string, max: number) => v.replace(/\D/g, '').slice(0, max);
  const say = wrong ? k('no_such_day') : half ? k('whole_day') : error;
  const aria = { 'aria-describedby': cx(!!hint && `${id}h`, !!say && `${id}e`) || undefined, 'aria-invalid': !!say || undefined };
  return (
    <fieldset className="field" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setLeft(true)} onKeyDown={(e) => e.key === 'Enter' && setLeft(true)}>
      <legend className="field-label">{label}{optional && <small> ({t('optional')})</small>}</legend>
      <div className="date-parts">
        <input className="input" inputMode="numeric" aria-label={t('day')} placeholder={k('dd')} autoComplete={autoComplete && `${autoComplete}-day`} value={parts.d} onChange={(e) => change({ ...parts, d: digits(e.target.value, 2) })} {...aria} />
        <select className="input" aria-label={t('month')} autoComplete={autoComplete && `${autoComplete}-month`} value={parts.m} onChange={(e) => change({ ...parts, m: e.target.value })} {...aria}>
          <option value="">{t('month')}</option>
          {monthNames(lang).map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
        </select>
        <input className="input" inputMode="numeric" aria-label={t('year')} placeholder={k('yyyy')} autoComplete={autoComplete && `${autoComplete}-year`} value={parts.y} onChange={(e) => change({ ...parts, y: digits(e.target.value, 4) })} {...aria} />
      </div>
      {say ? <p className="field-error" id={`${id}e`}><Icon name="warning-circle/fill" size={18} />{say}</p> : null}
      {hint && <p className="field-hint" id={`${id}h`}>{hint}</p>}
    </fieldset>
  );
}

/** Buttons to choose one from; with `many` any number. */
export function Choice<V extends string>(p: { label: ReactNode; hideLabel?: boolean; hint?: ReactNode; error?: ReactNode; optional?: boolean; options: { value: V; label: ReactNode; disabled?: boolean }[] } & (
  | { many?: false; value: V | ''; onChange: (v: V) => void }
  | { many: true; value: V[]; onChange: (v: V[]) => void }
)) {
  const t = useT(common);
  const id = useId();
  const on = (v: V) => (p.many ? p.value.includes(v) : p.value === v);
  const flip = (v: V) => (p.many ? p.onChange(p.value.includes(v) ? p.value.filter((x) => x !== v) : [...p.value, v]) : p.onChange(v));
  return (
    <fieldset className="field" aria-describedby={cx(!!p.hint && `${id}h`, !!p.error && `${id}e`) || undefined}>
      <legend className={cx('field-label', p.hideLabel && 'sr')}>{p.label}{p.optional && <small> ({t('optional')})</small>}</legend>
      <div className="choice">
        {p.options.map((o) => (
          <label key={o.value}>
            <input type={p.many ? 'checkbox' : 'radio'} name={id} checked={on(o.value)} disabled={o.disabled} onChange={() => flip(o.value)} />
            {o.label}
          </label>
        ))}
      </div>
      {p.error ? <p className="field-error" id={`${id}e`}><Icon name="warning-circle/fill" size={18} />{p.error}</p> : null}
      {p.hint && <p className="field-hint" id={`${id}h`}>{p.hint}</p>}
    </fieldset>
  );
}
export function Tick({ checked, onChange, children, hint, error }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; hint?: ReactNode; error?: ReactNode }) {
  const id = useId();
  return (
    <div>
      <label className="tick">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-invalid={!!error || undefined} aria-describedby={error ? id : undefined} />
        <span className="tick-body"><span>{children}</span>{hint && <span className="field-hint">{hint}</span>}</span>
      </label>
      {error ? <p className="field-error" id={id}><Icon name="warning-circle/fill" size={18} />{error}</p> : null}
    </div>
  );
}
export function Switch({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode; disabled?: boolean }) {
  return <label className="switch"><span className="stack g4"><b>{label}</b>{hint && <span className="field-hint">{hint}</span>}</span><input type="checkbox" role="switch" checked={checked} aria-disabled={disabled} onChange={(e) => disabled || onChange(e.target.checked)} /></label>;
}

// --- the page ------------------------------------------------------------

/** The heading that has just gone had the focus: a page that has loaded takes the place of itself loading. */
let handed = false;
/** For the heading of a page: whoever listens or uses the keys and has waited for the page goes on from here (see app.tsx). */
export function useHeading() {
  const head = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (document.activeElement?.matches(handed ? 'body, #main' : '#main')) head.current!.focus({ preventScroll: true });
    handed = false;
    return () => void (handed = document.activeElement === head.current);
  }, []);
  return head;
}
/** A long name is all there at the top of its page. While the page moves two lines of it stay, and nothing below jumps. */
const folds = (head: HTMLElement | null) => {
  if (!head) return;
  const look = () => {
    if (!head.classList.contains('low')) head.style.setProperty('--whole', `${head.getBoundingClientRect().height}px`);
    head.classList.toggle('low', head.nextElementSibling!.getBoundingClientRect().top < 60);
  };
  window.addEventListener('scroll', look, { passive: true });
  return () => window.removeEventListener('scroll', look);
};

/**
 * Every page inside the app. `title` is its only h1. On a phone the head stays on top
 * with «back»; on a computer it is a large heading.
 */
export function Page({ title, tab, back, actions, lead, width, aside, children }: {
  title: ReactNode;
  /** For the tab of the browser, where the title alone does not say which page it is. */
  tab?: string;
  /** Where «back» leads when the page was opened directly. Leave out on pages of the menu. */
  back?: string;
  actions?: ReactNode;
  lead?: ReactNode;
  width?: 'narrow' | 'full';
  /** A narrow column on the right of wide screens, below the content on small ones. */
  aside?: ReactNode;
  children: ReactNode;
}) {
  const t = useT(common);
  const app = useApp();
  const head = useHeading();
  useEffect(() => {
    if (typeof title === 'string') document.title = `${tab ?? title} — ApplyFuture`;
  }, [title, tab]);
  // More may not fit on the two lines that a phone has beside the buttons.
  const long = typeof title === 'string' && title.length > 32;
  return (
    <div className={cx('page', width)}>
      <header ref={long ? folds : null} className={cx('page-head', long && 'long')}>
        {back && <span className="back"><IconBtn icon="arrow-left" label={t('back')} onClick={() => goBack(back)} /></span>}
        {/* Its words may come later than the page itself. */}
        <h1 ref={head} tabIndex={-1} aria-live="polite">{title}</h1>
        {actions}
        {app.user && <span className="page-bell"><IconBtn icon="bell" label={t('notifications')} to="/notifications" count={app.pulse?.notices} /></span>}
      </header>
      {lead && <p className="page-lead">{lead}</p>}
      <div className="page-body">
        {!app.online && <Banner tone="warn" icon="wifi-slash">{t('offline')}</Banner>}
        {aside ? <div className="with-aside"><div className="stack g32">{children}</div><aside className="aside stack g24">{aside}</aside></div> : children}
      </div>
    </div>
  );
}
export function Section({ title, action, children, id }: { title?: ReactNode; action?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section id={id}>
      {title && <div className="section-head"><h2 className="h2">{title}</h2>{action}</div>}
      {children}
    </section>
  );
}
/** The way back and on in a list that comes in pages. `at` stands between, where it is known how much there is. */
export function Pager({ page, more, at, onTurn }: { page: number; more: boolean; at?: ReactNode; onTurn: (page: number) => void }) {
  const t = useT(common);
  if (page < 2 && !more) return null;
  return (
    <nav className="pager" aria-label={t('pages')}>
      <Btn kind="line" size="s" icon="caret-left" aria-disabled={page < 2} onClick={() => page > 1 && onTurn(page - 1)}>{t('page_prev')}</Btn>
      {at && <span className="tab-num">{at}</span>}
      <Btn kind="line" size="s" className="on" icon="caret-right" aria-disabled={!more} onClick={() => more && onTurn(page + 1)}>{t('page_next')}</Btn>
    </nav>
  );
}
export function Tabs<K extends string>({ tabs, value, onChange, label }: { tabs: { key: K; label: ReactNode; count?: number }[]; value: K; onChange: (k: K) => void; label: string }) {
  const bar = useRef<HTMLDivElement>(null);
  const counted = tabs.some((x) => x.count !== undefined);
  // They may be wider than a phone: the chosen one is moved into sight, also after a reload, and again once the numbers have come.
  useLayoutEffect(() => {
    const all = bar.current!.getBoundingClientRect();
    const on = bar.current!.querySelector('[aria-selected=true]')?.getBoundingClientRect();
    if (on) bar.current!.scrollLeft += on.left + on.width / 2 - all.left - all.width / 2;
  }, [value, counted]);
  /** One stop for the keyboard; the arrows go from one to the next. */
  const onKeyDown = (e: KeyboardEvent) => {
    const at = tabs.findIndex((x) => x.key === value);
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: -1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const i = (to + tabs.length) % tabs.length;
    onChange(tabs[i].key);
    (bar.current!.children[i] as HTMLElement).focus();
  };
  return (
    <div ref={bar} className="tabs" role="tablist" aria-label={label} onKeyDown={onKeyDown}>
      {tabs.map((x) => (
        <button key={x.key} type="button" role="tab" tabIndex={x.key === value ? 0 : -1} aria-selected={x.key === value} onClick={() => onChange(x.key)}>{x.label}{x.count !== undefined && <small>{x.count}</small>}</button>
      ))}
    </div>
  );
}
