import { useState } from 'react';
import { CAPS, ROLES, ROLE_CAPS, capsOf, type Account, type Cap, type Perms, type Role } from '../../shared/types';
import { api } from '../api';
import type { Key } from '../i18n';
import { AddButton, ErrorLine, Field, Icon, Loaded, PageHead, useAction, useApp, useLoad, type DriverRef } from '../ui';

/** Only the switches that differ from what the role gives are stored. */
const overrides = (role: Role, on: Set<Cap>): Perms =>
  Object.fromEntries(CAPS.filter((c) => on.has(c) !== ROLE_CAPS[role].includes(c)).map((c) => [c, on.has(c)]));

/** The head of the warehouse is the top role, listed first; only a head may give it. */
const ORDER: Role[] = ['head', ...ROLES.filter((r) => r !== 'head')];

function AccountForm({ acc, onDone }: { acc?: Account; onDone: (saved: boolean) => void }) {
  const { t, user } = useApp();
  const [f, setF] = useState({
    name: acc?.name ?? '', login: acc?.login ?? '', role: (acc?.role ?? 'driver') as Role, position: acc?.position ?? '',
    contract: acc?.contract ?? '', password: '', active: acc ? !!acc.active : true,
  });
  const [caps, setCaps] = useState<Set<Cap>>(() => new Set(acc ? acc.caps : ROLE_CAPS.driver));
  const act = useAction();
  const setRole = (role: Role) => {
    setF({ ...f, role });
    setCaps(new Set(ROLE_CAPS[role]));
  };
  const toggle = (c: Cap) => {
    const next = new Set(caps);
    if (next.has(c)) next.delete(c); else next.add(c);
    setCaps(next);
  };
  const save = () =>
    act.run(() => {
      const body = { ...f, perms: overrides(f.role, caps), password: f.password || undefined };
      return acc ? api('PATCH', `/users/${acc.id}`, body) : api('POST', '/users', body);
    }).then((ok) => ok && onDone(true));
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <form className="card form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <Field label={t('full_name')}><input value={f.name} onChange={set('name')} required /></Field>
      <Field label={t('role')}>
        <select value={f.role} onChange={(e) => setRole(e.target.value as Role)}>
          {ORDER.filter((r) => r !== 'head' || user.role === 'head').map((r) => <option key={r} value={r}>{t(`role_${r}` as Key)}</option>)}
        </select>
      </Field>
      <Field label={t('position')}><input value={f.position} onChange={set('position')} /></Field>
      <Field label={t('contract')}><input value={f.contract} onChange={set('contract')} /></Field>
      <Field label={t('login')}>
        <input value={f.login} onChange={set('login')} required autoCapitalize="none" autoComplete="off" />
      </Field>
      <Field label={acc ? t('reset_password') : t('password')} hint={f.role === 'driver' ? t('driver_password_hint') : t('password_hint')}>
        <input type="text" value={f.password} onChange={set('password')} required={!acc && f.role !== 'driver'} autoComplete="off" />
      </Field>
      {f.role !== 'driver' && (
        <fieldset className="wide rights">
          <legend>{t('rights')}</legend>
          <p className="muted small">{t('rights_hint')}</p>
          <div className="toggles">
            {CAPS.map((c) => (
              <label key={c} className={`toggle${caps.has(c) !== ROLE_CAPS[f.role].includes(c) ? ' changed' : ''}`}>
                <input type="checkbox" checked={caps.has(c)} onChange={() => toggle(c)} />
                <span>{t(`cap_${c}` as Key)}</span>
              </label>
            ))}
          </div>
          <button type="button" className="btn small" onClick={() => setCaps(new Set(ROLE_CAPS[f.role]))}>{t('rights_reset')}</button>
        </fieldset>
      )}
      {acc && (
        <label className="toggle wide">
          <input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />
          <span>{t('active')}</span>
        </label>
      )}
      <div className="wide">
        <ErrorLine text={act.error} />
        <div className="row">
          <button className="btn primary" disabled={act.busy}>{t('save')}</button>
          <button type="button" className="btn" onClick={() => onDone(false)}>{t('cancel')}</button>
        </div>
      </div>
    </form>
  );
}

/** People, their roles and each person's own rights. */
export function UsersPage() {
  const { t, user } = useApp();
  const q = useLoad(() => api<Account[]>('GET', '/users'), []);
  // Which machine each driver works on, shown beside the name.
  const drivers = useLoad(() => api<DriverRef[]>('GET', '/drivers'), []);
  const machinesOf = (id: number) => drivers.data?.find((d) => d.id === id)?.machines.map((m) => m.name).join(', ') ?? '';
  const [editing, setEditing] = useState<Account | 'new' | null>(null);
  const done = (saved: boolean) => { setEditing(null); if (saved) q.reload(); };
  return (
    <>
      <PageHead back="/menu" title={t('users')} sub={t('users_sub')}>
        {!editing && <AddButton onClick={() => setEditing('new')} />}
      </PageHead>
      {editing && <AccountForm key={editing === 'new' ? 'new' : editing.id} acc={editing === 'new' ? undefined : editing} onDone={done} />}
      <Loaded q={q}>
        {(rows) => (
          <>
            {ORDER.map((r) => {
              const group = rows.filter((u) => u.role === r);
              if (!group.length) return null;
              return (
                <section key={r}>
                  <h2>{t(`role_${r}` as Key)} <span className="muted">· {group.filter((u) => u.active).length} {t('people')}</span></h2>
                  <div className="card flush list">
                    {group.map((u) => {
                      const extra = capsOf(u.role, u.perms).length !== ROLE_CAPS[u.role].length || Object.keys(u.perms).length > 0;
                      return (
                        <div key={u.id} className="line" style={{ alignItems: 'center' }}>
                          <div>
                            <b>{u.name}</b>{u.role === 'driver' && machinesOf(u.id) && <span className="machine-of"> — <Icon name="truck" size={14} /> {machinesOf(u.id)}</span>} {!u.active && <span className="tag">{t('disabled')}</span>}
                            <div className="meta">
                              <span>{t('login')}: {u.login}</span>
                              {u.position && <span>{u.position}</span>}
                              {u.contract && <span>{u.contract}</span>}
                              {!u.can_sign_in && <span className="tag warn-tag">{t('no_password')}</span>}
                              {extra && <span className="tag">{t('rights')} ✎</span>}
                            </div>
                          </div>
                          {(u.role !== 'head' || user.role === 'head') && <button className="iconbtn" aria-label={`${t('edit')}: ${u.name}`} onClick={() => { setEditing(u); window.scrollTo(0, 0); }}>
                            <Icon name="edit" size={18} />
                          </button>}
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </>
        )}
      </Loaded>
    </>
  );
}
