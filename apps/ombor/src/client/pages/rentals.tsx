import { useState } from 'react';
import { api } from '../api';
import { ErrorLine, Empty, Field, Loaded, PageHead, useAction, useLoad } from '../ui';

type Kind = 'equipment' | 'tool';
type RentalRow = {
  id: number; kind: Kind; name: string; supplier: string; unit: string; quantity: number; daily_price: number;
  days: number; price: number; hours: number; start_date: string; amount: number; object_name: string | null;
};
type RentalList = { rows: RentalRow[]; total: number };
type ReportGroup = { object: string; lines: RentalRow[]; total: number };
type ObjectRow = { id: number; name: string; active: number };

const money = (n: number) => n.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
const today = () => new Date().toISOString().slice(0, 10);

/** Ижара: техника ва асбоб-анжом алоҳида бўлимларда, ҳар бир қатор объектга боғланади. */
export function RentalsPage() {
  const [tab, setTab] = useState<Kind>('equipment');
  return (
    <>
      <PageHead title="Ижара ҳисоби" sub="Техника ва асбоб-анжом алоҳида ҳисобланади" />
      <div className="card" style={{ display: 'flex', gap: 8 }}>
        <button className={`btn${tab === 'equipment' ? ' primary' : ''}`} onClick={() => setTab('equipment')}>Техника</button>
        <button className={`btn${tab === 'tool' ? ' primary' : ''}`} onClick={() => setTab('tool')}>Асбоб-анжом</button>
      </div>
      <RentalSection key={tab} kind={tab} />
    </>
  );
}

function RentalSection({ kind }: { kind: Kind }) {
  const q = useLoad(() => api<RentalList>('GET', `/rentals?kind=${kind}`), [kind]);
  const objects = useLoad(() => api<ObjectRow[]>('GET', '/objects'), []);
  return (
    <Loaded q={q}>
      {(list) => (
        <Loaded q={objects}>
          {(objs) => <RentalBody kind={kind} list={list} objects={objs.filter((o) => o.active)} reload={q.reload} />}
        </Loaded>
      )}
    </Loaded>
  );
}

