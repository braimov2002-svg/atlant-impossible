import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { Cap, Lang, User } from '../shared/types';
import { api } from './api';
import { errorText, translator, type Key } from './i18n';
import { hasNewVersion, setProbe, setRefreshMinutes, refreshNow } from './refresh';
import { CorrectionsPage } from './pages/corrections';
import { CountsPage } from './pages/counts';
import { DriverPage } from './pages/driver';
import { HomePage } from './pages/home';
import { ImportPage } from './pages/import';
import { InstallPage } from './pages/install';
import { IssuePage } from './pages/issue';
import { PetrolPage } from './pages/petrol';
import { JournalPage } from './pages/journal';
import { LoginPage } from './pages/login';
import { MachinesPage } from './pages/machines';
import { MenuPage } from './pages/menu';
import { ReceiptsPage } from './pages/receipts';
import { ObjectsPage, ProductsPage } from './pages/refs';
import { ReportsPage } from './pages/reports';
import { SettingsPage } from './pages/settings';
import { UsersPage } from './pages/users';
import { Ctx, Icon, Logo, has, seesOut, useRoute } from './ui';

/** wide: shown on a computer's side bar only; on a phone it is in the menu. */
export type NavItem = { path: string; icon: string; label: Key; cap?: Cap | 'out'; wide?: boolean };

/** The bottom bar on a phone (side bar on a computer). Drivers have only their form. */
const NAV: NavItem[] = [
  { path: '/', icon: 'home', label: 'home' },
  { path: '/issue', icon: 'drop', label: 'issue', cap: 'out' },
  { path: '/petrol', icon: 'pump', label: 'petrol', cap: 'out', wide: true },
  { path: '/receipts', icon: 'download', label: 'receipts', cap: 'receipts' },
  { path: '/reports', icon: 'file', label: 'reports', cap: 'reports' },
  { path: '/journal', icon: 'menu', label: 'journal', wide: true },
  { path: '/machines', icon: 'truck', label: 'machines', cap: 'machines', wide: true },
  { path: '/users', icon: 'users', label: 'users_short', cap: 'users', wide: true },
  { path: '/menu', icon: 'gear', label: 'menu' },
];
const DRIVER_NAV: NavItem[] = [
  { path: '/', icon: 'drop', label: 'my_form' },
  { path: '/install', icon: 'phone', label: 'install' },
  { path: '/menu', icon: 'menu', label: 'menu' },
];

function page(route: string, user: User): ReactNode {
  const [path] = route.split('?');
  const seg = path.split('/').filter(Boolean);
  if (user.role === 'driver') {
    if (seg[0] === 'menu') return <MenuPage />;
    if (seg[0] === 'install') return <InstallPage />;
    return <DriverPage />;
  }
  const can = (c: Cap) => has(user, c);
  switch (seg[0]) {
    case 'menu': return <MenuPage />;
    case 'install': return <InstallPage />;
    case 'machines': return can('machines') ? <MachinesPage /> : <HomePage />;
    case 'objects': return <ObjectsPage />;
    case 'products': return <ProductsPage />;
    case 'users': return can('users') ? <UsersPage /> : <HomePage />;
    case 'import': return can('import') ? <ImportPage /> : <HomePage />;
    case 'settings': return <SettingsPage />;
    case 'issue': return seesOut(user) ? <IssuePage /> : <HomePage />;
    case 'petrol': return seesOut(user) ? <PetrolPage /> : <HomePage />;
    case 'receipts': return can('receipts') ? <ReceiptsPage /> : <HomePage />;
    case 'counts': return can('counts') || can('receipts') ? <CountsPage /> : <HomePage />;
    case 'journal': return <JournalPage />;
    case 'corrections': return can('corrections') ? <CorrectionsPage /> : <HomePage />;
    case 'reports': return can('reports') ? <ReportsPage /> : <HomePage />;
    default: return <HomePage />;
  }
}

