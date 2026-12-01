import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { RequestDetail } from '../../shared/types';
import { api } from '../api';
import { ErrorLine, Icon, Loaded, PageHead, useAction, useApp, useLoad } from '../ui';
import { FormSheet } from './request-detail';

const pdf = () => import('../pdf');
const shareable = typeof navigator.canShare === 'function';
const SHEET_WIDTH = 1000;

/**
 * The finished request in the company's form: what a person sees right after
 * making a request, with the PDF one tap away.
 */
export function RequestReadyPage({ id, fresh }: { id: number; fresh: boolean }) {
  const { t } = useApp();
  const q = useLoad(() => api<RequestDetail>('GET', `/requests/${id}`), [id]);
  const act = useAction();
  const box = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ scale: 1, height: 0 });

  // Scale the page-wide form down to the width of the screen.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const scale = Math.min(1, el.clientWidth / SHEET_WIDTH);
      const sheet = el.firstElementChild as HTMLElement | null;
      setFit({ scale, height: sheet ? sheet.offsetHeight * scale : 0 });
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [q.data]);

  // Straight after saving, the PDF downloads by itself (once).
  const sent = useRef(false);
  useEffect(() => {
    if (!fresh || !q.data || sent.current) return;
    sent.current = true;
    void act.run(async () => (await pdf()).downloadRequestPdf(id, t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fresh, q.data]);

  return (
    <Loaded q={q}>
      {(r) => (
        <>
          <div className="no-print">
            <PageHead back={`/requests/${id}`} title={t('ready_form')} sub={t('ready_form_sub')}>
              <button className="btn accent" disabled={act.busy} onClick={() => act.run(async () => (await pdf()).downloadRequestPdf(id, t))}>
                <Icon name="download" size={18} /> {t('pdf')}
              </button>
              {shareable && (
                <button className="btn" disabled={act.busy} onClick={() => act.run(async () => (await pdf()).shareRequestPdf(id, t))}>
                  <Icon name="share" size={18} /> {t('share')}
                </button>
              )}
              <button className="btn" onClick={() => window.print()}><Icon name="print" size={18} /> {t('print')}</button>
            </PageHead>
            {fresh && <p className="ok">{t('saved_request')}: {r.number}</p>}
            <ErrorLine text={act.error} />
          </div>
          <div className="sheet-view" ref={box} style={{ height: fit.height || undefined }}>
            <div style={{ transform: `scale(${fit.scale})`, transformOrigin: 'top left', width: SHEET_WIDTH }}>
              <FormSheet r={r} />
            </div>
          </div>
          <p className="no-print">
            <a className="btn" href={`#/requests/${id}`}><Icon name="list" size={18} /> {t('open_request')}</a>
          </p>
        </>
      )}
    </Loaded>
  );
}
