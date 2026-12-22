// Universities students ask for and we do not have: the most wanted on top, answered once for all who asked.
import { useState, type ReactNode } from 'react';
import { COUNTRIES, type Country } from '../../shared/names';
import type { UniRequest } from '../../shared/types';
import { useFmt, useMe, useT } from '../context';
import { useGet } from '../data';
import { places } from '../i18n/places';
import { unis } from '../i18n/universities';
import { line } from '../places/words';
import { Link, pageOf, setQuery, useRoute } from '../router';
import { Btn, Empty, Page, Pager, Show, Tabs } from '../ui/kit';
import { Tile } from '../ui/tile';
import { Answer, newPath, requestsAt } from './universities/answer';
import { useNext } from './universities/next';
import { askers, keyOf, useWishes, type Wish } from './universities/wishes';
import '../css/universities.css';

/** So many answered ones at a time, and so many students under one university. */
const PART = 30;
const FEW = 4;

export default function Requests() {
  const t = useT(unis);
  const q = useGet<{ requests: UniRequest[]; more: boolean }>(requestsAt(pageOf(useRoute().query)));
  return <Page title={t('requests')}><Show q={q} lines={8}>{({ requests, more }) => <List all={requests} more={more} />}</Show></Page>;
}

function List({ all, more }: { all: UniRequest[]; more: boolean }) {
  const t = useT(unis);
  const together = useWishes();
  const { query } = useRoute();
  const student = Number(query.get('student')) || 0;
  const mine = student ? all.filter((r) => r.student?.id === student) : all;
  const open = mine.filter((r) => r.status === 'open');
  const answered = mine.filter((r) => r.status !== 'open');
  const page = pageOf(query);
  const cut = more || page > 1;
  const wishes = together(open);
  // Who comes for one student sees at once what there is.
  const show = query.get('show') ?? ((student || page > 1) && !open.length ? 'answered' : 'open');
  const [parts, setParts] = useState(1);

  const [picked, setPicked] = useState<Wish | null>(null);
  /** Back from the editor: the university asked for has just been added. */
  const back = Number(query.get('answer')) || 0;
  const wish = picked ?? (back ? [...together(all.filter((r) => r.status === 'open')), ...together(all.filter((r) => r.id === back))].find((w) => w.requests.some((r) => r.id === back)) : undefined);
  const from = useNext(!!wish, '.un-reply');
  const answer = (w: Wish, i: number) => {
    from(i);
    setPicked(w);
  };
  const close = () => {
    setPicked(null);
    if (back) setQuery({ answer: null, university: null });
  };

  const name = mine[0]?.student?.name;
  const everybody = <Btn kind="line" onClick={() => setQuery({ student: null, show: null })}>{t('r_everybody')}</Btn>;
  if (student && !name) return <Empty icon="buildings" title={t('r_only_none')} action={everybody}>{t(cut ? 'r_cut' : 'r_none_text')}</Empty>;
  return (
    <div className="stack g20">
      {student ? <div className="un-lead"><h2 className="h2">{t('r_only', { name: name! })}</h2>{everybody}</div>
        : open.length > 0 && <div className="un-lead"><div><h2 className="h2">{t('r_wait', { n: open.length })}</h2><p className="muted">{t('r_wait_text')}</p></div></div>}
      <Tabs
        label={t('show')} value={show === 'answered' ? 'answered' : 'open'} onChange={(k) => setQuery({ show: k })}
        tabs={[{ key: 'open', label: t('r_open'), count: open.length }, { key: 'answered', label: t('r_answered'), count: cut ? undefined : answered.length }]}
      />
      {show === 'answered' ? (
        answered.length ? (
          <>
            <ul className="rows">{answered.slice(0, parts * PART).map((r, i) => <Answered key={r.id} r={r} onChange={() => answer(together([r])[0], i)} />)}</ul>
            {answered.length > parts * PART && <Btn kind="line" className="un-self" onClick={() => setParts(parts + 1)}>{t('show_more')}</Btn>}
          </>
        ) : <Empty icon="chat-circle-text" title={t('r_none_answered')} />
      ) : wishes.length ? <ul className="rows">{wishes.map((w, i) => <Waiting key={w.requests[0].id} wish={w} onAnswer={() => answer(w, i)} />)}</ul>
        : <Empty icon="check-circle" title={t('r_none')}>{t('r_none_text')}</Empty>}
      <Pager page={page} more={more} onTurn={(n) => setQuery({ page: n > 1 ? String(n) : null, show: null })} />
      {wish && <Answer wish={wish} university={Number(query.get('university')) || undefined} onClose={close} />}
    </div>
  );
}

