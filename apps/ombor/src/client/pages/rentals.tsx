import { useState } from 'react';
import writeXlsxFile from 'write-excel-file';
import { latinName } from '../filename';
import { api } from '../api';
import { ErrorLine, Empty, Field, Loaded, PageHead, useAction, useApp, useLoad } from '../ui';

type Kind = 'equipment' | 'tool' | 'issue';
type RentalRow = {
  id: number; kind: Kind; name: string; supplier: string; unit: string; quantity: number; daily_price: number;
  days: number; price: number; hours: number; start_date: string; amount: number; object_name: string | null;
  object_id: number | null; brigade: string; taken_by: string;
};
type RentalList = { rows: RentalRow[]; total: number };
type ReportGroup = { object: string; lines: RentalRow[]; total: number };
type ObjectRow = { id: number; name: string; active: number };

const money = (n: number) => n.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
const today = () => new Date().toISOString().slice(0, 10);

/** Ижара: техника ва асбоб-анжом алоҳида бўлимларда, ҳар бир қатор объектга боғланади. */
/** Month closing for the rentals section: a closed month changes only as logged corrections. */
function RentalMonth() {
  const { user } = useApp();
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const act = useAction();
  const q = useLoad(() => api<{ closed: boolean; rows: Record<string, unknown>[] }>('GET', `/rentals/month-status?month=${month}`), [month]);
  const setClosed = (close: boolean) => {
    if (close && !window.confirm(`${month} ойини ёпасизми?`)) return;
    void act.run(() => api('POST', close ? '/rentals/month-close' : '/rentals/month-open', { month })).then(() => q.reload());
  };
  return (
    <div className="card form">
      <Field label="Ой">
        <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
      </Field>
      <Loaded q={q}>
        {(data) => (
          <>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <b>{data.closed ? `${month} ойи ёпилган` : `${month} ойи очиқ`}</b>
              {!data.closed && <button className="btn" disabled={act.busy} onClick={() => setClosed(true)}>Ойни ёпиш</button>}
              {data.closed && (user.role === 'boss' || user.role === 'admin') && (
                <button className="btn" disabled={act.busy} onClick={() => setClosed(false)}>Ойни очиш</button>
              )}
            </div>
            <ErrorLine text={act.error} />
            {data.rows.length > 0 && (
              <table className="table" style={{ marginTop: 8 }}>
                <thead><tr><th>Амал</th><th>Сабаб</th><th>Ким</th><th>Қачон</th></tr></thead>
                <tbody>
                  {data.rows.map((r, i) => (
                    <tr key={i}><td>{String(r.action)}</td><td>{String(r.reason)}</td><td>{String(r.by_user)}</td><td>{String(r.at)}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        )}
      </Loaded>
    </div>
  );
}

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
      <RentalMonth />
      {tab === 'issue' ? <IssueSection key="issue" /> : <RentalSection key={tab} kind={tab} />}
    </>
  );
}

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch] as string));

