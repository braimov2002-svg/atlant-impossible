// The questionnaire: five steps, every question can be left or answered with «I don't know», and the
// results are one press away at any time. Which question stands where is in answers/steps.ts.
import { useEffect, useRef, useState } from 'react';
import { QUESTIONS, type Question } from '../../shared/profile';
import { nextOf } from '../app';
import { ASK, AskedBox, lead } from '../answers/questions';
import { beginAt, isDone, ORDER, questionIn, questionsOf, RARE, stepIn, stepOf, stillOpen, type Step } from '../answers/steps';
import { TallyBar, TallyPanel, useTally, type Tally } from '../answers/tally';
import { useApp, useT } from '../context';
import { forgetHeld } from '../choose/device';
import { forgetChoice } from '../choose/store';
import { forgetGuest } from '../guest';
import { answers, asked as about, steps, steps_short } from '../i18n/answers';
import { profile } from '../i18n/profile';
import { usePerson, useProfile } from '../matches';
import { nextOnEnter } from '../profile/ask';
import { DraftBox, save, stay, useArrival, useDraft } from '../profile/draft';
import { Saved, Trouble } from '../profile/sign';
import { go, Link, useRoute } from '../router';
import { confirm, toast } from '../ui/float';
import { Btn, Empty, Icon, Page, Show } from '../ui/kit';
import { useMedia } from '../ui/media';
import '../css/profile.css';
import '../css/answers.css';

export default function Answers() {
  const { user } = useApp();
  const t = useT(answers);
  const staff = !!user && user.role !== 'student';
  return <Page title={t(staff ? 'staff_title' : 'title')} back="/study">{staff ? <Staff /> : user ? <Student /> : <Guest />}</Page>;
}
function Student() {
  return <Show q={useProfile()} lines={8}>{(info) => <DraftBox info={info}><Questionnaire /></DraftBox>}</Show>;
}
function Guest() {
  return <DraftBox info={usePerson()}><Questionnaire /></DraftBox>;
}
/** Our staff look at the same pages as everybody, but have nothing to answer. */
function Staff() {
  const t = useT(answers);
  return (
    <Empty icon="list-checks" title={t('staff')} action={<div className="cluster"><Btn to="/study">{t('to_programmes')}</Btn><Btn kind="line" to="/staff/students">{t('to_students')}</Btn></div>}>
      {t('staff_text')}
    </Empty>
  );
}

/** Whoever was sent here for one answer goes back to where it was missing. */
function backTo(next: string) {
  const [page, , program] = new URL(next, 'http://app').pathname.slice(1).split('/');
  return page === 'study' ? 'to_study' : page === 'u' ? (program ? 'to_program' : 'to_place') : page === 'apps' ? 'to_app' : 'to_before';
}

function Questionnaire() {
  const { p, state } = useDraft();
  const { query } = useRoute();
  const t = useT(answers);
  const title = useT(steps);
  const tally = useTally();
  const { asked } = tally;
  const wide = useMedia('(min-width: 1024px)'); // as in answers.css
  const from = questionIn(query);
  const next = nextOf(query, '');
  const to = (place: { step: Step } | { q: Question }) => `/study/answers?${new URLSearchParams({ ...place, ...(next ? { next } : {}) })}`;

  const [first] = useState(() => beginAt(p));
  const step = stepIn(query) ?? first;
  const at = ORDER.indexOf(step);
  const last = at === ORDER.length - 1;
  // A question that was asked on this visit does not vanish with its answer.
  const [seen, setSeen] = useState<ReadonlySet<Question>>(new Set());
  const more = QUESTIONS.filter((q) => (q === from || (RARE.includes(q) && asked.open.has(q))) && !seen.has(q));
  if (more.length) setSeen(new Set([...seen, ...more]));
  useLead(from, tally.is === 'loading');
  const top = useArrival<HTMLHeadingElement>(step);

  const way = next
    ? { to: next, long: t(backTo(next)), short: t('back_short') }
    : tally.is === 'empty' ? { to: '/study', long: t('see_countries'), short: t('countries_short') } : { to: '/study', long: t('see'), short: t('see_short') };
  return (
    <AskedBox value={asked}>
      <div className="an">
        <div className="an-main">
          <nav className="an-way" aria-label={t('steps')}>
            <ol>
              {ORDER.map((s, i) => <Station key={s} s={s} n={i + 1} here={s === step} done={tally.is !== 'loading' && isDone(s, p, asked, seen)} to={to({ step: s })} />)}
            </ol>
          </nav>
          <div className="an-form" onKeyDown={nextOnEnter}>
            <h2 ref={top} tabIndex={-1} className="h1 pf-top">{title(step)}<span className="sr">, {t('step_n', { n: at + 1, all: ORDER.length })}</span></h2>
            {at === 0 && <p className="page-lead">{t('lead')}</p>}
            {questionsOf(step, p, asked, seen).map((q) => { const Ask = ASK[q]; return <Ask key={q} />; })}
          </div>
          {last && <Rest tally={tally} to={to} />}
          {!wide && <Kept />}
          <div className="an-onward">
            {at > 0 && <Btn kind="line" size="l" to={to({ step: ORDER[at - 1] })} onClick={stay}>{t('back')}</Btn>}
            {!last && <Btn kind={next ? 'line' : 'main'} size="l" className={next ? undefined : 'pf-next'} to={to({ step: ORDER[at + 1] })} onClick={stay}>{t('next_step', { name: title(ORDER[at + 1]) })}</Btn>}
            {(last || next) && <Btn size="l" className="pf-next" to={way.to}>{way.long}</Btn>}
          </div>
          {last && <Keep />}
        </div>
        {wide ? (
          <div className="an-side">
            <Trouble />
            <TallyPanel tally={tally} action={<Btn kind="soft" full to={way.to}>{way.long}</Btn>}><Kept /></TallyPanel>
          </div>
        ) : (
          <TallyBar tally={tally} action={<Btn kind="soft" size="s" to={way.to}>{way.short}</Btn>}>
            {state === 'failed' && <Failed />}
          </TallyBar>
        )}
      </div>
    </AskedBox>
  );
}

