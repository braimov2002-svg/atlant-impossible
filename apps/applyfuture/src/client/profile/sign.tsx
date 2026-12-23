// The sign of the profile: its five parts as stations of one line; and whether the answers have arrived.
import type { ReactNode } from 'react';
import type { ApiError } from '../api';
import { Three, type Tally } from '../answers/tally';
import { useApp, useErrorText, useT } from '../context';
import { sections } from '../i18n/fields';
import { profile } from '../i18n/profile';
import { Link } from '../router';
import { SECTIONS, type Section } from '../sections';
import { Banner, Btn, Icon, Spinner, useCalm } from '../ui/kit';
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
    <section className="panel brand pf-sign">
      <div className="pf-told">{title}</div>
      <nav aria-label={t('sections')}>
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

/** `calm`: before anything was changed. `saved`: where it is kept, if that needs saying. */
export function Saved({ calm, saved }: { calm: ReactNode; saved?: string }) {
  const { state } = useDraft();
  const t = useT(profile);
  /** Not said anew after every answer. */
  const said = useCalm(state) === state;
  return (
    <p className={`pf-saved ${state}`} role="status" aria-live={said ? 'off' : 'polite'}>
      {state === 'calm' && calm}
      {state === 'saving' && <span aria-hidden="true"><Spinner size={15} />{t('saving')}</span>}
      {state === 'saved' && <span><Icon name="check" size={18} />{saved ?? t('saved')}</span>}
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
export function Strip({ part, tally }: { part: Section; tally: Tally }) {
  const draft = useDraft();
  const t = useT(profile);
  const says = useLeft();
  const at = t('part_n', { n: SECTIONS.indexOf(part) + 1, all: SECTIONS.length });
  return (
    <div className="pf-strip">
      <ol className="route mini" role="img" aria-label={at}>
        {SECTIONS.map((s) => <li key={s} className={s === part ? 'now' : isReady(draft, s) ? 'done' : 'next'}><span className="st-dot" /></li>)}
      </ol>
      <Saved calm={<span aria-hidden="true">{at}</span>} />
      <p aria-live="polite"><b>{says([draft.left[part]], t(isReady(draft, part) ? 'part_done' : 'only_korea'))}</b></p>
      <Three tally={tally} />
    </div>
  );
}
