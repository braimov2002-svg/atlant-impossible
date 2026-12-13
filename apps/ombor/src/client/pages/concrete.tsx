import { useState } from 'react';
import { api } from '../api';
import { exportConcrete, type ConcreteRow } from '../excel';
import { can, Empty, ErrorLine, Field, fmtDate, fmtQty, Icon, Loaded, PageHead, today, useAction, useApp, useLoad } from '../ui';

type Obj = { id: number; name: string };
type Sup = { id: number; name: string };
type Grade = { id: number; name: string };
type Row = ConcreteRow & { id: number; invoice_id: number | null };
type Resp = { from: string; to: string; rows: Row[]; by_grade: { grade: string; qty: number }[] };

/** АС бетон: concrete deliveries in m³ by grade, supplier and object, with the daily account and an Excel report. */
export function ConcretePage() {
  const { t, user } = useApp();
  const writer = user.role === 'warehouse' || user.role === 'admin';
  const [tick, setTick] = useState(0);
  const [from, setFrom] = useState(`${today().slice(0, 8)}01`);
  const [to, setTo] = useState(today());
  const [objectId, setObjectId] = useState('');
  const [gradeId, setGradeId] = useState('');
  const [go, setGo] = useState(0);
  const objects = useLoad(() => api<Obj[]>('GET', '/objects'), []);
  const suppliers = useLoad(() => api<Sup[]>('GET', '/suppliers'), [tick]);
  const grades = useLoad(() => api<Grade[]>('GET', '/concrete/grades'), [tick]);
  const list = useLoad(
    () => api<Resp>('GET', `/concrete?from=${from}&to=${to}&object_id=${objectId || 0}&grade_id=${gradeId || 0}`),
    [go, tick],
  );
  const act = useAction();
  const [f, setF] = useState({ date: today(), grade: '', qty: '', supplier: '', object_id: '' });

  const add = () =>
    act.run(() => api('POST', '/concrete', {
      date: f.date, grade: f.grade, qty: Number(String(f.qty).replace(',', '.')), supplier: f.supplier,
      object_id: f.object_id ? Number(f.object_id) : null,
    })).then((ok) => { if (ok) { setF({ ...f, grade: '', qty: '', supplier: '' }); setTick(tick + 1); } });
  const remove = (id: number) => {
    if (!window.confirm(t('mv_delete_q'))) return;
    act.run(() => api('DELETE', `/concrete/${id}`)).then((ok) => { if (ok) setTick(tick + 1); });
  };

  return (
    <>
      <PageHead title={t('concrete_title')} sub={t('concrete_sub')} />

      {writer && (
        <div className="card stack no-print">
          <Field label={t('date')}>
            <input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
          </Field>
          <Field label={t('concrete_grade')}>
            <input list="concrete-grades" value={f.grade} onChange={(e) => setF({ ...f, grade: e.target.value })} />
            <datalist id="concrete-grades">
              {(grades.data ?? []).map((g) => <option key={g.id} value={g.name} />)}
            </datalist>
          </Field>
          <Field label={t('concrete_m3')}>
            <input inputMode="decimal" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} />
          </Field>
          <Field label={t('supplier')}>
            <input list="concrete-suppliers" value={f.supplier} onChange={(e) => setF({ ...f, supplier: e.target.value })} />
            <datalist id="concrete-suppliers">
              {(suppliers.data ?? []).map((s) => <option key={s.id} value={s.name} />)}
            </datalist>
          </Field>
          <Field label={t('object')}>
            <select value={f.object_id} onChange={(e) => setF({ ...f, object_id: e.target.value })}>
              <option value="">—</option>
              {(objects.data ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </Field>
          <ErrorLine text={act.error} />
          <div className="row">
            <button className="btn primary" disabled={act.busy || !f.grade.trim() || !(Number(String(f.qty).replace(',', '.')) > 0)} onClick={add}>
              <Icon name="plus" size={18} /> {t('concrete_add')}
            </button>
          </div>
        </div>
      )}

      <div className="card stack no-print">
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
        <Field label={t('concrete_grade')}>
          <select value={gradeId} onChange={(e) => setGradeId(e.target.value)}>
            <option value="">{t('concrete_all_grades')}</option>
            {(grades.data ?? []).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </Field>
        <div className="row">
          <button className="btn primary" onClick={() => setGo(go + 1)}>{t('rep_show')}</button>
          <button className="btn ghost" onClick={() => window.print()}>{t('print')}</button>
          <button
            className="btn ghost"
            disabled={!list.data?.rows.length}
            onClick={() => { const r = list.data!; void exportConcrete(r.rows, r.by_grade, t, r.from, r.to); }}>
            {t('rep_excel')}
          </button>
        </div>
      </div>

      <div className="card stack">
        <Loaded q={list}>
          {(r) =>
            r.rows.length === 0 ? (
              <Empty />
            ) : (
              <>
                <h2 style={{ margin: 0 }}>{t('concrete_daily')}</h2>
                <table className="list">
                  <thead>
                    <tr><th>{t('date')}</th><th>{t('concrete_grade')}</th><th>{t('concrete_m3')}</th></tr>
                  </thead>
                  <tbody>
                    {Object.entries(r.rows.reduce<Record<string, Record<string, number>>>((acc, x) => {
                      acc[x.date] ??= {};
                      acc[x.date][x.grade] = (acc[x.date][x.grade] ?? 0) + x.qty;
                      return acc;
                    }, {})).flatMap(([date, grades]) =>
                      Object.entries(grades).map(([grade, qty]) => (
                        <tr key={`${date}|${grade}`}>
                          <td>{fmtDate(date)}</td><td>{grade}</td><td className="num">{fmtQty(qty)}</td>
                        </tr>
                      )),
                    )}
                  </tbody>
                </table>

                <h2 style={{ margin: 0 }}>{t('concrete_by_grade')}</h2>
                <table className="list">
                  <tbody>
                    {r.by_grade.map((g) => (
                      <tr key={g.grade}><td>{g.grade}</td><td className="num">{fmtQty(g.qty)}</td></tr>
                    ))}
                    <tr><th>{t('total')}</th><th className="num">{fmtQty(r.rows.reduce((s, x) => s + x.qty, 0))}</th></tr>
                  </tbody>
                </table>

                <h2 style={{ margin: 0 }}>{t('concrete_title')}</h2>
                <table className="list">
                  <thead>
                    <tr>
                      <th>{t('date')}</th><th>{t('concrete_grade')}</th><th>{t('concrete_m3')}</th>
                      <th>{t('supplier')}</th><th>{t('object')}</th><th>{t('concrete_source')}</th>{writer && <th />}
                    </tr>
                  </thead>
                  <tbody>
                    {r.rows.map((x) => (
                      <tr key={x.id}>
                        <td>{fmtDate(x.date)}</td><td>{x.grade}</td><td className="num">{fmtQty(x.qty)}</td>
                        <td>{x.supplier ?? ''}</td><td>{x.object ?? ''}</td>
                        <td>{x.invoice_id ? `${t('concrete_invoice')} ${x.invoice_number ?? ''}` : t('concrete_manual')}</td>
                        {writer && (
                          <td className="no-print">
                            {!x.invoice_id && <button className="btn ghost" onClick={() => remove(x.id)}>{t('delete')}</button>}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )
          }
        </Loaded>
      </div>
    </>
  );
}
