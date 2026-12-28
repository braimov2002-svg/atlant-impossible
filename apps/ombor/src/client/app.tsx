import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Lang, User } from '../shared/types';
import { api } from './api';
import { errorText, translator, type Key } from './i18n';
import { hasNewVersion, refreshNow, setProbe, setRefreshMinutes } from './refresh';
import { BossPage } from './pages/boss';
import { ContractorPage } from './pages/contractor';
import { SubcontractorPage } from './pages/subcontractor';
import { ReportsPage } from './pages/reports';
import { ObjectReportPage } from './pages/object-report';
import { ReportsHubPage } from './pages/reports-hub';
import { ConcretePage } from './pages/concrete';
import { CorrectionsPage } from './pages/corrections';
import { RequestChangesPage } from './pages/request-changes';
import { ContractPage, ContractsPage } from './pages/contracts';
import { ExpensesPage } from './pages/expenses';
import { WrittenOffPage } from './pages/written-off';
import { ThemePage } from './pages/theme';
import { applyTheme, parseTheme } from './theme';
import { InvoicesPage } from './pages/invoices';
import { HomePage } from './pages/home';
import { ImportPage } from './pages/import';
import { LoginPage } from './pages/login';
import { MenuPage } from './pages/menu';
import { ObjectPage, ObjectsPage } from './pages/objects';
import { ReceiptsPage } from './pages/receipts';
import { ReceivePage } from './pages/receive';
import { RequestDetailPage } from './pages/request-detail';
import { RequestReadyPage } from './pages/request-ready';
import { RequestFormPage } from './pages/request-form';
import { RequestsPage } from './pages/requests';
import { SupplyPage } from './pages/supply';
import { UsersPage } from './pages/users';
import { ActivityPage } from './pages/activity';
import { JournalPage, JournalReportsPage, JournalsPage } from './pages/journals';
import { RentalsPage } from './pages/rentals';
import { MealsPage } from './pages/meals';
import { MusicPlayer } from './music';
import { Ctx, Icon, Logo, useRoute, type Badges } from './ui';

type NavItem = { path: string; icon: string; label: Key; short?: Key; badge?: keyof Badges };

const N = {
  home: { path: '/', icon: 'home', label: 'home' },
  receipts: { path: '/receipts', icon: 'box', label: 'receipts' },
  requests: { path: '/requests', icon: 'list', label: 'requests' },
  supply: { path: '/supply', icon: 'hand', label: 'supply', badge: 'pending' },
  toPay: { path: '/supply', icon: 'hand', label: 'supply', badge: 'to_pay' },
  boss: { path: '/boss', icon: 'bank', label: 'boss', short: 'boss_short', badge: 'pending' },
  objects: { path: '/objects', icon: 'building', label: 'objects' },
  menu: { path: '/menu', icon: 'menu', label: 'menu' },
  reportsHub: { path: '/reports-hub', icon: 'list', label: 'reports_hub' },
  journalReports: { path: '/journal-reports', icon: 'list', label: 'journal_reports' },
} satisfies Record<string, NavItem>;

/** Five places per role, as on a phone's bottom bar; the rest is under Menu. */
const NAV: Record<User['role'], NavItem[]> = {
  warehouse: [N.home, N.receipts, N.requests, N.supply, N.menu],
  supply: [N.home, N.requests, N.toPay, N.objects, N.menu],
  boss: [N.home, N.requests, N.boss, N.supply, N.objects, N.menu],
  foreman: [N.home, N.requests, N.objects, N.menu],
  master: [N.home, N.requests, N.objects, N.menu],
  mechanic: [N.home, N.requests, N.objects, N.menu],
  admin: [N.home, N.receipts, N.requests, N.supply, N.menu], // the head of the warehouse
  pto: [N.reportsHub, N.journalReports, N.menu],
};

/** The only pages the ПТО role opens; anything else leads to the reports hub. */
const PTO_PAGES = ['reports-hub', 'reports', 'object-report', 'subcontractor', 'contractor', 'journal-reports', 'menu', 'theme'];