/** Ички ходимларга асбоб-анжом бериш: ким, қачон, қайси бригада олгани. Ариза шаклида чоп этилади. */
function IssueSection() {
  const q = useLoad(() => api<RentalList>('GET', '/rentals?kind=issue'), []);
  return <Loaded q={q}>{(list) => (
    <>
      <IssueBody list={list} reload={q.reload} />
      <CorrectionPanel kind="issue" rows={list.rows} objects={[]} reload={q.reload} />
    </>
  )}</Loaded>;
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

type ReadRow = { name: string; supplier: string | null; unit: string | null; quantity: number; daily_price: number | null; start_date: string | null; days: string; object_id: string };

/** Арендага олинган буюмлар: акт расмини юклаш, ёзилган қаторларни ўқиш, текшириб сақлаш. */
function ActReader({ objects, reload }: { objects: ObjectRow[]; reload: () => void }) {
  const act = useAction();
  const [rows, setRows] = useState<ReadRow[] | null>(null);
  const read = async (file: File) => {
    const data = await readDataUrl(file);
    let res: { rows: any[] } = { rows: [] };
    await act.run(async () => { res = await api<{ rows: any[] }>('POST', '/rentals/read', { data }); });
    setRows((res.rows ?? []).map((r) => ({
      name: r.name ?? '', supplier: r.supplier, unit: r.unit, quantity: Number(r.quantity) || 0,
      daily_price: r.daily_price, start_date: r.start_date, days: '', object_id: '',
    })));
  };
  const addManual = () => setRows((rs) => [...(rs ?? []), { name: '', supplier: '', unit: '', quantity: 0, daily_price: null, start_date: null, days: '', object_id: '' }]);
  const set = (i: number, patch: Partial<ReadRow>) => setRows((rs) => rs && rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const save = async () => {
    if (!rows) return;
    for (const r of rows) {
      await act.run(() => api('POST', '/rentals', {
        kind: 'tool', name: r.name, object_id: r.object_id, supplier: r.supplier ?? '', unit: r.unit ?? '',
        quantity: r.quantity, daily_price: r.daily_price ?? 0, days: r.days, start_date: r.start_date ?? today(),
      }));
    }
    setRows(null);
    reload();
  };
  const ready = !!rows && rows.length > 0 && rows.every((r) => r.object_id && Number(r.days) > 0 && Number(r.daily_price) > 0);
  return (
    <div className="card">
      <label className="btn" style={{ cursor: 'pointer' }}>
        Акт расмидан ўқиш
        <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void read(f);
        }} />
      </label>
      <button className="btn" style={{ marginLeft: 8 }} onClick={addManual}>+ Қўлда киритиш</button>
      <ErrorLine text={act.error} />
      {rows && (
        <div style={{ marginTop: 12 }}>
          <table className="table">
            <thead>
              <tr><th>Номи</th><th>Поставщик</th><th>Ед.</th><th>Миқдор</th><th>Нарх (текшириш)</th><th>Кун</th><th>Объект</th></tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td><input value={r.name} onChange={(e) => set(i, { name: e.target.value })} /></td>
                  <td><input value={r.supplier ?? ''} onChange={(e) => set(i, { supplier: e.target.value })} /></td>
                  <td><input value={r.unit ?? ''} onChange={(e) => set(i, { unit: e.target.value })} /></td>
                  <td><input inputMode="decimal" value={r.quantity || ''} onChange={(e) => set(i, { quantity: Number(e.target.value) || 0 })} /></td>
                  <td><input inputMode="decimal" value={r.daily_price ?? ''} onChange={(e) => set(i, { daily_price: Number(e.target.value) || null })} /></td>
                  <td><input inputMode="decimal" value={r.days} onChange={(e) => set(i, { days: e.target.value })} /></td>
                  <td>
                    <select value={r.object_id} onChange={(e) => set(i, { object_id: e.target.value })}>
                      <option value="">— танланг —</option>
                      {objects.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button className="btn primary" onClick={() => void save()} disabled={act.busy || !ready}>Сақлаш</button>
        </div>
      )}
    </div>
  );
}

/** Тузатиш: мавжуд ижара қаторини танлаб, майдонларини ўзгартириш. */
function CorrectionPanel({ kind, rows, objects, reload }: { kind: Kind | 'issue'; rows: RentalRow[]; objects: ObjectRow[]; reload: () => void }) {
  const act = useAction();
  const [id, setId] = useState('');
  const [f, setF] = useState<Record<string, string>>({});
  const row = rows.find((r) => String(r.id) === id);
  const pick = (v: string) => {
    setId(v);
    const r = rows.find((x) => String(x.id) === v);
    if (!r) return;
    setF({
      name: r.name, supplier: r.supplier, unit: r.unit, quantity: String(r.quantity), daily_price: String(r.daily_price),
      days: String(r.days), price: String(r.price), hours: String(r.hours), start_date: r.start_date,
      object_id: r.object_id != null ? String(r.object_id) : '', brigade: r.brigade, taken_by: r.taken_by,
    });
  };
  const save = () => act.run(() => api('PUT', `/rentals/${id}`, { ...f, kind, object_id: f.object_id || null })).then((ok) => { if (ok) { setId(''); reload(); } });
  if (rows.length === 0) return null;
  const field = (k: string, label: string) => (
    <Field label={label}><input value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>
  );
  return (
    <div className="card form">
      <b>Тузатиш (корректировка)</b>
      <Field label="Қаторни танланг">
        <select value={id} onChange={(e) => pick(e.target.value)}>
          <option value="">— танланг —</option>
          {rows.map((r) => <option key={r.id} value={r.id}>{r.name} — {r.start_date}</option>)}
        </select>
      </Field>
      {row && (
        <div className="grid2">
          {field('name', 'Номи')}
          {kind !== 'issue' && (
            <Field label="Объект">
              <select value={f.object_id ?? ''} onChange={(e) => setF({ ...f, object_id: e.target.value })}>
                <option value="">— танланг —</option>
                {objects.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </Field>
          )}
          {kind === 'tool' && field('supplier', 'Поставщик')}
          {kind !== 'equipment' && field('unit', 'Ед. изм.')}
          {kind !== 'equipment' && field('quantity', 'Миқдор')}
          {kind === 'tool' && field('daily_price', '1 кунлик нарх')}
          {kind === 'tool' && field('days', 'Неча кун')}
          {kind === 'equipment' && field('price', 'Нархи (соатига)')}
          {kind === 'equipment' && field('hours', 'Неча соат')}
          {kind === 'issue' && field('brigade', 'Бригада')}
          {kind === 'issue' && field('taken_by', 'Ким олган')}
          {field('start_date', 'Сана (YYYY-MM-DD)')}
          <div className="wide">
            <ErrorLine text={act.error} />
            <button className="btn primary" onClick={() => void save()} disabled={act.busy}>Тузатишни сақлаш</button>
          </div>
        </div>
      )}
    </div>
  );
}

type ToolSummaryRow = { id: number; name: string; object_name: string | null; received: number; returned: number; remaining: number; daily_price: number; start_date: string; amount: number };
type ReturnRead = { name: string; quantity: number; return_date: string | null };

/** Қайтариш: топшириш актини расмдан ўқиш ва ҳар бир асбоб бўйича ҳисобот (кирим, топширилган, қолдиқ, сумма). */
function ReturnSection({ tools }: { tools: RentalRow[] }) {
  const act = useAction();
  const summary = useLoad(() => api<{ rows: ToolSummaryRow[]; total: number; today: string }>('GET', '/rentals/tools/summary'), []);
  const [rows, setRows] = useState<(ReturnRead & { line: string })[] | null>(null);
  const read = async (file: File) => {
    const data = await readDataUrl(file);
    let res: { rows: ReturnRead[] } = { rows: [] };
    await act.run(async () => { res = await api<{ rows: ReturnRead[] }>('POST', '/rentals/returns/read', { data }); });
    setRows((res.rows ?? []).map((r) => {
      const match = tools.find((t) => t.name.trim().toLowerCase() === r.name.trim().toLowerCase())
        ?? tools.find((t) => r.name.toLowerCase().includes(t.name.trim().toLowerCase()));
      return { ...r, line: match ? String(match.id) : '' };
    }));
  };
  const save = async () => {
    if (!rows) return;
    for (const r of rows) {
      await act.run(() => api('POST', `/rentals/${r.line}/returns`, { quantity: r.quantity, return_date: r.return_date ?? today() }));
    }
    setRows(null);
    summary.reload();
  };
  const ready = !!rows && rows.length > 0 && rows.every((r) => r.line && r.return_date);
  return (
    <div className="card">
      <b>Қайтариш (топшириш акти)</b>
      <div style={{ marginTop: 8 }}>
        <label className="btn" style={{ cursor: 'pointer' }}>
          Топшириш актини расмдан ўқиш
          <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void read(f);
          }} />
        </label>
      </div>
      <ErrorLine text={act.error} />
      {rows && (
        <div style={{ marginTop: 12 }}>
          <table className="table">
            <thead><tr><th>Ўқилган номи</th><th>Миқдор</th><th>Қайтарилган сана</th><th>Асбоб-анжом</th></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td>{r.name}</td>
                  <td><input inputMode="decimal" value={r.quantity} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, quantity: Number(e.target.value) || 0 } : x)))} /></td>
                  <td><input type="date" value={r.return_date ?? ''} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, return_date: e.target.value } : x)))} /></td>
                  <td>
                    <select value={r.line} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, line: e.target.value } : x)))}>
                      <option value="">— танланг —</option>
                      {tools.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button className="btn primary" onClick={() => void save()} disabled={act.busy || !ready}>Сақлаш</button>
        </div>
      )}
      {summary.data && summary.data.rows.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <table className="table">
            <thead><tr><th>Объект</th><th>Асбоб-анжом</th><th>Кирим</th><th>Топширилган</th><th>Қолдиқ</th><th>Қабул қилинган</th><th>Сумма</th></tr></thead>
            <tbody>
              {summary.data.rows.map((r) => (
                <tr key={r.id}>
                  <td>{r.object_name ?? '—'}</td><td>{r.name}</td><td>{r.received}</td><td>{r.returned}</td>
                  <td>{r.remaining}</td><td>{r.start_date}</td><td>{money(r.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ marginTop: 6 }}><b>Жами: {money(summary.data.total)}</b> <span>(қолдиқ {summary.data.today} гача ҳисобланган)</span></div>
        </div>
      )}
    </div>
  );
}

