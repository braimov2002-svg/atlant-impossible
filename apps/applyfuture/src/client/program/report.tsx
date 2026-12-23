// «Something is wrong here»: which part, and what. Our staff compare it with the official page.
import { useState } from 'react';
import { REPORT_PARTS, type NewReport, type ReportPart } from '../../shared/types';
import { api } from '../api';
import { useApp, useT } from '../context';
import { useAction } from '../data';
import { program as words } from '../i18n/program';
import { Sheet, useUnsaved } from '../ui/float';
import { Btn, Choice, ErrorLine, Icon, stopAtWrong, TextArea } from '../ui/kit';

/** `program`: the code of the programme; '' – it is about the institution. */
export function Report({ university, program }: { university: string; program: string }) {
  const t = useT(words);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Btn kind="line" size="s" icon="megaphone" className="pg-report" onClick={() => setOpen(true)}>{t('report')}</Btn>
      {open && <Tell university={university} program={program} onClose={() => setOpen(false)} />}
    </>
  );
}

const LONGEST = 1000;
function Tell({ university, program, onClose }: { university: string; program: string; onClose: () => void }) {
  const { user } = useApp();
  const t = useT(words);
  const { busy, error, run } = useAction();
  const [part, setPart] = useState<ReportPart | ''>('');
  const [text, setText] = useState('');
  const [tried, setTried] = useState(false);
  const [sent, setSent] = useState(false);
  const leave = useUnsaved(!sent && !!(part || text.trim()));
  const close = async () => void ((await leave()) && onClose());
  const short = text.trim().length < 3;

  if (sent) return (
    <Sheet title={t('r_thanks')} onClose={onClose} foot={<Btn full onClick={onClose}>{t('close')}</Btn>}>
      <div className="pg-thanks">
        <Icon name="check-circle/fill" size={40} />
        <p>{t('r_next')}{user?.role === 'student' && ` ${t('r_answer')}`}</p>
      </div>
    </Sheet>
  );
  return (
    <Sheet title={t('report')} onClose={() => void close()} foot={<Btn type="submit" form="report" full busy={busy}>{t('r_send')}</Btn>}>
      <form
        id="report" className="stack g20" noValidate
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          const form = e.currentTarget;
          if (!part || short) return void setTimeout(() => stopAtWrong(form));
          void run(async (ago) => {
            const report: NewReport = { university, program, part, text: text.trim() };
            await api('POST', '/catalog/reports', { ...report, tried: ago });
            setSent(true);
          });
        }}
      >
        <Choice label={t('r_part')} options={REPORT_PARTS.map((value) => ({ value, label: t(`r_${value}`) }))} value={part} onChange={setPart} error={tried && !part && t('r_choose')} />
        <TextArea label={t('r_text')} hint={t('r_hint')} rows={4} maxLength={LONGEST} value={text} onChange={setText} error={tried && short && t('r_write')} />
        <ErrorLine error={error} />
      </form>
    </Sheet>
  );
}
