import { useState } from 'react';
import type { Account, Machine, Meter } from '../../shared/types';
import { api } from '../api';
import { AddButton, ErrorLine, Field, Icon, Loaded, PageHead, fmtQty, has, toNum, useAction, useApp, useLoad } from '../ui';

type Driver = { id: number; name: string; position?: string };

function MachineForm({ m, drivers, onDone }: { m?: Machine; drivers: Driver[]; onDone: (saved: boolean) => void }) {
  const { t } = useApp();
  const [f, setF] = useState({
    name: m?.name ?? '', plate: m?.plate ?? '', meter: (m?.meter ?? 'hours') as Meter,
    norm: m?.norm === null || m?.norm === undefined ? '' : String(m.norm),
    start_meter: m?.start_meter === null || m?.start_meter === undefined ? '' : String(m.start_meter), active: m ? !!m.active : true,
  });
  const [chosen, setChosen] = useState<Set<number>>(() => new Set(m?.drivers.map((d) => d.id) ?? []));
  const act = useAction();
  // Drivers already on the machine stay listed even when the full list is not available.
  const list: Driver[] = [...drivers, ...(m?.drivers ?? []).filter((d) => !drivers.some((x) => x.id === d.id))];
  const save = () =>
    act.run(() => {
      const body = { ...f, norm: toNum(f.norm), start_meter: toNum(f.start_meter), driver_ids: [...chosen] };
      return m ? api('PATCH', `/machines/${m.id}`, body) : api('POST', '/machines', body);
    }).then((ok) => ok && onDone(true));
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <form className="card form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <Field label={t('name')}><input name="name" value={f.name} onChange={set('name')} required /></Field>
      <Field label={t('plate')}><input value={f.plate} onChange={set('plate')} /></Field>
      <Field label={t('meter')}>
        <select value={f.meter} onChange={set('meter')}>
          <option value="hours">{t('meter_hours')}</option>
          <option value="km">{t('meter_km')}</option>
        </select>
      </Field>
      <Field label={`${t('norm')}, ${t(f.meter === 'km' ? 'norm_km' : 'norm_hours')}`}>
        <input inputMode="decimal" value={f.norm} onChange={set('norm')} />
      </Field>
      <Field label={t('start_meter')}><input inputMode="decimal" value={f.start_meter} onChange={set('start_meter')} /></Field>
      {m && (
        <label className="toggle">
          <input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />
          <span>{t('active')}</span>
        </label>
      )}
      <fieldset className="wide rights">
        <legend>{t('drivers')}</legend>
        <div className="toggles">
          {list.map((d) => (
            <label key={d.id} className="toggle">
              <input type="checkbox" checked={chosen.has(d.id)} onChange={() => {
                const next = new Set(chosen);
                if (next.has(d.id)) next.delete(d.id); else next.add(d.id);
                setChosen(next);
              }} />
              <span>{d.name}{d.position ? <small className="muted"> · {d.position}</small> : null}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="wide">
        <ErrorLine text={act.error} />
        <div className="row">
          <button className="btn primary" disabled={act.busy}>{t('save')}</button>
          <button type="button" className="btn" onClick={() => onDone(false)}>{t('cancel')}</button>
        </div>
      </div>
    </form>
  );
}

/** Machines with their meter, norm and drivers. */
export function MachinesPage() {
  const { t, user } = useApp();
  const q = useLoad(async () => {
    const machines = await api<Machine[]>('GET', '/machines');
    const people = has(user, 'users') ? await api<Account[]>('GET', '/users').catch(() => []) : [];
    const drivers: Driver[] = people.filter((p) => p.role === 'driver' && p.active).map(({ id, name, position }) => ({ id, name, position }));
    return { machines, drivers };
  }, []);
  const [editing, setEditing] = useState<Machine | 'new' | null>(null);
  const done = (saved: boolean) => { setEditing(null); if (saved) q.reload(); };
  return (
    <>
      <PageHead title={t('machines')} sub={t('machines_sub')}>
        {!editing && <AddButton show={has(user, 'machines')} onClick={() => setEditing('new')} />}
      </PageHead>
      <Loaded q={q}>
        {({ machines, drivers }) => (
          <>
            {editing && <MachineForm key={editing === 'new' ? 'new' : editing.id} m={editing === 'new' ? undefined : editing} drivers={drivers} onDone={done} />}
            {machines.length === 0 ? <p className="muted center pad">{t('empty')}</p> : (
              <div className="grid">
                {machines.map((m) => (
                  <div key={m.id} className={`card tile${m.active ? '' : ' off'}`}>
                    <div className="line">
                      <div>
                        <b className="title">{m.name}</b>
                        {m.plate && <div className="plate">{m.plate}</div>}
                      </div>
                      {has(user, 'machines') && (
                        <button className="iconbtn" aria-label={`${t('edit')}: ${m.name}`} onClick={() => { setEditing(m); window.scrollTo(0, 0); }}>
                          <Icon name="edit" size={18} />
                        </button>
                      )}
                    </div>
                    <div className="meta">
                      <span className="tag">{t(m.meter === 'km' ? 'meter_km' : 'meter_hours')}</span>
                      {m.norm !== null && <span>{t('norm')}: {fmtQty(m.norm)} {t(m.meter === 'km' ? 'norm_km' : 'norm_hours')}</span>}
                      {!m.active && <span className="tag">{t('disabled')}</span>}
                    </div>
                    <p className="meta">
                      <Icon name="users" size={16} /> {m.drivers.length ? m.drivers.map((d) => d.name).join(', ') : t('no_drivers')}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </Loaded>
    </>
  );
}
