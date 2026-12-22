import { useState } from 'react';
import { daysBetween, tashkentToday } from '../../shared/dates';
import type { AppRow, Person } from '../../shared/types';
import { Contacts } from '../account/contacts';
import { atWork } from '../applications/hours';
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
  const wide = useMedia('(min-width: 1200px)'); // as .with-aside in styles.css
  const [open, setOpen] = useState(false);
  return (
    <Page title={t('messages')} actions={!wide && <IconBtn icon="phone" label={t('contacts')} onClick={() => setOpen(true)} />} aside={wide && <Reach />}>
      <div className="ap-talk">
        {!wide && <Hours />}
        <Chat empty={<p className="ap-hush">{t('talk_empty')}</p>} />
      </div>
      {open && !wide && <Sheet title={t('contacts')} onClose={() => setOpen(false)}><div className="stack g24"><Reach /></div></Sheet>}
    </Page>
  );
}

/** When an answer can be expected, as far as the agency has said when it works. */
function Hours() {
  const t = useT(applications);
  const f = useFmt();
  const { org } = useApp();
  const work = org.hours && atWork(org.hours);
  if (!work) return null;
  const near = 'day' in work && daysBetween(tashkentToday(), work.day) < 2;
  return <p className="small muted">{'until' in work ? t('hours_now', work) : t('hours_then', { from: work.from, day: near ? f.until(work.day) : f.day(work.day) })}</p>;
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
          <Hours />
        </div>
      </Section>
      {(org.phone || org.telegram || org.email) && <Section title={t('contacts_more')}><div className="ap-reach"><Contacts /></div></Section>}
    </>
  );
}