function page(route: string, user: User): ReactNode {
  const [path] = route.split('?');
  const seg = path.split('/').filter(Boolean);
  const id = Number(seg[1]);
  if (user.role === 'pto' && (seg.length === 0 || !PTO_PAGES.includes(seg[0]))) return <ReportsHubPage />;
  if (seg.length === 0) return <HomePage />;
  if (seg[0] === 'receipts') return <ReceiptsPage query={new URLSearchParams(route.split('?')[1] ?? '')} />;
  if (seg[0] === 'requests') {
    if (seg[1] === 'new') return <RequestFormPage />;
    if (id && seg[2] === 'edit') return <RequestFormPage id={id} />;
    if (id && seg[2] === 'receive') return <ReceivePage id={id} />;
    if (id && seg[2] === 'form') return <RequestReadyPage id={id} fresh={route.includes('new=1')} />;
    if (id) return <RequestDetailPage id={id} />;
    return <RequestsPage />;
  }
  if (seg[0] === 'supply') return <SupplyPage />;
  if (seg[0] === 'boss') return <BossPage />;
  if (seg[0] === 'objects') return id ? <ObjectPage id={id} /> : <ObjectsPage />;
  if (seg[0] === 'corrections') return <CorrectionsPage />;
  if (seg[0] === 'request-changes') return <RequestChangesPage />;
  if (seg[0] === 'contracts' && seg[1] === 'by-number') return <ContractPage number={new URLSearchParams(route.split('?')[1] ?? '').get('number') ?? ''} />;
  if (seg[0] === 'contracts') return id ? <ContractPage id={id} /> : <ContractsPage />;
  if (seg[0] === 'expenses') return <ExpensesPage />;
  if (seg[0] === 'invoices' && user.role === 'admin') return <InvoicesPage />;
  if (seg[0] === 'contractor') return <ContractorPage />;
  if (seg[0] === 'subcontractor') return <SubcontractorPage />;
  if (seg[0] === 'reports') return <ReportsPage />;
  if (seg[0] === 'object-report') return <ObjectReportPage />;
  if (seg[0] === 'reports-hub') return <ReportsHubPage />;
  if (seg[0] === 'concrete') return <ConcretePage />;
  if (seg[0] === 'written-off') return <WrittenOffPage />;
  if (seg[0] === 'theme') return <ThemePage />;
  if (seg[0] === 'menu') return <MenuPage />;
  if (seg[0] === 'users' && user.role === 'admin') return <UsersPage />;
  if (seg[0] === 'activity' && user.role === 'admin') return <ActivityPage />;
  if (seg[0] === 'journals') return id ? <JournalPage id={id} /> : <JournalsPage />;
  if (seg[0] === 'rentals') return <RentalsPage />;
  if (seg[0] === 'meals') return <MealsPage />;
  if (seg[0] === 'journal-reports') return <JournalReportsPage />;
  if (seg[0] === 'import' && user.role === 'admin') return <ImportPage />;
  return <HomePage />;
}

