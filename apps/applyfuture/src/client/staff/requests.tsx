// Institutions students looked for and did not find: the most wanted on top, entered into the catalog from here, answered once for all who asked.
import { useState, type ReactNode } from 'react';
import { isCountry } from '../../shared/names';
import type { DataCountry, DataPlace, UniRequest } from '../../shared/types';
import { useMe } from '../context';
import { useGet } from '../data';
import { Link, pageOf, setQuery, useRoute } from '../router';
import { Btn, Empty, Flag, Mark, Page, Pager, Show, Tabs } from '../ui/kit';
import { useWords } from './data/facts';
import { deskOf } from './data/institution/way';
import { Answer } from './data/lists/answer';
import { useLand } from './data/lists/country';
import { useNext } from './data/lists/next';
import { PlaceSheet } from './data/lists/place-form';
import { askers, keyOf, requestsAt, useEntered, useWishes, type Wish } from './data/lists/wishes';

/** So many answered ones at a time, and so many students under one institution. */
const PART = 30;
const FEW = 4;

export default function Requests() {
  const { t } = useWords();
  const list = useGet<{ requests: UniRequest[]; more: boolean }>(requestsAt(pageOf(useRoute().query)));
  const entered = useEntered();
  const q = {
    data: list.data && entered.data && { ...list.data, ...entered.data },
    error: list.error ?? entered.error,
    loading: list.loading || entered.loading,
    reload: async () => void (await Promise.all([list.reload(), entered.reload()])),
  };
  return <Page title={t('requests')} lead={t('dl_w_text')}><Show q={q} lines={8}>{(x) => <List {...x} />}</Show></Page>;
}

function List({ requests: all, more, countries, places }: { requests: UniRequest[]; more: boolean; countries: DataCountry[]; places: DataPlace[] }) {
  const { t } = useWords();
  const together = useWishes(places);
  const { query } = useRoute();
  const student = Number(query.get('student')) || 0;
  const mine = student ? all.filter((r) => r.student!.id === student) : all;
  const open = mine.filter((r) => r.status === 'open');
  const answered = mine.filter((r) => r.status !== 'open');
  const page = pageOf(query);
  const cut = more || page > 1;
  const wishes = together(open);
  // Who comes for one student sees at once what there is.
  const show = query.get('show') ?? ((student || page > 1) && !open.length ? 'answered' : 'open');
  const [parts, setParts] = useState(1);
  const [adding, setAdding] = useState<Wish | null>(null);
  const [wish, setWish] = useState<Wish | null>(null);
  const from = useNext(!!wish, '.dl-reply');
  const answer = (w: Wish, i: number) => {
    from(i);
    setWish(w);
  };
  const landOf = (w: Wish) => countries.find((c) => c.code === whereOf(w.requests));

  const name = mine[0]?.student!.name;
  const everybody = <Btn kind="line" size="s" onClick={() => setQuery({ student: null, show: null })}>{t('dl_w_everybody')}</Btn>;
  if (student && !name) return <Empty icon="buildings" title={t('dl_w_only_none')} action={everybody}>{t(cut ? 'dl_w_cut' : 'dl_w_none_text')}</Empty>;
  return (
    <div className="stack g20">
      {student > 0 && <div className="split"><h2 className="h2">{t('dl_w_only', { name: name! })}</h2>{everybody}</div>}
      <Tabs
        label={t('requests')} value={show === 'answered' ? 'answered' : 'open'} onChange={(k) => setQuery({ show: k })}
        tabs={[{ key: 'open', label: t('dl_r_open'), count: open.length }, { key: 'answered', label: t('dl_r_done'), count: cut ? undefined : answered.length }]}
      />
      {show === 'answered' ? (
        answered.length ? (
          <>
            <div className="dl-wishes"><ul className="rows">{answered.slice(0, parts * PART).map((r, i) => <Answered key={r.id} r={r} onChange={() => answer(together([r])[0], i)} />)}</ul></div>
            {answered.length > parts * PART && <div><Btn kind="line" onClick={() => setParts(parts + 1)}>{t('show_more')}</Btn></div>}
          </>
        ) : <Empty icon="chat-circle-text" title={t('dl_w_none_answered')} />
      ) : wishes.length ? (
        <div className="dl-wishes">
          <ul className="rows">{wishes.map((w, i) => <Waiting key={w.requests[0].id} wish={w} land={landOf(w)} onAdd={countries.length ? () => setAdding(w) : undefined} onAnswer={() => answer(w, i)} />)}</ul>
        </div>
      ) : <Empty icon="check-circle" title={t('dl_w_none')}>{t('dl_w_none_text')}</Empty>}
      <Pager page={page} more={more} onTurn={(n) => setQuery({ page: n > 1 ? String(n) : null, show: null })} />
      {wish && <Answer wish={wish} places={places} land={landOf(wish)} onClose={() => setWish(null)} />}
      {adding && <PlaceSheet wish={adding.name} country={landOf(adding)?.code} countries={countries} onClose={() => setAdding(null)} />}
    </div>
  );
}

