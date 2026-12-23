import { useEffect, useRef, useState } from 'react';
import { serverNow, tashkentToday } from '../../shared/dates';
import { cannotWait } from '../../shared/next';
import type { AppDetail } from '../../shared/types';
import { ApiError } from '../api';
import type { PageProps } from '../app';
import { Answer, saidOf } from '../applications/answer';
import { About, cardOf, Mail, Post } from '../applications/facts';
import { Fields } from '../applications/fields';
import { Ahead, SubmitGuide } from '../applications/guide';
import { Prepare } from '../applications/interview';
import { TellSheet, type Tell } from '../applications/mark';
import { Afterwards, Others } from '../applications/others';
import { Programme } from '../applications/panel';
import { OwedPapers, Papers, SentPapers, usePapers } from '../applications/papers';
import { Ask, People } from '../applications/people';
import { SendSheet } from '../applications/send';
import { Sure, type Step } from '../applications/sure';
import { Unmet } from '../applications/unmet';
import { isLastDay, isOut, isPressing, msOf } from '../applications/when';
import { useWords } from '../applications/words';
import { useT } from '../context';
import { invalidate, useGet } from '../data';
import { applications } from '../i18n/applications';
import { go, Link, setQuery, useRoute } from '../router';
import { OthersSend } from '../ui/docs';
import { Menu, toast } from '../ui/float';
import { History } from '../ui/history';
import { Banner, Btn, Empty, Page, Section, Show } from '../ui/kit';
import { Route } from '../ui/line';
import { smooth, useMedia } from '../ui/media';
import '../css/applications.css';

export default function Application({ params }: PageProps) {
  const t = useT(applications);
  const q = useGet<AppDetail>(`/applications/${params.id}`);
  const gone = q.error instanceof ApiError && q.error.code === 'not_found';
  // Deleted in another window: what is still in memory is no longer true.
  if (q.data && !gone) return <One key={q.data.id} a={q.data} reload={q.reload} />;
  return (
    <Page title={t('apps')} back="/apps">
      {gone ? <Empty icon="paper-plane-tilt" title={t('missing')} action={<Btn to="/apps">{t('to_apps')}</Btn>}>{t('missing_text')}</Empty> : <Show q={q} lines={10}>{() => null}</Show>}
    </Page>
  );
}

const CAN_WITHDRAW = ['submitted', 'fix', 'preparing', 'sent', 'mailed', 'review', 'interview', 'waitlist'];
/** What may lie over the page. */
type Over = 'send' | 'ask' | Tell | Step;

