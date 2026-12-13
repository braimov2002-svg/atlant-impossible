import { useState } from 'react';
import { api } from '../api';
import { exportConcrete, type ConcreteRow } from '../excel';
import { excelDate, readFirstSheet, type Cell, type SheetRow } from '../xlsx';
import { can, Empty, ErrorLine, Field, fmtDate, fmtQty, Icon, Loaded, PageHead, today, useAction, useApp, useLoad } from '../ui';

type Obj = { id: number; name: string };
type Sup = { id: number; name: string };
type Grade = { id: number; name: string };
type Row = ConcreteRow & { id: number; invoice_id: number | null };
type Resp = { from: string; to: string; rows: Row[]; by_grade: { grade: string; qty: number }[] };


const strOf = (v: Cell) => (v === null ? '' : String(v).replace(/\s+/g, ' ').trim());

export type ConcreteLoadRow = { date: string; grade: string; qty: number; supplier: string; object: string };

/** Reads the concrete list (№, Число, Бетон марка, Ед-изм, кол-во, Поставщик, Примечание): one line per delivery. */
export function readConcreteList(rows: SheetRow[]): ConcreteLoadRow[] {
  const head = rows.find((r) => r.cells.some((c) => /марка/i.test(strOf(c))) && r.cells.some((c) => /кол/i.test(strOf(c))));
  if (!head) return [];
  const col = (re: RegExp) => head.cells.findIndex((c) => re.test(strOf(c)));
  const iDate = col(/число|дата|сана/i);
  const iGrade = col(/марка/i);
  const iQty = col(/кол/i);
  const iSup = col(/постав|посав/i);
  const iObj = col(/примеч|объект/i);
  return rows.filter((r) => r.n > head.n).flatMap((r) => {
    const date = iDate >= 0 ? excelDate(r.cells[iDate]) : null;
    const grade = iGrade >= 0 ? strOf(r.cells[iGrade]) : '';
    const qty = iQty >= 0 ? Number(r.cells[iQty]) : NaN;
    if (!date || !grade || !(qty > 0)) return [];
    return [{
      date, grade, qty,
      supplier: iSup >= 0 ? strOf(r.cells[iSup]) : '',
      object: iObj >= 0 ? strOf(r.cells[iObj]) : '',
    }];
  });
}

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
  // Excel load: the file is read and shown first; nothing is saved until «Кирим қилиш».
  const [loadRows, setLoadRows] = useState<ConcreteLoadRow[] | null>(null);
  const [loadFile, setLoadFile] = useState('');
  const [loadMsg, setLoadMsg] = useState('');
  const [loadErr, setLoadErr] = useState('');
  const [loadBusy, setLoadBusy] = useState(false);

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    setLoadErr(''); setLoadMsg('');
    try {
      const rows = readConcreteList(readFirstSheet(new Uint8Array(await file.arrayBuffer())));
      setLoadFile(file.name);
      setLoadRows(rows);
      if (rows.length === 0) setLoadErr(t('xl_no_rows'));
    } catch {
      setLoadErr(t('xl_no_rows'));
    }
  };
  const saveLoad = async () => {
    if (!loadRows?.length) return;
    setLoadBusy(true); setLoadErr('');
    try {
      const r = await api<{ saved: number; skipped: number }>('POST', '/concrete/bulk', { rows: loadRows });
      setLoadMsg(`${t('xl_done')}: ${r.saved} · ${r.skipped}`);
      setLoadRows(null); setLoadFile('');
      setTick(tick + 1);
    } catch (e) {
      setLoadErr(String((e as Error).message));
    } finally {
      setLoadBusy(false);
    }
  };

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
          <h2 style={{ margin: 0 }}>{t('xl_title')}</h2>
          <label className="btn ghost" style={{ alignSelf: 'flex-start' }}>
            <Icon name="upload" size={18} /> {t('xl_file')}
            <input type="file" accept=".xlsx" hidden onChange={(e) => { void readFile(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          {loadFile && <p className="muted" style={{ margin: 0 }}>{loadFile}</p>}
          <ErrorLine text={loadErr} />
          {loadMsg && <p style={{ margin: 0 }}>{loadMsg}</p>}
          {loadRows && loadRows.length > 0 && (
            <>
              <table className="list">
                <thead>
                  <tr><th>{t('date')}</th><th>{t('concrete_grade')}</th><th>{t('concrete_m3')}</th><th>{t('supplier')}</th><th>{t('object')}</th></tr>
                </thead>
                <tbody>
                  {loadRows.map((x, i) => (
                    <tr key={i}><td>{fmtDate(x.date)}</td><td>{x.grade}</td><td className="num">{fmtQty(x.qty)}</td><td>{x.supplier}</td><td>{x.object}</td></tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr><th colSpan={2} style={{ textAlign: 'right' }}>{t('total')}</th><th className="num">{fmtQty(loadRows.reduce((a, x) => a + x.qty, 0))}</th><th colSpan={2} /></tr>
                </tfoot>
              </table>
              <div className="row">
                <button className="btn primary" disabled={loadBusy} onClick={() => void saveLoad()}>{t('concrete_save')}</button>
              </div>
            </>
          )}
        </div>
      )}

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
