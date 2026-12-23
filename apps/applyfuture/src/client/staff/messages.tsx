// All conversations with our students: side by side with the open one on a computer, one after the
// other on a phone. None is opened by itself, because an opened one counts as read.
import { useEffect, useRef } from 'react';
import { tashkentToday } from '../../shared/dates';
import type { Message, Person, Thread } from '../../shared/types';
import { qs } from '../api';
import { useFmt, useT } from '../context';
import { useGet } from '../data';
import { people } from '../i18n/people';
import { Link, pageOf, setQuery, useRoute } from '../router';
import { Chat } from '../ui/chat';
import { Avatar, Btn, Count, Empty, Page, Pager, SearchBox, Show } from '../ui/kit';
import { useMedia } from '../ui/media';
import { dayOf, hourOf } from './people/when';
import '../css/people.css';

export default function Messages() {
  const t = useT(people);
  const { query } = useRoute();
  const wide = useMedia('(min-width: 1024px)');
  const id = Number(query.get('student')) || undefined;
  const page = pageOf(query);
  const threads = useGet<{ threads: Thread[]; more: boolean }>(`/staff/threads${qs({ page: page > 1 ? page : undefined })}`);
  // The same answer the conversation itself shows: one request for both.
  const talk = useGet<{ student: Person; messages: Message[] }>(id ? `/messages?student=${id}` : null);
  const name = talk.data?.student.name ?? threads.data?.threads.find((x) => x.student.id === id)?.student.name;
  const newest = talk.data?.messages.at(-1)?.id;
  const { reload } = threads;
  useEffect(() => {
    if (id && newest) void reload(); // it is read now, or somebody has just written in it
  }, [id, newest, reload]);
  useEffect(() => {
    const timer = setInterval(() => document.hidden || void reload(), 15_000);
    return () => clearInterval(timer);
  }, [reload]);
  useEffect(() => {
    if (id && !wide && name) document.title = `${name} — ApplyFuture`;
  }, [id, wide, name]);
  // Opened to be answered, from the list or from a notice: on a computer one can write at once.
  const beside = useRef<HTMLElement>(null);
  const shown = !!threads.data;
  useEffect(() => {
    if (id && shown && window.matchMedia('(pointer: fine)').matches) beside.current?.querySelector('textarea')?.focus();
  }, [id, shown]);
  // Whoever was unread stays on top for as long as the page is open: a line does not run away from under the hand that pressed it.
  const top = useRef(new Set<number>()).current;
  threads.data?.threads.forEach((x) => x.unread && top.add(x.student.id));

  const who = id && <Link className="pp-name" title={t('to_student')} to={`/staff/students/${id}`}>{name ?? t('student')}</Link>;
  const open = id && <Chat key={id} student={id} empty={<p className="muted">{t('chat_empty')}</p>} />;
  if (id && !wide) return <Page title={who} back="/staff/messages"><div className="pp-one">{open}</div></Page>;
  return (
    <Page title={t('messages')}>
      <Show q={threads} lines={8}>
        {(d) => (!d.threads.length && !id ? <Empty icon="chat-circle-text" title={t('threads_none')} action={<Btn to="/staff/students">{t('to_students')}</Btn>}>{t('threads_none_text')}</Empty> : (
          <div className="pp-talks">
            <Threads list={d.threads} more={d.more} top={top} open={id} />
            {wide && (
              <section className="pp-open" ref={beside}>
                {id ? <><h2 className="h2">{who}</h2>{open}</>
                  : <Empty icon="chat-circle-text" title={t('pick')}>{t('pick_text')}</Empty>}
              </section>
            )}
          </div>
        ))}
      </Show>
    </Page>
  );
}

/** From here on a list is searched rather than read. */
const LONG = 8;
function Threads({ list, more, top, open }: { list: Thread[]; more: boolean; top: Set<number>; open: number | undefined }) {
  const t = useT(people);
  const f = useFmt();
  const { query } = useRoute();
  const [q, page] = [query.get('q') ?? '', pageOf(query)];
  const words = q.trim().toLowerCase();
  const shown = list
    .filter((x) => x.student.name.toLowerCase().includes(words))
    .sort((a, b) => Number(top.has(b.student.id)) - Number(top.has(a.student.id)) || b.last.at.localeCompare(a.last.at));
  const today = tashkentToday();
  return (
    <nav className="pp-threads" aria-label={t('threads')}>
      {(list.length > LONG || q) && <SearchBox label={t('find_thread')} value={q} onChange={(x) => setQuery({ q: x })} />}
      {!shown.length && list.length > 0 && <p className="muted">{t('nothing', { q: q.trim() })}</p>}
      {/* Only this page of the list is searched. */}
      {words && (more || page > 1) && <p><Link className="link" to={`/staff/students${qs({ q: q.trim() })}`}>{t('to_students')}</Link></p>}
      <ul>
        {shown.map(({ student, last, unread }) => {
          const day = dayOf(last.at);
          return (
            <li key={student.id}>
              <Link className={`pp-thread ${unread ? 'new' : ''}`} to={`/staff/messages${qs({ student: student.id, q: q || undefined, page: page > 1 ? page : undefined })}`} replace={!!open} aria-current={student.id === open ? 'page' : undefined}>
                <Avatar name={student.name} size={44} />
                <span className="pp-thread-top"><b>{student.name}</b><time>{day === today ? hourOf(last.at) : f.day(day)}</time></span>
                <span className="pp-thread-said"><span>{last.staff ? t('from_us', { text: last.body }) : last.body}</span>{!!unread && <><Count n={unread} /><span className="sr">{t('unread', { n: unread })}</span></>}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      <Pager page={page} more={more} onTurn={(n) => setQuery({ page: n > 1 ? String(n) : null })} />
    </nav>
  );
}
