// Both legal texts look the same: the answer, the rest in short, then section by section.
import type { ReactNode } from 'react';
import { uzText } from '../../shared/names';
import { dayText } from '../../shared/notify';
import { CONSENT_VERSION } from '../../shared/types';
import { useApp, useT } from '../context';
import { legal } from '../i18n/legal';
import { Btn, Page, Row, Rows, Section } from '../ui/kit';
import { Contacts } from './contacts';
import { useMedia } from '../ui/media';
import '../css/account.css';

export interface Part {
  id: string;
  title: string;
  text: string;
  /** The same in one line, for the summary. */
  short?: string;
  after?: ReactNode;
}

/** The address stays as it is: the router knows no places inside a page. */
function jump(id: string) {
  const el = document.getElementById(id)!;
  el.scrollIntoView();
  el.focus({ preventScroll: true });
}

export function Legal({ title, answer, parts }: { title: string; answer: string; parts: Part[] }) {
  const { user, org, lang } = useApp();
  const t = useT(legal);
  const roomy = useMedia('(min-width: 1100px)'); // as .with-aside in styles.css
  const reach = !!(org.phone || org.telegram || org.email || org.address);
  const all: Part[] = [
    ...parts,
    { id: 'changes', title: t('changes'), text: t('changes_text') },
    { id: 'ask', title: t('ask'), text: reach ? uzText(org.address) : t('ask_none'), after: <>{user?.consent && user.role === 'student' && <Btn kind="soft" icon="chat-circle-text" to="/messages">{t('ask_here')}</Btn>}<Contacts /></> },
  ];
  return (
    <Page
      title={title} back={user ? (user.consent ? '/settings' : '/welcome') : undefined}
      aside={roomy && (
        <nav className="ac-contents" aria-label={t('contents')}>
          <h2 className="h3">{t('contents')}</h2>
          <ul>{all.map((p) => <li key={p.id}><button type="button" onClick={() => jump(p.id)}>{p.title}</button></li>)}</ul>
        </nav>
      )}
    >
      <section className="panel cobalt stack g12">
        <p className="answer">{answer}</p>
        <p>{t('since', { day: dayText(CONSENT_VERSION, lang) })}</p>
      </section>
      <Section title={t('short')}>
        <Rows label={t('short')}>{parts.filter((p) => p.short).map((p) => <Row key={p.id} title={p.short} onClick={() => jump(p.id)} />)}</Rows>
      </Section>
      {all.map((p) => (
        <section key={p.id} id={p.id} className="ac-part" tabIndex={-1} aria-labelledby={`${p.id}-h`}>
          <h2 className="h2" id={`${p.id}-h`}>{p.title}</h2>
          <Words text={p.text} />
          {p.after}
        </section>
      ))}
    </Page>
  );
}

function Words({ text }: { text: string }) {
  if (!text) return null;
  return (
    <div className="prose">
      {text.split('\n\n').map((block, i) =>
        block.startsWith('- ') ? (
          <ul key={i} className="ac-list">{block.slice(2).split('\n- ').map((line) => <li key={line}><Line text={line} /></li>)}</ul>
        ) : <p key={i}>{block}</p>,
      )}
    </div>
  );
}
/** "Profile: your goal, …": what a line is about stands out. */
function Line({ text }: { text: string }) {
  const [, about, rest] = /^([^.:]{2,40}:)(.*)$/s.exec(text) ?? [];
  return about ? <><b>{about}</b>{rest}</> : text;
}
