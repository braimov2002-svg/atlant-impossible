// One application: who and where, the next step, and everything one needs for it.
import { useState, type ReactNode } from 'react';
import { daysBetween, tashkentToday } from '../../../shared/dates';
import type { AppDetail, Letter, StudentDetail } from '../../../shared/types';
import { wasSent } from '../../applications/when';
import { useFmt, useT } from '../../context';
import { useGet } from '../../data';
import { desk } from '../../i18n/desk';
import { useCatalog } from '../../matches';
import { Link } from '../../router';
import { Chat } from '../../ui/chat';
import { Sheet } from '../../ui/float';
import { Btn, Icon, Section, StatusMark } from '../../ui/kit';
import { Route } from '../../ui/line';
import { Tile } from '../../ui/tile';
import { AnswerSheet, OtherSheet, type Step } from './choose';
import { AddLetter, LetterSheet, LettersPart } from './letters';
import { BeforePart, ChangedPart, NextPart } from './next';
import { NotesPart } from './notes';
import { PapersPart } from './papers';
import { KeeperPart, KeeperSheet, StudentPart, useThread } from './people';
import { StepSheet } from './step';
import { HowPart, TypingPart } from './typing';
import { CompareSheet, UniPart } from './uni';
import { mustPost } from './words';
import { WorkPart, WorkSheet } from './work';

/** What is open over the case. */
export type Open =
  | { do: 'step'; to: Step; letter?: Letter }
  | { do: 'answer'; letter?: Letter }
  | { do: 'letter'; id: number }
  | { do: 'other' | 'work' | 'keeper' | 'compare' | 'add_letter' | 'talk' };

/** `split`: beside the list, where no page has said yet whose it is. */
export function Case({ a, split }: { a: AppDetail; split?: boolean }) {
  const t = useT(desk);
  const read = useGet<StudentDetail>(`/staff/students/${a.student!.id}`);
  const who = read.data;
  const uni = useCatalog().data?.universities.find((u) => u.id === a.university.id);
  const [now, open] = useState<Open | null>(null);
  const close = () => open(null);
  const preparing = a.status === 'preparing';
  const letter = now?.do === 'letter' && a.letters.find((l) => l.id === now.id);
  return (
    <div className="dk-case">
      <Head a={a} split={split} />
      <div className="dk-parts">
        <div className="dk-main">
          <NextPart a={a} who={who} open={open} />
          {who && <ChangedPart a={a} who={who} />}
          {preparing && <BeforePart a={a} who={who} uni={uni} open={open} />}
          {preparing && <HowPart a={a} who={who} />}
          <PapersPart a={a} who={who} />
          {preparing && who && <TypingPart a={a} who={who} />}
        </div>
        <div className="dk-side">
          <StudentPart a={a} q={read} open={open} />
          <KeeperPart a={a} open={open} />
          <WorkPart a={a} open={open} />
          {!preparing && <HowPart a={a} who={who} />}
          <UniPart a={a} uni={uni} open={open} />
        </div>
        <div className="dk-rest">
          <LettersPart a={a} open={open} />
          <TalkPart a={a} open={open} />
          {a.status !== 'draft' && <NotesPart a={a} />}
        </div>
      </div>
      {now?.do === 'step' && <StepSheet key={now.to} a={a} who={who} to={now.to} letter={now.letter} onClose={close} />}
      {now?.do === 'answer' && <AnswerSheet a={a} onClose={close} onPick={(to) => open({ do: 'step', to, letter: now.letter })} />}
      {now?.do === 'other' && <OtherSheet a={a} onClose={close} onPick={(to) => open({ do: 'step', to })} />}
      {now?.do === 'work' && <WorkSheet a={a} who={who} onClose={close} />}
      {now?.do === 'keeper' && <KeeperSheet a={a} who={who} onClose={close} />}
      {now?.do === 'compare' && <CompareSheet id={a.university.id} name={a.university.name} code={a.program.code} onClose={close} />}
      {now?.do === 'add_letter' && <AddLetter a={a} who={who} open={open} onClose={close} />}
      {letter && <LetterSheet a={a} who={who} letter={letter} open={open} onClose={close} />}
      {now?.do === 'talk' && <Sheet tall title={a.student!.name} onClose={close}><div className="dk-chat"><Chat student={a.student!.id} application={a.id} empty={t('talk_empty')} /></div></Sheet>}
    </div>
  );
}

