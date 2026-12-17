import type { RequestChange } from '../../shared/types';
import { api } from '../api';
import type { Key } from '../i18n';
import { Empty, fmtStamp, Loaded, PageHead, useApp, useLoad } from '../ui';

const CHANGE_LABEL = { add: 'change_add', edit: 'change_edit', delete: 'change_delete', receive: 'change_receive' } as const;

/** Every change of every request, newest first, with who made it. */
export function RequestChangesPage() {
  const { t } = useApp();
  const q = useLoad(() => api<RequestChange[]>('GET', '/requests/changes'), []);
  return (
    <>
      <PageHead back="/menu" title={t('request_history_menu')} sub={t('request_history_sub')} />
      <Loaded q={q}>
        {(rows) => rows.length === 0 ? <Empty /> : (
          <div className="card flush list">
            {rows.map((h) => {
              const ch = JSON.parse(h.changes) as Record<string, [unknown, unknown]>;
              const parts = Object.entries(ch).map(([f, [a, b]]) => `${f}: ${a ?? '—'} → ${b ?? '—'}`);
              return (
                <div key={h.id}>
                  <div className="line">
                    <b>{h.name}</b>
                    <span className="pill">{t(CHANGE_LABEL[h.action] as Key)}</span>
                  </div>
                  <div className="meta">
                    <span>{fmtStamp(h.created_at, true)}</span>
                    {h.request_number && <span>{h.request_number}</span>}
                    {h.user_login && <span><b>{h.user_login}</b>{h.user_name && ` · ${h.user_name}`}</span>}
                  </div>
                  {parts.length > 0 && <ul className="changes">{parts.map((p) => <li key={p}>{p}</li>)}</ul>}
                </div>
              );
            })}
          </div>
        )}
      </Loaded>
    </>
  );
}
