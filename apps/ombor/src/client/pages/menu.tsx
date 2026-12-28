import { useState } from 'react';
import { REFRESH_CHOICES } from '../../shared/types';
import { api } from '../api';
import { refreshNow } from '../refresh';
import type { Key } from '../i18n';
import { SETUP_FILES } from '../form';
import { can, ErrorLine, Field, Icon, PageHead, useAction, useApp } from '../ui';

/** Who sees the reports hub: the object report roles, or anyone with a subcontractor or contractor right. */
const canReports = (u: Parameters<typeof can>[0]) => {
  const r = can(u);
  return r.subcontractor || r.contractor || ['admin', 'warehouse', 'foreman', 'master', 'supply'].includes(u.role) || (u.role === 'boss' && !!u.director);
};

export function MenuPage() {
  const { user, t, lang, setLang, signOut, refreshMinutes, refreshBadges } = useApp();
  const setEvery = (minutes: number) => act.run(() => api('PUT', '/dashboard/refresh', { minutes })).then(refreshBadges);
  const [pw, setPw] = useState({ current: '', password: '' });
  const [open, setOpen] = useState<'password' | 'install' | null>(null);
  const [saved, setSaved] = useState(false);
  const act = useAction();
  const allLinks: [string, string, Key][] = [
    // The head of the warehouse hands out roles: first in his menu.
    ...(user.role === 'admin' ? ([['/users', 'users', 'users'], ['/activity', 'users', 'activity']] as [string, string, Key][]) : []),
    ['/requests', 'list', 'requests'], ['/receipts', 'box', 'receipts'], ['/objects', 'building', 'objects'],
    ['/contracts', 'file', 'contracts'], ['/expenses', 'box', 'expenses'], ['/written-off', 'box', 'written_off_list'], ['/corrections', 'edit', 'corrections'], ['/request-changes', 'list', 'request_history_menu'], ['/supply', 'hand', 'supply'], ['/boss', 'bank', 'boss'], ['/theme', 'palette', 'theme_menu'],
    ...(user.role === 'admin' ? ([['/invoices', 'file', 'invoices'], ['/import', 'upload', 'import']] as [string, string, Key][]) : []),
    ...(can(user).contractor ? ([['/contractor', 'building', 'contractor_menu']] as [string, string, Key][]) : []),
    ...(can(user).subcontractor ? ([['/subcontractor', 'building', 'subcontractor_menu']] as [string, string, Key][]) : []),
    ...(canReports(user) ? ([['/reports-hub', 'list', 'reports_hub']] as [string, string, Key][]) : []),
    ...(['admin', 'warehouse', 'foreman', 'master', 'supply'].includes(user.role) || (user.role === 'boss' && user.director) ? ([['/concrete', 'box', 'concrete_menu']] as [string, string, Key][]) : []),
    ['/journals', 'file', 'journals'],
    ['/journal-reports', 'list', 'journal_reports'],
    ['/rentals', 'file', 'rentals'],
    ['/meals', 'list', 'meals'],
  ];
  // ПТО sees the reports only; the other roles see the whole list.
  const links = user.role === 'pto' ? allLinks.filter(([path]) => ['/reports-hub', '/journal-reports', '/theme'].includes(path)) : allLinks;
  const change = () =>
    act.run(() => api('POST', '/auth/me', pw)).then((ok) => { if (ok) { setPw({ current: '', password: '' }); setSaved(true); } });
  return (
    <>
      <PageHead title={t('menu')} sub={`${user.name} · ${t(`role_${user.role}` as Key)}`} />
      <div className="card flush list">
        {links.map(([path, icon, key]) => (
          <a key={path} href={`#${path}`} className="line" style={{ alignItems: 'center', justifyContent: 'flex-start' }}>
            <Icon name={icon} /> <b>{t(key)}</b>
          </a>
        ))}
      </div>
      <div className="card">
        <div className="line" style={{ alignItems: 'center' }}>
          <b><Icon name="globe" size={18} /> {t('language')}</b>
          <div className="row" style={{ margin: 0 }}>
            {(['uz', 'ru'] as const).map((l) => (
              <button key={l} className={`chip${lang === l ? ' active' : ''}`} onClick={() => setLang(l)}>{l === 'uz' ? 'Ўзбекча' : 'Русский'}</button>
            ))}
          </div>
        </div>
      </div>
      <div className="card">
        <button className="btn" onClick={() => { setOpen(open === 'password' ? null : 'password'); setSaved(false); }}>
          <Icon name="key" size={18} /> {t('change_password')}
        </button>{' '}
        <button className="btn" onClick={() => setOpen(open === 'install' ? null : 'install')}><Icon name="phone" size={18} /> {t('install')}</button>
        {open === 'install' && (
          <div style={{ marginTop: 12 }}>
            <b>{t('install_files')}</b>
            <div className="row" style={{ marginTop: 8 }}>
              <a className="btn" href={`${SETUP_FILES}/Ombor-Windows-Setup.exe`}><Icon name="download" size={18} /> Windows</a>
              <a className="btn" href={`${SETUP_FILES}/Ombor-mac.dmg`}><Icon name="download" size={18} /> macOS</a>
              <a className="btn" href={`${SETUP_FILES}/Ombor-Android.apk`}><Icon name="download" size={18} /> Android</a>
            </div>
            <p className="muted" style={{ marginTop: 8 }}>{t('install_android_hint')}</p>
            <p style={{ marginTop: 12 }}><b>{t('install_browser')}</b></p>
            <p className="muted">{t('install_hint')}</p>
          </div>
        )}
        {open === 'password' && (
          <form className="form" style={{ marginTop: 12 }} onSubmit={(e) => { e.preventDefault(); void change(); }}>
            <Field label={t('current_password')}>
              <input type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required />
            </Field>
            <Field label={t('new_password')} hint={t('password_hint')}>
              <input type="password" autoComplete="new-password" value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} required />
            </Field>
            <div className="wide">
              <ErrorLine text={act.error} />
              {saved && <p className="ok">{t('saved')}</p>}
              <button className="btn primary" disabled={act.busy}>{t('save')}</button>
            </div>
          </form>
        )}
      </div>
      <div className="card">
        <div className="line" style={{ alignItems: 'center' }}>
          <span>
            <b>{t('auto_refresh')} {refreshMinutes} {t('minutes')}</b>
          </span>
          <button className="btn small" onClick={() => { refreshNow(); refreshBadges(); }}>{t('refresh_now')}</button>
        </div>
        {/* Only the head of the warehouse chooses the interval; it applies to everyone. */}
        {user.role === 'admin' && (
          <label className="field" style={{ marginTop: 10 }}>
            <span>{t('refresh_every')}</span>
            <select value={refreshMinutes} disabled={act.busy} onChange={(e) => setEvery(Number(e.target.value))}>
              {REFRESH_CHOICES.map((m) => <option key={m} value={m}>{m} {t('minutes')}</option>)}
            </select>
          </label>
        )}
      </div>
      <button className="btn danger" onClick={signOut}><Icon name="out" size={18} /> {t('sign_out')}</button>
    </>
  );
}
