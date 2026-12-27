// The frame around the pages: the menu line, and the head and foot of the public pages.
import { useEffect, type ReactNode } from 'react';
import { uzText, type Lang } from '../../shared/names';
import type { Role } from '../../shared/types';
import { useApp, useFmt, useT } from '../context';
import { desktop } from '../desktop';
import { common } from '../i18n/common';
import { dict } from '../i18n';
import { go, Link, useRoute } from '../router';
import { Avatar, Btn, Count, Icon } from './kit';
import type { IconName } from './icons';
import { Logo } from './logo';

const LANG_NAMES: Record<Lang, [string, string]> = { en: ['En', 'English'], uz: ['O‘z', 'O‘zbekcha'], ru: ['Ру', 'Русский'] };
export function Langs() {
  const { lang, setLang } = useApp();
  const t = useT(common);
  return (
    <div className="langs" role="group" aria-label={t('language')}>
      {(Object.keys(LANG_NAMES) as Lang[]).map((l) => <button key={l} type="button" lang={l} title={LANG_NAMES[l][1]} aria-label={LANG_NAMES[l][1]} aria-pressed={l === lang} onClick={() => setLang(l)}>{LANG_NAMES[l][0]}</button>)}
    </div>
  );
}

interface Place { to: string; icon: IconName; label: keyof typeof common; count?: 'messages' | 'queue' | 'requests'; /** Not on the phone's bar, where only five fit. */ wide?: boolean; /** Only on the phone's bar. */ slim?: boolean; also?: string[] }
const STUDENT: Place[] = [
  { to: '/', icon: 'house', label: 'home', also: ['/messages', '/notifications'] },
  // Of the five sections only this one is ready; the others join the menu when they are.
  { to: '/study', icon: 'graduation-cap', label: 'study', also: ['/u', '/requests', '/choose'] },
  { to: '/apps', icon: 'paper-plane-tilt', label: 'apps' },
  { to: '/docs', icon: 'files', label: 'docs' },
  { to: '/profile', icon: 'user-circle', label: 'profile', also: ['/settings'] },
  { to: '/messages', icon: 'chat-circle-text', label: 'messages', count: 'messages', wide: true },
  { to: '/settings', icon: 'gear', label: 'settings', wide: true },
];
const STAFF: Place[] = [
  { to: '/staff', icon: 'squares-four', label: 'home' },
  { to: '/staff/queue', icon: 'tray', label: 'queue', count: 'queue' },
  { to: '/staff/students', icon: 'graduation-cap', label: 'students' },
  { to: '/staff/messages', icon: 'chat-circle-text', label: 'messages', count: 'messages' },
  { to: '/staff/requests', icon: 'question', label: 'requests', count: 'requests', wide: true },
  { to: '/staff/data', icon: 'database', label: 'catalog', wide: true },
  { to: '/study', icon: 'buildings', label: 'universities', wide: true, also: ['/u'] },
  { to: '/settings', icon: 'gear', label: 'settings', wide: true },
  { to: '/staff/more', icon: 'list', label: 'more', slim: true, also: ['/staff/requests', '/study', '/u', '/settings', '/staff/data', '/staff/team', '/staff/office', '/staff/log', '/notifications'] },
];
const ADMIN: Place[] = [
  ...STAFF.slice(0, 5),
  { to: '/staff/data', icon: 'database', label: 'catalog', wide: true, also: ['/u', '/study'] },
  { to: '/staff/team', icon: 'users-three', label: 'team', wide: true },
  { to: '/staff/log', icon: 'list-checks', label: 'log', wide: true },
  { to: '/staff/office', icon: 'gear', label: 'office', wide: true, also: ['/settings'] },
  STAFF.at(-1)!,
];
const PLACES: Record<Role, Place[]> = { student: STUDENT, staff: STAFF, admin: ADMIN };

/** Which place of the menu an address belongs to: the longest one that begins it, and of two alike the later, its own. */
function here(places: Place[], path: string) {
  let best = -1;
  let long = -1;
  places.forEach((p, i) => {
    for (const x of [p.to, ...(p.also ?? [])]) {
      const fits = path === x || (x !== '/' && x !== '/staff' && path.startsWith(`${x}/`));
      if (fits && x.length >= long) [best, long] = [i, x.length];
    }
  });
  return best;
}

/** In the program for computers a number with Ctrl (⌘ on a Mac) opens the places of the menu, counted from the top. */
const keys = (n: number) => (desktop!.platform === 'darwin' ? { 'aria-keyshortcuts': `Meta+${n}`, 'data-keys': `⌘${n}` } : { 'aria-keyshortcuts': `Control+${n}`, 'data-keys': `Ctrl+${n}` });

