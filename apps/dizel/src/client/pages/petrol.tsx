import { useState } from 'react';
import { api } from '../api';
import { saveExcel } from '../excel';
import { ExcelButton } from './reports';
import { ErrorLine, Field, Icon, Loaded, PageHead, fmtDate, fmtQty, has, toNum, today, useAction, useApp, useLoad } from '../ui';

export interface Car {
  id: number; name: string; plate: string; owner: string; card: string; month_limit: number; active: number;
  used: number; left: number; last_date: string | null; last_qty: number | null;
}
interface Fill { id: number; car_id: number; date: string; qty: number; note: string; car: string; plate: string; owner: string; by: string | null }

const carLabel = (c: { name: string; plate: string; owner: string }) => [c.name, c.plate, c.owner].filter(Boolean).join(' · ');

/** Petrol by fuel card for personal cars: each car's monthly limit, what is used, what is left, the last fill. */
export function PetrolPage() {
  const { t, user } = useApp();
  const [month, setMonth] = useState(today().slice(0, 7));
  const cars = useLoad(() => api<Car[]>('GET', `/cars?month=${month}`), [month]);
  const fills = useLoad(() => api<Fill[]>('GET', `/petrol?month=${month}`), [month]);
  const [adding, setAdding] = useState(false);
  const reload = () => { cars.reload(); fills.reload(); };
  const writer = has(user, 'issue');
  const manager = writer || has(user, 'machines');
  const excel = async (cs: Car[], fs: Fill[]) => {
    await saveExcel(`Benzin_${month}`, `${t('petrol')} — ${month}`,
      [t('car'), t('plate'), t('owner'), t('card_no'), t('month_limit'), t('used_month'), t('left_month'), t('last_fill')],
      [
        ...cs.map((c) => [c.name, c.plate, c.owner, c.card, c.month_limit, c.used, c.left, c.last_date ? `${fmtDate(c.last_date)} — ${fmtQty(c.last_qty)} л` : '']),
        [], [t('petrol_list')], [t('date'), t('car'), t('plate'), t('owner'), t('qty'), t('note')],
        ...fs.map((f) => [fmtDate(f.date), f.car, f.plate, f.owner, f.qty, f.note]),
      ],
      [22, 14, 22, 16, 12, 12, 12, 22]);
  };
  return (
    <>
      <PageHead back="/" title={t('petrol')} sub={t('petrol_sub')} />
      <div className="card filters row">
        <Field label={t('month')}><input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></Field>
        {manager && !adding && <button className="btn" onClick={() => setAdding(true)}><Icon name="plus" size={18} /> {t('car_add')}</button>}
      </div>
      {adding && <CarForm onDone={(saved) => { setAdding(false); if (saved) reload(); }} />}
      <Loaded q={cars}>
        {(cs) => (
          <>
            {writer && cs.some((c) => c.active) && <FillForm cars={cs.filter((c) => c.active)} onSaved={reload} />}
            <h2 className="section">{t('cars')}</h2>
            {cs.length === 0 ? <p className="muted center pad">{t('no_cars')}</p> : (
              <div className="grid cars">
                {cs.map((c) => <CarCard key={c.id} car={c} canEdit={manager} onSaved={reload} />)}
              </div>
            )}
            <Loaded q={fills}>
              {(fs) => (
                <>
                  <h2 className="section">{t('petrol_list')}</h2>
                  {fs.length === 0 ? <p className="muted center pad">{t('empty')}</p> : (
                    <div className="card flush list">
                      {fs.map((f) => (
                        <div key={f.id} className="line">
                          <span><b>{carLabel({ ...f, name: f.car })}</b><br /><small className="muted">{fmtDate(f.date)}{f.note && ` · ${f.note}`}{f.by && ` · ${f.by}`}</small></span>
                          <span className="right">
                            <b>{fmtQty(f.qty)} л</b>
                            {has(user, 'corrections') && <DeleteFill id={f.id} onDone={reload} />}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  <ExcelButton onClick={() => excel(cs, fs)} />
                </>
              )}
            </Loaded>
          </>
        )}
      </Loaded>
    </>
  );
}

function CarCard({ car: c, canEdit, onSaved }: { car: Car; canEdit: boolean; onSaved: () => void }) {
  const { t } = useApp();
  const [edit, setEdit] = useState(false);
  if (edit) return <CarForm car={c} onDone={(saved) => { setEdit(false); if (saved) onSaved(); }} />;
  const over = c.left < 0;
  const pct = c.month_limit > 0 ? Math.min(100, (c.used / c.month_limit) * 100) : 100;
  return (
    <article className={`card car${over ? ' over' : ''}${c.active ? '' : ' off'}`}>
      <header className="entry-head">
        <b><Icon name="pump" size={18} /> {c.name}</b>
        {canEdit && <button className="iconbtn" title={t('edit')} onClick={() => setEdit(true)}><Icon name="edit" size={16} /></button>}
      </header>
      <p className="muted small">{[c.plate, c.owner, c.card && `${t('card_no')}: ${c.card}`].filter(Boolean).join(' · ')}</p>
      <div className="meter-bar"><span style={{ width: `${pct}%` }} /></div>
      <dl className="stock-moves">
        <div><dt>{t('limit_short')}</dt><dd>{fmtQty(c.month_limit)}</dd></div>
        <div><dt>{t('used_month')}</dt><dd>{fmtQty(c.used)}</dd></div>
        <div><dt>{t('left_month')}</dt><dd className={over ? 'neg' : ''}>{fmtQty(c.left)}</dd></div>
      </dl>
      {over && <p className="warn small-warn"><Icon name="warn" size={16} /> {t('over_limit')}</p>}
      <p className="small">{t('last_fill')}: {c.last_date ? <b>{fmtDate(c.last_date)} — {fmtQty(c.last_qty)} л</b> : <span className="muted">{t('no_fill')}</span>}</p>
    </article>
  );
}

function CarForm({ car, onDone }: { car?: Car; onDone: (saved: boolean) => void }) {
  const { t } = useApp();
  const [f, setF] = useState({
    name: car?.name ?? '', plate: car?.plate ?? '', owner: car?.owner ?? '', card: car?.card ?? '',
    month_limit: String(car?.month_limit ?? 200), active: car ? !!car.active : true,
  });
  const act = useAction();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = () => act.run(() => api(car ? 'PATCH' : 'POST', car ? `/cars/${car.id}` : '/cars', { ...f, month_limit: toNum(f.month_limit) }))
    .then((ok) => ok && onDone(true));
  return (
    <form className="card form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <Field label={t('car_name')}><input name="car_name" value={f.name} onChange={set('name')} required autoFocus /></Field>
      <Field label={t('plate')}><input name="plate" value={f.plate} onChange={set('plate')} /></Field>
      <Field label={t('owner')}><input name="owner" value={f.owner} onChange={set('owner')} /></Field>
      <Field label={t('card_no')}><input name="card" value={f.card} onChange={set('card')} /></Field>
      <Field label={t('month_limit')}><input name="month_limit" inputMode="decimal" value={f.month_limit} onChange={set('month_limit')} required /></Field>
      {car && (
        <label className="toggle"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> {t('active')}</label>
      )}
      <ErrorLine text={act.error} />
      <div className="row">
        <button className="btn primary" disabled={act.busy}>{t('save')}</button>
        <button type="button" className="btn" onClick={() => onDone(false)}>{t('cancel')}</button>
      </div>
    </form>
  );
}

function FillForm({ cars, onSaved }: { cars: Car[]; onSaved: () => void }) {
  const { t } = useApp();
  const blank = { car_id: cars.length === 1 ? String(cars[0].id) : '', date: today(), qty: '', note: '' };
  const [f, setF] = useState(blank);
  const [done, setDone] = useState<{ text: string; over: boolean } | null>(null);
  const act = useAction();
  const car = cars.find((c) => String(c.id) === f.car_id);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => { setDone(null); setF({ ...f, [k]: e.target.value }); };
  const save = () => act.run(async () => {
    const r = await api<{ left: number; over: boolean }>('POST', '/petrol', { car_id: Number(f.car_id), date: f.date, qty: toNum(f.qty), note: f.note });
    setDone({ text: `${t('petrol_done')}: ${car?.name ?? ''} — ${f.qty} л · ${t('left_month')}: ${fmtQty(r.left)} л`, over: r.over });
  }).then((ok) => { if (ok) { setF({ ...blank, date: f.date }); onSaved(); } });
  return (
    <>
      <h2 className="section">{t('petrol_form')}</h2>
      <form className="card form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label={t('car')} wide>
          <select name="car_id" value={f.car_id} onChange={set('car_id')} required>
            <option value="">{t('choose')}</option>
            {cars.map((c) => <option key={c.id} value={c.id}>{carLabel(c)}</option>)}
          </select>
        </Field>
        {car && (
          <p className={`small ${car.left <= 0 ? 'warn small-warn' : 'muted'}`}>
            {t('month_limit')}: {fmtQty(car.month_limit)} · {t('used_month')}: {fmtQty(car.used)} · {t('left_month')}: <b>{fmtQty(car.left)} л</b>
            {car.last_date && <> · {t('last_fill')}: {fmtDate(car.last_date)} — {fmtQty(car.last_qty)} л</>}
          </p>
        )}
        <Field label={t('date')}><input type="date" name="date" value={f.date} onChange={set('date')} required /></Field>
        <Field label={`${t('qty')}, л`}><input name="qty" inputMode="decimal" value={f.qty} onChange={set('qty')} required /></Field>
        <Field label={t('note')} wide><input name="note" value={f.note} onChange={set('note')} /></Field>
        <ErrorLine text={act.error} />
        {done && <p className={done.over ? 'warn' : 'ok'}>{done.over && <><Icon name="warn" size={16} /> {t('over_limit_warn')}. </>}{done.text}</p>}
        <button className="btn primary big-btn" disabled={act.busy}>{t('save_big')}</button>
      </form>
    </>
  );
}

function DeleteFill({ id, onDone }: { id: number; onDone: () => void }) {
  const { t } = useApp();
  const act = useAction();
  return (
    <button className="iconbtn" title={t('remove')} disabled={act.busy}
      onClick={() => { if (confirm(t('delete_confirm'))) void act.run(() => api('DELETE', `/petrol/${id}`)).then((ok) => ok && onDone()); }}>
      <Icon name="trash" size={16} />
    </button>
  );
}
