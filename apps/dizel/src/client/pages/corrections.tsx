import { useState } from 'react';
import type { Correction, Obj } from '../../shared/types';
import { api, qs } from '../api';
import { FIELDS, type Key } from '../i18n';
import { ErrorLine, Field, Icon, Loaded, PageHead, fmtStamp, useAction, useApp, useLoad } from '../ui';

export type Target = 'entry' | 'receipt' | 'count';
const PATH: Record<Target, string> = { entry: 'entries', receipt: 'receipts', count: 'counts' };

/** The fields staff change after a record was saved. */
const EDITABLE: Record<Target, string[]> = {
  entry: ['date', 'qty', 'object_id', 'meter_start', 'meter_end', 'hours', 'note'],
  receipt: ['date', 'qty', 'price', 'supplier', 'invoice', 'note'],
  count: ['date', 'qty', 'note'],
};
const TEXT = new Set(['note', 'supplier', 'invoice']);

const label = (t: (k: Key) => string, f: string) => (FIELDS[f] ? t(FIELDS[f]) : f);
const show = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : String(v));

/** Change or remove a saved record; the reason is required and kept in the history. */
export function CorrectForm({ target, record, onDone }: { target: Target; record: Record<string, any>; onDone: (changed: boolean) => void }) {
  const { t } = useApp();
  const fields = EDITABLE[target];
  const start = Object.fromEntries(fields.map((f) => [f, record[f] === null || record[f] === undefined ? '' : String(record[f])]));
  const [v, setV] = useState<Record<string, string>>(start);
  const [reason, setReason] = useState('');
  const objects = useLoad(() => (target === 'entry' ? api<Obj[]>('GET', '/objects') : Promise.resolve([] as Obj[])), [target]);
  const act = useAction();
  const changes = () => Object.fromEntries(fields.filter((f) => v[f] !== start[f]).map((f) => [f, TEXT.has(f) || f === 'date' ? v[f] : v[f].replace(',', '.')]));
  const save = () => act.run(() => api('PATCH', `/${PATH[target]}/${record.id}/correct`, { changes: changes(), reason })).then((ok) => ok && onDone(true));
  const del = () => act.run(() => api('DELETE', `/${PATH[target]}/${record.id}`, { reason })).then((ok) => ok && onDone(true));
  return (
    <form className="card form correct-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      {fields.map((f) => (
        <Field key={f} label={label(t, f)}>
          {f === 'object_id' ? (
            <select value={v[f]} onChange={(e) => setV({ ...v, [f]: e.target.value })}>
              <option value="">{t('none')}</option>
              {(objects.data ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          ) : (
            <input type={f === 'date' ? 'date' : 'text'} inputMode={TEXT.has(f) || f === 'date' ? undefined : 'decimal'} name={f}
              value={v[f]} onChange={(e) => setV({ ...v, [f]: e.target.value })} />
          )}
        </Field>
      ))}
      <Field label={t('reason')} wide><input name="reason" value={reason} onChange={(e) => setReason(e.target.value)} required /></Field>
      <div className="wide">
        <ErrorLine text={act.error} />
        <div className="row">
          <button className="btn primary" disabled={act.busy}>{t('save')}</button>
          <button type="button" className="btn danger" disabled={act.busy || !reason.trim()} onClick={() => void del()}><Icon name="trash" size={18} /> {t('delete_record')}</button>
          <button type="button" className="btn" onClick={() => onDone(false)}>{t('cancel')}</button>
        </div>
      </div>
    </form>
  );
}

/** Who changed what, when and why. */
export function CorrectionsPage() {
  const { t } = useApp();
  const [target, setTarget] = useState<'' | Target>('');
  const q = useLoad(() => api<Correction[]>('GET', `/corrections${qs({ target })}`), [target]);
  const targets: ['' | Target, Key][] = [['', 'all'], ['entry', 't_entry'], ['receipt', 't_receipt'], ['count', 't_count']];
  return (
    <>
      <PageHead back="/" title={t('corrections')} sub={t('corrections_sub')} />
      <div className="tabs">
        {targets.map(([k, l]) => <button key={k} className={target === k ? 'active' : ''} onClick={() => setTarget(k)}>{t(l)}</button>)}
      </div>
      <Loaded q={q}>
        {(rows) => (rows.length === 0 ? <p className="muted center pad">{t('empty')}</p> : (
          <div className="entries">
            {rows.map((c) => (
              <article key={c.id} className={`card corr ${c.action}`}>
                <header className="entry-head">
                  <b>{t(`t_${c.target}` as Key)} №{c.target_id} · {t(c.action === 'edit' ? 'act_edit' : 'act_delete')}</b>
                  <span className="muted">{fmtStamp(c.created_at, true)}</span>
                </header>
                <p className="small"><Icon name="users" size={14} /> {c.user} — <i>{c.reason}</i></p>
                <table className="diff">
                  <tbody>
                    {Object.entries(c.changes).map(([f, [a, b]]) => (
                      <tr key={f}><th>{label(t, f)}</th><td className="old">{show(a)}</td><td>→</td><td className="new">{c.action === 'delete' ? '—' : show(b)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </article>
            ))}
          </div>
        ))}
      </Loaded>
    </>
  );
}
