import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react';
import type { Lang } from '../shared/names';
import type { AuthState, Pulse, Role } from '../shared/types';
import { api, ApiError, NEEDS_CONSENT, offline, SIGNED_OUT } from './api';
import { Ctx, type AppCtx, type Theme } from './context';
import { forget, hasNewVersion, invalidate, mend } from './data';
import { desktop } from './desktop';
import { moveGuest } from './guest';
import { common } from './i18n/common';
import { errorText } from './i18n/errors';
import { translator } from './i18n';
import { pushAgain, pushForget, pushStop } from './push';
import { go, match, useRoute } from './router';
import { Floats, toast } from './ui/float';
import { Btn, Empty, Page, Skeleton } from './ui/kit';
import { Logo } from './ui/logo';
import { PublicShell, Shell } from './ui/shell';

// --- the pages -----------------------------------------------------------

export interface PageProps { params: Record<string, string> }
type Load = () => Promise<{ default: ComponentType<PageProps> }>;
/** Who may open it: anybody, only strangers, anybody signed in, or a role. */
type Who = 'all' | 'guest' | 'signed' | Role;
interface Entry { path: string; who: Who[]; view: ComponentType<PageProps>; /** Without the menu, even when signed in. */ bare?: boolean }
const page = (path: string, who: Who | Who[], load: Load, bare?: boolean): Entry => ({ path, who: [who].flat(), view: lazy(load), bare });
const STAFF: Role[] = ['staff', 'admin'];

const PAGES: Entry[] = [
  page('/', 'guest', () => import('./pages/landing')),
  page('/', 'student', () => import('./pages/home')),
  page('/universities', 'all', () => import('./pages/catalog')),
  page('/u/:slug', 'all', () => import('./pages/university')),
  page('/login', 'guest', () => import('./pages/login'), true),
  page('/register', 'guest', () => import('./pages/register'), true),
  page('/setup', 'guest', () => import('./pages/setup'), true),
  page('/forgot', 'guest', () => import('./pages/forgot'), true),
  page('/reset/:token', 'all', () => import('./pages/reset'), true),
  page('/verify/:token', 'signed', () => import('./pages/verify'), true),
  page('/desktop-login', 'all', () => import('./pages/desktop-login'), true),
  page('/welcome', 'signed', () => import('./pages/welcome'), true),
  page('/install', 'all', () => import('./pages/install')),
  page('/privacy', 'all', () => import('./pages/privacy')),
  page('/terms', 'all', () => import('./pages/terms')),
  page('/profile', 'student', () => import('./pages/profile')),
  page('/profile/:section', 'student', () => import('./pages/profile')),
  page('/docs', 'student', () => import('./pages/docs')),
  page('/share', 'student', () => import('./pages/docs')),
  page('/apps', 'student', () => import('./pages/apps')),
  page('/apps/:id', 'student', () => import('./pages/application')),
  page('/requests', 'student', () => import('./pages/requests')),
  page('/messages', 'student', () => import('./pages/messages')),
  page('/notifications', 'signed', () => import('./pages/notifications')),
  page('/settings', 'signed', () => import('./pages/settings')),
  page('/staff', STAFF, () => import('./staff/dashboard')),
  page('/staff/queue', STAFF, () => import('./staff/queue')),
  page('/staff/queue/:id', STAFF, () => import('./staff/queue')),
  page('/staff/students', STAFF, () => import('./staff/students')),
  page('/staff/students/:id', STAFF, () => import('./staff/student')),
  page('/staff/messages', STAFF, () => import('./staff/messages')),
  page('/staff/requests', STAFF, () => import('./staff/requests')),
  page('/staff/more', STAFF, () => import('./staff/more')),
  page('/staff/catalog', 'admin', () => import('./staff/catalog')),
  page('/staff/catalog/:id', 'admin', () => import('./staff/editor')),
  page('/staff/team', 'admin', () => import('./staff/team')),
  page('/staff/log', 'admin', () => import('./staff/log')),
  page('/staff/agency', 'admin', () => import('./staff/agency')),
];

const homeOf = (role: Role) => (role === 'student' ? '/' : '/staff');
const open = (who: Who[], role: Role | null) => who.includes('all') || (role ? who.includes('signed') || who.includes(role) : who.includes('guest'));

/** A page of this site given in ?next=, never another address. */
export const nextOf = (query: URLSearchParams, otherwise = '/') => {
  const next = query.get('next') ?? '';
  return /^\/(?![/\\])/.test(next) ? next : otherwise;
};

// --- the app -------------------------------------------------------------

const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // A browser that keeps nothing still works, it only forgets the choice.
  }
};
const firstLang = (): Lang => {
  const saved = read('apply_lang');
  if (saved === 'uz' || saved === 'ru' || saved === 'en') return saved;
  return navigator.language.startsWith('ru') ? 'ru' : 'uz';
};
const wide = globalThis.matchMedia?.('(min-width: 900px)'); // the test of the dictionaries loads the pages without a window