function Head({ a, split }: { a: AppDetail; split?: boolean }) {
  const f = useFmt();
  const days = useDays()(a);
  return (
    <header className="dk-head">
      <div className="dk-where">
        <Tile word={a.university.slug} size={56} />
        <div>
          {split && <h2 className="h1">{a.student!.name}</h2>}
          <p><Link className="dk-to" to={`/u/${a.university.slug}`}>{a.university.name}</Link></p>
          <p className="muted">{f.text(a.program.name)}, {a.major && `${a.major}, `}<span className="nowrap">{f.term(a.term)}</span></p>
        </div>
        <StatusMark status={a.status} />
      </div>
      {days.length > 0 && <dl className="dk-days">{days.map((d) => <div key={d.label} className={d.tone}><dt>{d.label}</dt><dd>{d.tone && <Icon name={d.tone === 'late' ? 'warning-circle/fill' : 'clock-countdown'} size={18} />}{d.day}{d.left && <small>{d.left}</small>}</dd></div>)}</dl>}
      <div className="dk-line"><Route line={a.line} shape="auto" /></div>
      <div className="dk-line-mini"><Route line={a.line} shape="mini" /></div>
    </header>
  );
}

interface Day { label: string; day: ReactNode; left: string; tone: '' | 'soon' | 'late' }
/** The days that matter while the application stands where it stands. */
function useDays() {
  const t = useT(desk);
  const f = useFmt();
  const today = tashkentToday();
  /** `ours`: a day that somebody of us or the student has to keep. */
  const day = (label: string, on: string | null | undefined, ours = false, about = false): Day => {
    if (!on) return { label, day: t('unknown'), left: '', tone: '' };
    const left = daysBetween(today, on.slice(0, 10));
    return { label, day: `${about ? `${t('about_date')} ` : ''}${f.day(on)}`, left: f.until(on.slice(0, 10)), tone: !ours || left > 3 ? '' : left < 0 ? 'late' : 'soon' };
  };
  return (a: AppDetail): Day[] => {
    const at = (key: string) => a.line.find((s) => s.key === key);
    const closes = day(t(a.full_program.intakes.find((x) => x.term === a.term)?.soft ? 'w_soft' : 'w_closes'), a.close_on, true, !a.close_sure);
    const sent = at('sent')?.at;
    const was = sent ? [{ ...day(t('w_sent'), sent), left: '' }] : [];
    switch (a.status) {
      case 'draft': return a.shut || a.blocks.includes('too_early') ? [] : [day(t('w_draft'), a.send_by, true), closes];
      case 'fix': return wasSent(a) ? [...was, day(t('w_answer'), a.expected_on)] : [day(t('w_fix'), a.send_by, true), closes];
      case 'submitted': return [day(t('w_check'), a.due?.on, true), day(t('w_send'), at('sent')?.due), closes];
      case 'preparing': return [day(t('w_send'), a.due?.on, true), closes];
      case 'interview': return [...was, ...(a.interview_at ? [{ label: t('w_interview'), day: f.moment(a.interview_at), left: f.until(tashkentToday(new Date(`${a.interview_at.replace(' ', 'T')}Z`))), tone: '' as const }] : [])];
      case 'accepted': return [...was, day(t('w_offer'), a.offer_until, true)];
      case 'sent':
      case 'mailed':
      case 'review':
      case 'waitlist': {
        const post = mustPost(a) && a.full_program.intakes.find((x) => x.term === a.term)?.docs_by;
        return [...was, ...(post ? [day(t('w_post'), post, true)] : []), day(t('w_answer'), a.expected_on, a.expected_on !== null && a.expected_on < today)];
      }
      default: return was;
    }
  };
}

/** Reading the whole conversation tells the student that it was read: only on a press. */
function TalkPart({ a, open }: { a: AppDetail; open: (o: Open) => void }) {
  const t = useT(desk);
  const f = useFmt();
  const talk = useThread(a.student!.id);
  return (
    <Section title={t('messages')} action={<Btn kind="quiet" size="s" icon="chat-circle-text" onClick={() => open({ do: 'talk' })}>{t(talk ? 'talk_open' : 'write')}</Btn>}>
      {talk ? <p className="dk-last"><small className="muted">{t(talk.last.staff ? 'talk_we' : 'talk_they')}, {f.ago(talk.last.at)}</small><span>{talk.last.body}</span></p> : talk === null && <p className="muted">{t('talk_none')}</p>}
    </Section>
  );
}
