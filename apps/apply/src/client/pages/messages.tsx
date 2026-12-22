import { useState } from 'react';
import type { AppRow, Person } from '../../shared/types';
import { Contacts } from '../account/contacts';
import { useApp, useFmt, useT } from '../context';
import { useGet } from '../data';
import { applications } from '../i18n/applications';
import { Chat } from '../ui/chat';
import { Sheet } from '../ui/float';
import { Avatar, IconBtn, Page, Section } from '../ui/kit';
import { useMedia } from '../ui/media';
import '../css/applications.css';

export default function Messages() {
  const t = useT(applications);
  const f = useFmt();
  const { org } = useApp();
  const wide = useMedia('(min-width: 1100px)');
  const [open, setOpen] = useState(false);
  return (
    <Page title={t('messages')} actions={!wide && <IconBtn icon="phone" label={t('contacts')} onClick={() => setOpen(true)} />} aside={wide && <Reach />}>
      <div className="ap-talk">
        {!wide && org.hours && <p className="small muted clip">{t('hours_line', { hours: f.hours(org.hours) })}</p>}
        <Chat empty={<p className="ap-hush">{t('talk_empty')}</p>} />
      </div>
      {open && !wide && <Sheet title={t('contacts')} onClose={() => setOpen(false)}><div className="stack g24"><Reach /></div></Sheet>}
    </Page>
  );
}

/** Who answers here, and the other ways to reach them. */
function Reach() {
  const t = useT(applications);
  const { org } = useApp();
  const apps = useGet<{ applications: AppRow[] }>('/applications').data?.applications ?? [];
  const keepers = new Map<number, { who: Person; unis: Set<string> }>();
  for (const a of apps) {
    if (!a.staff || a.turn === 'nobody') continue;
    const one = keepers.get(a.staff.id) ?? { who: a.staff, unis: new Set<string>() };
    keepers.set(a.staff.id, { ...one, unis: one.unis.add(a.university.name) });
  }
  return (
    <>
      <Section title={t('who')}>
        <div className="stack g12">
          {[...keepers.values()].map(({ who, unis }) => (
            <div key={who.id} className="ap-person"><Avatar name={who.name} size={44} /><span><b>{who.name}</b><span className="muted">{t(unis.size > 1 ? 'who_many' : 'who_one', { unis: [...unis].join(', ') })}</span></span></div>
          ))}
          {!keepers.size && <p>{t('who_anyone')}</p>}
          {org.hours && <p className="muted">{t('hours_text')}</p>}
        </div>
      </Section>
      {(org.phone || org.telegram || org.email) && <Section title={t('contacts_more')}><div className="ap-reach"><Contacts /></div></Section>}
    </>
  );
}
