// «What must be done today?»
import { useState } from 'react';
import type { Dashboard, Letter, Person } from '../../shared/types';
import { useFmt, useMe, useT } from '../context';
import { useGet } from '../data';
import { desk } from '../i18n/desk';
import { Link } from '../router';
import type { IconName } from '../ui/icons';
import { Btn, ErrorLine, Icon, Page, Row, Rows, Section, Show } from '../ui/kit';
import { useMedia } from '../ui/media';
import { Closing } from './desk/closing';
import { FirstDay, FirstDayStaff } from './desk/first';
import { Results } from './desk/results';
import { CompareSheet } from './desk/uni';
import { CaseRow, useTodo } from './desk/words';
import '../css/desk.css';

/** Nothing has been sent yet and nobody waits for anything: still the time of setting things up. */
const isQuiet = ({ counts: n, urgent, closing, results }: Dashboard) =>
  !urgent.length && !closing.length && !results.some((r) => r.sent) && !(n.fix + n.at_university + n.accepted + n.letters + n.threads + n.requests);

export default function DashboardPage() {
  const t = useT(desk);
  const me = useMe();
  const q = useGet<Dashboard>('/staff/dashboard');
  const wide = useMedia('(min-width: 1100px)');
  const quiet = !!q.data && isQuiet(q.data);
  const side = q.data && !quiet && <Side d={q.data} />;
  return (
    <Page title={t('home')} aside={wide && side}>
      <Show q={q} lines={9}>
        {(d) => (quiet ? me.role === 'admin' ? <FirstDay students={d.students ?? 0} otherwise={<Now d={d} />} /> : <FirstDayStaff /> : (
          <div className="dk-today">
            <Now d={d} />
            {d.urgent.length > 1 && (
              <Section title={t('urgent')} action={d.counts.waiting > d.urgent.length && <Link className="link" to="/staff/queue">{t('show_all')}</Link>}>
                <div className="dk-list"><Rows>{d.urgent.map((a) => <CaseRow key={a.id} a={a} to={`/staff/queue/${a.id}`} />)}</Rows></div>
              </Section>
            )}
            {!wide && side}
            <Closing list={d.closing} />
            <Results months={d.results} />
          </div>
        ))}
      </Show>
    </Page>
  );
}

/** The one sentence with the numbers that matter, and the button for the most urgent thing. */
function Now({ d }: { d: Dashboard }) {
  const { counts: n, urgent } = d;
  const t = useT(desk);
  const todo = useTodo();
  const first = urgent[0];
  if (first) {
    return (
      <section className="panel cobalt dk-answer">
        <h2 className="answer">{t(n.late ? (n.late === n.waiting ? 'now_all_late' : 'now_late') : 'now', { n: n.waiting, late: n.late })}</h2>
        <p className="lead">{t('now_first', { name: first.student!.name, uni: first.university.name })} {todo(first).text}.</p>
        <Btn size="l" to={`/staff/queue/${first.id}`}>{t('now_btn')}</Btn>
      </section>
    );
  }
  const rest = [n.fix && t('rest_fix', { n: n.fix }), n.at_university && t('rest_uni', { n: n.at_university }), n.accepted && t('rest_accepted', { n: n.accepted })].filter(Boolean).join(' ');
  return (
    <section className="dk-answer dk-calm">
      <h2 className="answer">{t('now_none')}</h2>
      <p className="lead">{rest || t('none_all_text')}</p>
      {isQuiet(d) ? <Btn kind="soft" to="/staff/students">{t('now_students')}</Btn> : <Btn kind="soft" to="/staff/queue?filter=all">{t('now_none_btn')}</Btn>}
    </section>
  );
}

/** What waits besides the applications: only where there is something. */
function Side({ d: { counts: n, stale } }: { d: Dashboard }) {
  const t = useT(desk);
  const f = useFmt();
  const { data, error } = useGet<{ letters: (Letter & { student: Person })[] }>(n.letters ? '/letters' : null);
  const letters = data?.letters ?? [];
  const [open, setOpen] = useState<Dashboard['stale'][number]>();
  const [all, setAll] = useState(false);
  const [allLetters, setAllLetters] = useState(false);
  const line = (key: 'talks' | 'asks', icon: IconName, to: string, count: number) => count > 0 && <Row to={to} lead={<Icon name={icon} size={24} />} title={t(`wait_${key}`, { n: count })} />;
  const FEW = 5;
  return (
    <>
      {n.letters + n.threads + n.requests > 0 && (
        <Section title={t('waits')}>
          <Rows>
            {(allLetters ? letters : letters.slice(0, FEW)).map((l) => (
              <Row
                key={l.id} to={l.application_id ? `/staff/queue/${l.application_id}` : `/staff/students/${l.student.id}`} lead={<Icon name="envelope-simple" size={24} />}
                title={l.subject || t('no_subject')} sub={<>{t('wait_letter', { name: l.student.name })}<br />{l.from}</>}
              />
            ))}
            {letters.length > FEW && !allLetters && <li className="dk-more"><Btn kind="quiet" size="s" onClick={() => setAllLetters(true)}>{t('see_all', { n: letters.length })}</Btn></li>}
            {line('talks', 'chat-circle-text', '/staff/messages', n.threads)}
            {line('asks', 'tray', '/staff/requests', n.requests)}
          </Rows>
          <ErrorLine error={error} />
        </Section>
      )}
      {stale.length > 0 && (
        <Section title={t('old_unis')}>
          <p className="muted dk-hint">{t('old_unis_text')}</p>
          <Rows>{(all ? stale : stale.slice(0, FEW)).map((u) => <Row key={u.id} onClick={() => setOpen(u)} title={u.name} sub={t('old_uni', { day: f.day(u.checked_at) })} />)}</Rows>
          {stale.length > FEW && !all && <div className="dk-more"><Btn kind="quiet" size="s" onClick={() => setAll(true)}>{t('see_all', { n: stale.length })}</Btn></div>}
        </Section>
      )}
      {open && <CompareSheet id={open.id} name={open.name} onClose={() => setOpen(undefined)} />}
    </>
  );
}
