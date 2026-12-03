import { useState } from 'react';
import type { Invoice, Receipt } from '../../shared/types';
import { api } from '../api';
import { Empty, fmtDate, fmtMoney, fmtQty, Loaded, PageHead, useApp, useLoad } from '../ui';

/** The receipts under one invoice number, opened from its row. */
function InvoiceLines({ no }: { no: string }) {
  const lines = useLoad(() => api<Receipt[]>('GET', `/invoices/lines?no=${encodeURIComponent(no)}`), [no]);
  return (
    <Loaded q={lines}>
      {(rows) => rows.length === 0 ? <Empty /> : (
        <table className="table">
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{fmtDate(r.date)}</td>
                <td>{r.name}</td>
                <td className="num">{fmtQty(r.qty)} {r.unit}</td>
                <td className="num">{fmtMoney(r.qty * (r.price ?? 0))}</td>
                <td>{r.object ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Loaded>
  );
}

/** Счёт-фактуры: the invoice numbers written on the receipts, with their totals. */
export function InvoicesPage() {
  const { t } = useApp();
  const [open, setOpen] = useState<string | null>(null);
  const list = useLoad(() => api<Invoice[]>('GET', '/invoices'), []);
  return (
    <>
      <PageHead title={t('invoices')} sub={t('invoices_sub')} />
      <Loaded q={list}>
        {(rows) => rows.length === 0 ? <p className="muted">{t('no_invoices')}</p> : (
          <div className="stack">
            {rows.map((inv) => (
              <div className="card" key={inv.no}>
                <button type="button" className="row-btn" onClick={() => setOpen(open === inv.no ? null : inv.no)}>
                  <strong>{inv.no}</strong>
                  <span className="muted"> {inv.supplier ?? ''} · {fmtDate(inv.first)}{inv.last !== inv.first ? ` – ${fmtDate(inv.last)}` : ''}</span>
                  <span className="num"> {inv.lines} · {fmtMoney(inv.sum)}</span>
                </button>
                {open === inv.no && (
                  <>
                    <h3>{t('invoice_lines')}</h3>
                    <InvoiceLines no={inv.no} />
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </Loaded>
    </>
  );
}
