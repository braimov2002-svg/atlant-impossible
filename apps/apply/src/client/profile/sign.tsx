// The sign of the profile: its five parts as stations of one line. Beside it what the answers
// bring – how many universities are open now – and whether they have arrived.
import { useMemo, type ReactNode } from 'react';
import { isUpper } from '../../shared/names';
import type { Goals } from '../../shared/profile';
import { tally, type Match } from '../../shared/suggest';
import { useApp, useErrorText, useT } from '../context';
import type { ApiError } from '../api';
import { sections } from '../i18n/fields';
import { home } from '../i18n/home';
import { profile } from '../i18n/profile';
import { useMatches } from '../matches';
import { Link } from '../router';
import { SECTIONS, type Section } from '../sections';
import { Banner, Btn, Estimate, Icon, Spinner } from '../ui/kit';
import { save, stay, useDraft, type Draft } from './draft';

const leftIn = (left: Draft['left'], s: Section) => left[s].open.length + left[s].wrong.length;
/** The next part with something to answer, going round from the one that is open. */
export function nextPart(left: Draft['left'], from?: Section): Section | undefined {
  const at = from ? SECTIONS.indexOf(from) + 1 : 0;
  return [...SECTIONS.slice(at), ...SECTIONS.slice(0, at)].find((s) => s !== from && leftIn(left, s) > 0);
}
/** Told, or not to be told: an empty family is not «done», it is only not needed. */
const isReady = ({ p, left }: Draft, s: Section) => !leftIn(left, s) && !(s === 'family' && Object.values(p.family).every((v) => !v));
/** «9 questions left», «Check 1 answer» or, when there is nothing to do, `otherwise`. */
export function useLeft() {
  const t = useT(profile);
  return (parts: { open: string[]; wrong: string[] }[], otherwise: string) => {
    const n = (k: 'open' | 'wrong') => parts.reduce((sum, x) => sum + x[k].length, 0);
    return n('open') ? t('left', { n: n('open') }) : n('wrong') ? t('fix', { n: n('wrong') }) : otherwise;
  };
}

export function Sign({ open, title, children }: { open?: Section; title: ReactNode; children?: ReactNode }) {
  const draft = useDraft();
  const { left } = draft;
  const t = useT(profile);
  const name = useT(sections);
  const says = useLeft();
  const here = open ?? nextPart(left);
  return (
    <section className="panel cobalt pf-sign">
      <div className="pf-told">{title}</div>
      <nav aria-label={t('parts')}>
        <ol className="route col pf-parts">
          {SECTIONS.map((s) => {
            const ready = isReady(draft, s);
            return (
              <li key={s} className={s === here ? 'now' : ready ? 'done' : 'next'}>
                <span className="st-dot" aria-hidden="true">{ready && s !== here && <Icon name="check" size={16} />}</span>
                <Link className="pf-part" to={`/profile/${s}`} aria-current={s === open ? 'page' : undefined} onClick={stay}>
                  <span className="grow">
                    <b>{name(s)}</b>
                    <small>{left[s].wrong.length > 0 && <Icon name="warning/fill" size={15} />}{says([left[s]], t(ready ? 'done' : 'only_korea'))}</small>
                  </span>
                  {!open && <Icon name="caret-right" size={18} />}
                </Link>
              </li>
            );
          })}
        </ol>
      </nav>
      {children}
    </section>
  );
}

// --- what the answers bring ----------------------------------------------

const OPEN = ['safe', 'good', 'hard'];
const wishes = (g: Goals) => g.countries.length > 0 || g.fields.length > 0 || g.teach.length > 0 || g.budget !== null;
/** Everything the student asked for, in one programme that is open to them. */
const suits = (m: Match, g: Goals) =>
  (!g.countries.length || g.countries.includes(m.university.country)) &&
  m.options.some(
    ({ program: x, ev, usd }) =>
      OPEN.includes(ev.verdict) &&
      (!g.fields.length || !x.fields.length || x.fields.some((f) => g.fields.includes(f))) &&
      (!g.teach.length || x.teach.some((l) => g.teach.includes(l))) &&
      (g.budget === null || usd === null || usd <= g.budget),
  );

