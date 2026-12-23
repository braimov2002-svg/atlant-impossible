// The answer of the card: can they get in, what is left to do, and the one button that does it. On a computer it
// stays beside the facts; on a phone it comes first, and the button waits above the menu.
import type { ReactNode } from 'react';
import { onlyDays, type Found } from '../../shared/find';
import { tashkentToday } from '../../shared/dates';
import { openIntakes } from '../../shared/rounds';
import type { AppRow, Catalog, Place } from '../../shared/types';
import { api, ApiError } from '../api';
import { useApp, useFmt, useT } from '../context';
import { invalidate, useAction } from '../data';
import { program as words } from '../i18n/program';
import { go, Link } from '../router';
import { useSay } from '../say';
import { programPath } from '../study/row';
import { Steps, Verdict } from '../ui/checks';
import { Btn, ErrorLine, Estimate, Icon, StatusMark } from '../ui/kit';
import { unfold } from './part';

/** The questionnaire, and from there back to this page. */
export const askAll = (path: string) => `/study/answers?next=${encodeURIComponent(path)}`;

export interface Start {
  /** Applications can be sent: for a round that is still to be made. */
  can: boolean;
  to?: string;
  press?: () => void;
  /** No round is left to begin with, but they may have submitted it at the university while one was open, and go on from there. */
  already?: () => void;
  busy: boolean;
  error: unknown;
}
/** Starts an application: a draft that opens at once. A guest registers first and comes back to this card. */
export function useStart(x: Found, catalog: Catalog): Start {
  const { user } = useApp();
  const { busy, error, run } = useAction();
  const open = openIntakes(x.program, tashkentToday(), catalog.rules);
  const term = open.find((i) => i.term === x.intake?.term)?.term;
  if (!user) return { can: open.length > 0, to: `/register?next=${encodeURIComponent(programPath(x))}`, busy: false, error: null };
  const begin = (then = '') => () => void run(async () => {
    const id = await api<{ id: number }>('POST', '/applications', { university_id: x.university.id, program_code: x.base.code, term }).then(
      (r) => r.id,
      // Begun on another device in the meantime: then that one opens.
      (e) => (e instanceof ApiError && e.code === 'duplicate' && e.data.id ? (e.data.id as number) : Promise.reject(e)),
    );
    invalidate('/applications', '/documents');
    await go(`/apps/${id}${then}`);
  });
  return { can: open.length > 0, press: begin(), already: open.length || x.university.submit !== 'portal' ? undefined : begin('?sent=1'), busy, error };
}
const StartBtn = ({ start, kind, children }: { start: Start; kind?: 'line'; children: ReactNode }) =>
  <Btn kind={kind} size={kind && 's'} to={start.to} onClick={start.press} busy={start.busy}>{children}</Btn>;

interface AnswerProps {
  x: Found;
  place: Place | undefined;
  /** Nobody has answered anything yet. */
  blank: boolean;
  staff: boolean;
  /** Those the student has here already. */
  apps: AppRow[];
  refused: AppRow[];
  start: Start;
}
/** The language course or preparatory year of the same institution that is a part of their way here. */
function courseOf({ group, checks, university: u }: Found) {
  const code = group === 'b' && checks.find((c) => c.state === 'way' && c.course)?.course;
  return code && u.programs.some((p) => p.code === code) ? `/u/${u.slug}/${code}` : undefined;
}
/** It comes first, and one applies here only afterwards. A conditional admission is the other way round: apply now, the course follows. */
const firstOf = (x: Found) => (x.checks.some((c) => c.key === 'window' && c.why === 'after_course') ? courseOf(x) : undefined);

/** To the first condition in words that still waits for an answer, further down on this page. */
function toCondition() {
  const line = document.querySelector('.check-fit > .btn')?.closest('li');
  unfold(line);
  line?.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  line?.querySelector<HTMLElement>('.check-fit > .btn')?.focus({ preventScroll: true });
}

/** Why the button to apply is a quiet one here; nobody is stopped, and nobody is told something that is not so. */
function reason(x: Found): 'course' | 'no' | 'wait' | 'ask' | 'c' {
  if (firstOf(x)) return 'course';
  if (x.group === 'no') return 'no';
  if (onlyDays(x)) return 'wait';
  return x.checks.some((c) => !c.soft && c.key !== 'window' && c.state === 'lack') ? 'c' : 'ask';
}

/** The one thing to press here, in the panel or in the dock; null: nothing yet but the steps. */
function press({ x, blank, staff, apps, start }: AnswerProps, t: ReturnType<typeof useT<typeof words>>): ReactNode {
  if (staff) return null;
  if (apps.length) return <Btn to={`/apps/${apps[0].id}`}>{t('open_btn')}</Btn>;
  if (blank) return <Btn to={askAll(programPath(x))}>{t('blank_btn')}</Btn>;
  const first = firstOf(x);
  if (first) return <Btn to={first}>{t('course_btn')}</Btn>;
  return (x.group === 'a' || x.group === 'b') && start.can ? <StartBtn start={start}>{t('start_btn')}</StartBtn> : null;
}

