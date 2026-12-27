import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { tashkentToday } from '../shared/dates';
import type { Lang } from '../shared/names';
import type { AuthState, Pulse, Role } from '../shared/types';
import { api, ApiError, NEEDS_CONSENT, offline, SIGNED_OUT } from './api';
import { Ctx, type AppCtx, type Theme } from './context';
import { CHANGED, forget, forgetShared, hasNewVersion, keepAsking, mend, outdate, unsent } from './data';
import { forgetHeld, hereIs } from './choose/device';
import { forgetChoice } from './choose/store';
import { desktop } from './desktop';
import { Renew, tooOld, usePhone } from './phone-app';
import { moveGuest } from './guest';
import { choose } from './i18n/choose';
import { common } from './i18n/common';
import { errorText } from './i18n/errors';
import { translator } from './i18n';
import { pushAgain, pushForget, pushStop } from './push';
import { go, match, unsaved, useRoute } from './router';
import { Floats, mayLose, toast } from './ui/float';
import { Btn, Empty, Page, Skeleton } from './ui/kit';
import { Logo } from './ui/logo';
import { PublicShell, Shell } from './ui/shell';

// --- the pages -----------------------------------------------------------

export interface PageProps { params: Record<string, string> }
type Load = () => Promise<{ default: ComponentType<PageProps> }>;
/** Who may open it: anybody, only strangers, anybody signed in, or a role. */
type Who = 'all' | 'guest' | 'signed' | Role;
interface Entry { path: string; who: Who[]; load: Load; view: ComponentType<PageProps>; /** Without the menu, even when signed in. */ bare?: boolean }
const page = (path: string, who: Who | Who[], load: Load, bare?: boolean): Entry => ({ path, who: [who].flat(), load, view: lazy(load), bare });
const STAFF: Role[] = ['staff', 'admin'];
const Again = lazy(() => import('./account/again'));

const PAGES: Entry[] = [
  page('/', 'guest', () => import('./pages/landing')),
  page('/', 'student', () => import('./pages/home')),
  page('/study', 'all', () => import('./pages/study')),
  page('/study/answers', 'all', () => import('./pages/answers')),
  page('/choose', 'all', () => import('./pages/choose')),
  page('/u/:slug', 'all', () => import('./pages/university')),
  page('/u/:slug/:code', 'all', () => import('./pages/program')),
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
  page('/staff/data', STAFF, () => import('./staff/data/overview')),
  page('/staff/data/queue', STAFF, () => import('./staff/data/queue')),
  page('/staff/data/reports', STAFF, () => import('./staff/data/reports')),
  page('/staff/data/log', STAFF, () => import('./staff/data/log')),
  page('/staff/data/preview', STAFF, () => import('./staff/data/preview')),
  page('/staff/data/import', STAFF, () => import('./staff/data/import')),
  page('/staff/data/u/:id', STAFF, () => import('./staff/data/institution')),
  page('/staff/data/:country', STAFF, () => import('./staff/data/country')),
  page('/staff/team', 'admin', () => import('./staff/team')),
  page('/staff/log', 'admin', () => import('./staff/log')),
  page('/staff/office', 'admin', () => import('./staff/office')),
];

const homeOf = (role: Role) => (role === 'student' ? '/' : '/staff');
/** The address of an application, sent by the student to our staff or the other way round: each side has a page of its own for it. */
const sameOf = (path: string, role: Role) => {
  const id = /^\/(?:apps|staff\/queue)\/(\d+)$/.exec(path)?.[1];
  return id ? (role === 'student' ? `/apps/${id}` : `/staff/queue/${id}`) : homeOf(role);
};
const open = (who: Who[], role: Role | null) => who.includes('all') || (role ? who.includes('signed') || who.includes(role) : who.includes('guest'));