/** Давр бўйича ҳисобот: кунлик, ойлик, чоракли ёки йиллик. */
function PeriodReport({ kind }: { kind: Kind }) {
  const [period, setPeriod] = useState<'day' | 'month' | 'quarter' | 'year'>('month');
  const q = useLoad(() => api<{ period: string; groups: { period: string; lines: number; hours: number; total: number }[]; total: number }>(
    'GET', `/rentals/periods?kind=${kind}&period=${period}`), [kind, period]);
  const names = { day: 'Кунлик', month: 'Ойлик', quarter: 'Чоракли', year: 'Йиллик' } as const;
  return (
    <div className="card">
      <b>{kind === 'equipment' ? 'Техника' : 'Асбоб-анжом'}: {names[period].toLowerCase()} ҳисобот</b>
      <div style={{ display: 'flex', gap: 8, margin: '8px 0' }}>
        {(Object.keys(names) as (keyof typeof names)[]).map((p) => (
          <button key={p} className={`btn${period === p ? ' primary' : ''}`} onClick={() => setPeriod(p)}>{names[p]}</button>
        ))}
      </div>
      <Loaded q={q}>
        {(data) => data.groups.length === 0 ? <Empty /> : (
          <table className="table">
            <thead>
              <tr><th>Давр</th><th>Қаторлар</th>{kind === 'equipment' && <th>Соат</th>}<th>Сумма</th></tr>
            </thead>
            <tbody>
              {data.groups.map((g) => (
                <tr key={g.period}>
                  <td>{g.period}</td><td>{g.lines}</td>{kind === 'equipment' && <td>{g.hours}</td>}<td>{money(g.total)}</td>
                </tr>
              ))}
              <tr><td><b>Жами</b></td><td /> {kind === 'equipment' && <td />}<td><b>{money(data.total)}</b></td></tr>
            </tbody>
          </table>
        )}
      </Loaded>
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
          {(objs) => (
            <>
              <RentalBody kind={kind} list={list} objects={objs.filter((o) => o.active)} reload={q.reload} />
              {kind === 'tool' && <ActReader objects={objs.filter((o) => o.active)} reload={q.reload} />}
              {kind === 'tool' && <ReturnSection tools={list.rows} />}
              <CorrectionPanel kind={kind} rows={list.rows} objects={objs.filter((o) => o.active)} reload={q.reload} />
              <PeriodReport kind={kind} />
            </>
          )}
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
                  <b>{g.object}</b> — {g.lines.length} та қатор{tool ? '' : `, жами соат: ${g.lines.reduce((acc, l) => acc + l.hours, 0)}`}, сумма: {money(g.total)}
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
