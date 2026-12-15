import { useState } from 'react';
import { api } from '../api';
import type { Key } from '../i18n';
import { Empty, Loaded, PageHead, useApp, useLoad } from '../ui';

type Status = 'disabled' | 'never' | 'active' | 'inactive';
type Row = {
  id: number; login: string; name: string; role: string; status: Status;
  last_login_at: string | null; last_seen_at: string | null;
  last_action: string | null; last_action_at: string | null; actions_7d: number;
};
type LogRow = { method: string; path: string; created_at: string };

const COLOR: Record<Status, string> = { active: '#1a7f37', inactive: '#b26a00', never: '#666', disabled: '#b42318' };

// The server stores UTC as "YYYY-MM-DD HH:MM:SS".
const when = (s: string | null) => (s ? new Date(`${s.replace(' ', 'T')}Z`).toLocaleString() : '—');

/** Admin only: who is active, when they last signed in or were seen, and what they changed. */
export function ActivityPage() {
  const { t } = useApp();
  const q = useLoad(() => api<Row[]>('GET', '/users/activity'), []);
  const [open, setOpen] = useState<Row | null>(null);
  const log = useLoad(
    () => (open ? api<LogRow[]>('GET', `/users/activity/log?user_id=${open.id}`) : Promise.resolve([] as LogRow[])),
    [open?.id],
  );

  return (
    <>
      <PageHead back="/menu" title={t('activity')} sub={t('activity_sub')} />
      <Loaded q={q}>
        {(rows) =>
          rows.length === 0 ? (
            <Empty />
          ) : (
            <div className="card stack">
              <table className="list">
                <thead>
                  <tr>
                    <th>{t('full_name')}</th><th>{t('role')}</th><th>{t('act_status')}</th>
                    <th>{t('act_last_login')}</th><th>{t('act_last_seen')}</th><th>{t('act_last_action')}</th>
                    <th className="num">{t('act_actions_7d')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} onClick={() => setOpen(r)} style={{ cursor: 'pointer' }}>
                      <td>{r.name}<div className="muted">{r.login}</div></td>
                      <td>{t(`role_${r.role}` as Key)}</td>
                      <td style={{ color: COLOR[r.status], fontWeight: 600 }}>{t(`act_${r.status}` as Key)}</td>
                      <td>{when(r.last_login_at)}</td>
                      <td>{when(r.last_seen_at)}</td>
                      <td>{r.last_action ? <>{r.last_action}<div className="muted">{when(r.last_action_at)}</div></> : '—'}</td>
                      <td className="num">{r.actions_7d}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {open && (
                <>
                  <h2 style={{ margin: 0 }}>{open.name}: {t('act_history')}</h2>
                  <Loaded q={log}>
                    {(items) =>
                      items.length === 0 ? (
                        <p className="muted">{t('act_no_history')}</p>
                      ) : (
                        <table className="list">
                          <thead><tr><th>{t('date')}</th><th>{t('act_action')}</th></tr></thead>
                          <tbody>
                            {items.map((x, i) => (
                              <tr key={i}><td>{when(x.created_at)}</td><td>{x.method} {x.path}</td></tr>
                            ))}
                          </tbody>
                        </table>
                      )
                    }
                  </Loaded>
                </>
              )}
            </div>
          )
        }
      </Loaded>
    </>
  );
}
