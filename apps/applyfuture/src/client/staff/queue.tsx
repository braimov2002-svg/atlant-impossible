// The queue: every application one may see, and the one that is being worked on beside it.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { AppDetail, AppRow } from '../../shared/types';
import { ApiError, qs } from '../api';
import type { PageProps } from '../app';
import { useT } from '../context';
import { useGet } from '../data';
import { desk } from '../i18n/desk';
import { go, setQuery, useRoute } from '../router';
import { Btn, Empty, Page, Rows, SearchBox, Show, Skeleton, Tabs } from '../ui/kit';
import { useMedia } from '../ui/media';
import { Case } from './desk/case';
import { Check } from './desk/check';
import { ReachMenu } from './desk/people';
import { CaseRow, listOf } from './desk/words';
import '../css/desk.css';

const FILTERS = ['work', 'mine', 'student', 'university', 'done', 'all'] as const;
type Filter = (typeof FILTERS)[number];
interface List { applications: AppRow[]; counts: Record<Filter, number> }

export default function Queue({ params }: PageProps) {
  const t = useT(desk);
  const { query } = useRoute();
  const split = useMedia('(min-width: 1200px)'); // as .with-aside in styles.css
  const small = useMedia('(max-width: 1023px)');
  const id = params.id ? Number(params.id) : 0;
  const filter = FILTERS.find((k) => k === query.get('filter')) ?? 'work';
  const q = query.get('q') ?? '';
  const to = (one?: number, by = filter) => `/staff/queue${one ? `/${one}` : ''}${qs({ filter: by === 'work' ? '' : by, q })}`;

  const one = useGet<AppDetail>(id ? `/applications/${id}` : null);
  /** Handed to a colleague meanwhile, perhaps under one's eyes: what was read before does not count any more. */
  const lost = one.error instanceof ApiError && one.error.status === 404;
  const read = useGet<List>(id && !split ? null : `/staff/queue${qs({ filter, q })}`);
  // The last list stays until the next one is here: nothing blinks while somebody types.
  const last = useRef<List>(undefined);
  if (read.data) last.current = read.data;
  const list = read.data ?? (read.error ? undefined : last.current);

  // Beside the list there is always a case: the one that is most urgent, until another is chosen.
  const first = read.data?.applications[0]?.id;
  useEffect(() => {
    if (split && !id && first) void go(to(first), { replace: true });
  }, [split, id, first]);

  const box = useRef<HTMLDivElement>(null);
  const pane = useRef<HTMLElement>(null);
  const wait = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** The arrows go through the list at once; the case opens when they have come to rest. */
  const keys = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const rows = [...(box.current?.querySelectorAll<HTMLAnchorElement>('.dk-row') ?? [])];
    const at = rows.indexOf(document.activeElement as HTMLAnchorElement);
    if (e.key === 'Enter' && split && at >= 0) {
      // The keyboard goes on in the case itself, not behind the hundred rows that follow.
      e.preventDefault();
      clearTimeout(wait.current);
      void go(rows[at].getAttribute('href')!, { replace: rows[at].hasAttribute('aria-current') });
      return pane.current?.focus({ preventScroll: true });
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    const next = at < 0 ? step > 0 && rows[0] : rows[at + step];
    if (!next) return;
    e.preventDefault();
    next.focus();
    clearTimeout(wait.current);
    if (split) wait.current = setTimeout(() => void go(next.getAttribute('href')!, { replace: true }), 250);
  };
  useEffect(() => () => clearTimeout(wait.current), []);

  // What was looked for begins at the top.
  useEffect(() => {
    box.current?.scrollTo(0, 0);
  }, [q, filter]);
  // Wherever one comes from, the open case can be seen in the list. Only the list moves, never the page.
  useEffect(() => {
    const row = box.current?.querySelector('[aria-current]')?.getBoundingClientRect();
    if (!row) return;
    const { top, bottom } = box.current!.getBoundingClientRect();
    const end = Math.min(bottom, innerHeight);
    if (row.top < top || row.bottom > end) box.current!.scrollTop += row.top - top - (end - top - row.height) / 2;
  }, [split, id, !list]);

  const theCase = lost ? <Empty icon="lock-simple" title={t('gone')} action={<Btn to={to()}>{t('to_queue')}</Btn>}>{t('gone_text')}</Empty> : <Show q={one} lines={10}>{(a) => <Case key={a.id} a={a} split={split} />}</Show>;
  const student = lost ? undefined : one.data?.student;
  if (id && query.has('check') && !lost) return <Check q={one} back={to(id)} />;
  if (id && !split) return <Page title={student?.name ?? t('application')} back={to()} actions={small && student && <ReachMenu student={student} />}>{theCase}</Page>;
  const find = <div className="dk-find" onKeyDown={keys}><Find q={q} /></div>;
  return (
    <Page title={t('queue')} width="full" actions={split && find}>
      <div className="dk-page">
        {!split && find}
        <Tabs
          label={t('queue')} value={filter} tabs={FILTERS.map((key) => ({ key, label: t(`tab_${key}`), count: list?.counts[key] }))}
          // Another list, another case: the first of the new ones opens.
          onChange={(k) => (split ? void go(to(0, k), { replace: true }) : setQuery({ filter: k === 'work' ? null : k }))}
        />
        <Show q={{ ...read, data: list }} lines={8}>
          {({ applications, counts }) => {
            const lines = (some: AppRow[], name: Filter) => <Rows label={t(`tab_${name}`)}>{some.map((a) => <CaseRow key={a.id} a={a} to={to(a.id)} open={split ? a.id === id : undefined} />)}</Rows>;
            // These two hold cases of every kind: what is for us stands first, and the rest under headings of its own.
            const kinds = filter === 'mine' || filter === 'all' ? [...new Set(applications.map(listOf))] : [];
            const rows = applications.length > 0 && (
              <div className={`dk-list ${read.data ? '' : 'dk-old'}`} ref={box} onKeyDown={keys} aria-busy={!read.data}>
                {kinds.length ? kinds.map((k) => <section key={k}><h2 className="h3 dk-kind">{t(`tab_${k}`)}</h2>{lines(applications.filter((a) => listOf(a) === k), k)}</section>) : lines(applications, filter)}
                {counts[filter] > applications.length && <p className="small muted">{t('first_n', { n: applications.length })}</p>}
              </div>
            );
            const none = !rows && <None filter={filter} q={q} all={counts.all} />;
            return split && (rows || id) ? <div className="dk-desk">{rows || none}<section className="dk-pane" ref={pane} tabIndex={-1} aria-label={t('application')}>{id ? theCase : <Skeleton lines={10} />}</section></div> : rows || none;
          }}
        </Show>
      </div>
    </Page>
  );
}