function RentalBody({ kind, list, objects, reload }: { kind: Kind; list: RentalList; objects: ObjectRow[]; reload: () => void }) {
  const act = useAction();
  const [name, setName] = useState('');
  const [objectId, setObjectId] = useState('');
  const [supplier, setSupplier] = useState('');
  const [unit, setUnit] = useState('');
  const [quantity, setQuantity] = useState('');
  const [dailyPrice, setDailyPrice] = useState('');
  const [days, setDays] = useState('');
  const [price, setPrice] = useState('');
  const [hours, setHours] = useState('');
  const [startDate, setStartDate] = useState(today());
  const [report, setReport] = useState<{ groups: ReportGroup[]; total: number } | null>(null);
  const tool = kind === 'tool';

  const body = tool
    ? { kind, name, object_id: objectId, supplier, unit, quantity, daily_price: dailyPrice, days, start_date: startDate }
    : { kind, name, object_id: objectId, price, hours, start_date: startDate };
  const ready = !!objectId && (tool ? !!name && !!quantity && !!dailyPrice && !!days : !!name && !!price && !!hours);

  const add = () => act.run(() => api('POST', '/rentals', body)).then(() => {
    setName(''); setSupplier(''); setUnit(''); setQuantity(''); setDailyPrice(''); setDays(''); setPrice(''); setHours('');
    reload();
  });
  const remove = (id: number) => act.run(() => api('DELETE', `/rentals/${id}`)).then(() => reload());
  const showReport = () => api<{ groups: ReportGroup[]; total: number }>('GET', `/rentals/report?kind=${kind}`)
    .then((r) => setReport(r))
    .catch(() => setReport(null));

  return (
    <>
      <form className="card form" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <div className="grid2">
          <Field label="Объект (ким ишлатяпти)">
            <select value={objectId} onChange={(e) => setObjectId(e.target.value)}>
              <option value="">— танланг —</option>
              {objects.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </Field>
          <Field label={tool ? 'Асбоб-анжом номи' : 'Техника номи'}>
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          {tool && (
            <Field label="Поставщик">
              <input value={supplier} onChange={(e) => setSupplier(e.target.value)} />
            </Field>
          )}
          {tool && (
            <Field label="Ед. изм. (ком, шт)">
              <input value={unit} onChange={(e) => setUnit(e.target.value)} />
            </Field>
          )}
          {tool && (
            <Field label="Миқдор">
              <input inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            </Field>
          )}
          {tool && (
            <Field label="1 донанинг 1 кунлик нархи">
              <input inputMode="decimal" value={dailyPrice} onChange={(e) => setDailyPrice(e.target.value)} />
            </Field>
          )}
          {tool && (
            <Field label="Неча кун">
              <input inputMode="decimal" value={days} onChange={(e) => setDays(e.target.value)} />
            </Field>
          )}
          {!tool && (
            <Field label="Нархи (соатига)">
              <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
            </Field>
          )}
          {!tool && (
            <Field label="Неча соат ишлаган">
              <input inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} />
            </Field>
          )}
          <Field label="Қайси кундан бошланган">
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </Field>
        </div>
        <div className="wide">
          <ErrorLine text={act.error} />
          <button className="btn primary" type="submit" disabled={act.busy || !ready}>Қўшиш</button>
        </div>
      </form>

      <div className="card">
        {list.rows.length === 0 ? (
          <Empty />
        ) : tool ? (
          <table className="table">
            <thead>
              <tr><th>№</th><th>Объект</th><th>Номи</th><th>Поставщик</th><th>Ед.</th><th>Миқдор</th><th>1 кунлик нарх</th><th>Кун</th><th>Бошланган</th><th>Сумма</th><th /></tr>
            </thead>
            <tbody>
              {list.rows.map((r, i) => (
                <tr key={r.id}>
                  <td>{i + 1}</td><td>{r.object_name ?? '—'}</td><td>{r.name}</td><td>{r.supplier}</td><td>{r.unit}</td><td>{r.quantity}</td>
                  <td>{money(r.daily_price)}</td><td>{r.days}</td><td>{r.start_date}</td><td>{money(r.amount)}</td>
                  <td><button className="btn" onClick={() => remove(r.id)} disabled={act.busy}>Ўчириш</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="table">
            <thead>
              <tr><th>№</th><th>Объект</th><th>Техника номи</th><th>Нархи (соатига)</th><th>Бошланган сана</th><th>Соат</th><th>Сумма</th><th /></tr>
            </thead>
            <tbody>
              {list.rows.map((r, i) => (
                <tr key={r.id}>
                  <td>{i + 1}</td><td>{r.object_name ?? '—'}</td><td>{r.name}</td><td>{money(r.price)}</td><td>{r.start_date}</td><td>{r.hours}</td>
                  <td>{money(r.amount)}</td>
                  <td><button className="btn" onClick={() => remove(r.id)} disabled={act.busy}>Ўчириш</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {list.rows.length > 0 && <div style={{ marginTop: 8 }}><b>Жами: {money(list.total)}</b></div>}
      </div>

      <div className="card">
        <button className="btn" onClick={() => void showReport()}>Ҳисобот: ким нима ишлатяпти</button>
        {report && (
          report.groups.length === 0 ? <Empty /> : (
            <div style={{ marginTop: 8 }}>
              {report.groups.map((g) => (
                <div key={g.object} style={{ marginBottom: 12 }}>
                  <b>{g.object}</b> — {g.lines.length} та қатор, сумма: {money(g.total)}
                  <ul>
                    {g.lines.map((l) => (
                      <li key={l.id}>{l.name}{tool ? ` — ${l.quantity} ${l.unit}, ${l.days} кун` : ` — ${l.hours} соат`}: {money(l.amount)}</li>
                    ))}
                  </ul>
                </div>
              ))}
              <b>Жами: {money(report.total)}</b>
            </div>
          )
        )}
      </div>
    </>
  );
}
