// What the panel says in every state, and the one thing to do about it.
import { blockers, type Item } from '../../shared/checklist';
import { daysBetween, tashkentToday } from '../../shared/dates';
import type { AppDetail, AppEvent, SendBlock } from '../../shared/types';
import { api } from '../api';
import { useApp, useFmt, useMe, useT } from '../context';
import { invalidate } from '../data';
import { fields, type FieldPath } from '../i18n/fields';
import { isBroken } from '../papers/plan';
import { sectionOf } from '../sections';
import { toast } from '../ui/float';
import { lastWord } from '../ui/history';
import { Btn, CopyBtn, ErrorLine, Icon } from '../ui/kit';
import { useChange } from './change';
import { fillIn, useWrong } from './fields';
import { Interview } from './interview';
import { useMark } from './mark';
import { Offer } from './offer';
import { Panel, Two, type Frame } from './panel';
import { postOf, useItemName } from './papers';
import { dueOf, isLastDay, isOut, wasSent } from './when';
import { useWords, whereOf } from './words';

export interface Acts {
  /** Opens the upload of a paper. */
  paper: (i: Item) => void;
  /** Goes to the list of papers. */
  look: () => void;
  send: () => void;
  /** Goes to the steps for submitting it oneself. */
  steps: () => void;
}
export function Answer({ just, fixed, acts, done, ...frame }: Frame & {
  /** Sent a moment ago. */
  just: boolean;
  /** Something was changed since it came back. */
  fixed: boolean;
  acts: Acts;
  /** It has moved on by a press that needed no question. */
  done: (to: string) => Promise<void>;
}) {
  switch (frame.a.status) {
    case 'draft':
    case 'fix': return isOut(frame.a) ? <Asked {...frame} done={done} /> : <Working {...frame} fixed={fixed} acts={acts} />;
    case 'interview': return <Interview {...frame} />;
    case 'accepted': return <Offer {...frame} />;
    case 'enrolled':
    case 'rejected':
    case 'declined':
    case 'withdrawn': return <Ended {...frame} />;
    default: return <Waiting {...frame} just={just} />;
  }
}

/** The words with which it came back. What a student has written down themselves they put right as a whole: only the last of it counts. */
export const saidOf = (a: AppDetail) => (a.status !== 'fix' ? undefined : isOut(a) ? a.events.filter((e) => e.kind === 'status').at(-1) : lastWord(a));
export function Said({ e }: { e: AppEvent }) {
  const f = useFmt();
  const me = useMe();
  if (!e.note) return null;
  return (
    <blockquote className="ap-said">
      <p>{e.doc && <b>{f.doc(e.doc)}: </b>}{e.note}</p>
      <footer>{[e.by?.id !== me.id && e.by?.name, f.day(e.at)].filter(Boolean).join(', ')}</footer>
    </blockquote>
  );
}

/** Before it is submitted: they may have done it already, or not want to wait for us. */
function Already({ a, tell }: Pick<Frame, 'a' | 'tell'>) {
  const t = useWords()(a);
  return a.marks.includes('sent') && !isOut(a) && <Btn size="l" kind="quiet" onClick={() => tell('sent')}>{t('already_btn')}</Btn>;
}

/** The university wants something more, and only the student can send it there. */
function Asked({ done, ...frame }: Frame & { done: (to: string) => Promise<void> }) {
  const { a } = frame;
  const t = useWords()(a);
  const { online } = useApp();
  const { busy, error, mark } = useMark(a, done);
  const said = saidOf(a);
  return (
    <Panel {...frame} title={t('asked_big')} text={t('asked_text')}>
      {said && <Said e={said} />}
      <div className="ap-do"><Btn size="l" icon="check" busy={busy} disabled={!online} onClick={() => void mark('review')}>{t('asked_btn')}</Btn></div>
      <ErrorLine error={error} />
      {!online && <p>{t('online_only')}</p>}
    </Panel>
  );
}

