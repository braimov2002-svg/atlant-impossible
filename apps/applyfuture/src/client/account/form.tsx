// What the forms of signing up and in share: their fields, their mistakes and the way onwards.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { PASSWORD_MAX, PASSWORD_MIN, passwordProblem } from '../../shared/limits';
import { nextOf } from '../app';
import { api, ApiError } from '../api';
import { useApp, useErrorText, useT } from '../context';
import { useAction } from '../data';
import { account } from '../i18n/account';
import { useRoute } from '../router';
import { Icon, Password, Tick } from '../ui/kit';

const kept = (key: 'name' | 'email') => {
  try {
    return sessionStorage.getItem(`apply_${key}`) ?? '';
  } catch {
    return '';
  }
};
const keep = (key: 'name' | 'email', value: string) => {
  try {
    sessionStorage.setItem(`apply_${key}`, value);
  } catch {
    // A browser that keeps nothing: it is typed again.
  }
};
/**
 * Typed once, there on the next of these pages too, and after a phone short of memory has
 * dropped the page while the terms were being read. A password never is.
 */
export function useKept(key: 'name' | 'email') {
  const [value, set] = useState(() => kept(key));
  return [value, (v: string) => { keep(key, v); set(v); }] as const;
}

/** The page that waits behind signing in, and links that do not lose it. */
export function useWay() {
  const { query } = useRoute();
  const next = nextOf(query);
  return { next, to: (path: string) => (next === '/' ? path : `${path}?next=${encodeURIComponent(next)}`) };
}

/** After the server has let somebody in: reads who it is, and the app opens the right page by itself. */
export function useEnter() {
  const { reload } = useApp();
  return async () => {
    const now = await reload();
    if (!now) throw new ApiError('network', 0);
    // The server has let them in, and the browser has kept nothing of it.
    if (!now.user) throw new ApiError('no_cookies', 0);
    keep('name', '');
    keep('email', '');
  };
}

/** Sent once more because no answer came, and refused: the first time had arrived after all. So one signs in with the password chosen then. */
export const orIn = (tried: number | undefined, code: string, email: string, password: string) => (e: unknown) => {
  if (!tried || !(e instanceof ApiError) || e.code !== code) throw e;
  return api('POST', '/auth/login', { email, password }).catch(() => { throw e; });
};

/** A keyboard is at hand: the cursor may stand in the first field. On a phone it would bring up the keys over half the page. */
export const atDesk = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;

export const wrongEmail = (v: string) => (!v.trim() ? 'required:email' : !/^\S+@\S+\.\S{2,}$/.test(v.trim()) && 'invalid:email');
export const wrongPassword = (v: string) => passwordProblem(v) ?? false;

/** Codes of the server that do not name their field themselves, as 'required:email' does. */
const FIELD: Record<string, string> = { password_short: 'password', password_common: 'password', bad_login: 'password', locked: 'password', email_taken: 'email', has_data: 'email', bad_code: 'code', consent: 'consent' };
const fieldOf = (e: unknown) => (e instanceof ApiError ? (FIELD[e.code] ?? e.code.split(':')[1]) : undefined);

/**
 * `wrong` says what is wrong with each field at this moment. Nobody sees it before the
 * first press on the button; then it stands at the field until that is put right, and
 * the first such field gets the cursor. What the server finds wrong is shown the same way.
 */
export function useForm(wrong: Record<string, string | false>, send: (tried?: number) => Promise<unknown>) {
  const say = useErrorText();
  const { run, busy, error, clear } = useAction();
  const [tries, setTries] = useState(0);
  const ref = useRef<HTMLFormElement>(null);
  const at = fieldOf(error);
  useEffect(() => {
    const el = tries ? ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]') : null;
    el?.focus({ preventScroll: true });
    // With its label and what is wrong with it, not half under the head of the page.
    el?.closest('.ac-form > *')?.scrollIntoView({ block: 'nearest' });
  }, [tries, error]);
  return {
    busy,
    /** The button was pressed at least once. */
    tried: tries > 0,
    /** The server's code, '' when it had nothing against it. */
    code: error instanceof ApiError ? error.code : '',
    error: (field: string) => (tries && wrong[field] ? say(new ApiError(wrong[field], 400)) : at === field ? say(error) : undefined),
    /** What does not belong to a field stands at the button. */
    rest: at && at in wrong ? null : error,
    /** What was wrong is being changed: nothing to complain about for now. */
    edit: (set: (v: string) => void) => (v: string) => {
      if (error) clear();
      set(v);
    },
    form: {
      ref, className: 'ac-form', noValidate: true,
      onSubmit: (e: FormEvent) => {
        e.preventDefault();
        setTries((n) => n + 1);
        if (!Object.values(wrong).some(Boolean)) void run(send);
      },
    },
  };
}

/** A password to be thought up: the rule stands there before anybody breaks it. */
export function NewPassword({ label, value, onChange, error, autoFocus }: { label: string; value: string; onChange: (v: string) => void; error?: string; autoFocus?: boolean }) {
  const t = useT(account);
  const left = PASSWORD_MIN - value.length;
  return (
    <Password
      name="password" label={label} value={value} onChange={onChange} error={error} autoComplete="new-password" maxLength={PASSWORD_MAX} autoFocus={autoFocus}
      hint={error ? undefined : left > 0 ? t(value ? 'pass_left' : 'pass_rule', { n: left }) : passwordProblem(value) ? t('pass_easy') : <span className="ac-ok"><Icon name="check-circle/fill" size={18} />{t('pass_ok')}</span>}
    />
  );
}

/** All the words tick the box; the two texts stand below them and open in a window of their own, so that nothing typed here is lost. */
export function Consent({ checked, onChange, wrong }: { checked: boolean; onChange: (v: boolean) => void; wrong: boolean }) {
  const { user } = useApp();
  const t = useT(account);
  const say = useErrorText();
  return (
    <div>
      <Tick checked={checked} onChange={onChange} hint={(!user || user.role === 'student') && t('minor')} error={wrong && say(new ApiError('required:consent', 400))}>{t('consent')}</Tick>
      <p className="ac-texts">
        {(['terms', 'privacy'] as const).map((x) => <a key={x} className="link" href={`/${x}`} target="_blank" rel="noreferrer">{t(`consent_${x}`)}<span className="sr"> ({t('new_window')})</span></a>)}
      </p>
    </div>
  );
}