/** A headline and a sentence; undefined until the catalog is there. */
export function useFit() {
  const { sure: p } = useDraft();
  const { list } = useMatches({}, p);
  const t = useT(profile);
  const h = useT(home);
  return useMemo(() => {
    if (!list) return undefined;
    const n = tally(list);
    const open = list.filter((m) => OPEN.includes(m.best.ev.verdict));
    const wished = wishes(p.goals) ? open.filter((m) => suits(m, p.goals)) : open;
    /** `judged`: something is said about their chances. */
    const say = (main: string, more: string, judged = true) => ({ main, more, open, wished, judged });
    if (!list.length) return say(t('none_here'), t('none_here_text'), false);
    if (open.length) return say(t('open_now', { n: open.length }), !wished.length ? t('wished_none') : wished.length < open.length ? t('wished', { n: wished.length }) : n.info ? t('ask_more', { n: n.info }) : '');
    // Whether a master's is open nobody can say before the questions about the university are answered.
    if (n.info || (isUpper(p.goals.level) && !p.uni?.degree)) return say(t('which', { n: list.length }), t('which_text'), false);
    return say(t('none_open'), n.wait ? t('closed', { n: n.wait }) : h('choose_none_text'));
  }, [list, p.goals, p.uni, t, h]);
}

/** Beside the form on a computer, under the sign on a phone. */
export function Fit() {
  const fit = useFit();
  if (!fit) return null;
  return (
    <div className="stack g8">
      <p className="h2" aria-live="polite">{fit.main}</p>
      {fit.more && <p>{fit.more}</p>}
      {fit.judged && <Estimate />}
    </div>
  );
}

// --- whether the answers have arrived ------------------------------------

export function Saved({ calm }: { calm: ReactNode }) {
  const { state } = useDraft();
  const t = useT(profile);
  return (
    <p className={`pf-saved ${state}`} role="status">
      {state === 'calm' && calm}
      {state === 'saving' && <span aria-hidden="true"><Spinner size={15} />{t('saving')}</span>}
      {state === 'saved' && <span><Icon name="check" size={18} />{t('saved')}</span>}
      {state === 'failed' && <span><Icon name="warning-circle/fill" size={18} />{t('not_saved')}</span>}
    </p>
  );
}
export function Trouble() {
  const { error } = useDraft();
  const { online } = useApp();
  const t = useT(profile);
  const text = useErrorText();
  if (!error) return null;
  return (
    <Banner tone="bad" title={t('not_saved')} action={online && <Btn kind="line" size="s" icon="arrow-clockwise" onClick={() => void save()}>{t('retry')}</Btn>}>
      {/* That there is no internet the page says already. Somebody saving in another window at the same moment is nothing to look into: the next try settles it. */}
      {online && (error as ApiError).code !== 'changed' && `${text(error)} `}{t('not_saved_text')}
    </Banner>
  );
}

/** On a phone always in sight under the title, also while the keyboard covers half of the screen. Its height stays: a press must not move the page under the finger. */
export function Strip({ part }: { part: Section }) {
  const draft = useDraft();
  const t = useT(profile);
  const says = useLeft();
  const fit = useFit();
  // What is written about the person and the family changes nothing in the number.
  const own = part === 'person' || part === 'family' || !fit;
  const at = t('part_n', { n: SECTIONS.indexOf(part) + 1, all: SECTIONS.length });
  return (
    <>
      <div className="pf-strip">
        <ol className="route mini" role="img" aria-label={at}>
          {SECTIONS.map((s) => <li key={s} className={s === part ? 'now' : isReady(draft, s) ? 'done' : 'next'}><span className="st-dot" /></li>)}
        </ol>
        <Saved calm={<span aria-hidden="true">{at}</span>} />
        <p aria-live="polite"><b>{own ? says([draft.left[part]], t(isReady(draft, part) ? 'part_done' : 'only_korea')) : fit.main}</b>{!own && <small>{fit.more}</small>}</p>
      </div>
      {!own && <div className="pf-said">{fit.judged && <Estimate />}</div>}
    </>
  );
}
