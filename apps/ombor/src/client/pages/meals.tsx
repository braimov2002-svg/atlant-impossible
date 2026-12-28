import { useState } from 'react';
import writeXlsxFile from 'write-excel-file';
import { api } from '../api';
import { latinName } from '../filename';
import { ErrorLine, Field, Loaded, PageHead, useAction, useApp, useLoad } from '../ui';

type MealRow = { day: string; lunch: number; dinner: number };
type MealList = { rows: MealRow[]; total: { lunch: number; dinner: number; all: number } };

const thisMonth = () => new Date().toISOString().slice(0, 7);
const monthDays = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 0).getDate();
};

/** Овқат ҳисоби: ҳар куни тушлик ва кечки овқатга неча киши овқатланган, ойлик жами. */
export function MealsPage() {
  const { user } = useApp();
  const [month, setMonth] = useState(thisMonth());
  const q = useLoad(() => api<MealList>('GET', `/meals?month=${month}`), [month]);
  const canWrite = ['admin', 'warehouse', 'foreman', 'master', 'boss'].includes(user.role);
  return (
    <>
      <PageHead title="Овқат ҳисоби" sub="Ҳар куни тушлик ва кечки овқатга неча киши" />
      <div className="card form">
        <Field label="Ой">
          <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
        </Field>
      </div>
      <Loaded q={q}>
        {(data) => <MealsTable month={month} data={data} canWrite={canWrite} reload={q.reload} />}
      </Loaded>
    </>
  );
}

function MealsTable({ month, data, canWrite, reload }: { month: string; data: MealList; canWrite: boolean; reload: () => void }) {
  const act = useAction();
  const byDay = new Map(data.rows.map((r) => [r.day, r]));
  const days = Array.from({ length: monthDays(month) }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);

  const save = (day: string, lunch: number, dinner: number) =>
    act.run(() => api('PUT', `/meals/${day}`, { lunch, dinner })).then(() => reload());

  const exportExcel = async () => {
    const head = ['Сана', 'Тушлик (соні)', 'Кечки овқат (соні)', 'Кун жами'].map((h) => ({ value: h, fontWeight: 'bold' as const }));
    const body = days.map((d) => {
      const r = byDay.get(d);
      const l = r?.lunch ?? 0;
      const di = r?.dinner ?? 0;
      return [{ value: d }, { value: l }, { value: di }, { value: l + di }];
    });
    const total = [
      { value: 'ОЙ ЖАМИ', fontWeight: 'bold' as const },
      { value: data.total.lunch, fontWeight: 'bold' as const },
      { value: data.total.dinner, fontWeight: 'bold' as const },
      { value: data.total.all, fontWeight: 'bold' as const },
    ];
    await writeXlsxFile([[{ value: `«ATLANT KONSTRUKSIYA» — ${month} ойлик овқат ҳисоби`, fontWeight: 'bold' as const }], [], head, ...body, total] as never, {
      sheets: ['Овқат ҳисоби'],
      columns: [{ width: 14 }, { width: 18 }, { width: 22 }, { width: 14 }] as never,
      fileName: latinName(`Ovqat hisobi ${month}`, 'xlsx'),
    });
  };

  return (
    <>
      <div className="card">
        <table className="table">
          <thead>
            <tr><th>Сана</th><th>Тушлик</th><th>Кечки овқат</th><th>Кун жами</th></tr>
          </thead>
          <tbody>
            {days.map((d) => {
              const r = byDay.get(d);
              return (
                <DayRow key={`${d}-${r?.lunch ?? 0}-${r?.dinner ?? 0}`} day={d} lunch={r?.lunch ?? 0} dinner={r?.dinner ?? 0} canWrite={canWrite} busy={act.busy} onSave={save} />
              );
            })}
            <tr>
              <td><b>ОЙ ЖАМИ</b></td><td><b>{data.total.lunch}</b></td><td><b>{data.total.dinner}</b></td><td><b>{data.total.all}</b></td>
            </tr>
          </tbody>
        </table>
        <ErrorLine text={act.error} />
        <div style={{ marginTop: 8 }}>
          <button className="btn" onClick={() => void exportExcel()}>Excel'га юклаш</button>
        </div>
      </div>
    </>
  );
}

function DayRow({ day, lunch, dinner, canWrite, busy, onSave }: {
  day: string; lunch: number; dinner: number; canWrite: boolean; busy: boolean;
  onSave: (day: string, lunch: number, dinner: number) => void;
}) {
  const [l, setL] = useState(String(lunch || ''));
  const [d, setD] = useState(String(dinner || ''));
  const dirty = Number(l || 0) !== lunch || Number(d || 0) !== dinner;
  return (
    <tr>
      <td>{day.slice(8)}</td>
      <td>{canWrite ? <input inputMode="numeric" value={l} onChange={(e) => setL(e.target.value.replace(/\D/g, ''))} style={{ width: 90 }} /> : lunch}</td>
      <td>{canWrite ? <input inputMode="numeric" value={d} onChange={(e) => setD(e.target.value.replace(/\D/g, ''))} style={{ width: 90 }} /> : dinner}</td>
      <td>
        {Number(l || 0) + Number(d || 0)}
        {canWrite && dirty && (
          <button className="btn" style={{ marginLeft: 8 }} disabled={busy} onClick={() => onSave(day, Number(l || 0), Number(d || 0))}>Сақлаш</button>
        )}
      </td>
    </tr>
  );
}
