// «What became of the universities I asked for?» – and a place to ask for another one.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { REQUESTS_MAX } from '../../shared/limits';
import { findUniversities, fold } from '../../shared/search';
import type { Place, UniRequest } from '../../shared/types';
import { api } from '../api';
import { useApp, useErrorText, useFmt, useT } from '../context';
import { invalidate, useAction, useGet } from '../data';
import { study } from '../i18n/study';
import { useHead } from '../matches';
import { Link, setQuery, useRoute } from '../router';
import { confirm, Sheet, toast, useUnsaved } from '../ui/float';
import { Banner, Btn, ErrorLine, Icon, Input, Page, Rows, Select, Show, TextArea } from '../ui/kit';
import { useMedia } from '../ui/media';
import { Tile } from '../ui/tile';
import '../css/study.css';

const BLANK = { name: '', country: '', note: '' };

export default function Requests() {
  const t = useT(study);
  const { query } = useRoute();
  const wide = useMedia('(min-width: 1200px)');
  const q = useGet<{ requests: UniRequest[] }>('/requests');
  // The list of universities leads here with the name that was looked for.
  const asked = query.get('name');
  const [first] = useState(asked ?? '');
  const [wish, setWish] = useState({ ...BLANK, name: first });
  useUnsaved(!!wish.note.trim() || (!!wish.name.trim() && wish.name !== first));
  const [writing, setWriting] = useState(asked !== null);
  const waiting = q.data?.requests.filter((r) => r.status === 'open') ?? [];
  const full = waiting.length >= REQUESTS_MAX;
  const beside = wide && !!q.data?.requests.length;

  const close = () => {
    setWriting(false);
    setQuery({ name: null });
  };
  const form = (
    <Ask
      wish={wish} onChange={setWish} waiting={waiting} focus={beside && writing}
      onSent={() => {
        setWish(BLANK);
        close();
      }}
    />
  );
  return (
    <Page title={t('my_requests')} back="/study" aside={beside && <section className="panel stack"><h2 className="h2">{t('end_btn')}</h2>{full ? <p>{t('r_full', { n: REQUESTS_MAX })}</p> : form}</section>}>
      <Show q={q} lines={6}>
        {({ requests }) => (
          <>
            <section className="rs-asked">
              <h2 className="answer rs-answer">{waiting.length ? t('r_waiting', { n: waiting.length }) : t(requests.length ? 'r_answered' : 'r_none')}</h2>
              {(waiting.length > 0 || !requests.length) && <p className="lead">{t(waiting.length ? 'r_waiting_text' : 'r_none_text')}</p>}
              {!beside && (full ? <Banner>{t('r_full', { n: REQUESTS_MAX })}</Banner> : requests.length > 0 && <Btn size="l" onClick={() => setWriting(true)}>{t('end_btn')}</Btn>)}
            </section>
            {requests.length ? <Rows label={t('my_requests')}>{requests.map((r) => <Request key={r.id} r={r} />)}</Rows> : <div className="rs-first">{form}</div>}
            {writing && !full && !beside && requests.length > 0 && <Sheet title={t('end_btn')} onClose={close}>{form}</Sheet>}
          </>
        )}
      </Show>
    </Page>
  );
}

const Links = ({ say, list }: { say: string; list: Place[] }) => (
  <p>{say} {list.map((u, i) => <span key={u.id}>{i > 0 && ', '}<Link className="link rs-tap" to={`/u/${u.slug}`}>{u.name}</Link></span>)}</p>
);