/** The country the first of them named: a code of two letters, in requests of long ago whatever was typed. */
const whereOf = (list: UniRequest[]) => list.find((r) => r.country)?.country ?? '';
function Where({ country }: { country: string }) {
  const land = useLand();
  if (!country) return null;
  return <span className="dl-land">{isCountry(country) ? <><Flag country={country} />{land(country)}</> : country}</span>;
}

function Waiting({ wish, land, onAdd, onAnswer }: { wish: Wish; land: DataCountry | undefined; onAdd: (() => void) | undefined; onAnswer: () => void }) {
  const { t, f } = useWords();
  const admin = useMe().role === 'admin';
  const [whole, setWhole] = useState(false);
  const { name, here, requests } = wish;
  const some = whole ? requests : requests.slice(0, FEW);
  const n = askers(requests);
  const country = whereOf(requests);
  /** They want a country we do not have: without it the institution cannot be entered. */
  const nowhere = !here && !!country && !land;
  return (
    <li className="dl-wish">
      <div className="stack g8">
        <h2 className="h3">{name}</h2>
        <Where country={country} />
        {n > 1 && <p>{t('dl_w_students', { n })}</p>}
        {here && (here.active
          ? <Mark tone="ok" icon="check-circle"><Link className="link" to={`/u/${here.slug}`}>{t('dl_w_here')}</Link></Mark>
          : <Mark tone="warn" icon="eye-slash">{t('dl_w_entered')}</Mark>)}
        {nowhere && <p className="muted">{t('dl_w_nowhere')} {admin ? <Link className="link nowrap" to={`/staff/data${isCountry(country) ? `?add=${country}` : ''}`}>{t('dl_add_country')}</Link> : t('dl_ask_admin')}</p>}
      </div>
      <ul className="dl-who">
        {some.map((r) => (
          <Who key={r.id} r={r} day={f.ago(r.created_at)}>
            {keyOf(r.name) !== keyOf(name) && <p className="small muted">{t('dl_w_wrote', { name: r.name })}</p>}
            {r.note && <p>{r.note}</p>}
          </Who>
        ))}
        {some.length < requests.length && <li><Btn kind="quiet" size="s" onClick={() => setWhole(true)}>{t('dl_w_more', { n: requests.length - some.length })}</Btn></li>}
      </ul>
      <div className="dl-acts">
        {!here ? !nowhere && onAdd && <Btn kind="soft" size="s" icon="plus" aria-label={`${t('dl_w_add')}: ${name}`} onClick={onAdd}>{t('dl_w_add')}</Btn>
          : !here.active && <Btn kind="soft" size="s" to={deskOf(here.id)} aria-label={`${t('dl_w_open')}: ${name}`}>{t('dl_w_open')}</Btn>}
        <Btn kind={here?.active || nowhere ? 'soft' : 'quiet'} size="s" className="dl-reply" aria-label={`${t('dl_w_answer')}: ${name}`} onClick={onAnswer}>{t('dl_w_answer')}</Btn>
      </div>
    </li>
  );
}

function Answered({ r, onChange }: { r: UniRequest; onChange: () => void }) {
  const { t, f } = useWords();
  const u = r.university;
  return (
    <li className="dl-wish">
      <div className="stack g8">
        <h2 className="h3">{r.name}</h2>
        <Where country={r.country} />
        {r.status === 'done'
          ? <Mark tone="ok" icon="check-circle">{u ? <Link className="link" to={`/u/${u.slug}`}>{t('dl_w_added')}{keyOf(u.name) !== keyOf(r.name) && `: ${u.name}`}</Link> : t('dl_w_added')}</Mark>
          : <Mark tone="off" icon="x-circle">{t('dl_w_declined')}</Mark>}
      </div>
      <ul className="dl-who"><Who r={r} day={f.day(r.answered_at)}><p>{r.answer}</p></Who></ul>
      <div className="dl-acts"><Btn kind="quiet" size="s" className="dl-reply" aria-label={`${t('dl_w_change')}: ${r.name}, ${r.student!.name}`} onClick={onChange}>{t('dl_w_change')}</Btn></div>
    </li>
  );
}

const Who = ({ r, day, children }: { r: UniRequest; day: string; children: ReactNode }) => (
  <li><p><Link className="link" to={`/staff/students/${r.student!.id}`}>{r.student!.name}</Link> <span className="small muted nowrap">{day}</span></p>{children}</li>
);