/** A page of this site given in ?next=, never another address. */
export const nextOf = (query: URLSearchParams, otherwise = '/') => {
  const next = query.get('next') ?? '';
  return /^\/(?![/\\\s])/.test(next) ? next : otherwise;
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
/** Whoever was here last is probably here again: the code of their page comes while the server is still being asked. */
const WAS = 'apply_was';
if (globalThis.location) PAGES.find((p) => match(p.path, location.pathname) && open(p.who, read(WAS) as Role | null))?.load().catch(() => {});
const firstLang = (): Lang => {
  // ?lang=: a page the phone app has opened in the browser.
  const saved = (globalThis.location && new URLSearchParams(location.search).get('lang')) ?? read('apply_lang');
  if (saved === 'uz' || saved === 'ru' || saved === 'en') return saved;
  // The first of the languages of this device that we speak; English for everybody else.
  for (const l of navigator.languages ?? [navigator.language]) if (/^(uz|ru|en)\b/.test(l)) return l.slice(0, 2) as Lang;
  return 'en';
};
const wide = globalThis.matchMedia?.('(min-width: 1024px)'); // the test of the dictionaries loads the pages without a window

export function App() {
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [failed, setFailed] = useState<unknown>(null);
  const [lang, setLangState] = useState<Lang>(firstLang);
  const [theme, setThemeState] = useState<Theme>(() => (read('apply_theme') as Theme | null) ?? 'auto');
  const [pulse, setPulse] = useState<Pulse | null>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const [stale, setStale] = useState(false);
  /** The session is over, but something typed is not saved: the page stays, and signing in lies over it. */
  const [over, setOver] = useState(false);
  const [slim, setSlim] = useState(!wide.matches);
  const { path, query } = useRoute();
  const user = auth?.user ?? null;

  const reload = useCallback(async () => {
    try {
      const s = await api<AuthState>('GET', '/auth/state');
      // The session ran out while the page was closed: whoever opens it now may be somebody else.
      if (!s.user && read(WAS)) forgetChoice();
      hereIs(s.user);
      setAuth(s);
      write(WAS, s.user?.role ?? '');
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

  const words = useRef(lang);
  words.current = lang;
  /** Nobody is signed in any more. Papers that wait for an upload are put out of sight, for the same person to find again; `gone`: with the account they go too. */
  const leave = useCallback((gone = false) => {
    forget();
    forgetChoice();
    write(WAS, '');
    const waiting = hereIs(null);
    if (gone) void forgetHeld();
    else if (waiting) toast(translator<typeof choose>(words.current, choose)('held_out', { n: waiting }), { tone: 'warn' });
    pushForget();
    setOver(false);
    setPulse(null);
    setAuth((s) => (s ? { ...s, user: null } : s));
  }, []);
  const back = useCallback(async () => {
    if (!(await reload())?.user) return;
    setOver(false);
    outdate();
  }, [reload]);
  useEffect(() => {
    void reload();
    const out = (e: Event) => {
      const gone = (e as CustomEvent).detail === 'gone';
      return !gone && (unsaved() || unsent()) ? setOver(true) : leave(gone);
    };
    const consent = () => void reload();
    const net = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine) mend();
    };
    const size = () => setSlim(!wide.matches);
    // Looked at again on another day: what is open by now, and what is over, is read anew.
    let day = tashkentToday();
    const seen = () => {
      if (document.hidden || day === tashkentToday()) return;
      day = tashkentToday();
      outdate();
    };
    const stop = (e: BeforeUnloadEvent) => void (unsent() && e.preventDefault());
    window.addEventListener('beforeunload', stop);
    window.addEventListener(SIGNED_OUT, out);
    window.addEventListener(NEEDS_CONSENT, consent);
    window.addEventListener('online', net);
    window.addEventListener('offline', net);
    document.addEventListener('visibilitychange', seen);
    wide.addEventListener('change', size);
    return () => {
      window.removeEventListener('beforeunload', stop);
      window.removeEventListener(SIGNED_OUT, out);
      window.removeEventListener(NEEDS_CONSENT, consent);
      window.removeEventListener('online', net);
      window.removeEventListener('offline', net);
      document.removeEventListener('visibilitychange', seen);
      wide.removeEventListener('change', size);
    };
  }, [reload, leave]);

  // Opened before there is a connection, the app goes on by itself once there is one.
  const waits = !auth && offline(failed);
  useEffect(() => (waits ? keepAsking(reload) : undefined), [waits, reload]);

  // "Anything new?" every half minute while somebody works here, every other minute in a window that is open beside
  // something else (in the desktop program always, for its notifications). What changed is read again; nothing else is.
  const uid = user?.consent ? user.id : null;
  const student = user?.role === 'student';
  const stamp = useRef('');
  const ask = useCallback(async () => {
    try {
      const p = await api<Pulse>('GET', '/pulse');
      if (p.me !== uid) {
        // Somebody else has signed in here, in another window: nothing of the last one may stay, or be saved for them.
        leave();
        void go('/', { replace: true, force: true });
        return void reload();
      }
      setOver(false); // signed in again, in another window
      setPulse((old) => {
        if (desktop && old && p.notices && p.newest > old.newest) {
          void api<{ id: number; title: string; body: string; link: string }>('GET', '/notifications/latest').then((n) => n.id && desktop!.notify(n), () => {});
        }
        return p;
      });
      desktop?.badge(p.notices + p.messages);
      if (stamp.current && stamp.current !== p.stamp) outdate();
      stamp.current = p.stamp;
      setOnline(true);
      mend(); // the server answers again: no phone says so when it was only out of reach
    } catch (e) {
      // A phone calls itself online as soon as there is a wifi, whether anything comes through it or not. Signed out: the pages say so.
      if (offline(e)) setOnline(false);
    }
  }, [uid, leave, reload]);
  useEffect(() => (uid !== null && !online ? keepAsking(ask) : undefined), [uid, online, ask]);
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
  // Opening a page may have read messages or notifications, and what was done on it may have emptied a list.
  useEffect(() => {
    if (uid === null) return;
    let timer = setTimeout(ask, 1500);
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(ask, 700);
    };
    window.addEventListener(CHANGED, soon);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(CHANGED, soon);
    };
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
    // The bar of the browser, light and dark in this order in index.html, follows the choice as well (public/theme.js).
    document.querySelectorAll<HTMLMetaElement>('meta[name=theme-color]').forEach((m, i) => (m.media = x === 'auto' ? `(prefers-color-scheme: ${i ? 'dark' : 'light'})` : (x === 'dark') === !!i ? 'all' : 'not all'));
  }, []);
  const signOut = useCallback(async () => {
    if (unsent() && !(await mayLose())) return;
    try {
      await pushStop().catch((e) => {
        if (offline(e)) throw e;
      });
      await api('POST', '/auth/logout');
    } catch (e) {
      // The session is kept by the server: without it one would only look signed out.
      return toast(errorText(e, lang), { tone: 'bad' });
    }
    await forgetShared().catch(() => {});
    await forgetHeld();
    forget();
    forgetChoice();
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
  usePhone(lang, theme, back);
  // What was pressed has gone with its page or stands around it: the keyboard and the screen reader go on at the heading of the new one.
  const before = useRef(path);
  useEffect(() => {
    if (before.current !== path && document.activeElement?.matches('body, .side *, .public-head *, .public-foot *')) {
      // A page that is still on its way takes the focus from there (useHeading).
      document.querySelector<HTMLElement>('#main h1[tabindex], #main:not(:has(h1[tabindex]))')?.focus({ preventScroll: true });
    }
    before.current = path;
  }, [path]);

  const ctx = useMemo<AppCtx | null>(
    () => auth && { user, features: auth.features, org: auth.org, lang, setLang, theme, setTheme, pulse, online, reload, signOut, versions: auth.phone },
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

  if (tooOld(ctx.versions)) return <Renew lang={lang} />;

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
    body = <Guarded key={mine.path.startsWith('/staff/queue') ? 'queue' : path}><Suspense fallback={<div className="page"><div className="page-head" /><div className="page-body"><Skeleton lines={5} /></div></div>}><View params={mine.params} /></Suspense></Guarded>;
  } else if (!user && found.length) body = <Go to={`/login?next=${encodeURIComponent(full)}`} />;
  else if (user && found.length) body = <Go to={path === '/login' || path === '/register' ? nextOf(query, homeOf(user.role)) : sameOf(path, user.role)} />;
  else body = <Page title={t('page_missing')}><Empty icon="map-pin" title={t('page_missing_hint')} action={<Btn to={role ? homeOf(role) : '/'}>{t('go_home')}</Btn>} /></Page>;

  return (
    <Ctx.Provider value={ctx}>
      <p className="sr" role="status">{online ? stale && t('new_version') : t('offline')}</p>
      {stale && <div className="update"><span>{t('new_version')}</span><Btn size="s" onClick={() => location.reload()}>{t('update_now')}</Btn></div>}
      {user && user.consent && !mine?.bare ? <Shell slim={slim}>{body}</Shell> : <PublicShell bare={mine?.bare}>{body}</PublicShell>}
      {over && user && <Suspense><Again user={user} onDone={back} onLeave={() => leave()} /></Suspense>}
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
/** When somebody last began to leave this page: Firefox and Safari then break off the code still on its way, which looks as if it were gone. */
let left = 0;
globalThis.window?.addEventListener('beforeunload', () => (left = Date.now()));
/** A page that breaks does not take the whole app with it. */
class Guarded extends Component<{ children: ReactNode }, { error: unknown }> {
  state = { error: null as unknown };
  static getDerivedStateFromError = (error: unknown) => ({ error });
  componentDidCatch(error: unknown) {
    if (!isGone(error)) return;
    // Loading anew would call them back from where they are going. Should they stay after all, there is the button.
    if (Date.now() - left < 5000) return;
    // Starting anew without a connection would end in the browser's own page.
    if (!navigator.onLine) window.addEventListener('online', () => location.reload(), { once: true });
    else {
      // After an update the old page asks for files that are gone: load the new version, once for each version.
      const now = `${location.pathname} ${import.meta.url}`;
      try {
        if (sessionStorage.getItem('apply_reloaded') === now) return;
        sessionStorage.setItem('apply_reloaded', now);
      } catch {
        return; // without a memory it could go round and round: they press the button
      }
      location.reload();
    }
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <Ctx.Consumer>
        {({ lang }) => <div className="page" style={{ paddingTop: 32 }}><Empty icon={isGone(error) ? 'wifi-slash' : 'warning-circle'} title={errorText(isGone(error) ? new ApiError('network', 0) : error, lang)} action={<Btn icon="arrow-clockwise" onClick={() => location.reload()}>{translator<typeof common>(lang, common)('retry')}</Btn>} /></div>}
      </Ctx.Consumer>
    );
  }
}