function One({ a, reload }: { a: AppDetail; reload: () => Promise<void> }) {
  const t = useWords()(a);
  const wide = useMedia('(min-width: 1200px)'); // as .with-aside in styles.css
  const { docs, sheets, acts } = usePapers(a);
  const asked = useRoute().query.has('sent');
  const [over, setOver] = useState<Over | null>(asked ? 'sent' : null);
  /** The status to which the student's own press has brought it: the line shows that step once. */
  const [to, setTo] = useState('');
  /** The status in which sending was turned down. */
  const [failed, setFailed] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const out = isOut(a);
  const open = (a.status === 'draft' || a.status === 'fix') && !out;
  const offered = a.status === 'accepted';
  const can: Record<Over, boolean> = {
    ask: true, send: open, sent: a.marks.includes('sent'), mailed: a.marks.includes('mailed'), answer: out, change: out,
    drop: a.status === 'draft', withdraw: CAN_WITHDRAW.includes(a.status), accept: offered, decline: offered, back: !!a.undo,
  };
  const now = over && can[over] ? over : null;
  // From the card of the programme they come with this one question; whoever comes back later does not.
  useEffect(() => {
    if (asked) setQuery({ sent: null });
  }, [asked]);

  /** Back to the answer: the news stands there, and the button that opened the sheet may be gone. */
  const settle = () => {
    setOver(null);
    // The sheet first gives the focus back to that button.
    setTimeout(() => {
      heading.current?.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: smooth() });
    });
  };
  const moved = async (status: string) => {
    setTo(status);
    invalidate();
    await reload();
    settle();
  };
  /** The student has written something down: a new state is news, a number put right is not. */
  const told = async (status: string) => {
    if (status !== a.status) return moved(status);
    invalidate();
    await reload();
    setOver(null);
    toast(t('saved'));
  };
  const refused = async () => {
    invalidate();
    await reload();
    setFailed(a.status);
    settle();
  };
  const dropped = async () => {
    // First away from the page of what is no longer there, then ask for everything anew.
    await go('/apps', { replace: true });
    toast(t('dropped'));
    invalidate();
  };
  // It has moved on while the question stood there, in another window or by the hand of our staff.
  const late = !!over && !now;
  useEffect(() => {
    if (late) settle();
  }, [late]);

  const said = saidOf(a);
  // Our staff asked for a change: a paper brought since then is the sign that it was made.
  const fixed = !!said && a.items.some((i) => docs.some((d) => d.id === i.doc_id && d.created_at > said.at));
  const just = to === a.status;
  const ask = () => setOver('ask');
  const steps = () => {
    const fold = document.querySelector('#ap-ahead > details') as HTMLDetailsElement;
    fold.open = true;
    fold.querySelector('summary')!.focus({ preventScroll: true });
    fold.scrollIntoView({ behavior: smooth() });
  };
  const close = () => setOver(null);

  // The guide needs the whole width: what else there is to know stands below it.
  const guide = can.sent && !out && (a.status === 'preparing' || cannotWait(a, tashkentToday()));
  const beside = wide && !guide;
  const way = <Section title={t('way')}><div className={just ? 'ap-moved' : ''}><Route line={a.line} shape={guide ? 'auto' : 'col'} /></div></Section>;
  const about = <About a={a} />;
  const people = <People a={a} ask={ask} />;
  const items = [
    // Without anything beside it the question stands far below.
    !beside && { label: t('ask'), icon: 'chat-circle-text' as const, run: ask },
    out && { label: t(a.number ? 'number_btn' : 'number_add'), icon: 'pencil-simple' as const, run: () => setOver('sent') },
    can.mailed && { label: t(!a.post && a.status !== 'mailed' ? 'posted_btn' : a.post?.tracking ? 'posted_change' : 'posted_add'), icon: 'package' as const, run: () => setOver('mailed') },
    out && a.status !== 'sent' && a.status !== 'mailed' && { label: t('change_btn'), icon: 'envelope-simple' as const, run: () => setOver('change') },
    can.back && { label: t('back_btn'), icon: 'arrow-counter-clockwise' as const, run: () => setOver('back') },
    can.drop && { label: t('drop'), icon: 'trash' as const, bad: true, run: () => setOver('drop') },
    can.withdraw && { label: t('withdraw'), icon: 'x-circle' as const, bad: true, run: () => setOver('withdraw') },
  ];
  return (
    <><Page title={a.university.name} back="/apps" actions={items.some(Boolean) && <Menu label={t('more')} items={items} />} aside={beside && <>{way}{about}{people}</>}>
      <div className={`stack g24 ${just ? 'ap-moved' : ''}`}>
        {a.listed ? <Link className="ap-head" to={cardOf(a)}><Programme a={a} /></Link> : <div className="ap-head"><Programme a={a} /></div>}
        {failed === a.status && <Banner tone="bad" title={t('not_sent')}>{t('not_sent_text')}</Banner>}
        {open && !a.shut && a.listed && <Unmet a={a} />}
        {guide ? <SubmitGuide a={a} heading={heading} line ask={ask} tell={setOver} acts={acts} /> : (
          <Answer
            a={a} heading={heading} line={!wide} just={just} fixed={fixed} ask={ask} sure={setOver} tell={setOver} done={moved}
            acts={{ paper: acts.upload, send: () => { setFailed(''); setOver('send'); }, steps, look: () => document.getElementById('ap-papers')?.scrollIntoView({ behavior: smooth() }) }}
          />
        )}
        {!guide && isPressing(a) && <Ahead a={a} open={isLastDay(a)} acts={acts} ask={ask} tell={setOver} />}
      </div>
      {open && a.shut !== 'gone' && (
        <>
          {a.missing.length > 0 && <Fields missing={a.missing} application={a.id} />}
          <Papers a={a} acts={acts} />
        </>
      )}
      {a.status === 'interview' && a.interview_at && msOf(a.interview_at) > +serverNow() && <Prepare a={a} />}
      {!open && a.turn !== 'nobody' && <OwedPapers a={a} acts={acts} />}
      {a.turn !== 'nobody' && a.shut !== 'gone' && <OthersSend items={a.items.filter((i) => i.direct)} ask={ask} />}
      {a.status === 'enrolled' && <Afterwards a={a} />}
      {(a.status === 'rejected' || a.status === 'waitlist' || a.shut === 'gone' || a.shut === 'hidden' || (a.shut === 'closed' && !a.intakes.length)) && <Others />}
      {!beside && way}
      <Mail a={a} />
      {a.status !== 'mailed' && <Post a={a} />}
      {!beside && about}
      {!open && !guide && <SentPapers a={a} acts={acts} />}
      {a.events.length > 0 && <Section title={t('history')}><History events={a.events} /></Section>}
      {!beside && people}
      {sheets}
    </Page>
      {/* Not inside the page: that is built anew when its side column comes, and an open question would forget what was asked. */}
      {now === 'send' ? <SendSheet a={a} onClose={close} onSent={moved} onRefused={refused} />
        : now === 'ask' ? <Ask a={a} onClose={close} />
        : now === 'sent' || now === 'mailed' || now === 'answer' || now === 'change' ? <TellSheet a={a} what={now} onClose={close} onDone={told} onBack={() => setOver('back')} />
        : now && <Sure a={a} step={now} onClose={close} onDone={now === 'drop' ? dropped : moved} />}
    </>
  );
}
