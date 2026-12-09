import { useState } from 'react';
import { ROLES, type Role, type User } from '../../shared/types';
import { api } from '../api';
import type { Key } from '../i18n';
import { ErrorLine, Field, Icon, Loaded, PageHead, useAction, useApp, useLoad } from '../ui';

function UserForm({ user, onDone }: { user?: User; onDone: (saved: boolean) => void }) {
  const { t } = useApp();
  const [f, setF] = useState({ login: user?.login ?? '', name: user?.name ?? '', role: (user?.role ?? 'warehouse') as Role, director: !!user?.director, password: '', active: user ? !!user.active : true });
  const act = useAction();
  const save = () => act.run(() => (user ? api('PUT', `/users/${user.id}`, f) : api('POST', '/users', f))).then((ok) => ok && onDone(true));
  return (
    <form className="card form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <Field label={t('full_name')}><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
      <Field label={t('role')} hint={t(`can_${f.role}` as Key)}>
        <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>
          {ROLES.map((r) => <option key={r} value={r}>{t(`role_${r}` as Key)}</option>)}
        </select>
      </Field>
      {f.role === 'boss' && (
        <label className="row wide" style={{ margin: 0 }}>
          <input type="checkbox" style={{ width: 20, minHeight: 20 }} checked={f.director} onChange={(e) => setF({ ...f, director: e.target.checked })} /> {t('role_director')}
        </label>
      )}
      <Field label={t('login')}>
        <input value={f.login} onChange={(e) => setF({ ...f, login: e.target.value })} required disabled={!!user} autoCapitalize="none" autoComplete="off" />
      </Field>
      <Field label={user ? t('reset_password') : t('password')} hint={t('password_hint')}>
        <input type="text" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required={!user} autoComplete="off" />
      </Field>
      {user && (
        <label className="row wide" style={{ margin: 0 }}>
          <input type="checkbox" style={{ width: 20, minHeight: 20 }} checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> {t('active')}
        </label>
      )}
      <div className="wide">
        <ErrorLine text={act.error} />
        <div className="row" style={{ margin: 0 }}>
          <button className="btn primary" disabled={act.busy}>{t('save')}</button>
          <button type="button" className="btn" onClick={() => onDone(false)}>{t('cancel')}</button>
        </div>
      </div>
    </form>
  );
}

/** Role distribution: the head of the warehouse adds people and decides what each may do. */
export function UsersPage() {
  const { user: me, t } = useApp();
  const q = useLoad(() => api<User[]>('GET', '/users'), []);
  const [editing, setEditing] = useState<User | 'new' | null>(null);
  const act = useAction();
  const done = (saved: boolean) => { setEditing(null); if (saved) q.reload(); };
  // Changing the role right in the list, without opening the form.
  const setRole = (u: User, role: Role) =>
    act.run(() => api('PUT', `/users/${u.id}`, { name: u.name, role, active: !!u.active, director: role === 'boss' && !!u.director })).then(() => q.reload());
  return (
    <>
      <PageHead back="/menu" title={t('users')} sub={t('users_sub')}>
        {!editing && <button className="btn primary" onClick={() => setEditing('new')}><Icon name="plus" size={18} /> {t('new_user')}</button>}
      </PageHead>
      {editing && <UserForm key={editing === 'new' ? 'new' : editing.id} user={editing === 'new' ? undefined : editing} onDone={done} />}
      <ErrorLine text={act.error} />
      <Loaded q={q}>
        {(rows) => (
          <>
            <p className="muted" style={{ margin: '0 2px 8px' }}>{rows.filter((u) => u.active).length} {t('users_count')}</p>
            <div className="card flush list">
              {rows.map((u) => (
                <div key={u.id}>
                  <div className="line" style={{ alignItems: 'center' }}>
                    <div>
                      <b>{u.name}</b> {!u.active && <span className="tag">{t('disabled')}</span>}
                      <div className="meta"><span>{t('login')}: {u.login}</span></div>
                    </div>
                    <button className="iconbtn" aria-label={`${t('edit')}: ${u.name}`} onClick={() => { setEditing(u); window.scrollTo(0, 0); }}><Icon name="edit" size={18} /></button>
                  </div>
                  <select value={u.role} disabled={act.busy || u.id === me.id} aria-label={`${t('role')}: ${u.name}`} style={{ marginTop: 8 }}
                    onChange={(e) => setRole(u, e.target.value as Role)}>
                    {ROLES.map((r) => <option key={r} value={r}>{t(`role_${r}` as Key)}</option>)}
                  </select>
                </div>
              ))}
            </div>
          </>
        )}
      </Loaded>
      <h2>{t('what_roles_can')}</h2>
      <div className="card flush list">
        {ROLES.map((r) => (
          <div key={r}><b>{t(`role_${r}` as Key)}</b><br /><span className="muted">{t(`can_${r}` as Key)}</span></div>
        ))}
        <div><b>{t('role_director')}</b><br /><span className="muted">{t('can_director')}</span></div>
      </div>
    </>
  );
}