function Station({ s, n, here, done, to }: { s: Step; n: number; here: boolean; done: boolean; to: string }) {
  const t = useT(answers);
  const name = useT(steps_short);
  return (
    <li className={done ? 'done' : undefined}>
      <Link to={to} onClick={stay} aria-current={here ? 'step' : undefined}>
        <span className="an-dot">{done ? <Icon name="check" size={16} /> : n}</span>
        <span className="an-name">{name(s)}{done && <span className="sr">, {t('step_done')}</span>}</span>
      </Link>
    </li>
  );
}

/** To the question of the address, and once more when the catalog has come and the page above it has grown. */
function useLead(q: Question | null, loading: boolean) {
  const led = useRef<Question | null>(null);
  useEffect(() => {
    if (!q) led.current = null;
    else {
      const here = document.activeElement;
      // Whoever has gone on meanwhile is left alone.
      const gone = led.current === q && here !== document.body && !document.querySelector(`[data-q='${q}']`)?.contains(here);
      if (!gone && lead(q)) led.current = q;
    }
  }, [q, loading]);
}

/** A private window may refuse to keep anything. */
const keeps = () => {
  try {
    localStorage.setItem('apply_try', '1');
    localStorage.removeItem('apply_try');
    return true;
  } catch {
    return false;
  }
};
function Kept() {
  const { guest } = useDraft();
  const t = useT(answers);
  const [fine] = useState(keeps);
  if (guest && !fine) return <p className="an-lost small"><Icon name="warning/fill" size={18} />{t('not_here')}</p>;
  return <Saved calm={t(guest ? 'by_itself_here' : 'by_itself')} saved={guest ? t('saved_here') : undefined} />;
}
/** On a phone there is room for one line only, but it is always in sight. */
function Failed() {
  const { online } = useApp();
  const t = useT(profile);
  return (
    <p className="an-fail" role="alert">
      <Icon name="warning-circle/fill" size={20} /><span className="grow"><b>{t('not_saved')}</b> <span className="small">{t('not_saved_text')}</span></span>
      {online && <Btn kind="line" size="s" onClick={() => void save()}>{t('retry')}</Btn>}
    </p>
  );
}

/** After the last question: which answers would tell more. Those of this step stand right above. */
function Rest({ tally, to }: { tally: Tally; to: (place: { q: Question }) => string }) {
  const { p } = useDraft();
  const t = useT(answers);
  const name = useT(about);
  const open = stillOpen(p, tally.asked).filter((x) => stepOf(x.question) !== 'papers').slice(0, 5);
  if (!open.length) return null;
  return (
    <section className="an-rest">
      <h2 className="h3">{t('still')}</h2>
      <ul>
        {open.map(({ question, count }) => (
          <li key={question}><Link className="link" to={to({ q: question })} onClick={() => stay()}>{name(question)}</Link> <span className="muted">{t('still_n', { n: count })}</span></li>
        ))}
      </ul>
    </section>
  );
}
/** An account is offered once, at the end, and nothing depends on it. On somebody else's device one leaves nothing behind. */
function Keep() {
  const { guest } = useDraft();
  const { told } = usePerson();
  const t = useT(answers);
  const forget = async () => {
    if (!(await confirm({ title: t('forget_ask'), yes: t('forget'), danger: true }))) return;
    await save();
    forgetGuest();
    forgetChoice();
    await forgetHeld();
    toast(t('forgotten'));
    stay(true);
    await go('/study/answers?step=you');
  };
  return guest && (
    <section className="panel an-keep">
      <div className="stack g4"><h2 className="h3">{t('keep')}</h2><p className="muted">{t('keep_text')}</p></div>
      <div className="cluster">
        <Btn kind="line" to="/register?next=/study">{t('register')}</Btn>
        {told && <Btn kind="quiet" onClick={() => void forget()}>{t('forget')}</Btn>}
      </div>
    </section>
  );
}
