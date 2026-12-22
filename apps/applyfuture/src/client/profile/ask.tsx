// The typed fields of the profile and the questionnaire. A field shows exactly what is typed while
// it is in use, and afterwards what was kept of it; what is wrong is said once the field is left.
import { useEffect, useRef, useState, type ComponentProps, type KeyboardEvent, type ReactNode } from 'react';
import { gradePercent, hasCyrillic, SCALE_ORDER, SCALES, type Scale, type Uni } from '../../shared/profile';
import { instead, QUESTION_AT } from '../answers/steps';
import { useFmt, useT } from '../context';
import { fields, problems, type FieldPath } from '../i18n/fields';
import { profile } from '../i18n/profile';
import { NumberField } from '../ui/fields';
import { Btn, DateField, Input, Select } from '../ui/kit';
import { save, tell, typing, useDraft, type Changes } from './draft';
import { toLatin } from './latin';

type Path = Exclude<FieldPath, 'certs' | 'no_certs'>;
export interface Ask { at: Path; label?: ReactNode; hint?: ReactNode; optional?: boolean }

export const BLANK_UNI: Uni = { name: '', degree: '', major: '', end_year: null, finished: null, grade: null, scale: '100' };

function useAsk(at: Path) {
  const { p, problems: found } = useDraft();
  const name = useT(fields);
  const say = useT(problems);
  const [part, key] = at.split('.') as ['person', 'surname'];
  const value: unknown = { ...p, uni: p.uni ?? BLANK_UNI }[part][key];
  const change = (v: unknown) => {
    const answer = { [part]: { [key]: v } } as Changes;
    tell(QUESTION_AT[at] ? instead(p, QUESTION_AT[at], answer) : answer);
  };
  return { name: name(at), value, wrong: found[at] && say(found[at]), change };
}

/** Knows when a question is entered and left. A complaint already made stays until it is put right. */
function Hold({ at, value, wrong, children }: { at: Path; value: unknown; wrong: string | undefined; children: ReactNode }) {
  useEffect(() => () => typing(null), []);
  return (
    <div
      data-at={at}
      onFocus={(e) => !e.currentTarget.contains(e.relatedTarget) && typing(wrong ? null : { at, was: value })}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget)) return;
        typing(null);
        void save();
      }}
    >
      {children}
    </div>
  );
}

type InputProps = Pick<ComponentProps<typeof Input>, 'placeholder' | 'autoComplete' | 'inputMode' | 'type' | 'autoCapitalize' | 'spellCheck'>;
/** A line of words. `show` writes what was kept in a nicer way; `latin` – as in the passport: capitals, Latin letters. */
export function Words({ at, label, hint, optional, show = (v) => v, read = (v) => v, latin, ...rest }: Ask & { show?: (v: string) => string; read?: (typed: string) => unknown; latin?: boolean } & InputProps) {
  const t = useT(profile);
  const { name, value, wrong, change } = useAsk(at);
  const [typed, setTyped] = useState<string | null>(null);
  const kept = show(value as string);
  const now = typed ?? kept;
  const write = (v: string) => {
    if (typed !== null) setTyped(v);
    change(read(v));
  };
  const offer = latin && hasCyrillic(now) ? toLatin(now) : '';
  return (
    <Hold at={at} value={value} wrong={wrong}>
      <Input
        {...rest} {...(latin && { className: 'input pf-caps', autoCapitalize: 'characters', spellCheck: false })} enterKeyHint="next"
        label={label ?? name} optional={optional} error={wrong} value={now} onChange={write} onFocus={() => setTyped(kept)} onBlur={() => setTyped(null)}
        hint={offer ? (
          // The press must not take the field's place away under the finger: focus stays in it.
          <span className="pf-latin" onMouseDown={(e) => e.preventDefault()}>
            <Btn kind="soft" size="s" onClick={() => write(offer)}>{t('write_latin', { name: offer })}</Btn><span>{t('check_latin')}</span>
          </span>
        ) : hint}
      />
    </Hold>
  );
}

