import { useEffect, useState, type FormEvent } from 'react';
import type { Entry, Machine, Obj, Product } from '../../shared/types';
import { api, qs, upload } from '../api';
import {
  ErrorLine, Field, Icon, Loaded, PageHead, StatusBadge, fmtDate, fmtQty, productName, toNum, today, useAction, useApp, useLoad,
} from '../ui';

type Refs = { machines: Machine[]; products: Product[]; objects: Obj[] };
type Extra = { product_id: string; qty: string };

/** The driver's whole app: one form for the day and his latest entries below it. */
export function DriverPage() {
  const { t } = useApp();
  const refs = useLoad<Refs>(async () => {
    const [machines, products, objects] = await Promise.all([
      api<Machine[]>('GET', '/machines'), api<Product[]>('GET', '/products'), api<Obj[]>('GET', '/objects'),
    ]);
    return { machines, products: products.filter((p) => p.active), objects: objects.filter((o) => o.active) };
  }, []);
  const mine = useLoad(() => api<Entry[]>('GET', '/entries?limit=20'), []);
  return (
    <>
      <PageHead title={t('driver_title')} />
      <Loaded q={refs}>
        {(r) => (r.machines.length ? <DayForm refs={r} onSaved={mine.reload} /> : <div className="card"><p>{t('no_machine')}</p></div>)}
      </Loaded>
      <h2>{t('my_entries')}</h2>
      <Loaded q={mine}>{(rows) => <MyEntries rows={rows} onChange={mine.reload} />}</Loaded>
    </>
  );
}

function DayForm({ refs, onSaved }: { refs: Refs; onSaved: () => void }) {
  const { t, lang } = useApp();
  const fuel = refs.products.find((p) => p.kind === 'fuel');
  const oils = refs.products.filter((p) => p.kind === 'oil');
  const blank = { meter_end: '', hours: '', qty: '', note: '' };
  const [f, setF] = useState({
    machine_id: String(refs.machines[0].id), date: today(),
    object_id: localStorage.getItem('dizel_object') ?? '', meter_start: '', ...blank,
  });
  const [extras, setExtras] = useState<Extra[]>([]);
  const [photo, setPhoto] = useState<File | null>(null);
  const [issued, setIssued] = useState<{ product_id: number; qty: number }[]>([]);
  const [notice, setNotice] = useState<'' | 'saved' | 'flagged'>('');
  const [round, setRound] = useState(0);
  const act = useAction();
  const machine = refs.machines.find((m) => String(m.id) === f.machine_id) ?? refs.machines[0];
  const km = machine.meter === 'km';
  // On an hour meter the worked hours are the meter's difference; the server fills them in the same way.
  const ms = toNum(f.meter_start), me = toNum(f.meter_end);
  const autoHours = !km && ms !== null && me !== null && me >= ms ? Math.round((me - ms) * 100) / 100 : null;
  const issuedFuel = issued.find((i) => i.product_id === fuel?.id)?.qty ?? 0;

  // The start reading and what the warehouse already gave him today come from the server.
  useEffect(() => {
    let live = true;
    api('GET', `/entries/prefill${qs({ machine_id: f.machine_id, date: f.date })}`).then((p) => {
      if (!live) return;
      setF((x) => ({ ...x, meter_start: p.meter_start === null ? '' : String(p.meter_start) }));
      setIssued(p.issued);
    }, () => {});
    return () => { live = false; };
  }, [f.machine_id, f.date, round]);

  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setNotice('');
    void act.run(async () => {
      if (!fuel) throw new Error('not_found');
      const res = await api<{ ids: number[]; flagged: number }>('POST', '/entries/batch', {
        main: {
          product_id: fuel.id, date: f.date, machine_id: Number(f.machine_id), object_id: f.object_id ? Number(f.object_id) : null,
          meter_start: toNum(f.meter_start), meter_end: toNum(f.meter_end), hours: toNum(f.hours),
          // Fuel the warehouse already wrote for him today is not written a second time.
          qty: issuedFuel > 0 ? 0 : toNum(f.qty) ?? 0, note: f.note,
        },
        extras: extras.filter((x) => x.product_id && toNum(x.qty)).map((x) => ({ product_id: Number(x.product_id), qty: toNum(x.qty) })),
      });
      if (photo) await upload(`/photos/entry/${res.ids[0]}`, photo);
      if (f.object_id) localStorage.setItem('dizel_object', f.object_id);
      setF((x) => ({ ...x, ...blank }));
      setExtras([]);
      setPhoto(null);
      setNotice(res.flagged ? 'flagged' : 'saved');
      setRound((n) => n + 1);
      onSaved();
    });
  };

  return (
    <form className="card form driver-form" onSubmit={submit}>
      <Field label={t('machine')}>
        <select name="machine_id" value={f.machine_id} onChange={set('machine_id')}>
          {refs.machines.map((m) => <option key={m.id} value={m.id}>{m.name}{m.plate ? ` · ${m.plate}` : ''}</option>)}
        </select>
      </Field>
      <Field label={t('date')}>
        <input name="date" type="date" value={f.date} max={today()} onChange={set('date')} required />
      </Field>
      <Field label={t('object')} wide>
        <select name="object_id" value={f.object_id} onChange={set('object_id')}>
          <option value="">{t('choose')}</option>
          {refs.objects.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      </Field>
      <Field label={t(km ? 'start_km' : 'start_hours')}>
        <input name="meter_start" inputMode="decimal" value={f.meter_start} onChange={set('meter_start')} />
      </Field>
      <Field label={t(km ? 'end_km' : 'end_hours')}>
        <input name="meter_end" inputMode="decimal" value={f.meter_end} onChange={set('meter_end')} />
      </Field>
      <Field label={t('hours')} hint={autoHours !== null && f.hours === '' ? t('hours_auto') : undefined}>
        <input name="hours" inputMode="decimal" value={f.hours} onChange={set('hours')}
          placeholder={autoHours !== null ? String(autoHours) : undefined} />
      </Field>
      <Field label={t('fuel_taken')} hint={issuedFuel > 0 ? t('issued_today') : undefined}>
        {issuedFuel > 0
          ? <input name="qty" value={fmtQty(issuedFuel)} readOnly className="readonly" />
          : <input name="qty" inputMode="decimal" value={f.qty} onChange={set('qty')} />}
      </Field>

      {issued.filter((i) => i.product_id !== fuel?.id).map((i) => {
        const p = refs.products.find((x) => x.id === i.product_id);
        return p ? <p key={i.product_id} className="muted wide">{productName(p, lang)}: {fmtQty(i.qty)} {p.unit} — {t('issued_today')}</p> : null;
      })}

      {extras.map((x, i) => (
        <div className="extra wide" key={i}>
          <select aria-label={t('oil')} value={x.product_id} onChange={(e) => setExtras(extras.map((y, j) => (j === i ? { ...y, product_id: e.target.value } : y)))}>
            <option value="">{t('oil')}</option>
            {oils.map((o) => <option key={o.id} value={o.id}>{productName(o, lang)}</option>)}
          </select>
          <input aria-label={t('qty')} inputMode="decimal" placeholder={t('qty')} value={x.qty}
            onChange={(e) => setExtras(extras.map((y, j) => (j === i ? { ...y, qty: e.target.value } : y)))} />
          <button type="button" className="iconbtn" aria-label={t('remove')} onClick={() => setExtras(extras.filter((_, j) => j !== i))}>
            <Icon name="x" size={18} />
          </button>
        </div>
      ))}
      {oils.length > 0 && (
        <button type="button" className="btn wide" onClick={() => setExtras([...extras, { product_id: String(oils[0].id), qty: '' }])}>{t('add_oil')}</button>
      )}

      <Field label={t('note')} wide>
        <textarea name="note" value={f.note} onChange={set('note')} rows={2} />
      </Field>
      <label className="btn wide photo-btn">
        <Icon name="camera" size={18} /> {photo ? photo.name : t('add_photo')}
        <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
      </label>
      <div className="wide">
        <ErrorLine text={act.error} />
        {notice === 'flagged' && <p className="warn" role="status"><Icon name="warn" size={18} /> {t('flagged_note')}</p>}
        {notice === 'saved' && <p className="ok" role="status">{t('sent_for_approval')}</p>}
        <button type="submit" className="btn primary big-btn" disabled={act.busy}>{t('save_big')}</button>
      </div>
    </form>
  );
}

