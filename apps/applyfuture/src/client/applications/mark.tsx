// What passes between the student and a university that deals with them directly, written down by themselves: POST /applications/:id/mark.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { addDays, dayOf, tashkentToday } from '../../shared/dates';
import type { Mark } from '../../shared/status';
import type { AppDetail, MarkChange } from '../../shared/types';
import { api, ApiError } from '../api';
import { useApp, useErrorText } from '../context';
import { MomentField } from '../ui/fields';
import { Sheet, useUnsaved } from '../ui/float';
import { Btn, Choice, DateField, ErrorLine, Input, stopAtWrong, TextArea } from '../ui/kit';
import { smooth } from '../ui/media';
import { useChange } from './change';
import { Programme } from './panel';
import { forgetTicks } from './ticks';
import { isOut, isOver } from './when';
import { useWords } from './words';

/** That it was submitted, that the originals were posted, what the university has answered, or that another answer is the right one. */
export type Tell = 'sent' | 'mailed' | 'answer' | 'change';

export function useMark(a: AppDetail, onDone: (to: Mark) => Promise<void>) {
  const { change, ...state } = useChange();
  // What it was when the question was asked: if it has moved on since, they have to look first.
  const [from] = useState(a.status);
  const asked = useRef<Mark>(undefined);
  const done = (to: Mark) => {
    // Nobody copies its details any more.
    if (to === 'sent') forgetTicks(`steps ${a.id}`, `typed ${a.id}`);
    return onDone(to);
  };
  // Only the answer was lost on the way: what was asked for is there.
  useEffect(() => {
    if (state.error && a.status !== from && a.status === asked.current) void done(asked.current);
  }, [state.error, a.status]);
  const mark = (to: Mark, more: Omit<Partial<MarkChange>, 'from' | 'to'> = {}) => change(async () => {
    asked.current = to;
    await api('POST', `/applications/${a.id}/mark`, { from, to, ...more } satisfies MarkChange);
    await done(to);
  });
  return { ...state, mark };
}

interface SheetProps { a: AppDetail; onClose: () => void; onDone: (to: Mark) => Promise<void> }
export function TellSheet({ what, onBack, ...p }: SheetProps & { what: Tell; onBack: () => void }) {
  if (what === 'sent') return <SentSheet {...p} onBack={onBack} />;
  if (what === 'mailed') return <PostedSheet {...p} />;
  return <AnswerSheet {...p} again={what === 'change'} />;
}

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

/** «I have submitted it»: when, and under which number. Later the number can still be added, and the day be put right until something else has come. */
function SentSheet({ a, onClose, onDone, onBack }: SheetProps & { onBack: () => void }) {
  const t = useWords()(a);
  const say = useErrorText();
  const { busy, error, mark } = useMark(a, onDone);
  const today = tashkentToday();
  const first = !isOut(a);
  const at = a.line.find((s) => s.key === 'sent')?.at;
  const was = first || !at ? today : dayOf(at);
  const [day, setDay] = useState(was);
  const [number, setNumber] = useState(a.number);
  const dated = first || a.status === 'sent';
  const wrong = dated && (!day || day > today || day < addDays(today, -366));
  return (
    <Form
      a={a} title={t(first ? 'sent_q' : 'number_q')} yes={t(first ? 'sent_btn' : 'save')} dirty={day !== was || number !== a.number} {...{ busy, error, onClose }}
      onSave={() => void mark(first ? 'sent' : (a.status as Mark), { number, ...(dated && { day }) })}
    >
      {(tried) => (
        <>
          {dated && <DateField label={t('sent_day')} value={day} onChange={setDay} error={tried && wrong && say(new ApiError('invalid:day', 400))} />}
          <Input label={t('app_number')} hint={t(first ? 'sent_number_hint' : 'number_hint')} optional value={number} onChange={setNumber} maxLength={80} autoComplete="off" />
          {first ? a.status !== 'preparing' && <p>{t('sent_unchecked')}</p> : a.undo ? <div><button type="button" className="link" onClick={onBack}>{t('back_btn')}</button></div> : dated && <p className="muted">{t('sent_not')}</p>}
        </>
      )}
    </Form>
  );
}

