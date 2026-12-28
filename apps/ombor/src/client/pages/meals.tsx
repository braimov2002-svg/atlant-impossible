import { useEffect, useState } from 'react';
import ExcelJS from 'exceljs';
import { api } from '../api';
import { latinName } from '../filename';
import { ErrorLine, Field, Loaded, PageHead, useAction, useApp, useLoad } from '../ui';

type MealRow = { day: string; lunch: number; dinner: number; supplier?: string | null };
type MealList = { rows: MealRow[]; closed: boolean; total: { lunch: number; dinner: number; all: number } };
type ObjectTotal = { object_id: number; name: string; lunch: number; dinner: number; days: number };
type ObjectList = { rows: ObjectTotal[]; total: { lunch: number; dinner: number; all: number } };
type ObjectOption = { id: number; name: string; active: number };
type Cell = { value: string | number; fontWeight?: 'bold' };
type Sheet = { name: string; rows: Cell[][]; columns: { width: number }[] };
type Agg = { key: string; lunch: number; dinner: number; days: number };

const thisMonth = () => new Date().toISOString().slice(0, 7);
const monthDays = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 0).getDate();
};
const B = (v: string | number): Cell => ({ value: v, fontWeight: 'bold' });
const pad = (n: number) => String(n).padStart(2, '0');

