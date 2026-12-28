import { useEffect, useState } from 'react';
import writeXlsxFile from 'write-excel-file';
import { api } from '../api';
import { latinName } from '../filename';
import { ErrorLine, Field, Loaded, PageHead, useAction, useApp, useLoad } from '../ui';

type MealRow = { day: string; lunch: number; dinner: number };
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
  const daily = rows.map((r) => ({ key: r.day, lunch: r.lunch, dinner: r.dinner, days: 1 }));
  return [
    table('Кунлик', 'Сана', daily, (a) => a.key, false),
    table('Ҳафталик', 'Ҳафта (душанба)', aggregate(rows, weekKey), (a) => a.key, true),
    table('Ойлик', 'Ой', aggregate(rows, (d) => d.slice(0, 7)), (a) => a.key, true),
    table('Чораклик', 'Чорак', aggregate(rows, quarterKey), (a) => a.key, true),
    table('Йиллик', 'Йил', aggregate(rows, (d) => d.slice(0, 4)), (a) => a.key, true),
  ];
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
        const save = (day: string, lunch: number, dinner: number) => {
          let body: Record<string, unknown> = { object_id: objectId, lunch, dinner };
          if (closed) {
            const reason = window.prompt('Тузатиш сабабини ёзинг:', '');
            if (!reason || !reason.trim()) return;
            body = { ...body, correction: true, reason: reason.trim() };
          }
          void act.run(() => api('PUT', `/meals/${day}`, body)).then(() => q.reload());
        };
        const exportExcel = async () => {
          const all = await api<{ rows: MealRow[] }>('GET', `/meals/all?object_id=${objectId}`);
          const sheets = buildMealSheets(all.rows);
          await writeXlsxFile(sheets.map((x) => x.rows) as never, {
            sheets: sheets.map((x) => x.name),
            columns: sheets.map((x) => x.columns) as never,
            fileName: latinName(`Ovqat hisobi ${objectName} ${month}`, 'xlsx'),
          });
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
                <tr><th>Сана</th><th>Тушлик</th><th>Кечки овқат</th><th>Кун жами</th></tr>
              </thead>
              <tbody>
                {days.map((d) => {
                  const r = byDay.get(d);
                  return (
                    <DayRow
                      key={`${objectId}-${d}-${r?.lunch ?? 0}-${r?.dinner ?? 0}-${fix}`}
                      day={d}
                      lunch={r?.lunch ?? 0}
                      dinner={r?.dinner ?? 0}
                      editable={editable}
                      busy={act.busy}
                      onSave={save}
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
    await writeXlsxFile(rows as never, {
      sheets: ['Объектлар'],
      columns: [{ width: 30 }, { width: 18 }, { width: 22 }, { width: 14 }, { width: 10 }] as never,
      fileName: latinName(`Ovqat hisobi objektlar ${month}`, 'xlsx'),
    });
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

function DayRow({ day, lunch, dinner, editable, busy, onSave }: {
  day: string; lunch: number; dinner: number; editable: boolean; busy: boolean;
  onSave: (day: string, lunch: number, dinner: number) => void;
}) {
  const [l, setL] = useState(String(lunch || ''));
  const [d, setD] = useState(String(dinner || ''));
  useEffect(() => { setL(String(lunch || '')); setD(String(dinner || '')); }, [lunch, dinner]);
  const dirty = Number(l || 0) !== lunch || Number(d || 0) !== dinner;
  return (
    <tr>
      <td>{day.slice(8)}</td>
      <td>{editable ? <input inputMode="numeric" value={l} onChange={(e) => setL(e.target.value.replace(/\D/g, ''))} style={{ width: 90 }} /> : lunch}</td>
      <td>{editable ? <input inputMode="numeric" value={d} onChange={(e) => setD(e.target.value.replace(/\D/g, ''))} style={{ width: 90 }} /> : dinner}</td>
      <td>
        {Number(l || 0) + Number(d || 0)}
        {editable && dirty && (
          <button className="btn" style={{ marginLeft: 8 }} disabled={busy} onClick={() => onSave(day, Number(l || 0), Number(d || 0))}>Сақлаш</button>
        )}
      </td>
    </tr>
  );
}
