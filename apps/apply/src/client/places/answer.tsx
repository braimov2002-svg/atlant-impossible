// «Can I get into this one?» – the answer, and the one next step.
import type { ReactNode } from 'react';
import type { Program } from '../../shared/catalog';
import type { Evaluation } from '../../shared/match';
import type { Option } from '../../shared/suggest';
import type { AppRow, CatalogUniversity } from '../../shared/types';
import { api, ApiError } from '../api';
import { useApp, useFmt, useT } from '../context';
import { invalidate, useAction, useGet } from '../data';
import { places } from '../i18n/places';
import { go, Link, setQuery } from '../router';
import { Btn, ErrorLine } from '../ui/kit';
import { CAN, shut } from './wish';
import { whole, type Words } from './words';

export interface Chosen {
  u: CatalogUniversity;
  program: Program;
  ev: Evaluation;
  major: string;
  /** False for a visitor who has not told anything yet. */
  known: boolean;
  onTell: () => void;
}
const OVER = ['withdrawn', 'rejected', 'declined'];
/** The applications of this student to this university that still go on. */
function useMine({ u, program, ev }: Chosen) {
  const { user } = useApp();
  const { data } = useGet<{ applications: AppRow[] }>(user?.role === 'student' ? '/applications' : null);
  const here = (data?.applications ?? []).filter((a) => a.university.id === u.id && !OVER.includes(a.status));
  const same = here.find((a) => a.program.code === program.code && a.term === (ev.intake?.term ?? ''));
  return { same, others: here.filter((a) => a !== same) };
}
/** What is not told yet: about the studies, about a language certificate. */
const asks = (ev: Evaluation) => {
  const info = ev.checks.filter((c) => c.state === 'info').map((c) => c.key);
  return { certs: info.includes('language'), study: info.some((k) => k !== 'language') };
};

/** The next step as a button; null where there is no single one. It stands in the answer, or on a phone under the thumb. */
export function useStep(c: Chosen): ReactNode {
  const { user } = useApp();
  const t = useT(places);
  const { same } = useMine(c);
  const look = { size: 'l', full: true } as const;
  if (!c.known) return <Btn {...look} onClick={c.onTell}>{t('guest_btn')}</Btn>;
  if (same) return <Btn {...look} to={`/apps/${same.id}`}>{t('open_btn')}</Btn>;
  if (c.ev.verdict === 'info') {
    const { study } = asks(c.ev);
    return user ? <Btn {...look} to={study ? '/profile/study' : '/profile/certs'}>{t(study ? 'btn_study' : 'btn_certs')}</Btn> : <Btn {...look} onClick={c.onTell}>{t('guest_go_on')}</Btn>;
  }
  if (c.ev.verdict === 'no') return null;
  return <Begin {...c} kind="main" label={t(c.ev.verdict === 'wait' ? 'start_btn' : 'apply_btn')} />;
}

/** Opens an application; a visitor signs up first and comes back to this very choice. */
function Begin({ u, program, ev, major, kind, label }: Chosen & { kind: 'main' | 'line'; label: string }) {
  const { user } = useApp();
  const act = useAction();
  const look = { kind, size: kind === 'main' ? 'l' : 'm', full: true } as const;
  if (!user) {
    const query = new URLSearchParams({ p: program.code, ...(ev.intake ? { t: ev.intake.term } : {}), ...(major ? { m: major } : {}) });
    return <Btn {...look} to={`/register?next=${encodeURIComponent(`/u/${u.slug}?${query}`)}`}>{label}</Btn>;
  }
  const begin = () =>
    act.run(async () => {
      const id = await api<{ id: number }>('POST', '/applications', { university_id: u.id, program_code: program.code, term: shut(ev) ? '' : ev.intake?.term, major: major.trim() }).then(
        (r) => r.id,
        // Opened before, perhaps on another device.
        (e) => (e instanceof ApiError && e.code === 'duplicate' && e.data.id ? (e.data.id as number) : Promise.reject(e)),
      );
      invalidate('/applications', '/documents');
      await go(`/apps/${id}`);
    });
  return (
    <>
      <ErrorLine error={act.error} />
      <Btn {...look} busy={act.busy} onClick={begin}>{label}</Btn>
    </>
  );
}