/** Monday of the week that contains the date. */
const weekKey = (day: string) => {
  const d = new Date(`${day}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dow);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};
const quarterKey = (day: string) => `${day.slice(0, 4)}-Чорак ${Math.ceil(Number(day.slice(5, 7)) / 3)}`;

function aggregate(rows: MealRow[], keyOf: (day: string) => string): Agg[] {
  const map = new Map<string, Agg>();
  for (const r of rows) {
    const k = keyOf(r.day);
    const a = map.get(k) ?? { key: k, lunch: 0, dinner: 0, days: 0 };
    a.lunch += r.lunch;
    a.dinner += r.dinner;
    a.days += 1;
    map.set(k, a);
  }
  return [...map.values()].sort((x, y) => x.key.localeCompare(y.key));
}

/** One sheet per period: daily, weekly, monthly, quarterly and yearly totals. */
function buildMealSheets(rows: MealRow[]): Sheet[] {
  const table = (name: string, firstTitle: string, aggs: Agg[], label: (a: Agg) => string, withDays: boolean): Sheet => {
    const head: Cell[] = withDays
      ? [B(firstTitle), B('Тушлик (сони)'), B('Кечки овқат (сони)'), B('Жами'), B('Кунлар')]
      : [B(firstTitle), B('Тушлик (сони)'), B('Кечки овқат (сони)'), B('Жами')];
    const body = aggs.map((a) => {
      const base: Cell[] = [{ value: label(a) }, { value: a.lunch }, { value: a.dinner }, { value: a.lunch + a.dinner }];
      return withDays ? [...base, { value: a.days }] : base;
    });
    const lunch = aggs.reduce((acc, a) => acc + a.lunch, 0);
    const dinner = aggs.reduce((acc, a) => acc + a.dinner, 0);
    const total: Cell[] = [B('ЖАМИ'), B(lunch), B(dinner), B(lunch + dinner)];
    return { name, rows: [head, ...body, total], columns: [{ width: 18 }, { width: 18 }, { width: 22 }, { width: 14 }, { width: 10 }] };
  };
  const daily: Sheet = {
    name: 'Кунлик',
    rows: [
      [B('Сана'), B('Тушлик (сони)'), B('Кечки овқат (сони)'), B('Жами'), B('Поставщик')],
      ...rows.map((r) => [{ value: r.day }, { value: r.lunch }, { value: r.dinner }, { value: r.lunch + r.dinner }, { value: r.supplier ?? '' }] as Cell[]),
      [B('ЖАМИ'), B(rows.reduce((a, r) => a + r.lunch, 0)), B(rows.reduce((a, r) => a + r.dinner, 0)), B(rows.reduce((a, r) => a + r.lunch + r.dinner, 0)), B('')],
    ],
    columns: [{ width: 14 }, { width: 18 }, { width: 22 }, { width: 14 }, { width: 28 }],
  };
  return [
    daily,
    table('Ҳафталик', 'Ҳафта (душанба)', aggregate(rows, weekKey), (a) => a.key, true),
    table('Ойлик', 'Ой', aggregate(rows, (d) => d.slice(0, 7)), (a) => a.key, true),
    table('Чораклик', 'Чорак', aggregate(rows, quarterKey), (a) => a.key, true),
    table('Йиллик', 'Йил', aggregate(rows, (d) => d.slice(0, 4)), (a) => a.key, true),
  ];
}

/** Excel file with a bold, shaded header, borders, a frozen header row and an auto filter (the total row stays out of the filter). */
async function downloadXlsx(sheets: Sheet[], fileName: string) {
  const wb = new ExcelJS.Workbook();
  const thin = { style: 'thin' as const };
  for (const sh of sheets) {
    const ws = wb.addWorksheet(sh.name);
    sh.rows.forEach((row, i) => {
      const r = ws.addRow(row.map((c) => c.value));
      const head = i === 0;
      const total = i === sh.rows.length - 1;
      r.eachCell((cell) => {
        cell.border = { top: thin, left: thin, bottom: thin, right: thin };
        if (head || total) cell.font = { bold: true };
        if (head) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8E8E8' } };
      });
    });
    ws.columns = sh.columns.map((c) => ({ width: c.width }));
    ws.views = [{ state: 'frozen', ySplit: 1 }];
    if (sh.rows.length > 2) {
      ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: sh.rows.length - 1, column: sh.columns.length } };
    }
  }
  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

/** Овқат ҳисоби: ҳар объект бўйича ҳар куни тушлик ва кечки овқатга неча киши, ойлик жами. */
export function MealsPage() {
  const { user } = useApp();
  const [month, setMonth] = useState(thisMonth());
  const [objectId, setObjectId] = useState<number | null>(null);
  const objects = useLoad(() => api<ObjectOption[]>('GET', '/objects'), []);
  const canWrite = ['admin', 'warehouse', 'foreman', 'master', 'boss'].includes(user.role);
  return (
    <>
      <PageHead title="Овқат ҳисоби" sub="Ҳар объект бўйича ҳар куни тушлик ва кечки овқатга неча киши" />
      <Loaded q={objects}>
        {(list) => {
          const active = list.filter((o) => o.active !== 0);
          const selected = objectId ?? active[0]?.id ?? null;
          return (
            <>
              <div className="card form">
                <Field label="Объект">
                  <select value={selected ?? ''} onChange={(e) => setObjectId(Number(e.target.value))}>
                    {active.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </select>
                </Field>
                <Field label="Ой">
                  <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
                </Field>
              </div>
              {selected !== null && (
                <MealsObject
                  key={`${selected}-${month}`}
                  objectId={selected}
                  objectName={active.find((o) => o.id === selected)?.name ?? ''}
                  month={month}
                  canWrite={canWrite}
                  role={user.role}
                />
              )}
              <ObjectReport month={month} />
              <CorrectionsLog month={month} />
            </>
          );
        }}
      </Loaded>
    </>
  );
}

function MealsObject({ objectId, objectName, month, canWrite, role }: {
  objectId: number; objectName: string; month: string; canWrite: boolean; role: string;
}) {
  const act = useAction();
  const [fix, setFix] = useState(false);
  const q = useLoad(() => api<MealList>('GET', `/meals?month=${month}&object_id=${objectId}`), [month, objectId]);
  const setClosed = (close: boolean) => {
    if (close && !window.confirm('Ойни ёпасизми? Ёпилгандан кейин рақамлар фақат сабаб билан тузатилади.')) return;
    void act.run(() => api('POST', close ? '/meals/close' : '/meals/open', { month })).then(() => q.reload());
  };
  return (
    <Loaded q={q}>
      {(data) => {
        const closed = data.closed;
        const days = Array.from({ length: monthDays(month) }, (_, i) => `${month}-${pad(i + 1)}`);
        const byDay = new Map(data.rows.map((r) => [r.day, r]));
        const save = (day: string, lunch: number, dinner: number, supplier: string) => {
          let body: Record<string, unknown> = { object_id: objectId, lunch, dinner, supplier };
          if (closed) {
            const reason = window.prompt('Тузатиш сабабини ёзинг:', '');
            if (!reason || !reason.trim()) return;
            body = { ...body, correction: true, reason: reason.trim() };
          }
          void act.run(() => api('PUT', `/meals/${day}`, body)).then(() => q.reload());
        };
        const remove = (day: string) => {
          let reason = '';
          if (closed) {
            const r = window.prompt('Ўчириш сабабини ёзинг:', '');
            if (!r || !r.trim()) return;
            reason = r.trim();
          } else if (!window.confirm(`${day} даги маълумотни ўчирасизми?`)) return;
          void act.run(() => api('DELETE', `/meals/${day}?object_id=${objectId}&reason=${encodeURIComponent(reason)}`)).then(() => q.reload());
        };
        const exportExcel = async () => {
          const all = await api<{ rows: MealRow[] }>('GET', `/meals/all?object_id=${objectId}`);
          await downloadXlsx(buildMealSheets(all.rows), latinName(`Ovqat hisobi ${objectName} ${month}`, 'xlsx'));
        };
        const editable = canWrite && (!closed || fix);
        return (
          <div className="card">
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
              <b>{closed ? `${month} ойи ёпилган` : `${month} ойи очиқ`}</b>
              {canWrite && !closed && <button className="btn" disabled={act.busy} onClick={() => setClosed(true)}>Ойни ёпиш</button>}
              {canWrite && closed && <button className="btn" onClick={() => setFix(!fix)}>{fix ? 'Корректировкани ёпиш' : 'Корректировка'}</button>}
              {(role === 'boss' || role === 'admin') && closed && (
                <button className="btn" disabled={act.busy} onClick={() => setClosed(false)}>Ойни очиш</button>
              )}
            </div>
            <table className="table">
              <thead>
                <tr><th>Сана</th><th>Тушлик</th><th>Кечки овқат</th><th>Кун жами</th><th>Поставщик</th><th /></tr>
              </thead>
              <tbody>
                {days.map((d) => {
                  const r = byDay.get(d);
                  return (
                    <DayRow
                      key={`${objectId}-${d}-${r?.lunch ?? 0}-${r?.dinner ?? 0}-${r?.supplier ?? ''}-${fix}`}
                      day={d}
                      lunch={r?.lunch ?? 0}
                      dinner={r?.dinner ?? 0}
                      supplier={r?.supplier ?? ''}
                      editable={editable}
                      busy={act.busy}
                      onSave={save}
                      onDelete={r ? remove : undefined}
                    />
                  );
                })}
                <tr>
                  <td><b>ОЙ ЖАМИ</b></td><td><b>{data.total.lunch}</b></td><td><b>{data.total.dinner}</b></td><td><b>{data.total.all}</b></td>
                </tr>
              </tbody>
            </table>
            <ErrorLine text={act.error} />
            <div style={{ marginTop: 8 }}>
              <button className="btn" onClick={() => void exportExcel()}>Excel'га юклаш (даврлар)</button>
            </div>
          </div>
        );
      }}
    </Loaded>
  );
}

/** Тузатишлар журнали: ёпилган ойда қилинган ҳар бир ўзгариш, сабаби ва кимлиги билан. */
function CorrectionsLog({ month }: { month: string }) {
  const q = useLoad(() => api<{ rows: Record<string, unknown>[] }>('GET', `/meals/corrections?month=${month}`), [month]);
  return (
    <Loaded q={q}>
      {(data) => (
        <div className="card">
          <h3>Тузатишлар журнали ({month})</h3>
          {data.rows.length === 0 ? <p>Тузатишлар йўқ.</p> : (
            <table className="table">
              <thead>
                <tr><th>Сана</th><th>Объект</th><th>Эски</th><th>Янги</th><th>Сабаб</th><th>Ким</th><th>Қачон</th></tr>
              </thead>
              <tbody>
                {data.rows.map((r, i) => (
                  <tr key={i}>
                    <td>{String(r.day)}</td>
                    <td>{String(r.object_name)}</td>
                    <td>{String(r.old_lunch)} / {String(r.old_dinner)}</td>
                    <td>{String(r.new_lunch)} / {String(r.new_dinner)}</td>
                    <td>{String(r.reason)}</td>
                    <td>{String(r.by_user)}</td>
                    <td>{String(r.at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </Loaded>
  );
}

/** Объектлар бўйича ой жамиси: ҳар объектнинг тушлик, кечки овқат ва жами сони. */
function ObjectReport({ month }: { month: string }) {
  const q = useLoad(() => api<ObjectList>('GET', `/meals/by-object?month=${month}`), [month]);
  const exportExcel = async () => {
    const data = await api<ObjectList>('GET', `/meals/by-object?month=${month}`);
    const rows: Cell[][] = [
      [B('Объект'), B('Тушлик (сони)'), B('Кечки овқат (сони)'), B('Жами'), B('Кунлар')],
      ...data.rows.map((r) => [{ value: r.name }, { value: r.lunch }, { value: r.dinner }, { value: r.lunch + r.dinner }, { value: r.days }]),
      [B('ЖАМИ'), B(data.total.lunch), B(data.total.dinner), B(data.total.all), B('')],
    ];
    await downloadXlsx(
      [{ name: 'Объектлар', rows, columns: [{ width: 30 }, { width: 18 }, { width: 22 }, { width: 14 }, { width: 10 }] }],
      latinName(`Ovqat hisobi objektlar ${month}`, 'xlsx'),
    );
  };
  return (
    <Loaded q={q}>
      {(data) => (
        <div className="card">
          <h3>Объектлар бўйича ({month})</h3>
          <table className="table">
            <thead>
              <tr><th>Объект</th><th>Тушлик</th><th>Кечки овқат</th><th>Жами</th><th>Кунлар</th></tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.object_id}>
                  <td>{r.name}</td><td>{r.lunch}</td><td>{r.dinner}</td><td>{r.lunch + r.dinner}</td><td>{r.days}</td>
                </tr>
              ))}
              <tr>
                <td><b>ЖАМИ</b></td><td><b>{data.total.lunch}</b></td><td><b>{data.total.dinner}</b></td><td><b>{data.total.all}</b></td><td />
              </tr>
            </tbody>
          </table>
          <div style={{ marginTop: 8 }}>
            <button className="btn" onClick={() => void exportExcel()}>Excel'га юклаш (объектлар)</button>
          </div>
        </div>
      )}
    </Loaded>
  );
}

function DayRow({ day, lunch, dinner, supplier, editable, busy, onSave, onDelete }: {
  day: string; lunch: number; dinner: number; supplier: string; editable: boolean; busy: boolean;
  onSave: (day: string, lunch: number, dinner: number, supplier: string) => void;
  onDelete?: (day: string) => void;
}) {
  const [l, setL] = useState(String(lunch || ''));
  const [d, setD] = useState(String(dinner || ''));
  const [sup, setSup] = useState(supplier);
  useEffect(() => { setL(String(lunch || '')); setD(String(dinner || '')); setSup(supplier); }, [lunch, dinner, supplier]);
  const dirty = Number(l || 0) !== lunch || Number(d || 0) !== dinner || sup.trim() !== supplier;
  return (
    <tr>
      <td>{day.slice(8)}</td>
      <td>{editable ? <input inputMode="numeric" value={l} onChange={(e) => setL(e.target.value.replace(/\D/g, ''))} style={{ width: 90 }} /> : lunch}</td>
      <td>{editable ? <input inputMode="numeric" value={d} onChange={(e) => setD(e.target.value.replace(/\D/g, ''))} style={{ width: 90 }} /> : dinner}</td>
      <td>{Number(l || 0) + Number(d || 0)}</td>
      <td>{editable ? <input value={sup} onChange={(e) => setSup(e.target.value)} style={{ width: 160 }} /> : supplier}</td>
      <td>
        {editable && dirty && (
          <button className="btn" disabled={busy} onClick={() => onSave(day, Number(l || 0), Number(d || 0), sup.trim())}>Сақлаш</button>
        )}
        {editable && onDelete && (
          <button className="btn" style={{ marginLeft: 6 }} disabled={busy} onClick={() => onDelete(day)}>Ўчириш</button>
        )}
      </td>
    </tr>
  );
}
