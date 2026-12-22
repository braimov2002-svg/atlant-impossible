import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useT } from '../context';
import { common } from '../i18n/common';
import { Sheet } from '../ui/float';
import { Btn } from '../ui/kit';

/** A sheet that asks for something and sends it. */
export function FormSheet({ title, yes, danger, other, busy, onClose, onSend, children }: {
  title: string; yes: string; danger?: boolean; /** In the place of «Cancel». */ other?: ReactNode; busy: boolean; onClose: () => void; onSend: (form: HTMLFormElement) => void; children: ReactNode;
}) {
  const t = useT(common);
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const [sent, setSent] = useState(0);
  // With a keyboard at hand one can type at once; left alone the browser chooses the cross.
  useEffect(() => {
    if (!danger && window.matchMedia('(pointer: fine)').matches) form.current?.querySelector<HTMLElement>('input:not([tabindex="-1"]), select')?.focus();
  }, [danger]);
  // On a small screen the field that is empty or refused may be out of sight.
  useEffect(() => {
    if (sent && !busy) form.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
  }, [sent, busy]);
  return (
    <Sheet title={title} onClose={onClose} foot={<>{other ?? <Btn kind="line" onClick={onClose}>{t('cancel')}</Btn>}<Btn kind={danger ? 'danger' : 'main'} type="submit" form={id} busy={busy}>{yes}</Btn></>}>
      <form ref={form} id={id} className="stack g20" noValidate onSubmit={(e) => { e.preventDefault(); setSent(sent + 1); onSend(e.currentTarget); }}>{children}</form>
    </Sheet>
  );
}