const useWhere = () => {
  const f = useFmt();
  return (list: UniRequest[]) => {
    const country = list.find((r) => r.country)?.country ?? '';
    return Object.hasOwn(COUNTRIES, country) ? f.country(country as Country) : country;
  };
};

function Waiting({ wish, onAnswer }: { wish: Wish; onAnswer: () => void }) {
  const t = useT(unis);
  const f = useFmt();
  const where = useWhere();
  const admin = useMe().role === 'admin';
  const [whole, setWhole] = useState(false);
  const { name, here, requests } = wish;
  const some = whole ? requests : requests.slice(0, FEW);
  const n = askers(requests);
  return (
    <li className="un-wish">
      <Tile word={here?.slug ?? name} size={44} plain={!here} />
      <div className="row-main">
        <h3 className="row-title">{name}</h3>
        <span className="row-sub">{line([where(requests), n > 1 && t('r_students', { n })])}</span>
        {here && <span className="mark ok"><Link className="link" to={`/u/${here.slug}`}>{t('r_here')}</Link></span>}
      </div>
      <ul className="un-who">
        {some.map((r) => (
          <Who key={r.id} r={r} day={f.ago(r.created_at)}>
            {keyOf(r.name) !== keyOf(name) && <p className="small muted">{t('r_wrote', { name: r.name })}</p>}
            {r.note && <p>{r.note}</p>}
          </Who>
        ))}
        {some.length < requests.length && <li><Btn kind="quiet" size="s" className="un-more" onClick={() => setWhole(true)}>{t('r_more', { n: requests.length - some.length })}</Btn></li>}
      </ul>
      <div className="un-acts">
        <Btn kind="soft" size="s" className="un-reply" aria-label={`${t('r_answer')}: ${name}`} onClick={onAnswer}>{t('r_answer')}</Btn>
        {admin && !here && <Btn kind="line" size="s" icon="plus" to={newPath(wish)}>{t('a_add')}</Btn>}
      </div>
    </li>
  );
}

function Answered({ r, onChange }: { r: UniRequest; onChange: () => void }) {
  const t = useT(unis);
  const w = useT(places);
  const f = useFmt();
  const where = useWhere();
  const u = r.university;
  return (
    <li className="un-wish">
      <Tile word={u?.slug ?? r.name} size={44} plain={!u} />
      <div className="row-main">
        <h3 className="row-title">{r.name}</h3>
        <span className="row-sub">{where([r])}</span>
        {u ? <span className="mark ok"><Link className="link" to={`/u/${u.slug}`}>{w('r_added')}{keyOf(u.name) !== keyOf(r.name) && `: ${u.name}`}</Link></span>
          : <span className={`mark ${r.status === 'done' ? 'ok' : 'off'}`}>{w(r.status === 'done' ? 'r_done' : 'r_declined')}</span>}
      </div>
      <ul className="un-who"><Who r={r} day={f.day(r.answered_at)}><p>{r.answer}</p></Who></ul>
      <div className="un-acts"><Btn kind="quiet" size="s" className="un-reply" aria-label={`${t('r_change')}: ${r.name}, ${r.student!.name}`} onClick={onChange}>{t('r_change')}</Btn></div>
    </li>
  );
}

const Who = ({ r, day, children }: { r: UniRequest; day: string; children: ReactNode }) => (
  <li><p><Link className="link" to={`/staff/students/${r.student!.id}`}>{r.student!.name}</Link> <span className="small muted nowrap">{day}</span></p>{children}</li>
);
