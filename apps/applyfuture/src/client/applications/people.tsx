// Who looks after an application, and where to ask.
import type { AppDetail } from '../../shared/types';
import { useT } from '../context';
import { applications } from '../i18n/applications';
import { Chat } from '../ui/chat';
import { Sheet } from '../ui/float';
import { Avatar, Btn, Section } from '../ui/kit';
import { useWords } from './words';

export function People({ a, ask }: { a: AppDetail; ask: () => void }) {
  const t = useWords()(a);
  return (
    <Section title={t('people')}>
      <div className="stack g12">
        {a.staff && <div className="ap-person"><Avatar name={a.staff.name} size={44} /><span><b>{a.staff.name}</b><span className="muted">{t('keeper')}</span></span></div>}
        <p className="muted">{t('people_text')}</p>
        <div><Btn kind="soft" icon="chat-circle-text" onClick={ask}>{t('ask')}</Btn></div>
      </div>
    </Section>
  );
}

export function Ask({ a, onClose }: { a: AppDetail; onClose: () => void }) {
  const t = useT(applications);
  return (
    <Sheet title={t('ask')} onClose={onClose}>
      <div className="ap-ask">
        <p className="small muted clip">{t('ask_about', { uni: a.university.name })}</p>
        <Chat application={a.id} empty={<p className="ap-hush">{t('ask_empty')}</p>} />
      </div>
    </Sheet>
  );
}