function Bar({ places, kind }: { places: Place[]; kind: 'slim' | 'wide' }) {
  const { pulse } = useApp();
  const t = useT(common);
  const { path } = useRoute();
  const at = here(places, path);
  useEffect(() => {
    if (!desktop || kind === 'slim') return;
    const press = (e: KeyboardEvent) => {
      const to = places[Number(e.key) - 1]?.to;
      if (to && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && !document.querySelector('dialog[open]')) void go(to);
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [places, kind]);
  return (
    <nav className="nav" aria-label={t('menu')} style={{ '--n': places.length, '--i': Math.max(0, at) } as React.CSSProperties}>
      {at >= 0 && <span className="nav-ring" aria-hidden="true" />}
      {places.map((p, i) => (
        <Link key={p.to} to={p.to} className="nav-item" aria-current={i === at ? 'page' : undefined} {...(desktop && kind === 'wide' && keys(i + 1))} aria-label={p.count && pulse?.[p.count] ? `${t(p.label)}: ${pulse[p.count]}` : undefined}>
          <Icon name={(i === at && ['house', 'buildings', 'paper-plane-tilt', 'files', 'user-circle', 'chat-circle-text', 'gear', 'squares-four', 'tray', 'graduation-cap', 'users-three', 'question'].includes(p.icon) ? `${p.icon}/fill` : p.icon) as IconName} size={kind === 'slim' ? 25 : 22} />
          {p.count && <Count n={pulse?.[p.count]} />}
          <span>{t(kind === 'slim' && p.label === 'study' ? 'explore' : p.label)}</span>
        </Link>
      ))}
    </nav>
  );
}

/** Pages of a signed-in person. */
export function Shell({ children, slim }: { children: ReactNode; /** On a phone (the side column needs no bar). */ slim: boolean }) {
  const { user } = useApp();
  const t = useT(common);
  const places = PLACES[user!.role].filter((p) => (slim ? !p.wide : !p.slim));
  return (
    <div className="shell">
      <a className="skip btn" href="#main">{t('skip_nav')}</a>
      <div className="side">
        <div className="side-top"><Link to={user!.role === 'student' ? '/' : '/staff'} className="logo-link"><Logo /></Link></div>
        <Bar places={places} kind={slim ? 'slim' : 'wide'} />
        <div className="side-end">
          <Link to="/settings" className="side-me"><Avatar name={user!.name || user!.email} size={38} /><span className="clip"><b className="clip">{user!.name}</b><small className="muted">{t(`role_${user!.role}`)}</small></span></Link>
          <Langs />
        </div>
      </div>
      <main id="main" tabIndex={-1}>{children}</main>
    </div>
  );
}

const pub = dict({
  privacy: ["Shaxsiy ma'lumotlar", 'Персональные данные', 'Privacy'],
  terms: ['Shartlar', 'Условия', 'Terms'],
});
/** Pages before signing in: a head with the sign and the languages, a foot with our contacts. */
export function PublicShell({ children, bare }: { children: ReactNode; /** No «sign in» in the head: this is the sign-in page itself. */ bare?: boolean }) {
  const { org, user } = useApp();
  const t = useT(pub);
  const f = useFmt();
  const tel = org.phone.replace(/[^\d+]/g, '');
  return (
    <div className="public">
      <a className="skip btn" href="#main">{t('skip_nav')}</a>
      <header className="public-head">
        <Link to="/" className="logo-link grow" aria-label={t('app')}><Logo /></Link>
        <Langs />
        {!bare && !user && <Btn kind="line" size="s" to="/login">{t('sign_in')}</Btn>}
      </header>
      <main id="main" tabIndex={-1}>{children}</main>
      <footer className="public-foot">
        <div className="cluster g24">
          {org.name && <b>{org.name}</b>}
          {tel && <a href={`tel:${tel}`}>{f.phone(org.phone)}</a>}
          {org.telegram && <a href={`https://t.me/${org.telegram}`} target="_blank" rel="noreferrer">@{org.telegram}</a>}
          {org.email && <a href={`mailto:${org.email}`}>{org.email}</a>}
          {org.address && <span className="muted">{uzText(org.address)}</span>}
        </div>
        <nav className="cluster g24 small" style={{ marginTop: 16 }}>
          <Link to="/study">{t('universities')}</Link>
          <Link to="/install">{t('install')}</Link>
          <Link to="/privacy">{t('privacy')}</Link>
          <Link to="/terms">{t('terms')}</Link>
        </nav>
      </footer>
    </div>
  );
}
