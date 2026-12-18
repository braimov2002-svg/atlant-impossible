import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Cap, EntryStatus, Lang, Product, User } from '../shared/types';
import { errorText, type Key, type Tr } from './i18n';
import { onRefresh } from './refresh';

// --- app-wide state ------------------------------------------------------

export interface AppCtx {
  user: User;
  lang: Lang;
  t: Tr;
  setLang: (l: Lang) => void;
  signOut: () => void;
  refreshMinutes: number;
}

export const Ctx = createContext<AppCtx>(null as never);
export const useApp = () => useContext(Ctx);

/** Does the signed-in person have this right? The server checks the same. */
export const has = (u: User, cap: Cap) => u.caps.includes(cap);

/** Who sees the outgoing list (расход): who writes it, approves it or reads the reports. */
export const seesOut = (u: User) => has(u, 'issue') || has(u, 'approve') || has(u, 'reports');

// --- navigation: the page lives in the URL hash --------------------------

export const go = (path: string) => {
  window.location.hash = path;
};

export function useRoute() {
  const read = () => window.location.hash.replace(/^#/, '') || '/';
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => {
      setRoute(read());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

// --- data loading --------------------------------------------------------

export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data?: T; error?: unknown; loading: boolean }>({ loading: true });
  const run = useRef(0);
  const reload = useCallback((quiet?: unknown) => {
    const id = ++run.current;
    // A quiet reload (the periodic refresh) changes nothing on screen until
    // the new data is here, and keeps what is shown if it fails.
    const silent = quiet === true;
    if (!silent) setState((s) => ({ ...s, loading: true, error: undefined }));
    load().then(
      (data) => id === run.current && setState({ data, loading: false }),
      (error) => id === run.current && !silent && setState({ error, loading: false }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => reload(), [reload]);
  useEffect(() => onRefresh(() => reload(true)), [reload]);
  return { ...state, reload: () => reload() };
}

/** Shows the loading and error states of useLoad, then the content. */
export function Loaded<T>({ q, children }: { q: ReturnType<typeof useLoad<T>>; children: (data: T) => ReactNode }) {
  const { t } = useApp();
  if (q.data !== undefined) return <>{children(q.data)}</>;
  if (q.error)
    return (
      <div className="card center">
        <p className="err">{errorText(q.error, t)}</p>
        <button className="btn" onClick={q.reload}>{t('retry')}</button>
      </div>
    );
  return <p className="muted center pad">{t('loading')}</p>;
}

/** Runs a save/delete action: disables the button meanwhile, keeps the error. */
export function useAction() {
  const { t } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      return true;
    } catch (e) {
      setError(errorText(e, t));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run, setError };
}

// --- formatting ----------------------------------------------------------

const nf = (max: number) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: max });
export const fmtQty = (n: number | null | undefined) => (n === null || n === undefined ? '' : nf(2).format(n));
export const fmtDate = (d: string | null | undefined) => (d ? `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}` : '');

/** A server timestamp (UTC) shown in the viewer's own time. */
export function fmtStamp(stamp: string | null | undefined, withTime = false) {
  if (!stamp) return '';
  const d = new Date(`${stamp.replace(' ', 'T')}Z`);
  const day = `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
  return withTime ? `${day} ${pad(d.getHours())}:${pad(d.getMinutes())}` : day;
}

const pad = (n: number) => String(n).padStart(2, '0');
export const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => iso(new Date());

/** A product's name in the chosen language (the Russian one when it is filled in). */
export const productName = (p: Pick<Product, 'name' | 'name_ru'>, lang: Lang) => (lang === 'ru' && p.name_ru ? p.name_ru : p.name);

/** A number typed into a field: '' stays empty, a comma works as a decimal point. */
export const toNum = (s: string) => (s.trim() === '' ? null : Number(s.replace(',', '.').replace(/\s/g, '')));

// --- small pieces --------------------------------------------------------

const ICONS: Record<string, string> = {
  home: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6',
  pump: 'M4 21V5a2 2 0 012-2h6a2 2 0 012 2v16M3 21h12M6 8h6M14 9h2a2 2 0 012 2v6a1.5 1.5 0 003 0V8l-3-3',
  drop: 'M12 3c-4 6-7 9.5-7 13a7 7 0 0014 0c0-3.5-3-7-7-13z',
  truck: 'M2 7h11v9H2zM13 10h4l3 3v3h-7M6 19a2 2 0 100-4 2 2 0 000 4zM17 19a2 2 0 100-4 2 2 0 000 4z',
  building: 'M4 21V7l8-4v18M12 9l8 3v9M2 21h20M7 9h2M7 13h2M7 17h2M15 14h2M15 17h2',
  box: 'M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8',
  menu: 'M4 6h16M4 12h16M4 18h16',
  plus: 'M12 5v14M5 12h14',
  back: 'M19 12H5M11 6l-6 6 6 6',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
  check: 'M5 12l5 5 9-10',
  x: 'M6 6l12 12M18 6L6 18',
  users: 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21a7 7 0 0114 0M17 11a3 3 0 100-6M22 21a6 6 0 00-4-5.6',
  upload: 'M12 20V9M7 13l5-5 5 5M5 4h14',
  download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  out: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9',
  phone: 'M8 3h8v18H8zM11 18h2',
  key: 'M14 10a4 4 0 10-3.5 3.9L4 20v1h3v-2h2v-2h2l1.6-1.6',
  gear: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19 12l2-1-1-3-2 .2-1.3-1.3.2-2-3-1-1 2h-2l-1-2-3 1 .2 2L6 7.2 4 7l-1 3 2 1v2l-2 1 1 3 2-.2 1.3 1.3-.2 2 3 1 1-2h2l1 2 3-1-.2-2 1.3-1.3 2 .2 1-3-2-1z',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 100-8 4 4 0 000 8z',
  globe: 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  share: 'M12 3v12M7 8l5-5 5 5M5 12v8h14v-8',
  warn: 'M12 3l10 18H2zM12 10v5M12 18v.5',
  file: 'M6 3h8l4 4v14H6zM14 3v4h4M9 13h6M9 17h6',
};

export const Icon = ({ name, size = 20 }: { name: keyof typeof ICONS | string; size?: number }) => (
  <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={ICONS[name]} />
  </svg>
);

/** The company's own logo, on a white plate so it reads on the dark bar. */
export const Logo = ({ height = 34 }: { height?: number }) => (
  <span className="logo" style={{ height }}>
    <img src="/logo.png" alt="Atlant Construction" />
  </span>
);

export function PageHead({ title, sub, back, children }: { title: string; sub?: string; back?: string; children?: ReactNode }) {
  const { t } = useApp();
  return (
    <header className="page-head">
      {back && (
        <a className="back" href={`#${back}`}>
          <Icon name="back" size={18} /> {t('back')}
        </a>
      )}
      <div className="page-title">
        <div>
          <h1>{title}</h1>
          {sub && <p className="muted">{sub}</p>}
        </div>
        {children && <div className="actions">{children}</div>}
      </div>
    </header>
  );
}

