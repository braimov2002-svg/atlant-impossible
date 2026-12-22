// Finding a student in a second: one field, one list, the newest first.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { StudentRow } from '../../shared/types';
import { qs } from '../api';
import { useFmt, useMe, useT } from '../context';
import { useGet } from '../data';
import { people } from '../i18n/people';
import { go, Link, setQuery, useRoute } from '../router';
import { Btn, CopyBtn, Empty, Icon, Meter, Page, Row, Rows, SearchBox, Show, StatusMark } from '../ui/kit';
import { useMedia } from '../ui/media';
import '../css/people.css';

interface List { students: StudentRow[]; total: number; page_size: number }

export default function Students() {
  const t = useT(people);
  const me = useMe();
  const { query } = useRoute();
  const q = query.get('q') ?? '';
  const page = Math.max(1, Math.trunc(Number(query.get('page'))) || 1);
  const read = useGet<List>(`/staff/students${qs({ q: q || undefined, page: page > 1 ? page : undefined })}`);
  const wide = useMedia('(min-width: 720px)');
  const mouse = useMedia('(pointer: fine)');
  // An old address: there are fewer pages by now.
  const pages = read.data && Math.ceil(read.data.total / read.data.page_size);
  const beyond = pages !== undefined && page > Math.max(1, pages);
  useEffect(() => {
    if (beyond) setQuery({ page: pages > 1 ? String(pages) : null });
  }, [beyond, pages]);
  // The last list stays until the next one is here: nothing blinks while somebody types. «Nobody» is not carried over to the next name.
  const last = useRef<List>(undefined);
  const now = beyond ? undefined : read.data;
  if (now) last.current = now.total ? now : undefined;
  const list = now ?? (read.error ? undefined : last.current);

  const [text, setText] = useState(q);
  const sent = useRef(q);
  /** Enter was pressed: the first one is opened as soon as the answer to these words is here. */
  const [enter, setEnter] = useState(false);
  useEffect(() => {
    // Changed by «back», not by typing.
    if (q !== sent.current) setText((sent.current = q));
  }, [q]);
  useEffect(() => {
    const words = text.trim();
    if (words === sent.current) return;
    const timer = setTimeout(() => {
      sent.current = words;
      setQuery({ q: words, page: null });
    }, 250);
    return () => clearTimeout(timer);
  }, [text]);
  useEffect(() => {
    if (!enter || text.trim() !== q || (!read.data && !read.error)) return;
    setEnter(false);
    const first = q && read.data?.students[0];
    if (first) void go(`/staff/students/${first.id}`);
  }, [enter, text, q, read.data, read.error]);

  const site = location.origin;
  const invite = (kind: 'main' | 'soft') => <CopyBtn kind={kind} text={site}>{t('copy_link')}</CopyBtn>;
  const turn = (n: number) => {
    setQuery({ page: n > 1 ? String(n) : null });
    window.scrollTo(0, 0);
  };
  if (now && !now.total && !q) {
    return (
      <Page title={t('students')}>
        {me.role === 'admin'
          ? <Empty icon="users-three" title={t('none')} action={<div className="stack g12"><p className="pp-site">{site}</p><div>{invite('main')}</div></div>}>{t('none_text')}</Empty>
          : <Empty icon="users-three" title={t('none_mine')} action={<Btn to="/staff/queue">{t('to_queue')}</Btn>}>{t('none_mine_text')}</Empty>}
      </Page>
    );
  }
  return (
    <Page title={t('students')}>
      <div className="stack g20">
        <form className="pp-find" onSubmit={(e) => { e.preventDefault(); mouse ? setEnter(true) : (document.activeElement as HTMLElement).blur(); }}>
          <SearchBox label={t('find')} placeholder={t('find_by')} value={text} onChange={setText} autoFocus={mouse} />
          <p className={!list || list.total ? 'muted' : 'sr'} role="status">{list && (q ? <>{t('found', { n: list.total })}{mouse && list.total > 0 && `. ${t('enter')}`}</> : t('count', { n: list.total }))}</p>
        </form>
        <Show q={{ ...read, data: list }} lines={8}>
          {({ students, total, page_size }) => (!total ? (
            <Empty icon="magnifying-glass" title={t('nothing', { q })} action={<Btn kind="soft" onClick={() => setText('')}>{t('clear_search')}</Btn>}>{t('nothing_text')}</Empty>
          ) : (
            <>
              <div className={now ? '' : 'pp-old'} aria-busy={!now}>{wide ? <Table list={students} /> : <Rows label={t('students')}>{students.map((s) => <Line key={s.id} s={s} />)}</Rows>}</div>
              {total > page_size && (
                <nav className="pp-pager" aria-label={t('pages')}>
                  <Btn kind="line" size="s" icon="caret-left" disabled={page < 2} onClick={() => turn(page - 1)}>{t('page_prev')}</Btn>
                  <span className="tab-num">{(page - 1) * page_size + 1}–{Math.min(total, page * page_size)} / {total}</span>
                  <Btn kind="line" size="s" className="pp-after" icon="caret-right" disabled={page * page_size >= total} onClick={() => turn(page + 1)}>{t('page_next')}</Btn>
                </nav>
              )}
            </>
          ))}
        </Show>
        <div className="pp-invite">
          {me.role !== 'admin' && <p className="muted">{t('whose')}</p>}
          <p className="muted">{t('invite')} <span className="pp-site">{site}</span></p>
          {invite('soft')}
        </div>
      </div>
    </Page>
  );
}

