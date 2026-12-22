import { useRef, useState } from 'react';
import type { AppDetail } from '../../shared/types';
import { api, ApiError } from '../api';
import type { PageProps } from '../app';
import { Answer, saidOf } from '../applications/answer';
import { About, Mail, Portal, Post } from '../applications/facts';
import { Fields } from '../applications/fields';
import { Prepare } from '../applications/interview';
import { Afterwards, Others } from '../applications/others';
import { OwedPapers, Papers, SentPapers, usePapers } from '../applications/papers';
import { Ask, People } from '../applications/people';
import { SendSheet } from '../applications/send';
import { isOver } from '../applications/when';
import { useErrorText, useFmt, useT } from '../context';
import { invalidate, useGet } from '../data';
import { applications } from '../i18n/applications';
import { go, Link } from '../router';
import { confirm, Menu, toast } from '../ui/float';
import { History } from '../ui/history';
import { Banner, Btn, Empty, Page, Section, Show } from '../ui/kit';
import { Route } from '../ui/line';
import { useMedia } from '../ui/media';
import { Tile } from '../ui/tile';
import '../css/applications.css';

export default function Application({ params }: PageProps) {
  const t = useT(applications);
  const q = useGet<AppDetail>(`/applications/${params.id}`);
  if (q.data) return <One key={q.data.id} a={q.data} reload={q.reload} />;
  const gone = q.error instanceof ApiError && q.error.code === 'not_found';
  return (
    <Page title={t('apps')} back="/apps">
      {gone ? <Empty icon="paper-plane-tilt" title={t('missing')} action={<Btn to="/apps">{t('to_apps')}</Btn>}>{t('missing_text')}</Empty> : <Show q={q} lines={10}>{() => null}</Show>}
    </Page>
  );
}

function One({ a, reload }: { a: AppDetail; reload: () => Promise<void> }) {
  const t = useT(applications);
  const f = useFmt();
  const wide = useMedia('(min-width: 1100px)');
  const { docs, sheets, acts } = usePapers(a);
  const [over, setOver] = useState<'send' | 'ask' | null>(null);
  /** The status it had when it moved on under the student's hand: the line shows the step once. */
  const [from, setFrom] = useState('');
  const [failed, setFailed] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const open = a.status === 'draft' || a.status === 'fix';

  const smooth = () => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
  const top = () => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: smooth() });
  };
  const moved = async () => {
    invalidate();
    await reload();
    setFrom(a.status);
    setFailed(false);
    setOver(null);
    // The sheet gives the focus back to a button that is no longer there.
    setTimeout(top);
  };
  const said = saidOf(a);
  // Our staff asked for a change: a paper brought since then is the sign that it was made.
  const fixed = !!said && a.items.some((i) => docs.some((d) => d.id === i.doc_id && d.created_at > said.at));

  const way = <Section title={t('way')}><Route line={a.line} shape="col" /></Section>;
  const about = <About a={a} />;
  const people = <People a={a} ask={() => setOver('ask')} />;
  return (
    <Page title={a.university.name} back="/apps" actions={<Actions a={a} ask={!wide && (() => setOver('ask'))} />} aside={wide && <>{way}{about}{people}</>}>
      <div className={`stack g24 ${from ? 'ap-moved' : ''}`}>
        <Link className="ap-head" to={`/u/${a.university.slug}`}><Tile word={a.university.slug} size={56} /><span><b>{f.text(a.program.name)}</b><span>{f.term(a.term)}</span></span></Link>
        {failed && <Banner tone="bad" title={t('not_sent')}>{t('not_sent_text')}</Banner>}
        <Answer
          a={a} heading={heading} line={!wide} just={!!from} fixed={fixed} ask={() => setOver('ask')} moved={moved}
          acts={{ paper: acts.upload, send: () => { setFailed(false); setOver('send'); }, look: () => document.getElementById('ap-papers')?.scrollIntoView({ behavior: smooth() }) }}
        />
      </div>
      {open && a.shut !== 'gone' && (
        <>
          {a.missing.length > 0 && <Fields missing={a.missing} />}
          <Papers a={a} acts={acts} />
        </>
      )}
      {a.status === 'interview' && a.interview_at && !isOver(a) && <Prepare a={a} />}
      {!open && a.turn !== 'nobody' && <OwedPapers a={a} acts={acts} />}
      {a.status === 'enrolled' && <Afterwards a={a} />}
      {(a.status === 'rejected' || a.status === 'waitlist' || a.shut === 'gone' || (a.shut === 'closed' && !a.intakes.length)) && <Others />}
      {!wide && way}
      <Mail a={a} />
      <Portal a={a} />
      <Post a={a} />
      {!wide && about}
      {!open && <SentPapers a={a} acts={acts} />}
      {a.events.length > 0 && <Section title={t('history')}><History events={a.events} /></Section>}
      {!wide && people}
      {sheets}
      {over === 'send' && <SendSheet a={a} onClose={() => setOver(null)} onSent={moved} onBlocked={() => { setOver(null); setFailed(true); setTimeout(top); }} />}
      {over === 'ask' && <Ask a={a} onClose={() => setOver(null)} />}
    </Page>
  );
}

const CAN_WITHDRAW = ['submitted', 'fix', 'preparing', 'sent', 'mailed', 'review', 'interview', 'waitlist'];
/** What is not done every day: giving up. On a phone also the question, which stands far below there. */
function Actions({ a, ask }: { a: AppDetail; ask: false | (() => void) }) {
  const t = useT(applications);
  const text = useErrorText();
  const withdraw = async () => {
    if (!(await confirm({ title: t('withdraw_q'), text: t('withdraw_text'), yes: t('withdraw_yes'), no: t('keep'), danger: true }))) return;
    await act('POST', `/applications/${a.id}/withdraw`, t('withdrawn'));
  };
  const drop = async () => {
    if (!(await confirm({ title: t('drop_q'), text: t('drop_text', { uni: a.university.name }), yes: t('remove'), no: t('keep'), danger: true }))) return;
    await act('DELETE', `/applications/${a.id}`, t('dropped'));
  };
  const act = async (method: 'POST' | 'DELETE', path: string, done: string) => {
    try {
      await api(method, path);
      // First away from the page of what is no longer there, then ask for everything anew.
      if (method === 'DELETE') await go('/apps', { replace: true });
      toast(done);
    } catch (e) {
      toast(text(e), { tone: 'bad' });
    }
    invalidate();
  };
  const items = [
    ask && { label: t('ask'), icon: 'chat-circle-text' as const, run: ask },
    a.status === 'draft' && { label: t('drop'), icon: 'trash' as const, bad: true, run: () => void drop() },
    CAN_WITHDRAW.includes(a.status) && { label: t('withdraw'), icon: 'x-circle' as const, bad: true, run: () => void withdraw() },
  ];
  return items.some(Boolean) && <Menu label={t('more')} items={items} />;
}
