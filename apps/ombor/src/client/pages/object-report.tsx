import { useState } from 'react';
import { api } from '../api';
import { exportObjectReport, type ObjectReportRow } from '../excel';
import { Empty, Field, fmtDate, fmtMoney, fmtQty, Loaded, PageHead, today, useApp, useLoad } from '../ui';

type Obj = { id: number; name: string };
type Report = { object: string; from: string; to: string; head_warehouse: string; manager: string; rows: ObjectReportRow[]; concrete: { date: string; grade: string; qty: number; supplier: string | null; firm: string | null }[] };

/** Hisobot: incoming goods of one object for a period, with contract, supplier, buyer and the request behind each line. */
export function ObjectReportPage() {
  const { t } = useApp();
  const first = `${today().slice(0, 8)}01`;
  const [objectId, setObjectId] = useState('');
  const [from, setFrom] = useState(first);
  const [to, setTo] = useState(today());
  const [go, setGo] = useState(0);
  const objects = useLoad(() => api<Obj[]>('GET', '/objects'), []);
  const report = useLoad<Report | null>(
    () => (objectId ? api<Report>('GET', `/reports/object?object_id=${objectId}&from=${from}&to=${to}`) : Promise.resolve(null)),
    [go],
  );

  return (
    <>
      <PageHead title={t('obj_report_title')} sub={t('obj_report_sub')} />
      <div className="card stack no-print">
        <Field label={t('rep_object')}>
          <select value={objectId} onChange={(e) => setObjectId(e.target.value)}>
            <option value="">—</option>
            {(objects.data ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </Field>
        <Field label={t('rep_from')}>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label={t('rep_to')}>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
        <div className="row">
          <button className="btn primary" disabled={!objectId} onClick={() => setGo(go + 1)}>{t('rep_show')}</button>
          <button className="btn ghost" onClick={() => window.print()}>{t('print')}</button>
          <button
            className="btn ghost"
            disabled={!report.data?.rows.length}
            onClick={() => {
              const r = report.data!;
              void exportObjectReport(r.rows, t, r.object, r.from, r.to, r.head_warehouse, r.manager, r.concrete);
            }}>
            {t('rep_excel')}
          </button>
        </div>
      </div>

      {go > 0 && (
        <div className="card stack">
          <Loaded q={report}>
            {(r) =>
              !r || (r.rows.length === 0 && r.concrete.length === 0) ? (
                <Empty />
              ) : (
                <>
                <p><strong>{t('rep_head_warehouse')}:</strong> {r.head_warehouse} · <strong>{t('rep_manager')}:</strong> {r.manager}</p>
                <table className="list">
                  <thead>
                    <tr>
                      <th>{t('date')}</th><th>{t('item_name')}</th><th>{t('unit')}</th><th>{t('qty')}</th><th>{t('price')}</th>
                      <th>{t('sum')}</th><th>{t('contract_no')}</th><th>{t('supplier')}</th><th>{t('buyer')}</th><th>{t('rep_received_by')}</th>
                      <th>{t('number')}</th><th>{t('rep_request_date')}</th><th>{t('rep_requested_by')}</th><th>{t('rep_foreman')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.rows.map((x, i) => (
                      <tr key={i}>
                        <td>{fmtDate(x.date)}</td><td>{x.name}</td><td>{x.unit}</td>
                        <td className="num">{fmtQty(x.qty)}</td><td className="num">{x.price === null ? '' : fmtMoney(x.price)}</td>
                        <td className="num">{fmtMoney(x.sum)}</td><td>{x.contract_no}</td><td>{x.supplier ?? ''}</td>
                        <td>{x.buyer}</td><td>{x.received_by ?? ''}</td><td>{x.request_number ?? ''}</td>
                        <td>{x.request_date ? fmtDate(x.request_date) : ''}</td><td>{x.requested_by ?? ''}</td><td>{x.ordered_by ?? ''}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th colSpan={5} style={{ textAlign: 'right' }}>{t('rep_total')}</th>
                      <th className="num">{fmtMoney(r.rows.reduce((s, x) => s + x.sum, 0))}</th>
                      <th colSpan={8} />
                    </tr>
                  </tfoot>
                </table>
                {r.concrete.length > 0 && (
                  <>
                    <h2 style={{ margin: 0 }}>{t('concrete_in_object')}</h2>
                    <table className="list">
                      <thead>
                        <tr><th>{t('date')}</th><th>{t('concrete_grade')}</th><th>{t('concrete_m3')}</th><th>{t('supplier')}</th><th>{t('concrete_firm')}</th></tr>
                      </thead>
                      <tbody>
                        {r.concrete.map((c, i) => (
                          <tr key={i}><td>{fmtDate(c.date)}</td><td>{c.grade}</td><td className="num">{fmtQty(c.qty)}</td><td>{c.supplier ?? ''}</td><td>{c.firm ?? ''}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                )}
                </>
              )
            }
          </Loaded>
        </div>
      )}
    </>
  );
}