/** Who looks after the student, as the person at the screen would say it. */
function useKeeper() {
  const t = useT(people);
  const { id } = useMe();
  return (s: StudentRow): ReactNode => (!s.manager ? <span className="muted">{t('keeper_none')}</span> : s.manager.id === id ? t('you') : s.manager.name);
}

function Table({ list }: { list: StudentRow[] }) {
  const t = useT(people);
  const f = useFmt();
  const keeper = useKeeper();
  return (
    <table className="table pp-table">
      <thead>
        <tr>
          <th>{t('student')}</th><th className="pp-room">{t('phone')}</th><th>{t('profile')}</th><th>{t('apps')}</th><th>{t('keeper')}</th><th className="pp-room">{t('seen')}</th>
        </tr>
      </thead>
      <tbody>
        {list.map((s) => {
          const to = `/staff/students/${s.id}`;
          return (
            // The name is the link; a press anywhere else in the line does the same, unless words are being selected.
            <tr
              key={s.id} onClick={(e) => {
                if ((e.target as Element).closest('a') || getSelection()?.toString()) return;
                e.ctrlKey || e.metaKey ? window.open(to) : void go(to);
              }}
            >
              <td><Link className="pp-who" to={to}>{s.name}</Link><span className="pp-mail">{s.email}</span></td>
              <td className="pp-room nowrap">{s.phone ? <a className="pp-tel" href={`tel:${s.phone}`}>{f.phone(s.phone)}</a> : <span className="muted">{t('blank')}</span>}</td>
              <td><span className="pp-full"><Meter value={s.percent} label={t('filled', { n: s.percent })} /><span className="tab-num">{s.percent}%</span></span></td>
              <td>{s.status ? <><StatusMark status={s.status} /><span className="pp-mail">{t('apps_n', { n: s.applications })}</span></> : <span className="muted">{t('apps_0')}</span>}</td>
              <td>{keeper(s)}</td>
              <td className="pp-room">{s.seen_at ? f.ago(s.seen_at) : <span className="muted">{t('seen_never')}</span>}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Line({ s }: { s: StudentRow }) {
  const t = useT(people);
  const keeper = useKeeper();
  return (
    <Row to={`/staff/students/${s.id}`} title={s.name} sub={s.manager && <>{t('keeper')}: {keeper(s)}</>}>
      <span className="pp-line">
        {s.status && <StatusMark status={s.status} />}
        <span className="muted">{s.status ? t('apps_n', { n: s.applications }) : t('filled', { n: s.percent })}</span>
        {!s.status && s.percent === 100 && <Icon name="check" size={16} />}
      </span>
    </Row>
  );
}