export function App() {
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [failed, setFailed] = useState<unknown>(null);
  const [lang, setLangState] = useState<Lang>(firstLang);
  const [theme, setThemeState] = useState<Theme>(() => (read('apply_theme') as Theme | null) ?? 'auto');
  const [pulse, setPulse] = useState<Pulse | null>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const [stale, setStale] = useState(false);
  const [slim, setSlim] = useState(!wide.matches);
  const { path, query } = useRoute();
  const user = auth?.user ?? null;

  const reload = useCallback(async () => {
    try {
      const s = await api<AuthState>('GET', '/auth/state');
      setAuth(s);
      setFailed(null);
      if (s.user) {
        setLangState(s.user.lang);
        write('apply_lang', s.user.lang);
      } else pushForget();
      return s;
    } catch (e) {
      setFailed(e);
      return undefined;
    }
  }, []);

  useEffect(() => {
    void reload();
    const out = () => {
      forget();
      pushForget();
      setPulse(null);
      setAuth((s) => (s ? { ...s, user: null } : s));
    };
    const consent = () => void reload();
    const net = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine) mend();
    };
    const size = () => setSlim(!wide.matches);
    window.addEventListener(SIGNED_OUT, out);
    window.addEventListener(NEEDS_CONSENT, consent);
    window.addEventListener('online', net);
    window.addEventListener('offline', net);
    wide.addEventListener('change', size);
    return () => {
      window.removeEventListener(SIGNED_OUT, out);
      window.removeEventListener(NEEDS_CONSENT, consent);
      window.removeEventListener('online', net);
      window.removeEventListener('offline', net);
      wide.removeEventListener('change', size);
    };
  }, [reload]);

  // "Anything new?" every half minute while somebody works here, every other minute in a window that is open beside
  // something else (in the desktop program always, for its notifications). What changed is read again; nothing else is.
  const uid = user?.consent ? user.id : null;
  const student = user?.role === 'student';
  const stamp = useRef('');
  const ask = useCallback(async () => {
    try {
      const p = await api<Pulse>('GET', '/pulse');
      setPulse((old) => {
        if (desktop && old && p.notices > old.notices) {
          void api<{ id: number; title: string; body: string; link: string }>('GET', '/notifications/latest').then((n) => n.id && desktop!.notify(n), () => {});
        }
        return p;
      });
      desktop?.badge(p.notices + p.messages);
      if (stamp.current && stamp.current !== p.stamp) invalidate();
      stamp.current = p.stamp;
      mend(); // the server answers again: no phone says so when it was only out of reach
    } catch {
      // Offline or signed out: the pages say so themselves.
    }
  }, []);
  useEffect(() => {
    if (uid !== null && student) moveGuest().catch(() => {}); // kept on the device, tried again next time
  }, [uid, student]);
  useEffect(() => {
    if (uid === null) return;
    stamp.current = '';
    void ask();
    pushAgain(uid).catch(() => {});
    let looked = Date.now();
    const newer = () => {
      if (Date.now() - looked < 10 * 60_000) return;
      looked = Date.now();
      void hasNewVersion().then((yes) => yes && setStale(true));
    };
    let n = 0;
    const tick = () => {
      if (!desktop && document.hidden) return;
      // Asked at the full pace, a program left open day and night would spend as many of the day's requests as fifty people.
      if (document.hasFocus() || ++n % 4 === 0) void ask();
      newer();
    };
    const timer = setInterval(tick, 30_000);
    let last = 0;
    const seen = (e: Event) => {
      // Coming back to the window is often told twice, and some go to and fro between two windows.
      if (document.hidden || (e.type !== 'online' && Date.now() - last < 5000)) return;
      last = Date.now();
      void ask();
      newer();
    };
    document.addEventListener('visibilitychange', seen);
    window.addEventListener('focus', seen);
    window.addEventListener('online', seen);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', seen);
      window.removeEventListener('focus', seen);
      window.removeEventListener('online', seen);
    };
  }, [uid, ask]);
  // Opening a page may have read messages or notifications.
  useEffect(() => {
    if (uid === null) return;
    const timer = setTimeout(() => void ask(), 1500);
    return () => clearTimeout(timer);
  }, [path, uid, ask]);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    write('apply_lang', l);
    setAuth((s) => (s?.user ? { ...s, user: { ...s.user, lang: l } } : s));
    if (uid !== null) api('POST', '/auth/me', { lang: l }).catch(() => {});
  }, [uid]);
  const setTheme = useCallback((x: Theme) => {
    setThemeState(x);
    write('apply_theme', x);
    if (x === 'auto') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = x;
  }, []);
  const signOut = useCallback(async () => {
    try {
      await pushStop().catch((e) => {
        if (offline(e)) throw e;
      });
      await api('POST', '/auth/logout');
    } catch (e) {
      // The session is kept by the server: without it one would only look signed out.
      return toast(errorText(e, lang), { tone: 'bad' });
    }
    forget();
    setPulse(null);
    // Both in one step: no page may see itself without its person, or ask them whether to leave.
    setAuth((s) => (s ? { ...s, user: null } : s));
    void go('/', { replace: true, force: true });
    await reload();
  }, [reload, lang]);

  useEffect(() => {
    document.documentElement.lang = lang;
    desktop?.look({ lang, theme });
  }, [lang, theme]);
  useEffect(() => desktop?.onOpen((link) => void go(link)), []);
  // What was pressed has gone with its page: the keyboard and the screen reader go on at the top of the new one.
  const before = useRef(path);
  useEffect(() => {
    if (before.current !== path && document.activeElement === document.body) document.getElementById('main')?.focus({ preventScroll: true });
    before.current = path;
  }, [path]);

  const ctx = useMemo<AppCtx | null>(
    () => auth && { user, features: auth.features, org: auth.org, lang, setLang, theme, setTheme, pulse, online, reload, signOut },
    [auth, user, lang, setLang, theme, setTheme, pulse, online, reload, signOut],
  );

  const t = translator<typeof common>(lang, common);
  if (!ctx) {
    return (
      <div className="splash">
        <Logo size={56} />
        {failed != null && <><p>{errorText(failed, lang)}</p><Btn icon="arrow-clockwise" onClick={() => void reload()}>{t('retry')}</Btn></>}
      </div>
    );
  }

  const role = user?.role ?? null;
  const found = PAGES.flatMap((p) => {
    const params = match(p.path, path);
    return params ? [{ ...p, params }] : [];
  });
  const mine = found.find((p) => open(p.who, role));
  const full = path + (query.size ? `?${query}` : '');

  let body: ReactNode;
  if (user && !user.consent && !['/welcome', '/privacy', '/terms'].includes(path)) body = <Go to={`/welcome?next=${encodeURIComponent(full)}`} />;
  else if (mine) {
    const View = mine.view;
    // The key makes /apps/1 and /apps/2 two pages, but keeps the queue open while its cases change.
    body = <Guarded key={mine.path.startsWith('/staff/queue') ? 'queue' : path}><Suspense fallback={<div className="page"><Skeleton lines={5} /></div>}><View params={mine.params} /></Suspense></Guarded>;
  } else if (!user && found.length) body = <Go to={`/login?next=${encodeURIComponent(full)}`} />;
  else if (user && found.length) body = <Go to={path === '/login' || path === '/register' ? nextOf(query, homeOf(user.role)) : homeOf(user.role)} />;
  else body = <Page title={t('page_missing')}><Empty icon="map-pin" title={t('page_missing')} action={<Btn to={role ? homeOf(role) : '/'}>{t('go_home')}</Btn>}>{t('page_missing_hint')}</Empty></Page>;

  return (
    <Ctx.Provider value={ctx}>
      {stale && <div className="update"><span>{t('new_version')}</span><Btn size="s" onClick={() => location.reload()}>{t('update_now')}</Btn></div>}
      {user && user.consent && !mine?.bare ? <Shell slim={slim}>{body}</Shell> : <PublicShell bare={mine?.bare}>{body}</PublicShell>}
      <Floats />
    </Ctx.Provider>
  );
}