export function Answer({ options, words, step, ...c }: Chosen & { options: Option[]; words: Words; /** The button, when it stands here. */ step?: ReactNode }) {
  const { user } = useApp();
  const t = useT(places);
  const f = useFmt();
  const { program, ev, known } = c;
  const { same, others } = useMine(c);
  if (!known) return <Box title={t('can_i')} text={t('can_i_text')}>{step}</Box>;
  const { verdict: v } = ev;
  if (v === 'info') {
    const { certs, study } = asks(ev);
    return (
      <Box title={t(study && certs ? 'ask_both' : certs ? 'ask_certs' : 'ask_study')} text={`${t('tell_text')}${certs ? ` ${t('ask_no_cert')}` : ''}`}>
        {step}
        {step && user && study && certs && !same && <Btn kind="line" full to="/profile/certs">{t('btn_certs')}</Btn>}
      </Box>
    );
  }
  const door = words.door(ev);
  const why = words.why(ev);
  /** The university is content, only the student's own purse is not. */
  const dear = v === 'hard' && ev.checks.every((x) => x.key === 'budget' || x.state === 'ok' || x.state === 'none');
  // With everything else in place, one certificate is all that is left to say.
  const rest = ev.checks.filter((x) => x.key !== 'language' && x.key !== 'budget' && x.key !== 'deadline');
  const closed = shut(ev);
  const help = ev.fix && rest.every((x) => ['ok', 'near', 'none'].includes(x.state)) ? t(closed ? 'fix_next' : 'fix_now') : '';
  const other = v === 'no' ? options.find((o) => CAN.includes(o.ev.verdict)) : undefined;
  return (
    <section className="panel cobalt pl-panel" aria-live="polite">
      <div className="pl-tally">
        <p className="pl-score"><span className="answer">{ev.met} / {ev.total}</span><span>{t('met_of')}</span></p>
        <Line ev={ev} />
      </div>
      <div className="pl-say">
        <h2 className="h3">{v === 'no' ? why : t(dear ? 'say_dear' : `say_${v}`)}</h2>
        {v === 'hard' && !dear && <p>{why}.</p>}
        {v === 'wait' && !same && <p>{t('wait_text')}</p>}
        {help && <p>{help}</p>}
        <p className="pl-panel-what">{f.text(program.name)}{ev.intake && !closed && `, ${whole(f.term(ev.intake.term))}`}<br /><b>{door.text}</b>{door.left && `, ${door.left}`}</p>
        {same && <p>{t('have_app', { status: f.status(same.status) })}</p>}
        {step}
        {!user && step && <p className="small muted">{t('apply_guest')}</p>}
        {v === 'no' && !same && (
          <>
            {other ? (
              <p>{t('other_way')} <button type="button" className="link pl-tap" onClick={() => setQuery({ p: other.program.code, t: null, m: null })}>{f.text(other.program.name)}</button></p>
            ) : !ev.fix && <p><Link className="link pl-tap" to="/universities?open=1">{t('other_uni')}</Link></p>}
            <p>{t(ev.fix ? 'start_text' : 'anyway_text')}</p>
            <Begin {...c} kind="line" label={t('start_btn')} />
          </>
        )}
        {others.map((a) => <p key={a.id} className="small"><Link className="link pl-tap" to={`/apps/${a.id}`}>{t('more_apps', { x: [f.text(a.program.name), a.term && f.term(a.term)].filter(Boolean).join(', ') })}</Link></p>)}
      </div>
    </section>
  );
}
const Box = ({ title, text, children }: { title: string; text: string; children: ReactNode }) => (
  <section className="panel cobalt pl-panel"><h2 className="h1">{title}</h2><p>{text}</p>{children}</section>
);

/** The requirements as stations: as far as one gets today. */
function Line({ ev }: { ev: Evaluation }) {
  const rank = { ok: 0, near: 1, ask: 1, info: 2, fail: 3, none: 4 };
  const stops = ev.checks.filter((c) => c.key !== 'budget' && c.state !== 'none').sort((a, b) => rank[a.state] - rank[b.state]);
  return (
    <ol className="route mini" aria-hidden="true">
      {stops.map((c) => <li key={c.key} className={c.state === 'ok' ? 'done' : c.state === 'fail' && c.key !== 'deadline' ? 'now bad' : 'now warn'}><span className="st-dot" /></li>)}
    </ol>
  );
}
