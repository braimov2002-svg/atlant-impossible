import { useState } from 'react';
import { api } from '../api';
import { ErrorLine, Empty, Field, Loaded, PageHead, useAction, useLoad } from '../ui';

type RentalRow = { id: number; name: string; price: number; start_date: string; hours: number; amount: number };
type RentalList = { rows: RentalRow[]; total: number };

const money = (n: number) => n.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
const today = () => new Date().toISOString().slice(0, 10);

/** Equipment and tools ledger: name, price per hour, the day the work started and the hours it ran. */
export function RentalsPage() {
  const q = useLoad(() => api<RentalList>('GET', '/rentals'), []);
  return <Loaded q={q}>{(list) => <RentalsBody list={list} reload={q.reload} />}</Loaded>;
}

function RentalsBody({ list, reload }: { list: RentalList; reload: () => void }) {
  const act = useAction();
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [startDate, setStartDate] = useState(today());
  const [hours, setHours] = useState('');

  const add = () => act.run(() => api('POST', '/rentals', { name, price, start_date: startDate, hours })).then(() => {
    setName(''); setPrice(''); setHours('');
    reload();
  });
  const remove = (id: number) => act.run(() => api('DELETE', `/rentals/${id}`)).then(() => reload());

  return (
    <>
      <PageHead title="Ижара ҳисоби" sub="Техника ва асбоб-анжом: нарх, бошланган сана, ишлаган соат" />
      <form className="card form" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <div className="grid2">
          <Field label="Техника номи">
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Нархи (соатига)">
            <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
          </Field>
          <Field label="Қайси кундан бошланган">
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </Field>
          <Field label="Неча соат ишлаган">
            <input inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} />
          </Field>
        </div>
        <div className="wide">
          <ErrorLine text={act.error} />
          <button className="btn primary" type="submit" disabled={act.busy || !name || !price || !hours}>Қўшиш</button>
        </div>
      </form>

      <div className="card">
        {list.rows.length === 0 ? (
          <Empty />
        ) : (
          <table className="table">
            <thead>
              <tr><th>№</th><th>Техника номи</th><th>Нархи</th><th>Бошланган сана</th><th>Соат</th><th>Сумма</th><th /></tr>
            </thead>
            <tbody>
              {list.rows.map((r, i) => (
                <tr key={r.id}>
                  <td>{i + 1}</td>
                  <td>{r.name}</td>
                  <td>{money(r.price)}</td>
                  <td>{r.start_date}</td>
                  <td>{r.hours}</td>
                  <td>{money(r.amount)}</td>
                  <td><button className="btn" onClick={() => remove(r.id)} disabled={act.busy}>Ўчириш</button></td>
                </tr>
              ))}
              <tr><td colSpan={5}><b>Жами</b></td><td><b>{money(list.total)}</b></td><td /></tr>
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
