// One step of an application: what has to be written down with it, and what the student will be told.
import { useEffect, useRef, useState } from 'react';
import { serverNow, tashkentToday } from '../../../shared/dates';
import { DOC_TYPES, type DocType } from '../../../shared/names';
import { noticeText, ownParams } from '../../../shared/notify';
import { canMove, needsWhy, senderOf } from '../../../shared/status';
import type { AppDetail, Letter, StatusChange, StudentDetail } from '../../../shared/types';
import { api, ApiError, unsure } from '../../api';
import { msOf, wasSent } from '../../applications/when';
import { useFmt, useT } from '../../context';
import { invalidate, useAction } from '../../data';
import { desk } from '../../i18n/desk';
import { Sheet, toast } from '../../ui/float';
import { Banner, Btn, Choice, ErrorLine, Icon, IconBtn, Input, Select, TextArea, Tick } from '../../ui/kit';
import type { Step } from './choose';
import { changesOf, Fields, known, Told, useForm, usePast, useTheirClock, type FieldKey, type Form } from './form';
import { Sender, strange } from './letters';
import { isTheirs } from './words';

const FIELDS: Partial<Record<Step, FieldKey[]>> = {
  sent: ['number', 'expected_on'], mailed: ['courier', 'tracking'], review: ['expected_on'], waitlist: ['expected_on'],
  interview: ['interview_at', 'interview_place'], accepted: ['offer_until'],
};
interface Ask { type: DocType | ''; note: string }

/** What can be told beforehand; the person looks at it before it is saved. */
function guess(a: AppDetail, to: Step): Form {
  const form = known(a);
  const today = tashkentToday();
  if (form.expected_on < today) form.expected_on = '';
  if (form.interview_at && msOf(form.interview_at) < +serverNow()) form.interview_at = '';
  return form;
}

