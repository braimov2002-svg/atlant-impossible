// «Where does this student stand, and what do they need from us?»
import { useEffect, useState } from 'react';
import { tashkentToday } from '../../shared/dates';
import type { StudentDetail, Thread } from '../../shared/types';
import { ApiError } from '../api';
import type { PageProps } from '../app';
import { useMe, useT } from '../context';
import { useGet } from '../data';
import { people } from '../i18n/people';
import { setQuery, useRoute } from '../router';
import { Chat } from '../ui/chat';
import { Sheet, toast } from '../ui/float';
import { Btn, Count, Empty, Page, Section, Show } from '../ui/kit';
import { useMedia } from '../ui/media';
import type { UploadWhat } from '../ui/upload';
import { AdminMenu } from './people/admin';
import { Apps } from './people/apps';
import { EditSheet, isSection, ProfileFacts } from './people/facts';
import { Head } from './people/head';
import { Next, Reminder, stepOf, Wanted, wantsOf } from './people/next';
import { AddPaper, Papers, PaperSheet, unchecked } from './people/papers';
import '../css/people.css';

export default function Student({ params }: PageProps) {
  const id = Number(params.id);
  const t = useT(people);
  const admin = useMe().role === 'admin';
  // Each reading is written down in the log: not more often than somebody could want it.
  const q = useGet<StudentDetail>(`/staff/students/${id}`, 60_000);
  const wide = useMedia('(min-width: 1200px)'); // as .with-aside in styles.css
  const s = q.data;
  const gone = q.error instanceof ApiError && q.error.status === 404;
  if (gone) {
    return (
      <Page title={t('student')} back="/staff/students">
        <Empty icon="users-three" title={t(admin ? 'no_such' : 'gone')} action={<Btn to="/staff/students">{t('to_list')}</Btn>}>{t(admin ? 'no_such_text' : 'whose')}</Empty>
      </Page>
    );
  }
  return (
    <Page
      title={s?.name ?? t('student')} back="/staff/students" actions={s && admin && <AdminMenu s={s} />}
      aside={wide && s && <section className="pp-talk"><h2 className="h2">{t('messages')}</h2><Chat key={id} student={id} empty={<p className="muted">{t('chat_empty')}</p>} /></section>}
    >
      <Show q={q} lines={10}>{(d) => <Whole s={d} beside={wide} />}</Show>
    </Page>
  );
}

function Whole({ s, beside }: { s: StudentDetail; /** The conversation stands beside the page. */ beside: boolean }) {
  const t = useT(people);
  const me = useMe();
  const { query } = useRoute();
  const today = tashkentToday();
  const threads = useGet<{ threads: Thread[] }>('/staff/threads');
  const thread = threads.data?.threads.find((x) => x.student.id === s.id);
  const [asking, setAsking] = useState(false);
  const [add, setAdd] = useState<UploadWhat | true | null>(null);
  const wants = wantsOf(s, today);
  const doc = query.get('doc');
  const d = s.documents.find((x) => String(x.id) === doc);
  const part = query.get('edit');
  useEffect(() => {
    if (!doc || d) return;
    toast(t('paper_gone'), { tone: 'warn' });
    setQuery({ doc: null });
  }, [doc, d, t]);
  const todo = unchecked(s, today);
  const step = stepOf(s, wants, thread, today, me.id, beside);
  const gaps = wants.filter((x) => x.kind !== 'app');
  const talk = () => setQuery({ talk: '1' });
  const ask = () => setAsking(true);
  // The way to the reminder, unless it is the next step already.
  const remind = wants.length > 0 && step !== 'ask' && <Btn kind="soft" size="s" icon="paper-plane-tilt" onClick={ask}>{t('remind')}</Btn>;
  return (
    <div className="stack g32 pp-page">
      <Head s={s} talk={!beside && <Btn kind="soft" icon="chat-circle-text" onClick={talk}>{t('write')}{!!thread?.unread && <> <Count n={thread.unread} /></>}</Btn>} />
      <Next step={step} s={s} wants={wants} thread={thread} today={today} onAsk={ask} onTalk={talk} />
      <Wanted wants={gaps} action={remind} />
      <Section title={t('apps')} action={!gaps.length && remind}><Apps apps={s.apps} keeper={s.manager?.id} /></Section>
      <Section title={t('docs')} action={<Btn kind="soft" size="s" icon="upload-simple" onClick={() => setAdd(true)}>{t('add_paper')}</Btn>}>
        {todo.length > 0 && step !== 'papers' && <div className="pp-todo"><p>{t('unchecked_n', { n: todo.length })}</p><Btn size="s" onClick={() => setQuery({ doc: String(todo[0].id) })}>{t('do_papers_btn')}</Btn></div>}
        <Papers s={s} today={today} />
      </Section>
      <Section title={t('profile')}><ProfileFacts s={s} /></Section>
      {d && <PaperSheet s={s} d={d} today={today} onSwap={(what) => { setQuery({ doc: null }); setAdd(what); }} />}
      {isSection(part) && <EditSheet key={part} s={s} part={part} onClose={() => setQuery({ edit: null })} />}
      {add && <AddPaper s={s} today={today} what={add === true ? undefined : add} onClose={() => setAdd(null)} />}
      {asking && <Reminder s={s} wants={wants} onClose={() => setAsking(false)} />}
      {query.has('talk') && !beside && <Sheet tall title={s.name} onClose={() => setQuery({ talk: null })}><div className="pp-talk-sheet"><Chat student={s.id} empty={<p className="muted">{t('chat_empty')}</p>} /></div></Sheet>}
    </div>
  );
}