/** The server is asked a moment after the last letter. */
function Find({ q }: { q: string }) {
  const t = useT(desk);
  const [text, setText] = useState(q);
  const sent = useRef(q);
  useEffect(() => {
    // Changed by «back», not by typing.
    if (q !== sent.current) setText((sent.current = q));
  }, [q]);
  useEffect(() => {
    const words = text.trim();
    if (words === sent.current) return;
    const timer = setTimeout(() => setQuery({ q: (sent.current = words) || null }), 300);
    return () => clearTimeout(timer);
  }, [text]);
  return <SearchBox label={t('find')} placeholder={t('find_by')} value={text} onChange={setText} />;
}

function None({ filter, q, all }: { filter: Filter; q: string; all: number }) {
  const t = useT(desk);
  if (!q) return <Empty icon={filter === 'work' ? 'checks' : 'tray'} title={t(`none_${filter}`)} action={filter !== 'all' && all > 0 && <Btn kind="soft" onClick={() => setQuery({ filter: 'all' })}>{t('see_all', { n: all })}</Btn>}>{t(`none_${filter}_text`)}</Empty>;
  const elsewhere = filter !== 'all' && all > 0;
  return (
    <Empty
      icon="magnifying-glass" title={t(elsewhere ? 'nothing_here' : 'nothing', { q })}
      action={<div className="cluster">{elsewhere && <Btn onClick={() => setQuery({ filter: 'all' })}>{t('see_all', { n: all })}</Btn>}<Btn kind="soft" onClick={() => setQuery({ q: null })}>{t('clear_find')}</Btn></div>}
    >
      {t(elsewhere ? 'nothing_here_text' : 'nothing_text')}
    </Empty>
  );
}