/** The originals are on their way. Once the university has answered, only where they are is written down. */
function PostedSheet({ a, onClose, onDone }: SheetProps) {
  const t = useWords()(a);
  const { busy, error, mark } = useMark(a, onDone);
  const was = { courier: '', tracking: '', ...a.post };
  const [form, setForm] = useState(was);
  const moves = a.status === 'sent';
  const known = moves || a.status === 'mailed' || !!(form.courier.trim() || form.tracking.trim());
  return (
    <Form
      a={a} title={t(a.post ? 'post' : 'posted_q')} yes={t(a.post ? 'save' : 'posted_btn')} dirty={form.courier !== was.courier || form.tracking !== was.tracking} {...{ busy, error, onClose }}
      onSave={() => void mark(moves ? 'mailed' : (a.status as Mark), form)}
    >
      {(tried) => (
        <>
          <Input label={t('courier')} optional={known} error={tried && !known && t('posted_need')} value={form.courier} onChange={(courier) => setForm({ ...form, courier })} maxLength={60} />
          <Input label={t('tracking')} hint={t('tracking_hint')} optional value={form.tracking} onChange={(tracking) => setForm({ ...form, tracking })} maxLength={80} autoComplete="off" />
        </>
      )}
    </Form>
  );
}

const ANSWERS = ['review', 'fix', 'interview', 'waitlist', 'accepted', 'rejected'] as const;
/** What the university has answered, and what belongs to it. `again`: another answer than the one that stands there, or the rest of it. */
function AnswerSheet({ a, again, onClose, onDone }: SheetProps & { again: boolean }) {
  const t = useWords()(a);
  const say = useErrorText();
  const { busy, error, mark } = useMark(a, onDone);
  const said = (s: Mark) => (a.status === s && a.events.filter((e) => e.kind === 'status' && e.status === s).at(-1)?.note) || '';
  // Of an interview that is behind them only its own page still speaks.
  const talk = a.status === 'interview' || !isOver(a);
  const [was] = useState({
    to: (again ? a.status : '') as Mark | '', fix: said('fix'), rejected: said('rejected'),
    at: (talk && a.interview_at) || '', place: talk ? a.interview_place : '', until: (a.status === 'accepted' && a.offer_until) || '',
  });
  const [form, setForm] = useState(was);
  const set = (some: Partial<typeof form>) => setForm({ ...form, ...some });
  /** A day without its hour, or the other way round. */
  const [part, setPart] = useState(false);
  const { to } = form;
  // What belongs to an answer stands below all of them, on a phone out of sight.
  const rest = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (to && to !== was.to) rest.current?.scrollIntoView({ block: 'nearest', behavior: smooth() });
  }, [to, was]);
  const choices = [
    // «Under review» is no news to an application under review.
    ...ANSWERS.filter((k) => again || k !== a.status || k === 'interview'),
    ...(again ? [a.post ? ('mailed' as const) : ('sent' as const)] : []),
  ];
  const wrong = (code: string) => say(new ApiError(code, 400));
  const save = () => {
    const note = to === 'fix' || to === 'rejected' ? form[to].trim() : '';
    void mark(to as Mark, {
      ...(note && !(to === a.status && note === was[to as 'fix']) && { note }),
      ...(to === 'interview' && { interview_at: form.at, interview_place: form.place }),
      ...(to === 'accepted' && { offer_until: form.until }),
    });
  };
  return (
    <Form a={a} title={t('answer_q')} yes={t('save')} dirty={(Object.keys(form) as (keyof typeof form)[]).some((k) => form[k] !== was[k])} {...{ busy, error, onClose }} onSave={save}>
      {(tried) => (
        <>
          <Choice
            label={t('answer_q')} hideLabel value={to} onChange={(k: Mark) => set({ to: k })} error={tried && !to && t('choose_one')}
            options={choices.map((k) => ({ value: k, label: t(k === 'mailed' ? 'a_sent' : `a_${k}`) }))}
          />
          {to && !['review', 'waitlist', 'sent', 'mailed'].includes(to) && (
            <div className="stack g20" ref={rest}>
              {to === 'fix' && <TextArea label={t('asked')} hint={t('asked_hint')} error={tried && !form.fix.trim() && wrong('required:asked')} value={form.fix} onChange={(fix) => set({ fix })} maxLength={1000} rows={4} />}
              {to === 'interview' && (
                <>
                  <MomentField label={t('interview_day')} hint={t('interview_day_hint')} optional error={tried && part && wrong('required:interview_at')} value={form.at} onChange={(at) => set({ at })} onPart={setPart} />
                  <Input label={t('interview_place')} hint={t('interview_place_hint')} optional value={form.place} onChange={(place) => set({ place })} maxLength={300} />
                </>
              )}
              {to === 'accepted' && <DateField label={t('confirm_by')} hint={t('confirm_by_hint')} optional value={form.until} onChange={(until) => set({ until })} />}
              {to === 'rejected' && <TextArea label={t('rejected_why')} hint={t('rejected_why_hint')} optional value={form.rejected} onChange={(rejected) => set({ rejected })} maxLength={1000} rows={3} />}
            </div>
          )}
        </>
      )}
    </Form>
  );
}