function Go({ to }: { to: string }) {
  useEffect(() => void go(to, { replace: true }), [to]);
  return null;
}

/** The file of a page did not come: there is no connection, or an update has replaced it. */
const isGone = (error: unknown) => /dynamically imported module|Importing a module|Failed to fetch|preload CSS/i.test(String(error));
/** A page that breaks does not take the whole app with it. */
class Guarded extends Component<{ children: ReactNode }, { error: unknown }> {
  state = { error: null as unknown };
  static getDerivedStateFromError = (error: unknown) => ({ error });
  componentDidCatch(error: unknown) {
    if (!isGone(error)) return;
    // Starting anew without a connection would end in the browser's own page.
    if (!navigator.onLine) window.addEventListener('online', () => location.reload(), { once: true });
    // After an update the old page asks for files that are gone: load the new version, once.
    else if (sessionStorage.getItem('apply_reloaded') !== location.pathname) {
      sessionStorage.setItem('apply_reloaded', location.pathname);
      location.reload();
    }
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <Ctx.Consumer>
        {({ lang }) => <div className="page" style={{ paddingTop: 32 }}><Empty icon="warning-circle" title={errorText(isGone(error) ? new ApiError('network', 0) : error, lang)} action={<Btn icon="arrow-clockwise" onClick={() => location.reload()}>{translator<typeof common>(lang, common)('retry')}</Btn>} /></div>}
      </Ctx.Consumer>
    );
  }
}
