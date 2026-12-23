// The question before a step that cannot be taken back. It stands until the server has answered.
import type { AppDetail, MarkChange } from '../../shared/types';
import { api } from '../api';
import { useApp } from '../context';
import { Sheet } from '../ui/float';
import { Btn, ErrorLine } from '../ui/kit';
import { useChange } from './change';
import { Programme } from './panel';
import { isOut } from './when';
import { useWords } from './words';

/** What each of them asks of the server, and the status it leads to. */
const STEPS = {
  accept: { run: (id: number) => api('POST', `/applications/${id}/offer`, { accept: true }), to: 'enrolled' },
  decline: { run: (id: number) => api('POST', `/applications/${id}/offer`, { accept: false }), to: 'declined' },
  withdraw: { run: (id: number) => api('POST', `/applications/${id}/withdraw`), to: 'withdrawn' },
  drop: { run: (id: number) => api('DELETE', `/applications/${id}`), to: '' },
  back: { run: (id: number) => api('POST', `/applications/${id}/mark`, { from: 'sent', to: 'back' } satisfies MarkChange), to: '' },
};
export type Step = keyof typeof STEPS;

export function Sure({ a, step, onClose, onDone }: { a: AppDetail; step: Step; onClose: () => void; onDone: (to: string) => Promise<void> }) {
  const t = useWords()(a);
  const { online } = useApp();
  const { busy, error, change } = useChange();
  const act = () => change(async () => {
    await STEPS[step].run(a.id);
    await onDone(STEPS[step].to);
  });
  return (
    <Sheet
      title={t(`${step}_q`)} onClose={onClose}
      foot={<><Btn kind="line" onClick={onClose}>{t(step === 'accept' || step === 'decline' ? `${step}_no` : 'keep')}</Btn><Btn kind={step === 'accept' || step === 'back' ? 'main' : 'danger'} busy={busy} disabled={!online} onClick={() => void act()}>{t(`${step}_yes`)}</Btn></>}
    >
      <div className="stack g20">
        <div className="ap-head"><Programme a={a} uni /></div>
        <p>{t(step === 'withdraw' && isOut(a) ? 'withdraw_out' : `${step}_text`)}</p>
        <ErrorLine error={error} />
        {!online && <p className="muted">{t('online_only')}</p>}
      </div>
    </Sheet>
  );
}
