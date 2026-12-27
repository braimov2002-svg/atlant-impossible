// What we understood, as pieces: each can be pressed to correct it, and taken away.
import { useRef, useState, type RefObject } from 'react';
import { forgetHeld } from '../choose/device';
import { forgetChoice } from '../choose/store';
import { useApp, useErrorText, useFmt, useT } from '../context';
import { forgetGuest } from '../guest';
import { way } from '../i18n/way';
import { toast } from '../ui/float';
import { Icon } from '../ui/kit';
import type { Chip } from './facts';
import { later } from './later';
import { forgetLeft, useLeft } from './store';
import type { MyWay } from './use';
import { useChipText } from './words';

export const Fix = later(() => import('./fix').then((m) => m.default));

/** What they are aiming for: said, and not counted. */
export function Wishes({ me }: { me: MyWay }) {
  const t = useT(way);
  const f = useFmt();
  const { without } = useLeft();
  const have = new Set(me.profile.certs.map((c) => c.test));
  return without.filter((w) => w.why === 'wish' && !have.has(w.test)).map((w) => <p key={w.test} className="wy-hint">{t('wish', { x: w.score ? f.result(w.test, w.score) : f.test(w.test) })}</p>);
}

export function Known({ me, head, onForget }: { me: MyWay; /** The heading: whoever has told something goes on here. */ head: RefObject<HTMLHeadingElement | null>; onForget: () => void }) {
  const t = useT(way);
  const errorText = useErrorText();
  const { user } = useApp();
  const { chip: text } = useChipText();
  const [open, setOpen] = useState<Chip | null>(null);
  const list = useRef<HTMLUListElement>(null);

  async function cut(c: Chip, i: number) {
    try {
      await me.tell(c.cut);
      // The button has gone: the focus goes to the neighbour, or to the heading.
      requestAnimationFrame(() => (list.current?.querySelectorAll<HTMLElement>('.wy-cut')[Math.min(i, me.chips.length - 2)] ?? head.current)?.focus());
    } catch (e) {
      toast(errorText(e), { tone: 'bad' });
    }
  }
  return (
    <section className="wy-known">
      <h2 className="h2" ref={head} tabIndex={-1}>{t('known')}</h2>
      <p className="wy-hint">{t('known_hint')}</p>
      <ul ref={list} className="wy-chips" aria-label={t('known')}>
        {me.chips.map((c, i) => {
          const x = text(c, me.profile);
          const inside = <>{c.is === 'cert' || c.is === 'no_certs' ? <Icon name="certificate" size={18} /> : null}{x}</>;
          return (
            <li key={c.key} data-chip={c.key}>
              {c.ask ? <button type="button" className="wy-fix" aria-label={t('fix', { x })} onClick={() => setOpen(c)}>{inside}</button> : <span className="wy-fix">{inside}</span>}
              <button type="button" className="wy-cut" aria-label={t('cut', { x })} onClick={() => void cut(c, i)}><Icon name="x" size={18} /></button>
            </li>
          );
        })}
      </ul>
      <Wishes me={me} />
      {!user && <p className="wy-hint">{t('kept_here')} <button type="button" className="link" onClick={() => { forgetGuest(); forgetLeft(); forgetChoice(); void forgetHeld(); onForget(); }}>{t('forget')}</button></p>}
      {open?.ask && <Fix q={open.ask} me={me} title={text(open, me.profile)} onClose={() => setOpen(null)} />}
    </section>
  );
}
