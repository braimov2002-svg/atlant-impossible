// Who looked at or changed what: these are the personal papers of young people.
import { useEffect, useRef, useState } from 'react';
import { addDays, tashkentToday } from '../../shared/dates';
import type { LogRow, StudentRow } from '../../shared/types';
import { api, qs } from '../api';
import { useFmt, useT } from '../context';
import { useAction, useGet } from '../data';
import { deeds, people } from '../i18n/people';
import { go, Link, useRoute } from '../router';
import { Sheet } from '../ui/float';
import { Btn, Empty, ErrorLine, Page, Row, Rows, SearchBox, Show } from '../ui/kit';
import { byDay, useDeed } from './people/deeds';
import { hourOf } from './people/when';
import '../css/people.css';

export default function Log() {
  const t = useT(deeds);
  const { query } = useRoute();
  const student = Number(query.get('student')) || undefined;
  const [pick, setPick] = useState(false);
  return (
    <Page title={t('log')} lead={t('why')}>
      <List key={student ?? 0} student={student} onPick={() => setPick(true)} />
      {pick && <Pick onClose={() => setPick(false)} />}
    </Page>
  );
}

interface Answer { rows: LogRow[]; more: boolean }

function List({ student, onPick }: { student: number | undefined; onPick: () => void }) {
  const t = useT(deeds);
  const f = useFmt();
  const deed = useDeed();
  const q = useGet<Answer>(`/admin/log${qs({ student })}`);
  const { busy, error, run } = useAction();
  const [older, setOlder] = useState<{ page: number; more: boolean } | null>(null);
  // Everything read so far. New lines push the pages along; nothing may fall between two of them.
  const known = useRef(new Map<number, LogRow>()).current;
  const add = (rows: LogRow[]) => rows.forEach((r) => known.set(r.id, r));
  if (q.data) add(q.data.rows);
  const rows = [...known.values()].sort((a, b) => b.id - a.id);
  const next = () =>
    run(async () => {
      const page = (older?.page ?? 1) + 1;
      const d = await api<Answer>('GET', `/admin/log${qs({ student, page })}`);
      add(d.rows);
      setOlder({ page, more: d.more });
    });
  const today = tashkentToday();
  const name = rows.find((r) => r.student)?.student?.name;
  return (
    <div className="stack g24">
      <div className="pp-filter">
        {student && <p>{t('only')} <Link className="link" to={`/staff/students/${student}`}>{name ?? t('only_one')}</Link></p>}
        {student ? <Btn kind="soft" size="s" icon="x" to="/staff/log">{t('all')}</Btn> : <Btn kind="soft" size="s" icon="funnel" onClick={onPick}>{t('by_student')}</Btn>}
      </div>
      <Show q={q} lines={10}>
        {({ more }) => (!rows.length ? <Empty icon="list-magnifying-glass" title={t(student ? 'empty_one' : 'empty')}>{t('empty_text')}</Empty> : (
          <>
            {byDay(rows).map(([day, list]) => (
              <section key={day}>
                <h2 className="h3 pp-day">{day >= addDays(today, -1) && `${t(day === today ? 'on_today' : 'on_yesterday')}, `}{f.day(day)}</h2>
                <ul className={`pp-log ${student ? 'one' : ''}`}>
                  {list.map((r) => {
                    const { text, note } = deed(r);
                    const [from, at] = [hourOf(r.from), hourOf(r.at)];
                    return (
                      <li key={r.id}>
                        <time dateTime={`${r.at.replace(' ', 'T')}Z`}>{at}</time>
                        <b>{r.by || t('nobody')}</b>
                        <span>{text}{note && <small>{note}</small>}{r.n > 1 && <small>{t('times', { n: r.n })}{from !== at && `, ${from}–${at}`}</small>}</span>
                        {!student && r.student && <span><i>{t('student')}: </i><Link className="link" to={`/staff/students/${r.student.id}`}>{r.student.name}</Link></span>}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
            <ErrorLine error={error} />
            {(older ?? { more }).more && <div><Btn kind="line" busy={busy} onClick={() => void next()}>{t('show_more')}</Btn></div>}
          </>
        ))}
      </Show>
    </div>
  );
}

/** Whose lines to show. The list of students, not a student's page: opening that would write a line itself. */
function Pick({ onClose }: { onClose: () => void }) {
  const t = useT(people);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text]);
  // With a keyboard at hand one types at once; on a phone it would only hide the list.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (window.matchMedia('(pointer: fine)').matches) box.current!.querySelector('input')!.focus();
  }, []);
  const read = useGet<{ students: StudentRow[] }>(`/staff/students${qs({ q: q || undefined })}`);
  // As on the list itself: what was found stays while the next letters are looked up.
  const last = useRef<StudentRow[]>(undefined);
  if (read.data) last.current = read.data.students.length ? read.data.students : undefined;
  return (
    <Sheet title={t('whose_log')} onClose={onClose} tall>
      <div className="stack g12" ref={box}>
        <SearchBox label={t('find')} placeholder={t('find_by')} value={text} onChange={setText} />
        <Show q={{ ...read, data: read.data?.students ?? (read.error ? undefined : last.current) }}>
          {(list) => (list.length ? (
            <Rows label={t('students')}>{list.map((s) => <Row key={s.id} onClick={() => { onClose(); void go(`/staff/log?student=${s.id}`); }} title={s.name} sub={s.email} />)}</Rows>
          ) : <p className="muted">{q ? t('nothing', { q }) : t('none')}</p>)}
        </Show>
      </div>
    </Sheet>
  );
}
