import { useState } from 'react';
import type { Entry, Obj, Product } from '../../shared/types';
import { api, qs } from '../api';
import { CorrectForm } from './corrections';
import {
  Icon, Loaded, PageHead, StatusBadge, driverLabel, entryWho, fmtDate, fmtQty, has, iso, productName, useApp, useLoad, type DriverRef,
} from '../ui';

const monthAgo = () => { const d = new Date(); d.setDate(d.getDate() - 30); return iso(d); };

/** Every entry, filtered; staff with the corrections right fix them from here. */
export function JournalPage() {
  const { t, user, lang } = useApp();
  const [f, setF] = useState({ from: monthAgo(), to: '', status: '', kind: '', product_id: '', driver_id: '', object_id: '', flagged: '' });
  const [editing, setEditing] = useState<Entry | null>(null);
  const refs = useLoad(() => Promise.all([
    api<Product[]>('GET', '/products'), api<DriverRef[]>('GET', '/drivers'), api<Obj[]>('GET', '/objects'),
  ]), []);
  const q = useLoad(() => api<Entry[]>('GET', `/entries${qs({ ...f, limit: 1000 })}`), [JSON.stringify(f)]);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const may = has(user, 'corrections');
  const unit = (e: Entry) => (e.meter === 'km' ? 'км' : 'мч');
  return (
    <>
      <PageHead back="/" title={t('journal')} sub={t('journal_sub')} />
      <div className="card filters">
        <label>{t('from')}<input type="date" value={f.from} onChange={set('from')} /></label>
        <label>{t('to')}<input type="date" value={f.to} onChange={set('to')} /></label>
        <label>{t('status')}
          <select value={f.status} onChange={set('status')}>
            <option value="">{t('all')}</option>
            <option value="pending">{t('st_pending')}</option>
            <option value="approved">{t('st_approved')}</option>
            <option value="rejected">{t('st_rejected')}</option>
          </select>
        </label>
        <label>{t('kind')}
          <select value={f.kind} onChange={set('kind')}>
            <option value="">{t('all')}</option>
            <option value="driver">{t('kind_driver')}</option>
            <option value="issue">{t('kind_issue')}</option>
          </select>
        </label>
        {refs.data && (
          <>
            <label>{t('product')}
              <select value={f.product_id} onChange={set('product_id')}>
                <option value="">{t('all')}</option>
                {refs.data[0].map((p) => <option key={p.id} value={p.id}>{productName(p, lang)}</option>)}
              </select>
            </label>
            <label className="wide-f">{t('driver')}
              <select value={f.driver_id} onChange={set('driver_id')}>
                <option value="">{t('all')}</option>
                {refs.data[1].map((d) => <option key={d.id} value={d.id}>{driverLabel(d)}</option>)}
              </select>
            </label>
            <label>{t('object')}
              <select value={f.object_id} onChange={set('object_id')}>
                <option value="">{t('all')}</option>
                {refs.data[2].map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </label>
          </>
        )}
        <label className="toggle">
          <input type="checkbox" checked={f.flagged === '1'} onChange={(e) => setF({ ...f, flagged: e.target.checked ? '1' : '' })} />
          <span>{t('only_flagged')}</span>
        </label>
      </div>
      {editing && (
        <>
          <h2 className="section">{t('correct')}: {entryWho(editing)} · {fmtDate(editing.date)}</h2>
          <CorrectForm target="entry" record={editing} onDone={(changed) => { setEditing(null); if (changed) q.reload(); }} />
        </>
      )}
      <Loaded q={q}>
        {(rows) => (rows.length === 0 ? <p className="muted center pad">{t('empty')}</p> : (
          <div className="card flush tbl-wrap">
            <table className="tbl journal">
              <thead>
                <tr>
                  <th>{t('date')}</th><th>{t('driver')}</th><th>{t('product')}</th><th className="num">{t('qty')}</th>
                  <th>{t('object')}</th><th className="num">{t('meter')}</th><th className="num">{t('hours')}</th><th>{t('status')}</th>{may && <th />}
                </tr>
              </thead>
              <tbody>
                {rows.map((e) => (
                  <tr key={e.id} className={e.flagged ? 'flag' : ''}>
                    <td data-l={t('date')}>{fmtDate(e.date)}</td>
                    <td data-l={t('driver')}><b>{entryWho(e)}</b>{e.position && <><br /><small className="muted">{e.position}</small></>}</td>
                    <td data-l={t('product')}>{productName({ name: e.product, name_ru: e.product_ru }, lang)}</td>
                    <td data-l={t('qty')} className="num"><b>{fmtQty(e.qty)}</b> {e.unit}</td>
                    <td data-l={t('object')}>{e.object}</td>
                    <td data-l={t('meter')} className="num">{e.meter_start !== null ? `${fmtQty(e.meter_start)} → ${fmtQty(e.meter_end)} ${unit(e)}` : ''}</td>
                    <td data-l={t('hours')} className="num">{fmtQty(e.hours)}</td>
                    <td data-l={t('status')}>
                      <StatusBadge status={e.status} />
                      {!!e.flagged && <span className="pill s-flag" title={t('flagged')}><Icon name="warn" size={14} /></span>}
                      {e.reject_reason && <><br /><small className="muted">{e.reject_reason}</small></>}
                    </td>
                    {may && <td><button className="iconbtn" aria-label={t('correct')} onClick={() => { setEditing(e); window.scrollTo({ top: 0, behavior: 'smooth' }); }}><Icon name="edit" size={18} /></button></td>}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr><td colSpan={3}><b>{t('total')}</b> ({rows.length})</td><td className="num" colSpan={6}>
                  {Object.entries(rows.reduce<Record<string, number>>((a, e) => {
                    const k = `${productName({ name: e.product, name_ru: e.product_ru }, lang)}, ${e.unit}`;
                    if (e.status !== 'rejected') a[k] = (a[k] ?? 0) + e.qty;
                    return a;
                  }, {})).map(([k, v]) => <span key={k} className="tag">{k}: <b>{fmtQty(v)}</b></span>)}
                </td></tr>
              </tfoot>
            </table>
          </div>
        ))}
      </Loaded>
    </>
  );
}