export function Field({ label, hint, children, wide }: { label: string; hint?: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`field${wide ? ' wide' : ''}`}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

/** The «+ Қўшиш» button of a list, shown only to those who may add. */
export function AddButton({ show = true, onClick }: { show?: boolean; onClick: () => void }) {
  const { t } = useApp();
  if (!show) return null;
  return <button className="btn accent" onClick={onClick}>{t('add')}</button>;
}

const STATUS: Record<EntryStatus, Key> = { pending: 'st_pending', approved: 'st_approved', rejected: 'st_rejected' };

export function StatusBadge({ status }: { status: EntryStatus }) {
  const { t } = useApp();
  return <span className={`pill s-${status}`}>{t(STATUS[status])}</span>;
}

export const Empty = () => {
  const { t } = useApp();
  return <p className="muted center pad">{t('empty')}</p>;
};

export const ErrorLine = ({ text }: { text: string }) => (text ? <p className="err" role="alert">{text}</p> : null);

/** УЗ | РУ switch. */
export function LangSwitch({ lang, setLang }: { lang: Lang; setLang: (l: Lang) => void }) {
  return (
    <div className="lang-switch" role="group" aria-label="Тил / Язык">
      {(['uz', 'ru'] as const).map((l) => (
        <button key={l} type="button" className={lang === l ? 'active' : ''} aria-pressed={lang === l} onClick={() => setLang(l)}>
          {l === 'uz' ? 'УЗ' : 'РУ'}
        </button>
      ))}
    </div>
  );
}

// --- drivers -------------------------------------------------------------

/** A driver with the machines they work on (GET /drivers). */
export interface DriverRef {
  id: number;
  name: string;
  position: string;
  machines: { id: number; name: string; meter: 'hours' | 'km' }[];
}

/** «Surname Name — machine», the way a driver is shown everywhere. */
export const whoLabel = (name: string | null | undefined, machines: (string | null | undefined)[]) => {
  const m = [...new Set(machines.filter(Boolean))].join(', ');
  return name ? (m ? `${name} — ${m}` : name) : m;
};

export const driverLabel = (d: DriverRef) => whoLabel(d.name, d.machines.map((m) => m.name));

/** Who an entry went to: the driver and the machine, or the other recipient. */
export const entryWho = (e: { driver: string | null; machine: string | null; recipient: string }) =>
  whoLabel(e.driver ?? e.recipient, [e.machine]);
