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

type Cell = { value: string | number; fontWeight?: 'bold' };
type Sheet = { name: string; rows: Cell[][]; columns: { width: number }[] };
type Agg = { key: string; lunch: number; dinner: number; days: number };

const B = (v: string | number): Cell => ({ value: v, fontWeight: 'bold' });
const pad = (n: number) => String(n).padStart(2, '0');

/** Monday of the ISO week that contains the date. */
const weekKey = (day: string) => {
  const d = new Date(`${day}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - dow);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};
const quarterKey = (day: string) => `${day.slice(0, 4)}-Q${Math.ceil(Number(day.slice(5, 7)) / 3)}`;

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

/** One table per period: daily, weekly, monthly, quarterly and yearly totals of the meals. */
function buildMealSheets(rows: MealRow[]): Sheet[] {
  const head = (first: string) => [B(first), B('Тушлик (соні)'), B('Кечки овқат (соні)'), B('Жами')];
  const table = (name: string, firstTitle: string, aggs: Agg[], label: (a: Agg) => string, extra?: (a: Agg) => Cell): Sheet => {
    const body = aggs.map((a) => [{ value: label(a) }, { value: a.lunch }, { value: a.dinner }, { value: a.lunch + a.dinner }, ...(extra ? [extra(a)] : [])] as Cell[]);
    const lunch = aggs.reduce((acc, a) => acc + a.lunch, 0);
    const dinner = aggs.reduce((acc, a) => acc + a.dinner, 0);
    const total = [B('ЖАМИ'), B(lunch), B(dinner), B(lunch + dinner)];
    const h = extra ? [...head(firstTitle), B('Кунлар')] : head(firstTitle);
    return { name, rows: [h, ...body, total], columns: [{ width: 18 }, { width: 18 }, { width: 22 }, { width: 14 }, { width: 10 }] };
  };
  const daily = rows.map((r) => ({ key: r.day, lunch: r.lunch, dinner: r.dinner, days: 1 }));
  return [
    table('Кунлик', 'Сана', daily, (a) => a.key),
    table('Ҳафталик', 'Ҳафта (душанба)', aggregate(rows, weekKey), (a) => a.key, (a) => ({ value: a.days })),
    table('Ойлик', 'Ой', aggregate(rows, (d) => d.slice(0, 7)), (a) => a.key, (a) => ({ value: a.days })),
    table('Чораклик', 'Чорак', aggregate(rows, quarterKey), (a) => a.key, (a) => ({ value: a.days })),
    table('Йиллик', 'Йил', aggregate(rows, (d) => d.slice(0, 4)), (a) => a.key, (a) => ({ value: a.days })),
  ];
}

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
    const all = await api<{ rows: MealRow[] }>('GET', '/meals/all');
    const sheets = buildMealSheets(all.rows);
    await writeXlsxFile(sheets.map((x) => x.rows) as never, {
      sheets: sheets.map((x) => x.name),
      columns: sheets.map((x) => x.columns) as never,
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