function Request({ r }: { r: UniRequest }) {
  const t = useT(study);
  const f = useFmt();
  const say = useErrorText();
  const { data: head } = useHead();
  const act = useAction();
  const u = r.university;
  // It may have come into the list before anybody answered.
  const here = r.status === 'open' ? (head?.places ?? []).filter((x) => [x.name, x.name_local, ...x.aliases].some((name) => name && fold(name) === fold(r.name))) : [];
  const takeBack = async () => {
    if (!(await confirm({ title: t('r_back_ask', { q: r.name }), text: t('r_back_text'), yes: t('r_back'), danger: true }))) return;
    void act.run(async () => {
      try {
        await api('DELETE', `/requests/${r.id}`);
        toast(t('r_back_done'));
      } catch (e) {
        // Answered or taken back a moment ago: the fresh list says which.
        toast(say(e), { tone: 'bad' });
      }
      invalidate('/requests');
    });
  };
  const state = { open: 'r_open', done: u ? 'r_added' : 'r_done', declined: 'r_declined' } as const;
  const icon = { open: 'hourglass', done: 'check-circle/fill', declined: 'x-circle' } as const;
  const where = /^[A-Z]{2}$/.test(r.country) ? f.country(r.country) : r.country;
  return (
    <li className="rs-request">
      {/* Glazed once the university has come into the list. */}
      <Tile word={u?.slug ?? r.name} size={56} plain={!u} />
      <div className="rs-what">
        <b className="row-title">{r.name}</b>
        <span className="row-sub">{f.upper([where, t('r_asked_on', { day: f.day(r.created_at) })].filter(Boolean).join(', '))}</span>
        {r.note && <p className="small">{r.note}</p>}
      </div>
      <div className="rs-request-end">
        <span className={`rs-state ${r.status}`}><Icon name={icon[r.status]} size={20} />{t(state[r.status])}</span>
        {r.status === 'open' && <Btn kind="quiet" size="s" busy={act.busy} onClick={takeBack}>{t('r_back')}</Btn>}
      </div>
      {(r.answer || here.length > 0) && (
        <div className="rs-reply">
          {here.length > 0 && <Links say={t('r_here')} list={here} />}
          {r.answer && <p><b>{t('r_answer')}:</b> {r.answer}</p>}
          {u && <Btn kind="line" size="s" to={`/u/${u.slug}`}>{t('r_see')}</Btn>}
        </div>
      )}
    </li>
  );
}

function Ask({ wish, onChange, waiting, focus, onSent }: { wish: typeof BLANK; onChange: (w: typeof BLANK) => void; waiting: UniRequest[]; focus: boolean; onSent: () => void }) {
  const t = useT(study);
  const f = useFmt();
  const { lang } = useApp();
  const { data: head } = useHead();
  const act = useAction();
  const [wrong, setWrong] = useState<'r_no_name' | 'r_twice' | null>(null);
  const ref = useRef<HTMLFormElement>(null);
  const toName = () => ref.current?.querySelector('input')?.focus();
  useEffect(() => {
    if (focus) toName();
  }, [focus]);

  const name = wish.name.trim();
  const near = name.length > 2 ? findUniversities(name, head?.places ?? []).slice(0, 3) : [];
  const countries = (head?.countries ?? []).map((k) => ({ value: k.code, label: f.text(k.name) })).sort((a, b) => a.label.localeCompare(b.label, lang));
  const send = (e: FormEvent) => {
    e.preventDefault();
    const bad = !name ? 'r_no_name' : waiting.some((r) => fold(r.name) === fold(name)) ? 'r_twice' : null;
    setWrong(bad);
    if (bad) return toName();
    void act.run(async (tried) => {
      // Also when no answer came: it may have arrived all the same.
      await api('POST', '/requests', { ...wish, name, tried }).finally(() => void invalidate('/requests'));
      toast(t('asked'));
      onSent();
    });
  };
  const set = (some: Partial<typeof BLANK>) => {
    onChange({ ...wish, ...some });
    setWrong(null);
  };
  return (
    <form ref={ref} className="stack" onSubmit={send} noValidate>
      <div className="stack g8">
        <Input label={t('r_name')} hint={t('r_name_hint')} error={wrong && t(wrong)} value={wish.name} onChange={(v) => set({ name: v })} maxLength={120} autoComplete="off" data-first />
        {near.length > 0 && <div role="status"><Links say={t('r_near')} list={near} /></div>}
      </div>
      <Select label={t('country')} optional empty={t('r_no_country')} options={countries} value={wish.country} onChange={(country) => set({ country })} />
      <TextArea label={t('r_note')} optional hint={t('r_note_hint')} value={wish.note} onChange={(note) => set({ note })} rows={3} maxLength={1000} />
      <ErrorLine error={act.error} />
      <Btn type="submit" size="l" full busy={act.busy}>{t('r_send')}</Btn>
    </form>
  );
}
