// What passes between the student and a university that deals with them directly, written down by themselves: POST /applications/:id/mark.
import { useId, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { addDays, tashkentToday } from '../../shared/dates';
import type { Mark } from '../../shared/status';
import type { AppDetail, MarkChange } from '../../shared/types';
import { api, ApiError } from '../api';
import { useApp, useErrorText } from '../context';
import { Sheet, useUnsaved } from '../ui/float';
import { Btn, DateField, ErrorLine, Input, stopAtWrong } from '../ui/kit';
import { useChange } from './change';
import { Programme } from './panel';
import { forgetTicks } from './ticks';
import { wasSent } from './when';
import { useWords } from './words';

export function useMark(a: AppDetail, onDone: (to: Mark) => Promise<void>) {
  const { change, ...state } = useChange();
  const mark = (to: Mark, more: Omit<Partial<MarkChange>, 'from' | 'to'> = {}) => change(async () => {
    await api('POST', `/applications/${a.id}/mark`, { from: a.status, to, ...more } satisfies MarkChange);
    // Nobody copies its details any more.
    if (to === 'sent') forgetTicks(`steps ${a.id}`, `typed ${a.id}`);
    await onDone(to);
  });
  return { ...state, mark };
}

interface SheetProps { a: AppDetail; onClose: () => void; onDone: (to: Mark) => Promise<void> }

/** `children` hears whether somebody wanted to save already: before that, nothing is called wrong. */
function Form({ a, title, yes, dirty, busy, error, onClose, onSave, children }: {
  a: AppDetail; title: string; yes: string; dirty: boolean; busy: boolean; error: unknown; onClose: () => void; onSave: () => void; children: (tried: boolean) => ReactNode;
}) {
  const t = useWords()(a);
  const id = useId();
  const { online } = useApp();
  const [tried, setTried] = useState(false);
  const free = useUnsaved(dirty);
  const close = async () => {
    if (await free()) onClose();
  };
  return (
    <Sheet
      title={title} onClose={() => void close()}
      foot={<><Btn kind="line" onClick={() => void close()}>{t('cancel')}</Btn><Btn type="submit" form={id} icon="check" busy={busy} disabled={!online}>{yes}</Btn></>}
    >
      <form
        id={id} className="stack g20" noValidate
        onSubmit={(e) => {
          e.preventDefault();
          flushSync(() => setTried(true));
          if (!stopAtWrong(e.currentTarget)) onSave();
        }}
      >
        <div className="ap-head"><Programme a={a} uni /></div>
        {children(tried)}
        <ErrorLine error={error} />
        {!online && <p className="muted">{t('online_only')}</p>}
      </form>
    </Sheet>
  );
}

/** «I have submitted it»: when, and under which number. */
export function SentSheet({ a, onClose, onDone }: SheetProps) {
  const t = useWords()(a);
  const say = useErrorText();
  const { busy, error, mark } = useMark(a, onDone);
  const today = tashkentToday();
  const [day, setDay] = useState(today);
  const [number, setNumber] = useState(a.number);
  const wrong = !day || day > today || day < addDays(today, -366);
  return (
    <Form a={a} title={t('sent_q')} yes={t('sent_btn')} dirty={number !== a.number} {...{ busy, error, onClose }} onSave={() => void mark('sent', { day, number })}>
      {(tried) => (
        <>
          <DateField label={t('sent_day')} value={day} onChange={setDay} error={tried && wrong && say(new ApiError('invalid:day', 400))} />
          <Input label={t('app_number')} hint={t('sent_number_hint')} optional value={number} onChange={setNumber} maxLength={80} autoComplete="off" />
          {!wasSent(a) && a.status !== 'preparing' && <p>{t('sent_unchecked')}</p>}
        </>
      )}
    </Form>
  );
}