/** `letter`: the step is taken because of what this letter says. */
export function StepSheet({ a, who, to, letter, onClose }: { a: AppDetail; who: StudentDetail | undefined; to: Step; letter?: Letter; onClose: () => void }) {
  const t = useT(desk);
  const f = useFmt();
  const { busy, error, run } = useAction();
  const [first] = useState(() => guess(a, to));
  const [form, setForm] = useState(first);
  const [note, setNote] = useState('');
  const [asks, setAsks] = useState<Ask[]>([]);
  // What to correct and why it was refused, the student has to know; what we write down with other steps is mostly for ourselves.
  const told = to === 'fix' || to === 'rejected';
  const theirs = isTheirs(a);
  /** The student marks this themselves. We only put it right, and they should know why. */
  const right = (theirs || (to === 'sent' && senderOf(a.university.submit) === 'student')) && (to === 'fix' ? wasSent(a) : to !== 'submitted' && to !== 'withdrawn');
  const [open, setOpen] = useState<'staff' | 'student'>(right ? 'student' : 'staff');
  const [sure, setSure] = useState(false);
  const [began] = useState(a.status);
  /** A colleague was quicker. (While we save, it is our own step that arrives.) */
  const moved = !busy && a.status !== began;
  const news = useRef<HTMLDivElement>(null);
  /** It has just appeared: nobody can have read it yet. */
  const fresh = useRef(false);
  useEffect(() => {
    if (!moved) return;
    news.current?.scrollIntoView({ block: 'nearest' });
    fresh.current = true;
    const timer = setTimeout(() => { fresh.current = false; }, 1000);
    return () => clearTimeout(timer);
  }, [a.status, moved]);

  const names = FIELDS[to] ?? [];
  const words = note.trim();
  const isFix = to === 'fix';
  const odd = !canMove(a.status, to);
  const mustNote = to === 'rejected' || (isFix && !asks.length) || needsWhy(a.status, to, senderOf(a.university.submit) === 'student', wasSent(a));
  const shown = told || open === 'student';
  const byMail = letter?.source === 'mail';
  const past = usePast()(form, first);
  const bad = {
    ...past,
    interview_at: names.includes('interview_at') && !form.interview_at ? t('need_moment') : past.interview_at,
  };
  const noNote = mustNote && !words && t(isFix ? 'need_fix' : to === 'rejected' ? 'need_reason' : right ? 'own_need_why' : 'need_why');
  const badAsk = (x: Ask) => (!x.type ? t('need_type') : x.type === 'other' && !x.note.trim() ? t('need_name') : undefined);
  const { id, early, stops, close } = useForm(!!words || asks.length > 0 || names.some((k) => form[k] !== first[k]), onClose);

  const save = () => {
    if (fresh.current || stops()) return;
    void run(async () => {
      const change: StatusChange = {
        status: to, from: a.status, ...changesOf(names, form, known(a), first), ...(words && { note: words, public: shown }),
        ...(isFix && asks.length > 0 && { ask: asks.map((x) => ({ type: x.type as DocType, note: x.note.trim() || undefined })) }),
      };
      try {
        await api('POST', `/applications/${a.id}/status`, change);
      } catch (x) {
        if (!(x instanceof ApiError && x.code === 'changed')) throw x;
        // A colleague or the student was quicker: the page shows how it stands now.
        return invalidate();
      }
      // The letter has been dealt with; should that fail, it stays in the list and can be ticked off there.
      if (letter && !letter.handled) await api('POST', `/letters/${letter.id}/handled`).catch(() => {});
      invalidate();
      toast(t('step_done'));
      onClose();
    });
  };

  const clock = useTheirClock()(a, form.interview_at);
  // Something more can still be asked for, unless it was our own request and only its answer was lost.
  if (moved && a.status === to && (!isFix || unsure(error))) {
    return <Sheet title={t(`t_${to}`)} onClose={onClose} foot={<Btn onClick={onClose}>{t('close')}</Btn>}><Banner tone="ok" title={t(unsure(error) ? 'step_done' : 'done_already')}>{t(unsure(error) ? 'status_now' : 'done_already_text', { status: f.status(to) })}</Banner></Sheet>;
  }
  const lang = who?.lang ?? 'uz';
  /** Checked, and theirs to submit. */
  const handed = to === 'preparing' && senderOf(a.university.submit) === 'student' && !theirs;
  const about = !right ? t(to === a.status ? 's_fix_more' : handed ? 'n_right_own' : `s_${to}`) : to === 'preparing' ? t('own_back') : isFix ? t('own_fix') : to === 'interview' && t('s_interview');
  /** The day the university's page names for its answers. */
  const result = a.full_program.intakes.find((i) => i.term === a.term)?.result;
  // The day the student is told as well: until when to answer, or when the university will.
  const until = to === 'accepted' ? form.offer_until : to === 'sent' ? form.expected_on : '';
  return (
    <Sheet
      title={right ? f.status(to) : t(handed ? 'n_right_own_btn' : `t_${to}`)} onClose={() => void close()}
      foot={<><Btn kind="line" onClick={() => void close()}>{t(to === 'withdrawn' ? 'withdraw_no' : 'cancel')}</Btn><Btn type="submit" form={id} busy={busy} kind={to === 'withdrawn' ? 'danger' : 'main'}>{t(to === 'withdrawn' ? 'withdraw_yes' : isFix && !right ? 'fix_yes' : 'step_yes')}</Btn></>}
    >
      <form id={id} className="stack g20" noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
        {moved && <div ref={news}><Banner tone="warn" title={t('moved', { status: f.status(a.status) })}>{t('moved_text')}</Banner></div>}
        {odd && !right && <Banner tone="warn" title={t('odd')}>{t('odd_text', { from: f.status(a.status), to: f.status(to) })}</Banner>}
        {about && <p>{about}{to === 'withdrawn' && wasSent(a) && ` ${t(theirs ? 'own_withdrawn' : 's_withdrawn_uni')}`}</p>}
        {byMail && (
          <div className="dk-sure">
            <Sender a={a} letter={letter} />
            {strange(a, letter) && <p className="dk-strange"><Icon name="warning-circle/fill" size={20} />{t('strange')}</p>}
            <Tick checked={sure} onChange={setSure} error={early && !sure && t('need_sure')}>{t('sure')}</Tick>
          </div>
        )}
        <Fields
          names={names} form={form} set={setForm} bad={early ? bad : undefined}
          hint={{ expected_on: t(result && form.expected_on === result ? 'h_result' : 'h_expected'), offer_until: t(right ? 'h_expected' : 'h_offer'), interview_at: clock, interview_place: t('h_place') }}
        />
        <TextArea label={t(isFix ? 'l_fix' : to === 'rejected' ? 'l_reason' : right ? 'own_why' : mustNote ? 'l_why' : 'l_note')} optional={!mustNote} error={(early && noNote) || undefined} value={note} onChange={setNote} maxLength={2000} rows={3} />
        {isFix && !right && <Asks list={asks} set={setAsks} bad={early ? badAsk : undefined} />}
        {!told && words && <Choice label={t('who_sees')} options={[{ value: 'staff', label: t('see_staff') }, { value: 'student', label: t('see_student') }]} value={open} onChange={setOpen} />}
        <Told lang={lang} {...noticeText('status', { uni: a.university.name, status: to, ...ownParams(a.university.submit, a.program.method, to, { on: a.close_on, sure: a.close_sure }), note: shown ? words.slice(0, 600) : '', at: to === 'interview' ? form.interview_at : '', ...(until >= tashkentToday() && { date: until }) }, lang)} />
        <ErrorLine error={error} />
      </form>
    </Sheet>
  );
}

/** Papers the student has to add; each gets a line of its own in the list. */
function Asks({ list, set, bad }: { list: Ask[]; set: (l: Ask[]) => void; bad?: (x: Ask) => string | undefined }) {
  const t = useT(desk);
  const f = useFmt();
  const types = (Object.keys(DOC_TYPES) as DocType[]).filter((k) => DOC_TYPES[k].by !== 'staff');
  const change = (i: number, part: Partial<Ask>) => set(list.map((x, n) => (n === i ? { ...x, ...part } : x)));
  return (
    <fieldset className="dk-asks">
      <legend className="field-label">{t('ask_title')}</legend>
      {list.map((x, i) => (
        <div key={i} className="dk-ask">
          <Select label={t('ask_which')} options={types.map((k) => ({ value: k, label: f.doc(k) }))} value={x.type} onChange={(v) => change(i, { type: v as DocType })} error={!x.type && bad?.(x)} />
          <IconBtn icon="x" label={t('ask_drop')} onClick={() => set(list.filter((_, n) => n !== i))} />
          <Input label={t(x.type === 'other' ? 'ask_what' : 'l_note')} optional={x.type !== 'other'} value={x.note} onChange={(v) => change(i, { note: v })} maxLength={300} error={!!x.type && bad?.(x)} />
        </div>
      ))}
      {list.length < 10 && <div><Btn kind="soft" size="s" icon="plus" onClick={() => set([...list, { type: '', note: '' }])}>{t(list.length ? 'ask_more' : 'ask_add')}</Btn></div>}
    </fieldset>
  );
}