function Working({ fixed, acts, ...frame }: Frame & { fixed: boolean; acts: Acts }) {
  const { a } = frame;
  const t = useWords()(a);
  const field = useT(fields);
  const f = useFmt();
  const name = useItemName();
  const today = tashkentToday();
  const papers = blockers(a.items);
  const first = papers.find(isBroken) ?? papers[0];
  const [n, m] = [papers.length, a.missing.length];
  const wrong = useWrong(a.missing);
  const back = a.status === 'fix';
  const said = saidOf(a);
  const stop = a.blocks.find((b) => b !== 'documents' && b !== 'profile');
  if (stop) return stop === 'program_gone' ? <Gone {...frame} /> : <Stopped {...frame} stop={stop} />;

  const ready = !n && !m;
  const title = n ? t(papers.every(isBroken) ? 'replace_big' : 'w_papers', { n }) : m ? t(wrong.size === m ? 'correct_big' : 'fields_big', { n: m }) : back ? t(fixed ? 'fix_done_big' : 'w_fix') : t('ready_big');
  const days = { day: f.day(a.send_by), close: f.day(a.close_on) };
  const late = !!a.send_by && a.send_by < today && !wasSent(a);
  // What came back has its day in the strip below; only a day that has passed is worth more words.
  const time = ready && isLastDay(a) ? '' : late ? t('send_late', days) : back ? '' : !a.send_by ? t(ready ? 'no_day_ready' : 'no_day') : !ready ? t(a.close_sure ? 'send_by' : 'send_by_about', days) : a.close_sure && t('uni_until', days);
  const last = ready && isLastDay(a);
  const text = last ? t('last_day', { where: whereOf(t, a) }) : back ? t(fixed && ready ? 'fix_done_text' : 'fix_text') : ready ? t('ready_text', { where: whereOf(t, a) }) : '';
  return (
    <Panel {...frame} title={title} text={[text, n > 0 && m > 0 && t(wrong.size === m ? 'also_wrong' : 'also_fields', { n: m }), time].filter(Boolean).join(' ')}>
      {said && <Said e={said} />}
      <div className="ap-do">
        {n ? (
          <Btn size="l" icon={isBroken(first) ? 'swap' : 'upload-simple'} onClick={() => acts.paper(first)}><Two title={t(isBroken(first) ? 'replace' : 'upload')} text={name(first)} /></Btn>
        ) : m ? (
          <Btn size="l" icon="note-pencil" to={fillIn(sectionOf(a.missing[0]), a.id)}><Two title={t(wrong.has(a.missing[0]) ? 'correct' : 'fill_in')} text={field(a.missing[0] as FieldPath)} /></Btn>
        ) : last ? (
          <>
            <Btn size="l" onClick={acts.steps}>{t('steps_btn')}</Btn>
            <Btn size="l" kind="line" icon="paper-plane-tilt" onClick={acts.send}>{t(back ? 'resend' : 'send_btn')}</Btn>
          </>
        ) : back && !fixed ? (
          <>
            <Btn size="l" onClick={acts.look}>{t('see_papers')}</Btn>
            <Btn size="l" kind="line" icon="paper-plane-tilt" onClick={acts.send}>{t('resend')}</Btn>
          </>
        ) : <Btn size="l" icon="paper-plane-tilt" onClick={acts.send}>{t(back ? 'resend' : 'send_btn')}</Btn>}
        <Already {...frame} />
      </div>
    </Panel>
  );
}

/** The programme has left the catalog, and its university maybe with it. */
function Gone(frame: Frame) {
  const { a } = frame;
  const { listed } = a;
  const t = useWords()(a);
  return (
    <Panel {...frame} title={t('gone_big')} text={t('gone_text')}>
      <div className="ap-do">
        {listed && <Btn size="l" to={`/u/${a.university.slug}`}>{t('gone_btn')}</Btn>}
        <Btn size="l" kind={listed ? 'line' : 'main'} to="/study">{t('others_btn')}</Btn>
        <Already {...frame} />
      </div>
    </Panel>
  );
}

/** Not a matter of papers: this start is not to be had, or its university is not shown for a while. */
function Stopped({ stop, ...frame }: Frame & { stop: SendBlock }) {
  const { a } = frame;
  const t = useWords()(a);
  const f = useFmt();
  const said = saidOf(a);
  const more = a.intakes.length > 0;
  const early = stop === 'too_early';
  return (
    <Panel
      {...frame} title={t(early ? 'early_big' : stop === 'hidden' ? 'w_hidden' : stop === 'closed' ? 'closed_big' : 'no_intake_big')}
      text={stop === 'hidden' ? t('hidden_text') : early ? `${t('early_text', { term: f.term(a.term) })} ${t(more ? 'early_pick' : 'closed_text')}` : t(more ? 'closed_pick' : a.status === 'fix' ? 'closed_wait' : 'closed_text')}
    >
      {said && <Said e={said} />}
      {more && <Starts a={a} />}
      <div className="ap-do">
        {!more && <Btn size="l" to="/study">{t('others_btn')}</Btn>}
        {early && <Btn size={more ? 'm' : 'l'} kind="line" to={fillIn('study', a.id)}>{t('early_btn')}</Btn>}
        <Already {...frame} />
      </div>
    </Panel>
  );
}

/** The other starts of the same programme, each a press away. */
function Starts({ a }: { a: AppDetail }) {
  const t = useWords()(a);
  const f = useFmt();
  const { busy, error, change } = useChange();
  const move = (term: string) => change(async () => {
    await api('PATCH', `/applications/${a.id}`, { term });
    invalidate();
    toast(t('moved', { term: f.term(term) }));
  });
  return (
    <div className="ap-starts">
      <div className="ap-do">
        {a.intakes.map((i, n) => (
          <Btn key={i.term} size="l" kind={n ? 'line' : 'main'} disabled={busy} onClick={() => void move(i.term)}>
            <Two title={t('move', { term: f.term(i.term) })} text={i.close ? t(i.sure ? 'until' : 'until_about', { day: f.day(i.close) }) : t('d_none')} />
          </Btn>
        ))}
      </div>
      <ErrorLine error={error} />
    </div>
  );
}

