import { useState } from 'react';
import writeXlsxFile from 'write-excel-file';
import { latinName } from '../filename';
import { api } from '../api';
import { ErrorLine, Empty, Field, Loaded, PageHead, useAction, useApp, useLoad } from '../ui';

type Kind = 'equipment' | 'tool' | 'issue';
type RentalRow = {
  id: number; kind: Kind; name: string; supplier: string; unit: string; quantity: number; daily_price: number;
  days: number; price: number; hours: number; start_date: string; amount: number; object_name: string | null;
  brigade: string; taken_by: string;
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
        <button className={`btn${tab === 'issue' ? ' primary' : ''}`} onClick={() => setTab('issue')}>Ички ходимлар</button>
      </div>
      {tab === 'issue' ? <IssueSection key="issue" /> : <RentalSection key={tab} kind={tab} />}
    </>
  );
}

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch] as string));

/** Ички ходимларга асбоб-анжом бериш: ким, қачон, қайси бригада олгани. Ариза шаклида чоп этилади. */
function IssueSection() {
  const q = useLoad(() => api<RentalList>('GET', '/rentals?kind=issue'), []);
  return <Loaded q={q}>{(list) => <IssueBody list={list} reload={q.reload} />}</Loaded>;
}

const readDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

/** Расмлар: ҳар бир ижара қаторига расм юклаш ва кўриш. */
function RowPhotos({ rentalId }: { rentalId: number }) {
  const q = useLoad(() => api<{ photos: { id: number; name: string }[] }>('GET', `/rentals/${rentalId}/photos`), [rentalId]);
  const act = useAction();
  const add = async (file: File) => {
    const data = await readDataUrl(file);
    await act.run(() => api('POST', `/rentals/${rentalId}/photos`, { name: file.name, data }));
    q.reload();
  };
  const remove = (id: number) => act.run(() => api('DELETE', `/rentals/photos/${id}`)).then(() => q.reload());
  const photos = q.data?.photos ?? [];
  return (
    <div>
      {photos.map((p) => (
        <span key={p.id} style={{ display: 'inline-block', marginRight: 4 }}>
          <a href={`/api/rentals/photos/${p.id}`} target="_blank" rel="noreferrer">
            <img src={`/api/rentals/photos/${p.id}`} alt={p.name} style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 4 }} />
          </a>
          <button className="btn" onClick={() => remove(p.id)} disabled={act.busy} style={{ padding: '0 4px' }}>×</button>
        </span>
      ))}
      <label className="btn" style={{ cursor: 'pointer' }}>
        + Расм
        <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void add(f);
        }} />
      </label>
      <ErrorLine text={act.error} />
    </div>
  );
}

