import { useState } from 'react';
import { api } from '../api';
import { ErrorLine, Field, Loaded, PageHead, has, useAction, useApp, useLoad } from '../ui';

type Settings = { start_date: string; refresh_minutes: number; gemini_key_set: boolean };

/** Where counting starts, how often screens refresh, and the key for reading invoice photos. */
export function SettingsPage() {
  const { t, user } = useApp();
  const q = useLoad(() => api<Settings>('GET', '/settings'), []);
  return (
    <>
      <PageHead back="/menu" title={t('settings')} sub={t('settings_sub')} />
      <Loaded q={q}>{(s) => <SettingsForm s={s} editable={has(user, 'settings')} onSaved={q.reload} />}</Loaded>
    </>
  );
}

function SettingsForm({ s, editable, onSaved }: { s: Settings; editable: boolean; onSaved: () => void }) {
  const { t } = useApp();
  const [f, setF] = useState({ start_date: s.start_date, refresh_minutes: String(s.refresh_minutes), gemini_key: '' });
  const [saved, setSaved] = useState(false);
  const act = useAction();
  const save = (body: object) =>
    act.run(() => api('PATCH', '/settings', body)).then((ok) => {
      if (ok) { setSaved(true); setF((x) => ({ ...x, gemini_key: '' })); onSaved(); }
    });
  return (
    <form className="card form" onSubmit={(e) => {
      e.preventDefault();
      void save({ start_date: f.start_date, refresh_minutes: Number(f.refresh_minutes), ...(f.gemini_key ? { gemini_key: f.gemini_key } : {}) });
    }}>
      <Field label={t('start_date')} hint={t('start_date_hint')}>
        <input type="date" value={f.start_date} disabled={!editable} onChange={(e) => setF({ ...f, start_date: e.target.value })} required />
      </Field>
      <Field label={t('refresh_every')}>
        <input type="number" min={1} max={60} value={f.refresh_minutes} disabled={!editable} onChange={(e) => setF({ ...f, refresh_minutes: e.target.value })} required />
      </Field>
      <Field label={t('gemini_key')} hint={t(s.gemini_key_set ? 'gemini_key_set' : 'gemini_key_none')} wide>
        <input type="password" autoComplete="off" value={f.gemini_key} disabled={!editable} onChange={(e) => setF({ ...f, gemini_key: e.target.value })} />
      </Field>
      {editable && (
        <div className="wide">
          <ErrorLine text={act.error} />
          {saved && <p className="ok">{t('saved')}</p>}
          <div className="row">
            <button className="btn primary" disabled={act.busy}>{t('save')}</button>
            {s.gemini_key_set && <button type="button" className="btn danger" disabled={act.busy} onClick={() => save({ gemini_key: '' })}>{t('gemini_key_remove')}</button>}
          </div>
        </div>
      )}
    </form>
  );
}
