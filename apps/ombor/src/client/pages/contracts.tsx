import { useState } from 'react';
import type { Contract, ContractDetail, ObjectFolder, Receipt } from '../../shared/types';
import type { Key } from '../i18n';
import { api } from '../api';
import { objectColor } from '../objcolor';
import { can, Empty, ErrorLine, Field, fmtDate, fmtMoney, fmtQty, fmtStamp, go, Icon, Loaded, PageHead, Suggest, today, useAction, useApp, useLoad } from '../ui';

/** A contract entered by hand: adding it, or changing one. */
function ContractForm({ contract, onDone }: { contract?: Contract; onDone: (saved: boolean) => void }) {
  const { t } = useApp();
  const [f, setF] = useState({
    number: contract?.number ?? '',
    date: contract?.date ?? today(),
    supplier: contract?.supplier ?? '',
    object_id: String(contract?.object_id ?? ''),
    amount: contract?.amount != null ? String(contract.amount) : '',
    note: contract?.note ?? '',
  });
  const suppliers = useLoad(() => api<{ name: string }[]>('GET', '/suppliers'), []);
  const objects = useLoad(() => api<ObjectFolder[]>('GET', '/objects'), []);
  const act = useAction();
  const save = () =>
    act.run(() => (contract ? api('PUT', `/contracts/${contract.id}`, f) : api('POST', '/contracts', f))).then((ok) => ok && onDone(true));
  return (
    <form className="card form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <h2 className="wide" style={{ margin: 0 }}>{t(contract ? 'edit_contract' : 'new_contract')}</h2>
      <Field label={t('contract_number')}>
        <input value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} required />
      </Field>
      <Field label={t('date')}>
        <input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} required />
      </Field>
      <Field label={t('supplier')}>
        <Suggest id="contract-suppliers" value={f.supplier} onChange={(v) => setF({ ...f, supplier: v })}
          options={(suppliers.data ?? []).map((s) => s.name)} />
      </Field>
      <Field label={t('object')}>
        <select value={f.object_id} onChange={(e) => setF({ ...f, object_id: e.target.value })}>
          <option value="" />
          {(objects.data ?? []).filter((o) => o.active || String(o.id) === f.object_id).map((o) => (
            <option key={o.id} value={o.id}>{o.name}</option>
          ))}
        </select>
      </Field>
      <Field label={`${t('contract_amount')}, ${t('sum_unit')}`}>
        <input inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
      </Field>
      <Field label={t('note')} wide>
        <input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
      </Field>
      <div className="wide">
        <ErrorLine text={act.error} />
        <div className="row" style={{ margin: 0 }}>
          <button className="btn primary" disabled={act.busy}>{t('save')}</button>
          <button type="button" className="btn" onClick={() => onDone(false)}>{t('cancel')}</button>
        </div>
      </div>
    </form>
  );
}

/** Contracts as folders by object (each object its own colour); open a folder to see its contracts. */
export function ContractsPage() {
  const { user, t } = useApp();
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const list = useLoad(() => api<Contract[]>('GET', '/contracts'), []);
  const mayWrite = can(user).contracts;

  const row = (c: Contract) => {
    const body = (
      <>
      <div className="line">
        <div>
          <div className="title">{c.number}</div>
          <div>{c.supplier ?? '—'}</div>
        </div>
        <small className="muted">{fmtDate(c.date)}</small>
      </div>
      <div className="meta">
        {c.object && <span>{c.object}</span>}
        {c.amount != null && <span>{t('contract_amount')}: {fmtMoney(c.amount)} {t('sum_unit')}</span>}
        <span>{t('contract_received')}: {fmtMoney(c.received_sum)} {t('sum_unit')} ({c.receipts})</span>
      </div>
      </>
    );
    // A number that exists only on receipts opens by its number; a contract opens by its id.
    return c.from_receipts
      ? <a key={`r-${c.number}`} href={`#/contracts/by-number?number=${encodeURIComponent(c.number)}`}>{body}</a>
      : <a key={c.id} href={`#/contracts/${c.id}`}>{body}</a>;
  };

  return (
    <>
      <PageHead title={t('contracts')} sub={t('contracts_sub')}>
        {mayWrite && !adding && (
          <button className="btn primary" onClick={() => setAdding(true)}><Icon name="plus" size={18} /> {t('new_contract')}</button>
        )}
      </PageHead>
      {adding && <ContractForm onDone={(saved) => { setAdding(false); if (saved) list.reload(); }} />}
      <div className="card">
        <div className="search">
          <Icon name="search" size={18} />
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t('search_contracts')} aria-label={t('search')} />
        </div>
      </div>
      <Loaded q={list}>
        {(rows) => {
          const s = text.trim().toLowerCase();
          // With a search, every matching contract is listed, whatever the folder.
          if (s) {
            const found = rows.filter((c) => [c.number, c.supplier, c.object].some((v) => (v ?? '').toLowerCase().includes(s)));
            return found.length === 0 ? <Empty /> : <div className="card flush list">{found.map(row)}</div>;
          }
          // Every contract is visible: one coloured folder per object, its contracts listed under it.
          const groups = new Map<string, { id: number | null; name: string; items: Contract[] }>();
          for (const c of rows) {
            const key = c.object_id == null ? 'none' : String(c.object_id);
            const g = groups.get(key) ?? { id: c.object_id, name: c.object ?? t('no_object'), items: [] };
            g.items.push(c);
            groups.set(key, g);
          }
          if (groups.size === 0) return <Empty />;
          return (
            <>
              {[...groups.entries()].map(([key, g]) => {
                const col = objectColor(g.id);
                return (
                  <section key={key} style={{ marginBottom: 14 }}>
                    <div className="folder" style={{ padding: '10px 14px', marginBottom: 8, ...(col ? { background: col.bg, borderColor: col.edge, borderLeftWidth: 6 } : {}) }}>
                      <Icon name="folder" size={22} /> <b style={{ display: 'inline', margin: 0, fontSize: 15 }}>{g.name}</b>{' '}
                      <small className="muted">{g.items.length} {t('contracts_n')}</small>
                    </div>
                    <div className="card flush list" style={col ? { background: col.bg } : undefined}>{g.items.map(row)}</div>
                  </section>
                );
              })}
            </>
          );
        }}
      </Loaded>
      {user.role === 'admin' && <ContractLog />}
    </>
  );
}