/** Without a «+» it is an Uzbek number, also with the old 8 before it or with a digit missing. */
const phoneOf = (typed: string) => {
  const digits = typed.replace(/\D/g, '').replace(/^[08](?=\d{9}$)/, '');
  return !digits || digits.length > 9 || typed.trim().startsWith('+') || (digits.length < 9 && digits.startsWith('998')) ? typed : `+998${digits}`;
};
export function Phone(ask: Ask & Pick<InputProps, 'autoComplete' | 'placeholder'>) {
  const f = useFmt();
  return <Words {...ask} type="tel" inputMode="tel" show={f.phone} read={phoneOf} />;
}
/** Four digits without the space that a sum of money gets. */
export const Year = (ask: Ask) => <Words {...ask} inputMode="numeric" autoComplete="off" show={(v) => String(v ?? '')} read={(v) => Number(v.replace(/\D/g, '')) || null} />;

export function Day({ at, label, hint, optional, autoComplete }: Ask & { autoComplete?: string }) {
  const { name, value, wrong, change } = useAsk(at);
  return (
    <Hold at={at} value={value} wrong={wrong}>
      <DateField label={label ?? name} hint={hint} optional={optional} error={wrong} autoComplete={autoComplete} value={value as string} onChange={change} />
    </Hold>
  );
}

/** A number with its unit: a sum in dollars, years of work. */
export function Amount({ at, label, hint, optional, whole = true, ...rest }: Ask & Pick<ComponentProps<typeof NumberField>, 'unit' | 'whole' | 'placeholder'>) {
  const { name, value, wrong, change } = useAsk(at);
  return (
    <Hold at={at} value={value} wrong={wrong}>
      <NumberField {...rest} whole={whole} label={label ?? name} hint={hint} optional={optional} error={wrong} value={value as number | null} onChange={change} />
    </Hold>
  );
}

/** A mark and the scale it is on, and what universities will make of it. */
export function Grade({ part, optional }: { part: 'school' | 'uni'; optional?: boolean }) {
  const { p, sure } = useDraft();
  const t = useT(profile);
  const f = useFmt();
  const name = useT(fields);
  const { value, wrong, change } = useAsk(`${part}.grade`);
  const { scale } = p[part] ?? BLANK_UNI;
  // Nothing is made of a mark that is wrong or only half typed.
  const pct = wrong || sure[part]?.grade !== value ? null : gradePercent(value as number | null, scale);
  return (
    <div className="pf-grade">
      <Hold at={`${part}.grade`} value={value} wrong={wrong}>
        <NumberField label={name(`${part}.grade`)} hint={pct !== null && t('percent', { n: f.num(pct, 1) })} optional={optional} error={wrong} value={value as number | null} onChange={change} />
      </Hold>
      <Select label={name(`${part}.scale`)} empty={false} options={SCALE_ORDER.map((value) => ({ value, label: f.name(SCALES[value].names) }))} value={scale} onChange={(v) => tell({ [part]: { scale: v as Scale } })} />
    </div>
  );
}

/** To the question with this path. */
export function jump(path: string) {
  const el = document.querySelector(`[data-at~='${path}']`);
  el?.scrollIntoView({ block: 'center' });
  el?.querySelector<HTMLElement>('input, select')?.focus({ preventScroll: true });
}
/** Enter goes to the next question, as «Next» on the phone's keyboard does; after the last one to the button below. */
export function nextOnEnter(e: KeyboardEvent<HTMLElement>) {
  const el = e.target as HTMLElement;
  // A sheet that was opened from here sends its own answers with Enter.
  if (e.key !== 'Enter' || !el.matches('input:not([type=radio], [type=checkbox]), select') || el.closest('dialog')) return;
  e.preventDefault();
  // «I don't know» beside a field is for whoever left it empty.
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('input, select, textarea, a.btn, button.btn')].filter((x) => x.offsetParent !== null && !x.closest('.an-typed .tick'));
  (all[all.indexOf(el) + 1] ?? document.querySelector<HTMLElement>('.pf-next'))?.focus();
}
