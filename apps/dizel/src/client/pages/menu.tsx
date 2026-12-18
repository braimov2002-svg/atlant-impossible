import { useState } from 'react';
import type { Cap } from '../../shared/types';
import { api } from '../api';
import type { Key } from '../i18n';
import { refreshNow } from '../refresh';
import { ErrorLine, Field, Icon, LangSwitch, PageHead, has, seesOut, useAction, useApp } from '../ui';

type Link = { path: string; icon: string; label: Key; cap?: Cap | 'staff' | 'out' };

/** Everything that is not on the bottom bar. Each line shows only with its right. */
const LINKS: Link[] = [
  { path: '/issue', icon: 'drop', label: 'issue', cap: 'out' },
  { path: '/petrol', icon: 'pump', label: 'petrol', cap: 'out' },
  { path: '/receipts', icon: 'download', label: 'receipts', cap: 'receipts' },
  { path: '/counts', icon: 'check', label: 'counts', cap: 'receipts' },
  { path: '/journal', icon: 'menu', label: 'journal', cap: 'staff' },
  { path: '/corrections', icon: 'edit', label: 'corrections', cap: 'corrections' },
  { path: '/reports', icon: 'file', label: 'reports', cap: 'reports' },
  { path: '/machines', icon: 'truck', label: 'machines', cap: 'machines' },
  { path: '/objects', icon: 'building', label: 'objects', cap: 'staff' },
  { path: '/products', icon: 'box', label: 'products', cap: 'staff' },
  { path: '/users', icon: 'users', label: 'users', cap: 'users' },
  { path: '/import', icon: 'upload', label: 'import', cap: 'import' },
  { path: '/settings', icon: 'gear', label: 'settings', cap: 'staff' },
  { path: '/install', icon: 'phone', label: 'install' },
];

export function MenuPage() {
  const { user, t, lang, setLang, signOut, refreshMinutes } = useApp();
  const [pw, setPw] = useState({ current: '', password: '' });
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const act = useAction();
  const staff = user.role !== 'driver';
  const links = LINKS.filter((l) => !l.cap || (l.cap === 'staff' ? staff : l.cap === 'out' ? seesOut(user) : has(user, l.cap)));
  const change = () =>
    act.run(() => api('POST', '/auth/me', pw)).then((ok) => {
      if (ok) { setPw({ current: '', password: '' }); setSaved(true); }
    });
  return (
    <>
      <PageHead title={t('menu')} sub={`${user.name} · ${t(`role_${user.role}` as Key)}`} />
      <div className="card flush list menu-list">
        {links.map((l) => (
          <a key={l.path} href={`#${l.path}`} className="line">
            <span><Icon name={l.icon} /> <b>{t(l.label)}</b></span>
            <span className="muted">›</span>
          </a>
        ))}
      </div>
      <div className="card line" style={{ alignItems: 'center' }}>
        <b><Icon name="globe" size={18} /> {t('language')}</b>
        <LangSwitch lang={lang} setLang={setLang} />
      </div>
      <div className="card">
        <button className="btn" onClick={() => { setOpen(!open); setSaved(false); }}><Icon name="key" size={18} /> {t('change_password')}</button>
        {open && (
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
      <div className="card line" style={{ alignItems: 'center' }}>
        <span className="muted">{t('auto_refresh')} {refreshMinutes} {t('minutes')}</span>
        <button className="btn small" onClick={refreshNow}>{t('refresh_now')}</button>
      </div>
      <button className="btn danger" onClick={signOut}><Icon name="out" size={18} /> {t('sign_out')}</button>
    </>
  );
}
