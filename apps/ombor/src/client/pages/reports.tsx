import { useState } from 'react';
import { api } from '../api';
import { exportStockReport, type StockReportRow } from '../excel';
import { can, Empty, Field, fmtDate, fmtMoney, fmtQty, Loaded, PageHead, today, useApp, useLoad } from '../ui';

type Section = 'subcontractor' | 'contractor';
type Row = { object_id: number; object: string; firm: string; name: string; unit: string; incoming: number; outgoing: number; balance: number; sum_in: number };
type Obj = { id: number; name: string };

/** Hisobot: subcontractor and contractor stocks by object and material, for a period. */
export function ReportsPage() {
  const { t, user } = useApp();
  const rights = can(user);
  const first = `${today().slice(0, 8)}01`;
  // The link from a section page opens the report with that section already chosen (#/reports?section=contractor).
  const wanted = /section=(subcontractor|contractor)/.exec(window.location.hash)?.[1] as Section | undefined;
  const [section, setSection] = useState<Section>(
    wanted && (wanted === 'subcontractor' ? rights.subcontractor : rights.contractor)
      ? wanted
      : rights.subcontractor ? 'subcontractor' : 'contractor',
  );
  const [from, setFrom] = useState(first);
  const [to, setTo] = useState(today());
  const [objectId, setObjectId] = useState('');
  const [go, setGo] = useState(0);
  const objects = useLoad(() => api<Obj[]>('GET', `/${section}/objects`), [section]);
  const report = useLoad(
    () => api<{ rows: Row[] }>('GET', `/reports/${section}?from=${from}&to=${to}&object_id=${objectId || 0}`),
    [section, go],
  );

  if (!rights.subcontractor && !rights.contractor) return <PageHead title={t('reports_title')} />;

  return (
    <>
      <PageHead title={t('reports_title')} sub={t('reports_sub')} />
      <div className="card stack no-print">
        <Field label={t('rep_section')}>
          <select value={section} onChange={(e) => { setSection(e.target.value as Section); setObjectId(''); }}>
            {rights.subcontractor && <option value="subcontractor">{t('subcontractor_title')}</option>}
            {rights.contractor && <option value="contractor">{t('contractor_title')}</option>}
          </select>
        </Field>
        <Field label={t('rep_from')}>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label={t('rep_to')}>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
        <Field label={t('rep_object')}>
          <select value={objectId} onChange={(e) => setObjectId(e.target.value)}>
            <option value="">{t('rep_all_objects')}</option>
            {(objects.data ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </Field>
        <div className="row">
          <button className="btn primary" onClick={() => setGo(go + 1)}>{t('rep_show')}</button>
          <button className="btn ghost" onClick={() => window.print()}>{t('print')}</button>
          <button
            className="btn ghost"
            disabled={!report.data?.rows.length}
            onClick={() => {
              const label = section === 'contractor' ? t('ctr_subcontractor') : t('sub_subcontractor');
              void exportStockReport(report.data!.rows as StockReportRow[], t, label, from, to,
                `${section === 'contractor' ? t('contractor_title') : t('subcontractor_title')} ${from} ${to}`);
            }}>
            {t('rep_excel')}
          </button>
        </div>
      </div>

      <div className="card stack">
        <Loaded q={report}>
          {({ rows }) =>
            rows.length === 0 ? (
              <Empty />
            ) : (
              <table className="list">
                <thead>
                  <tr>
                    <th>{section === 'contractor' ? t('ctr_subcontractor') : t('sub_subcontractor')}</th><th>{t('sub_object')}</th><th>{t('sub_material')}</th><th>{t('unit')}</th>
                    <th>{t('rep_in')}</th><th>{t('rep_out')}</th><th>{t('rep_balance')}</th><th>{t('rep_sum')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={i}>
                      <td>{r.firm}</td><td>{r.object}</td><td>{r.name}</td><td>{r.unit}</td>
                      <td className="num">{fmtQty(r.incoming)}</td><td className="num">{fmtQty(r.outgoing)}</td>
                      <td className="num">{fmtQty(r.balance)}</td><td className="num">{fmtMoney(r.sum_in)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th colSpan={7} style={{ textAlign: 'right' }}>{t('rep_total')}</th>
                    <th className="num">{fmtMoney(rows.reduce((s, r) => s + r.sum_in, 0))}</th>
                  </tr>
                </tfoot>
              </table>
            )
          }
        </Loaded>
        <p className="muted">{fmtDate(from)} — {fmtDate(to)}</p>
      </div>
    </>
  );
}