/** The turn is ours or the university's: what goes on, and until when silence is nothing to worry about. */
function Waiting({ just, ...frame }: Frame & { just: boolean }) {
  const { a, tell } = frame;
  const t = useWords()(a);
  const f = useFmt();
  const name = useItemName();
  const today = tashkentToday();
  if (a.turn === 'staff') {
    const due = dueOf(a);
    const late = !!due && due < today;
    const check = a.status === 'submitted';
    // What comes after our check has its day as well.
    const close = !late && a.marks.includes('sent') && a.close_on && a.close_sure && t('uni_until', { close: f.day(a.close_on) });
    const text = [t(late ? 'ours_late' : check ? (just ? 'sent_text' : 'check_text') : wasSent(a) ? 'again_text' : 'prepare_text', { day: f.day(due), where: whereOf(t, a) }), close].filter(Boolean).join(' ');
    return (
      <Panel {...frame} title={t(just ? 'sent_big' : check ? 'check_big' : 'prepare_big')} text={text}>
        <div className="ap-do">
          {late && <Btn size="l" icon="chat-circle-text" onClick={frame.ask}>{t('ask')}</Btn>}
          <Already {...frame} />
        </div>
      </Panel>
    );
  }
  const day = f.day(a.expected_on);
  const answer = t(!a.expected_on ? 'answer_none' : a.expected_on < today ? 'answer_late' : 'answer_text', { day });
  // It answers them and not us: only they can say that it has.
  const out = isOut(a);
  const answered = (kind?: 'line') => <Btn size="l" kind={kind} onClick={() => tell('answer')}>{t('answered')}</Btn>;
  if (a.status === 'waitlist') {
    return (
      <Panel {...frame} title={t('waitlist_big')} text={t('waitlist_text')}>
        <div className="ap-do"><Btn size="l" to="/study">{t('others_btn')}</Btn>{out && answered('line')}</div>
      </Panel>
    );
  }
  const quietly = a.expected_on && daysBetween(today, a.expected_on) >= 0;
  // Submitted online or by email, and the originals are still at home.
  const { items, until, marked } = postOf(a);
  const post = a.status === 'sent' && a.marks.includes('mailed') && items.length > 0;
  const text = post && [t('post_now', { docs: items.map((i) => name(i)).join(', ') }), until && until >= today && t(marked ? 'posted_by' : 'arrive_by', { day: f.day(until) })];
  return (
    <Panel {...frame} title={t(a.status === 'sent' ? 'sent_uni_big' : a.status === 'mailed' ? 'mailed_big' : 'review_big')} text={text ? text.filter(Boolean).join(' ') : answer}>
      {a.status === 'mailed' && a.post && (
        <p className="ap-place">
          <Icon name="package" />
          <span><span className="sr">{t('post')}: </span>{[a.post.courier, a.post.tracking].filter(Boolean).join(', ')}</span>
          {a.post.tracking && <CopyBtn text={a.post.tracking} label={`${t('tracking')}: ${t('copy')}`} />}
        </p>
      )}
      {out ? <div className="ap-do">{post && <Btn size="l" icon="package" onClick={() => tell('mailed')}>{t('posted_btn')}</Btn>}{answered(post ? 'line' : undefined)}{a.status === 'mailed' && !a.post && <Btn size="l" kind="quiet" icon="package" onClick={() => tell('mailed')}>{t('posted_add')}</Btn>}</div>
        : !quietly && <div className="ap-do"><Btn size="l" kind="line" icon="chat-circle-text" onClick={frame.ask}>{t('ask')}</Btn></div>}
    </Panel>
  );
}

/** Over: a place taken, or a door closed. */
function Ended(frame: Frame) {
  const { a } = frame;
  const t = useWords()(a);
  if (a.status === 'enrolled') return <Panel {...frame} title={t('enrolled_big')} text={t('enrolled_text')} />;
  const why = a.status === 'rejected' ? a.events.filter((e) => e.kind === 'status' && e.status === 'rejected').at(-1)?.note : '';
  return (
    <Panel {...frame} quiet title={t(a.status === 'rejected' ? 'rejected_big' : a.status === 'declined' ? 'declined_big' : 'withdrawn_big')} text={t(a.status === 'rejected' ? 'rejected_text' : 'closed_app_text')}>
      {why && <blockquote className="ap-said"><p><b>{t('rejected_why')}: </b>{why}</p></blockquote>}
      {a.status !== 'rejected' ? <div className="ap-do"><Btn size="l" to={a.listed ? `/u/${a.university.slug}` : '/study'}>{t('start_again')}</Btn></div>
        : isOut(a) && <div className="ap-do"><Btn size="l" kind="quiet" icon="pencil-simple" onClick={() => frame.tell('change')}>{t('change_btn')}</Btn></div>}
    </Panel>
  );
}