export function App() {
  const [state, setState] = useState<{ needsSetup: boolean; user: User | null } | null>(null);
  const [failed, setFailed] = useState<unknown>(null);
  const [lang, setLangState] = useState<Lang>(() => (localStorage.getItem('ombor_lang') === 'ru' ? 'ru' : 'uz'));
  const [badges, setBadges] = useState<Badges>({ pending: 0, to_pay: 0, open_requests: 0 });
  const [online, setOnline] = useState(navigator.onLine);
  const [minutes, setMinutes] = useState(3);
  const route = useRoute();

  const loadState = useCallback(() => {
    setFailed(null);
    api('GET', '/auth/state').then(
      (s) => {
        setState(s);
        if (s.user) setLangState(s.user.lang);
      },
      (e) => setFailed(e),
    );
  }, []);

  const refreshBadges = useCallback(() => {
    api('GET', '/dashboard/badges').then((d) => {
      setBadges(d.badges);
      setRefreshMinutes(d.refresh_minutes);
      setMinutes(d.refresh_minutes);
      // Something was written since we last looked: open lists reload.
      if (seen.current !== null && seen.current !== d.rev) refreshNow();
      seen.current = d.rev;
    }, () => {});
  }, []);
  const seen = useRef<string | null>(null);

  useEffect(loadState, [loadState]);
  useEffect(() => {
    const out = () => setState((s) => (s ? { ...s, user: null } : s));
    const on = () => setOnline(navigator.onLine);
    window.addEventListener('ombor:signed-out', out);
    window.addEventListener('online', on);
    window.addEventListener('offline', on);
    return () => {
      window.removeEventListener('ombor:signed-out', out);
      window.removeEventListener('online', on);
      window.removeEventListener('offline', on);
    };
  }, []);

  const user = state?.user ?? null;
  // The person's own colours apply as soon as they are known; signed out, the classic look.
  const savedTheme = user?.theme;
  useEffect(() => applyTheme(user ? parseTheme(savedTheme) : null), [user, savedTheme]);
  // Counters on the menu: on sign-in, on every page change, and every few minutes.
  useEffect(() => {
    if (!user) return;
    refreshBadges();
  }, [user, route, refreshBadges]);
  useEffect(() => {
    if (!user) return;
    setProbe(() => {
      refreshBadges();
      void hasNewVersion().then((yes) => yes && setStale(true));
    });
    return () => setProbe(null);
  }, [user, refreshBadges]);

  // A newer version of the site: offer it, never reload under someone typing.
  const [stale, setStale] = useState(false);

  const t = translator(lang);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = t('app');
  }, [lang, t]);

  const setLang = (l: Lang) => {
    setLangState(l);
    localStorage.setItem('ombor_lang', l);
    if (user) api('POST', '/auth/me', { lang: l }).catch(() => {});
  };

  if (!state) {
    return (
      <div className="splash">
        <Logo size={56} />
        {failed != null && (
          <>
            <p>{errorText(failed, t)}</p>
            <button className="btn primary" onClick={loadState}>{t('retry')}</button>
          </>
        )}
      </div>
    );
  }

  if (!user) return <LoginPage setup={state.needsSetup} lang={lang} setLang={setLang} onDone={loadState} />;

  const signOut = () => api('POST', '/auth/logout').finally(loadState);
  const nav = NAV[user.role];
  const current = `/${route.split('?')[0].split('/').filter(Boolean)[0] ?? ''}`;

  return (
    <Ctx.Provider value={{ user, lang, t, badges, refreshMinutes: minutes, refreshBadges, setLang, signOut }}>
      <div className={current === '/' ? 'shell' : 'shell inner'}>
        <div className="home-wordmark" aria-hidden="true">ATLANT CONSTRUCTION</div>
        <header className="top">
          <a className="brand" href="#/">
            <Logo />
            <span>
              <b>{t('app')}</b>
              <small>ООО «Atlant Construction»</small>
            </span>
          </a>
          <div className="who">
            <b>{user.name}</b>
            <small className={online ? 'on' : 'off'}>{t(online ? 'online' : 'offline')}</small>
          </div>
        </header>
        <nav className="nav" aria-label={t('menu')}>
          {nav.map((n) => (
            <a key={n.label + n.path} href={`#${n.path}`} className={current === n.path ? 'active' : ''}>
              <span className="nav-icon">
                <Icon name={n.icon} size={22} />
                {n.badge && badges[n.badge] > 0 && <i className="badge">{badges[n.badge]}</i>}
              </span>
              <span className="full">{t(n.label)}</span>
              <span className="short">{t(n.short ?? n.label)}</span>
            </a>
          ))}
          <MusicPlayer />
        </nav>
        <main className="main" key={route}>
          {stale && (
            <button className="card line no-print update" onClick={() => window.location.reload()}>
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