function MyEntries({ rows, onChange }: { rows: Entry[]; onChange: () => void }) {
  const { t, lang } = useApp();
  const act = useAction();
  if (!rows.length) return <p className="muted center pad">{t('empty')}</p>;
  return (
    <div className="card flush list my-entries">
      {rows.map((e) => (
        <div key={e.id} className="entry">
          <div className="line">
            <div>
              <b>{fmtDate(e.date)} · {e.machine ?? e.recipient}</b>
              <div className="meta">
                <span>{lang === 'ru' && e.product_ru ? e.product_ru : e.product}: <b>{fmtQty(e.qty)} {e.unit}</b></span>
                {e.hours !== null && <span>{t('hours')}: {fmtQty(e.hours)}</span>}
                {e.meter_end !== null && <span>{fmtQty(e.meter_start)} → {fmtQty(e.meter_end)}</span>}
                {e.object && <span>{e.object}</span>}
                {e.flagged ? <span className="tag warn-tag">{t('flagged')}</span> : null}
              </div>
              {e.status === 'rejected' && e.reject_reason && <p className="err small">{e.reject_reason}</p>}
            </div>
            <div className="col-end">
              <StatusBadge status={e.status} />
              {e.status === 'pending' && e.kind === 'driver' && (
                <button className="iconbtn" aria-label={t('delete_entry')} disabled={act.busy}
                  onClick={() => act.run(() => api('DELETE', `/entries/${e.id}`)).then(onChange)}>
                  <Icon name="trash" size={18} />
                </button>
              )}
            </div>
          </div>
        </div>
      ))}
      <ErrorLine text={act.error} />
    </div>
  );
}
