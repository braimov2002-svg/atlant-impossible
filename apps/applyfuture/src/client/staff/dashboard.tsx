// «What must be done today?»
import { useState } from 'react';
import { daysBetween, tashkentToday } from '../../shared/dates';
import type { Dashboard, Letter, Person } from '../../shared/types';
import { useMe, useT } from '../context';
import { useGet } from '../data';
import { desk } from '../i18n/desk';
import { Link } from '../router';
import type { IconName } from '../ui/icons';
import { Btn, ErrorLine, Icon, Page, Row, Rows, Section, Show } from '../ui/kit';
import { useMedia } from '../ui/media';
import { Closing } from './desk/closing';
import { DataPart } from './desk/data';
import { FirstDay } from './desk/first';
import { Results } from './desk/results';
import { CaseRow, useTodo } from './desk/words';
import '../css/desk.css';

/** Late, or due within a week. What waits until an admission opens is not urgent. */
const pressing = (list: Dashboard['urgent']) => list.filter((a) => !a.due || daysBetween(tashkentToday(), a.due.on) <= 7);
/** Nothing has been sent yet and nobody waits for anything: still the time of setting things up. */
const isQuiet = ({ counts: n, urgent, closing, results }: Dashboard) =>
  !urgent.length && !closing.length && !results.some((r) => r.sent) && !(n.fix + n.at_university + n.accepted + n.letters + n.threads + n.requests);

export default function DashboardPage() {
  const t = useT(desk);
  const me = useMe();
  const q = useGet<Dashboard>('/staff/dashboard');
  const wide = useMedia('(min-width: 1024px)');
  const quiet = !!q.data && isQuiet(q.data);
  const side = q.data && !quiet && <Side d={q.data} />;
  return (
    <Page title={t('home')} aside={wide && side}>
      <Show q={q} lines={9}>
        {(d) => (quiet ? me.role === 'admin' ? <FirstDay d={d} otherwise={<Quiet d={d} />} /> : <Quiet d={d} /> : (
          <div className="dk-today">
            <Now d={d} />
            {pressing(d.urgent).length > 1 && (
              <Section title={t('urgent')} action={d.counts.waiting > pressing(d.urgent).length && <Link className="link" to="/staff/queue">{t('show_all')}</Link>}>
                <div className="dk-list"><Rows>{pressing(d.urgent).map((a) => <CaseRow key={a.id} a={a} to={`/staff/queue/${a.id}`} />)}</Rows></div>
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

/** No application has come yet: then the catalog is our work. */
const Quiet = ({ d }: { d: Dashboard }) => <div className="dk-first"><Now d={d} /><DataPart data={d.data} /></div>;

/** The one sentence with the numbers that matter, and the button for the most urgent thing. */
function Now({ d }: { d: Dashboard }) {
  const { counts: n, urgent } = d;
  const t = useT(desk);
  const todo = useTodo();
  const first = urgent[0];
  if (first) {
    return (
      <section className="panel brand dk-answer">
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
function Side({ d: { counts: n, data } }: { d: Dashboard }) {
  const t = useT(desk);
  const q = useGet<{ letters: (Letter & { student: Person })[] }>(n.letters ? '/letters' : null);
  const letters = q.data?.letters ?? [];
  const [all, setAll] = useState(false);
  const line = (key: 'talks' | 'asks', icon: IconName, to: string, count: number) => count > 0 && <Row to={to} lead={<Icon name={icon} size={24} />} title={t(`wait_${key}`, { n: count })} />;
  const FEW = 5;
  return (
    <>
      {n.letters + n.threads + n.requests > 0 && (
        <Section title={t('waits')}>
          <Rows>
            {(all ? letters : letters.slice(0, FEW)).map((l) => (
              <Row
                key={l.id} to={l.application_id ? `/staff/queue/${l.application_id}` : `/staff/students/${l.student.id}`} lead={<Icon name="envelope-simple" size={24} />}
                title={l.subject || t('no_subject')} sub={<>{t('wait_letter', { name: l.student.name })}<br />{l.from}</>}
              />
            ))}
            {letters.length > FEW && !all && <li className="dk-more"><Btn kind="quiet" size="s" onClick={() => setAll(true)}>{t('see_all', { n: letters.length })}</Btn></li>}
            {line('talks', 'chat-circle-text', '/staff/messages', n.threads)}
            {line('asks', 'question', '/staff/requests', n.requests)}
          </Rows>
          <ErrorLine error={q.error} />
        </Section>
      )}
      <DataPart data={data} />
    </>
  );
}