/** "Open until 22 January, 31 days left" */
function Until({ x }: { x: Found }) {
  const say = useSay();
  const open = x.checks.find((c) => c.key === 'window');
  if (!open) return null;
  // Beside «open until», and not beside the day on which it opens, or a later start after a course.
  const left = open.why === 'open' && x.days !== null && x.days <= 60 ? say.f.inDays(x.days) : '';
  return <span>{say.f.upper(say.brief(open))}{left && <>, <span className="pg-left">{left}</span></>}</span>;
}

export function Answer(p: AnswerProps) {
  const { x, place, blank, staff, apps, refused, start } = p;
  const { user } = useApp();
  const t = useT(words);
  const say = useSay();
  const { f, t: s } = say;
  const main = press(p, t);
  const told = !staff && !blank;
  const near = x.group === 'a' || x.group === 'b';
  const course = courseOf(x);
  const first = firstOf(x);
  const why = reason(x);
  const fits = say.fits(x, ['window']);
  const lines: [string, string[]][] = x.group === 'no' ? [[s('why_not'), say.lacks(x)]] : [[s('why_fits'), fits], [s('what_lacks'), near ? [] : say.lacks(x)]];
  const note = <span className="check-have">{t(user ? 'start_note' : 'start_guest')}</span>;
  const already = start.already && !staff && !apps.length && (
    <div className="pg-quiet"><Btn kind="line" size="s" onClick={start.already} busy={start.busy}>{t('already_btn')}</Btn><ErrorLine error={start.error} /></div>
  );
  const had = (a: AppRow) => <p key={a.id}><StatusMark status={a.status} />{a.term && <Link className="link" to={`/apps/${a.id}`}>{t('round', { term: f.term(a.term) })}</Link>}</p>;

  return (
    <aside className="pg-side" aria-label={t('yours')}>
      <div className={`panel pg-answer${told && !apps.length ? ' wide' : ''}`}>
        <div className="pg-say">
          {apps.length > 0 && (
            <div className="pg-mine">
              <h2 className="h2">{t('have_app')}</h2>
              {apps.map(had)}
              <div className="pg-own">{main}</div>
            </div>
          )}
          {!apps.length && refused.length > 0 && <div className="pg-mine">{refused.map(had)}</div>}
          {staff && <><h2 className="h2">{t('staff_title')}</h2><p className="muted">{t('staff_text')}</p></>}
          {told && (
            <div className="pg-verdict">
              <h2 className="sr">{t('yours')}</h2>
              <Verdict j={x} big={!apps.length} />
              {lines.map(([label, list]) => list.length > 0 && <p key={label}><span>{label}:</span> {list.join(', ')}</p>)}
            </div>
          )}
          {blank && !staff && !apps.length && (
            <>
              <h2 className="h2">{t('blank_title')}</h2>
              <p>{t('blank_text')}</p>
              <div className="pg-own">{main}</div>
            </>
          )}
          <ul className="pg-terms">
            <li><Icon name="coins" size={20} />{x.price ? <b>{say.price(x.price)}</b> : say.price(null)}</li>
            <li><Icon name="calendar-blank" size={20} /><Until x={x} /></li>
            {x.intake && x.open && !first && <li><Icon name="graduation-cap" size={20} />{t('round', { term: f.term(x.intake.term) })}</li>}
          </ul>
          {staff && place && <div><Btn kind="line" icon="pencil-simple" to={`/staff/data/u/${place.id}`}>{t('staff_btn')}</Btn></div>}
          {blank && !staff && !apps.length && start.can && (
            <div className="pg-quiet"><StartBtn start={start} kind="line">{t('start_btn')}</StartBtn>{note}<ErrorLine error={start.error} /></div>
          )}
          {blank && already}
        </div>
        {told && !apps.length && (
          <div className="pg-next">
            <h3 className="h2">{s('next_step')}</h3>
            <Steps j={x} u={x.university} onRead={toCondition} apply={<><span className="pg-own">{main}<ErrorLine error={start.error} /></span>{!first && note}</>} />
            {course && !first && <div className="pg-quiet"><Btn kind="line" size="s" to={course}>{t('course_btn')}</Btn></div>}
            {(!near || first) && start.can && (
              <div className="pg-quiet">
                <span className="check-have">{t(`anyway_${why}`)}</span>
                <StartBtn start={start} kind="line">{t(why === 'course' || why === 'wait' ? 'start_btn' : 'anyway')}</StartBtn>
                <ErrorLine error={start.error} />
              </div>
            )}
            {already}
          </div>
        )}
      </div>
      {told && <div className="pg-under"><Estimate /><Link className="link small" to={askAll(programPath(x))}>{t('change')}</Link></div>}
    </aside>
  );
}

/** The same button where the thumb is, as long as the panel is not beside the text. */
export function Dock(p: AnswerProps) {
  const t = useT(words);
  const f = useFmt();
  const main = press(p, t);
  if (!main) return null;
  return (
    <div className="pg-dock">
      <p><b>{f.text(p.x.program.name)}</b><span className="small muted"><Until x={p.x} /></span></p>
      <div><ErrorLine error={p.start.error} />{main}</div>
    </div>
  );
}
