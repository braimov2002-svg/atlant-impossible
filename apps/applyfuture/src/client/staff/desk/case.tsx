// One application: who and where, the next step, and everything one needs for it.
import { useEffect, useRef, useState } from 'react';
import { daysBetween, tashkentToday } from '../../../shared/dates';
import { senderOf } from '../../../shared/status';
import type { AppDetail, Letter, StudentDetail } from '../../../shared/types';
import { TypingPart } from '../../applications/typing';
import { useFmt, useT } from '../../context';
import { useGet } from '../../data';
import { desk } from '../../i18n/desk';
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
import { StandPart, useStand } from './stand';
import { StepSheet } from './step';
import { HowPart } from './typing';
import { isOurs, isTheirs, mustPost } from './words';
import { WorkPart, WorkSheet } from './work';

/** What is open over the case. */
export type Open =
  | { do: 'step'; to: Step; letter?: Letter }
  | { do: 'answer'; letter?: Letter }
  | { do: 'letter'; id: number }
  | { do: 'other' | 'work' | 'keeper' | 'add_letter' | 'talk' };

/** `split`: beside the list, where no page has said yet whose it is. */
export function Case({ a, split }: { a: AppDetail; split?: boolean }) {
  const t = useT(desk);
  const read = useGet<StudentDetail>(`/staff/students/${a.student!.id}`);
  const who = read.data;
  const stand = useStand(a, read);
  const [now, open] = useState<Open | null>(null);
  const close = () => open(null);
  const next = useRef<HTMLHeadingElement>(null);
  const last = useRef<Element>(null);
  // A button that has gone with what it did takes the focus along: the keyboard and a screen reader go on at the next step.
  useEffect(() => {
    if (document.activeElement !== document.body || !last.current || last.current.isConnected) return;
    last.current = null;
    next.current?.focus({ preventScroll: true });
  });
  const preparing = a.status === 'preparing' && a.turn === 'staff';
  /** It is with the university: how one applies is over, and what it writes comes first. */
  const out = !isOurs(a) && a.status !== 'fix';
  const answered = out && a.letters.length > 0;
  const letter = now?.do === 'letter' && a.letters.find((l) => l.id === now.id);
  const people = <><StudentPart a={a} q={read} open={open} /><KeeperPart a={a} open={open} /></>;
  return (
    <div className="dk-case" onFocus={(e) => { last.current = e.target; }}>
      <Head a={a} split={split} />
      <NextPart a={a} who={who} open={open} head={next} />
      {/* While it is being typed into the university's form, the details come before the papers and have the whole width. */}
      {preparing && (
        <>
          <div className="dk-parts">
            <div className="dk-main">
              {who && <ChangedPart a={a} who={who} />}
              <BeforePart a={a} who={who} stand={stand.data} open={open} />
              <HowPart a={a} who={who} stand={stand.data} />
            </div>
            <div className="dk-side">{people}</div>
          </div>
          {who && <TypingPart a={a} who={who} />}
        </>
      )}
      <div className="dk-parts">
        <div className="dk-main">
          {!preparing && who && !isTheirs(a) && <ChangedPart a={a} who={who} />}
          {answered && <LettersPart a={a} open={open} />}
          <PapersPart a={a} who={who} />
        </div>
        <div className="dk-side">
          {!preparing && people}
          <WorkPart a={a} open={open} />
          {!preparing && (!out || mustPost(a)) && <HowPart a={a} who={who} stand={stand.data} />}
          {isOurs(a) && <StandPart a={a} q={stand} />}
        </div>
        <div className="dk-rest">
          {!answered && <LettersPart a={a} open={open} />}
          <TalkPart a={a} open={open} />
          {a.status !== 'draft' && <NotesPart a={a} />}
        </div>
      </div>
      {now?.do === 'step' && <StepSheet key={now.to} a={a} who={who} to={now.to} letter={now.letter} onClose={close} />}
      {now?.do === 'answer' && <AnswerSheet a={a} onClose={close} onPick={(to) => open({ do: 'step', to, letter: now.letter })} />}
      {now?.do === 'other' && <OtherSheet a={a} onClose={close} onPick={(to) => open({ do: 'step', to })} />}
      {now?.do === 'work' && <WorkSheet a={a} who={who} onClose={close} />}
      {now?.do === 'keeper' && <KeeperSheet a={a} who={who} onClose={close} />}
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
          <p><Link className="dk-to dk-tap" to={`/u/${a.university.slug}`}>{a.university.name}</Link></p>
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

interface Day { label: string; day: string; left: string; tone: '' | 'soon' | 'late' }
/** The days to know besides the one that the next step names itself. */
function useDays() {
  const t = useT(desk);
  const f = useFmt();
  const today = tashkentToday();
  /** `ours`: a day that we have to keep, or the student with our help. */
  const day = (label: string, on: string | null | undefined, ours = false, about = false): Day => {
    if (!on) return { label, day: t('unknown'), left: '', tone: '' };
    const left = daysBetween(today, on.slice(0, 10));
    return { label, day: `${about ? `${t('about_date')} ` : ''}${f.day(on)}`, left: f.until(on.slice(0, 10)), tone: !ours || left > 3 ? '' : left < 0 ? 'late' : 'soon' };
  };
  return (a: AppDetail): Day[] => {
    const at = (key: string) => a.line.find((s) => s.key === key);
    const sent = at('sent')?.at;
    // The next step names the day of the answer, except where something else has to be done first.
    if (sent) return [{ ...day(t('w_sent'), sent), left: '' }, ...(mustPost(a) || a.status === 'fix' ? [day(t('w_answer'), a.expected_on, false, true)] : [])];
    const soft = a.full_program.intakes.find((x) => x.term === a.term)?.soft;
    const over = !!a.close_on && a.close_sure && a.close_on < today;
    const closes = day(t(soft ? 'w_soft' : over ? 'w_closed' : 'w_closes'), a.close_on, !isTheirs(a), !a.close_sure);
    switch (a.status) {
      case 'draft': return a.shut || a.blocks.includes('too_early') ? [] : [closes];
      case 'submitted': return [...(senderOf(a.university.submit) === 'us' ? [day(t('w_send'), at('sent')?.due)] : []), closes];
      case 'fix':
      case 'preparing': return [closes];
      default: return [];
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