export function App() {
  const [state, setState] = useState<{ needsSetup: boolean; user: User | null } | null>(null);
  const [failed, setFailed] = useState<unknown>(null);
  const [lang, setLangState] = useState<Lang>(() => (localStorage.getItem('dizel_lang') === 'ru' ? 'ru' : 'uz'));
  const [online, setOnline] = useState(navigator.onLine);
  const [minutes, setMinutes] = useState(3);
  const [stale, setStale] = useState(false);
  const route = useRoute();

  const loadState = useCallback(() => {
    setFailed(null);
    api('GET', '/auth/state').then(
      (s) => {
        setState(s);
        if (s.user) {
          setLangState(s.user.lang);
          localStorage.setItem('dizel_lang', s.user.lang);
        }
      },
      (e) => setFailed(e),
    );
  }, []);

  useEffect(loadState, [loadState]);
  useEffect(() => {
    const out = () => setState((s) => (s ? { ...s, user: null } : s));
    const on = () => setOnline(navigator.onLine);
    window.addEventListener('dizel:signed-out', out);
    window.addEventListener('online', on);
    window.addEventListener('offline', on);
    return () => {
      window.removeEventListener('dizel:signed-out', out);
      window.removeEventListener('online', on);
      window.removeEventListener('offline', on);
    };
  }, []);

  const user = state?.user ?? null;
  // Open lists reload every few minutes (the interval is set for everyone in the settings).
  useEffect(() => {
    if (!user) return;
    api('GET', '/settings').then((s) => {
      setMinutes(s.refresh_minutes);
      setRefreshMinutes(s.refresh_minutes);
    }, () => {});
    setProbe(() => {
      refreshNow();
      void hasNewVersion().then((yes) => yes && setStale(true));
    });
    return () => setProbe(null);
  }, [user]);

  const t = translator(lang);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = t('app');
  }, [lang, t]);

  const setLang = (l: Lang) => {
    setLangState(l);
    localStorage.setItem('dizel_lang', l);
    if (user) api('POST', '/auth/me', { lang: l }).catch(() => {});
  };

  if (!state) {
    return (
      <div className="splash">
        <Logo height={56} />
        {failed != null && (
          <>
            <p>{errorText(failed, t)}</p>
            <button className="btn accent" onClick={loadState}>{t('retry')}</button>
          </>
        )}
      </div>
    );
  }

  if (!user) {
    if (route.startsWith('/install')) return <InstallPage standalone={{ t, lang, setLang }} />;
    return <LoginPage setup={state.needsSetup} lang={lang} setLang={setLang} onDone={loadState} />;
  }

  const signOut = () => api('POST', '/auth/logout').finally(loadState);
  const nav = user.role === 'driver' ? DRIVER_NAV : NAV.filter((n) => !n.cap || (n.cap === 'out' ? seesOut(user) : has(user, n.cap)));
  const current = `/${route.split('?')[0].split('/').filter(Boolean)[0] ?? ''}`;

  return (
    <Ctx.Provider value={{ user, lang, t, setLang, signOut, refreshMinutes: minutes }}>
      <div className="shell">
        <header className="top">
          <a className="brand" href="#/">
            <Logo />
            <span>
              <b>{t('app_short')}</b>
              <small>{t('company')}</small>
            </span>
          </a>
          <div className="who">
            <b>{user.name}</b>
            <small className={online ? 'on' : 'off'}>{t(`role_${user.role}` as Key)}{online ? '' : ` · ${t('offline')}`}</small>
          </div>
        </header>
        <nav className="nav" aria-label={t('menu')}>
          {nav.map((n) => (
            <a key={n.path} href={`#${n.path}`} className={`${current === n.path ? 'active' : ''}${n.wide ? ' wide-only' : ''}`}>
              <Icon name={n.icon} size={22} />
              <span>{t(n.label)}</span>
            </a>
          ))}
        </nav>
        <main className="main" key={route}>
          {stale && (
            <button className="card line update" onClick={() => window.location.reload()}>
              <span><b>{t('new_version')}</b><br /><small>{t('new_version_hint')}</small></span>
              <span className="btn accent small">{t('update_now')}</span>
            </button>
          )}
          {page(route, user)}
        </main>
      </div>
    </Ctx.Provider>
  );
}