interface LogRow {
  id: number;
  number: string;
  action: 'create' | 'edit' | 'delete';
  changes: string;
  created_at: string;
  user: string | null;
}

const FIELD_KEY: Record<string, Key> = {
  number: 'contract_number', date: 'date', supplier: 'supplier', object: 'object', amount: 'contract_amount', note: 'note',
};

/** Who created, changed and deleted contracts: shown to the head of the warehouse only. */
function ContractLog() {
  const { t } = useApp();
  const q = useLoad(() => api<LogRow[]>('GET', '/contracts/log'), []);
  const shown = (v: unknown) => (v == null || v === '' ? '—' : typeof v === 'number' ? fmtMoney(v) : String(v));
  return (
    <>
      <h2>{t('contracts_log')}</h2>
      <Loaded q={q}>
        {(rows) => rows.length === 0 ? <Empty /> : (
          <div className="card flush list">
            {rows.map((k) => (
              <div key={k.id}>
                <div className="line">
                  <b>{k.number}</b>
                  <span className={`pill ${k.action === 'delete' ? 'p-rejected' : 's-approved'}`}>
                    {t(k.action === 'create' ? 'act_create' : k.action === 'edit' ? 'act_edit' : 'act_delete')}
                  </span>
                </div>
                <div className="meta">
                  <span>{fmtStamp(k.created_at, true)}</span>
                  {k.user && <span>{k.user}</span>}
                </div>
                {k.action !== 'create' && (
                  <ul className="changes">
                    {Object.entries(JSON.parse(k.changes) as Record<string, [unknown, unknown]>).map(([f, [a, b]]) => (
                      <li key={f}>
                        <span className="muted">{FIELD_KEY[f] ? t(FIELD_KEY[f]) : f}:</span> {shown(a)} → <b>{shown(b)}</b>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}
      </Loaded>
    </>
  );
}

/** One contract: its details, and the receipts that belong to it. */
export function ContractPage({ id, number }: { id?: number; number?: string }) {
  const { user, t } = useApp();
  const q = useLoad(
    () => api<ContractDetail>('GET', id ? `/contracts/${id}` : `/contracts/by-number?number=${encodeURIComponent(number ?? '')}`),
    [id, number],
  );
  const [editing, setEditing] = useState(false);
  const act = useAction();
  const mayWrite = can(user).contracts;
  const remove = (c: ContractDetail) =>
    confirm(t('confirm_delete')) && act.run(() => api('DELETE', `/contracts/${c.id}`)).then((ok) => ok && go('/contracts'));
  return (
    <Loaded q={q}>
      {(c) => (
        <>
          <PageHead back="/contracts" title={c.number} sub={[c.supplier, c.object].filter(Boolean).join(' · ')}>
            <span className="muted">{fmtDate(c.date)}</span>
          </PageHead>
          <div className="card">
            <p>{t('positions')}: <b>{c.lines.length}</b></p>
            <p>{t('contract_amount')}: <b>{c.amount != null ? `${fmtMoney(c.amount)} ${t('sum_unit')}` : '—'}</b></p>
            <p>
              {t('contract_received')}: <b>{fmtMoney(c.received_sum)} {t('sum_unit')}</b>{' '}
              <span className="muted">({c.receipts} {t('records')})</span>
            </p>
            {c.note && <p className="muted" style={{ marginTop: 4 }}>{c.note}</p>}
            {mayWrite && c.id > 0 && (
              <div className="row">
                {!editing && <button className="btn" onClick={() => setEditing(true)}><Icon name="edit" size={18} /> {t('edit')}</button>}
                {can(user).contractDelete && (
                  <button className="btn danger" disabled={act.busy} onClick={() => remove(c)}>
                    <Icon name="trash" size={18} /> {t('delete')}
                  </button>
                )}
              </div>
            )}
            <ErrorLine text={act.error} />
          </div>
          {editing && <ContractForm contract={c} onDone={(saved) => { setEditing(false); if (saved) q.reload(); }} />}
          <h2>{t('contract_lines')}</h2>
          {c.lines.length === 0 ? <Empty /> : (
            <div className="card flush">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>{t('name')}</th><th>{t('date')}</th><th className="num">{t('qty')}</th>
                    <th className="num">{t('price')}</th><th className="num">{t('sum')}</th><th>{t('object')}</th>
                  </tr>
                </thead>
                <tbody>
                  {c.lines.map((x: Receipt) => (
                    <tr key={x.id}>
                      <td className="main-cell">{x.name}</td>
                      <td data-l={t('date')} className="nowrap">{fmtDate(x.date)}</td>
                      <td data-l={t('qty')} className="num">{fmtQty(x.qty)} {x.unit}</td>
                      <td data-l={t('price')} className="num">
                        {x.price ? fmtMoney(x.price) : <span className="muted">{t('no_price')}</span>}
                      </td>
                      <td data-l={t('sum')} className="num"><b>{x.price ? fmtMoney(x.qty * x.price) : ''}</b></td>
                      <td data-l={t('object')}>{x.object}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </Loaded>
  );
}