function IssueBody({ list, reload }: { list: RentalList; reload: () => void }) {
  const act = useAction();
  const { user } = useApp();
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('');
  const [quantity, setQuantity] = useState('');
  const [brigade, setBrigade] = useState('');
  const [takenBy, setTakenBy] = useState('');
  const [date, setDate] = useState(today());
  const ready = !!name && !!quantity && !!brigade && !!takenBy && !!date;

  const add = () => act.run(() => api('POST', '/rentals', {
    kind: 'issue', name, unit, quantity, brigade, taken_by: takenBy, start_date: date,
  })).then(() => { setName(''); setUnit(''); setQuantity(''); setBrigade(''); setTakenBy(''); reload(); });
  const remove = (id: number) => act.run(() => api('DELETE', `/rentals/${id}`)).then(() => reload());

  /** Excel application to the director: the header, then the issued tools with brigade, date and taker. */
  const exportApplication = async () => {
    const title = (text: string, bold = true, align: 'left' | 'right' | 'center' = 'right') => [{ value: text, fontWeight: bold ? 'bold' as const : undefined, align, span: 8 }];
    const head = ['№', 'Номи', 'Ед. изм.', 'Сони', 'Бригада', 'Қачон олган', 'Ким олган', 'Имзо'].map((h) => ({ value: h, fontWeight: 'bold' as const }));
    const body = list.rows.map((r, i) => [
      { value: i + 1 }, { value: r.name }, { value: r.unit }, { value: r.quantity }, { value: r.brigade },
      { value: r.start_date }, { value: r.taken_by }, { value: '' },
    ]);
    const rows = [
      title('OOO Atlant Construction'),
      title('Директор Мустафин Р.Г.га'),
      title('АРИЗА', true, 'center'),
      [],
      head,
      ...body,
      [],
      title('Асбоб-анжом қайси бригададан олингани бўйича', false, 'left'),
      title(`Ижрочи: Омборчи ${user.name}`, false, 'left'),
    ];
    await writeXlsxFile(rows as never, {
      sheets: ['Ариза'],
      columns: [{ width: 6 }, { width: 32 }, { width: 12 }, { width: 10 }, { width: 22 }, { width: 14 }, { width: 24 }, { width: 14 }] as never,
      fileName: latinName('Ариза асбоб анжом бригада', 'xlsx'),
    });
  };

  const printApplication = () => {
    const w = window.open('', '_blank');
    if (!w) return;
    const rows = list.rows.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.name)}</td><td>${esc(r.unit)}</td>
      <td>${esc(r.quantity)}</td><td>${esc(r.brigade)}</td><td>${esc(r.start_date)}</td><td>${esc(r.taken_by)}</td>
      <td style="width:90px"></td></tr>`).join('');
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Ариза</title>
      <style>body{font-family:Arial,sans-serif;margin:24px}table{border-collapse:collapse;width:100%}
      td,th{border:1px solid #333;padding:6px;font-size:13px;text-align:left}h2{text-align:center}</style></head>
      <body><h2>Асбоб-анжом бериш учун ариза</h2>
      <table><thead><tr><th>№</th><th>Номи</th><th>Ед.</th><th>Сони</th><th>Бригада</th><th>Қачон олган</th><th>Ким олган</th><th>Имзо</th></tr></thead>
      <tbody>${rows}</tbody></table></body></html>`);
    w.document.close();
    w.print();
  };

  return (
    <>
      <form className="card form" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <div className="grid2">
          <Field label="Асбоб-анжом номи">
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Ед. изм.">
            <input value={unit} onChange={(e) => setUnit(e.target.value)} />
          </Field>
          <Field label="Сони">
            <input inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
          </Field>
          <Field label="Қайси бригада олган">
            <input value={brigade} onChange={(e) => setBrigade(e.target.value)} />
          </Field>
          <Field label="Ким олган (ходим)">
            <input value={takenBy} onChange={(e) => setTakenBy(e.target.value)} />
          </Field>
          <Field label="Қачон олган">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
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
        ) : (
          <table className="table">
            <thead>
              <tr><th>№</th><th>Номи</th><th>Ед.</th><th>Сони</th><th>Бригада</th><th>Қачон олган</th><th>Ким олган</th><th>Расм</th><th /></tr>
            </thead>
            <tbody>
              {list.rows.map((r, i) => (
                <tr key={r.id}>
                  <td>{i + 1}</td><td>{r.name}</td><td>{r.unit}</td><td>{r.quantity}</td><td>{r.brigade}</td>
                  <td>{r.start_date}</td><td>{r.taken_by}</td>
                  <td><RowPhotos rentalId={r.id} /></td>
                  <td><button className="btn" onClick={() => remove(r.id)} disabled={act.busy}>Ўчириш</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div style={{ marginTop: 8 }}>
          <button className="btn" onClick={printApplication} disabled={list.rows.length === 0}>Ариза шаклида чоп этиш</button>{' '}
          <button className="btn" onClick={() => void exportApplication()} disabled={list.rows.length === 0}>Ариза (Excel)</button>
        </div>
      </div>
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
              <tr><th>№</th><th>Объект</th><th>Номи</th><th>Поставщик</th><th>Ед.</th><th>Миқдор</th><th>1 кунлик нарх</th><th>Кун</th><th>Бошланган</th><th>Сумма</th><th>Расм</th><th /></tr>
            </thead>
            <tbody>
              {list.rows.map((r, i) => (
                <tr key={r.id}>
                  <td>{i + 1}</td><td>{r.object_name ?? '—'}</td><td>{r.name}</td><td>{r.supplier}</td><td>{r.unit}</td><td>{r.quantity}</td>
                  <td>{money(r.daily_price)}</td><td>{r.days}</td><td>{r.start_date}</td><td>{money(r.amount)}</td>
                  <td><RowPhotos rentalId={r.id} /></td>
                  <td><button className="btn" onClick={() => remove(r.id)} disabled={act.busy}>Ўчириш</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="table">
            <thead>
              <tr><th>№</th><th>Объект</th><th>Техника номи</th><th>Нархи (соатига)</th><th>Бошланган сана</th><th>Соат</th><th>Сумма</th><th>Расм</th><th /></tr>
            </thead>
            <tbody>
              {list.rows.map((r, i) => (
                <tr key={r.id}>
                  <td>{i + 1}</td><td>{r.object_name ?? '—'}</td><td>{r.name}</td><td>{money(r.price)}</td><td>{r.start_date}</td><td>{r.hours}</td>
                  <td>{money(r.amount)}</td>
                  <td><RowPhotos rentalId={r.id} /></td>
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
