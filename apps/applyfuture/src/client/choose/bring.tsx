// Papers kept on this device before there was an account: they go into it only when the student says so, here.
import { useRef, useState } from 'react';
import { ApiError } from '../api';
import { useApp, useErrorText, useT } from '../context';
import { invalidate, stillHere } from '../data';
import { moveGuest, useGuest } from '../guest';
import { choose } from '../i18n/choose';
import { confirm, toast } from '../ui/float';
import { Btn, Icon } from '../ui/kit';
import { drop, fileOfHeld, own, sameKind, useHeld } from './device';
import { handIn } from './hand';
import { useHere } from './here';
import { HeldLine, useDropHeld } from './keep';
import '../css/choose.css';

export function Bring() {
  const { user } = useApp();
  const held = useHeld();
  if (user?.role !== 'student' || !held?.length) return null;
  return held.some((d) => !d.mine) ? <Whose n={held.length} /> : <Ask />;
}

/** Somebody else may have sat at this device before them: what lies here is not shown before they say that it is theirs. */
function Whose({ n }: { n: number }) {
  const t = useT(choose);
  const error = useErrorText();
  const held = useHeld() ?? [];
  const list = useRef<HTMLUListElement>(null);
  const away = useDropHeld(list);
  const none = async () => {
    if (!(await confirm({ title: t('bring_drop_q'), yes: t('whose_no'), danger: true }))) return;
    for (const d of held) await away(d.id, 0);
  };
  return (
    <section className="panel ch-held bring" aria-label={t('whose', { n })}>
      <h2 className="h3">{t('whose', { n })}</h2>
      <p className="muted">{t('whose_text')}</p>
      <div className="cluster">
        <Btn onClick={() => void own().catch((e) => toast(error(e), { tone: 'bad' }))}>{t('whose_yes')}</Btn>
        <Btn kind="quiet" onClick={() => void none()}>{t('whose_no')}</Btn>
      </div>
    </section>
  );
}

function Ask() {
  const t = useT(choose);
  const error = useErrorText();
  const { online } = useApp();
  const held = useHeld() ?? [];
  const guest = useGuest();
  const { docs } = useHere();
  const [now, setNow] = useState<{ id: number; part: number } | null>(null);
  const [failed, setFailed] = useState<ReadonlyMap<number, unknown>>(new Map());
  const busy = useRef(false);
  /** The same file again after a failure: what has arrived of it is not sent twice (files.ts). */
  const files = useRef(new Map<number, File>());
  const list = useRef<HTMLUListElement>(null);
  const away = useDropHeld(list);

  const run = async () => {
    if (busy.current) return;
    busy.current = true;
    const here = stillHere();
    const wrong = new Map<number, unknown>();
    let done = 0;
    setFailed(wrong);
    try {
      // The day of an exam has to be in the profile first: the last day of its certificate is counted from it.
      if (guest) await moveGuest().catch(() => {});
      for (const d of held) {
        if (!here()) return;
        setNow({ id: d.id, part: 0 });
        try {
          const file = files.current.get(d.id) ?? (await fileOfHeld(d));
          if (!file) throw new ApiError('device_lost', 410);
          files.current.set(d.id, file);
          await handIn(file, d, (part) => setNow({ id: d.id, part }));
          done++;
          if (here()) await drop(d.id);
        } catch (e) {
          wrong.set(d.id, e);
        }
      }
      if (here() && done) {
        await invalidate();
        toast(t('bring_done', { n: done }));
        if (!wrong.size) document.getElementById('main')?.focus({ preventScroll: true });
      }
    } finally {
      busy.current = false;
      setFailed(wrong);
      setNow(null);
    }
  };
  const none = async () => {
    if (!(await confirm({ title: t('bring_drop_q'), yes: t('bring_drop'), danger: true }))) return;
    for (const d of held) await away(d.id, 0);
  };
  return (
    <section className="panel ch-held bring" aria-label={t('bring')}>
      <h2 className="h3">{t('bring')}</h2>
      <p className="muted">{t('bring_text')}</p>
      <ul ref={list}>
        {held.map((d, i) => (
          <HeldLine key={d.id} d={d} off={!!now} onDrop={() => void away(d.id, i)}>
            {docs.some((x) => sameKind({ ...x, about: x.about ?? '' }, d)) && now?.id !== d.id && <span className="ch-old"><Icon name="info/fill" size={18} />{t('instead')}</span>}
            {failed.has(d.id) && <span className="field-error" role="alert"><Icon name="warning-circle/fill" size={18} />{error(failed.get(d.id))}</span>}
            {now?.id === d.id && <span role="status">{t('sending_n', { n: Math.floor(now.part * 4) * 25 })}</span>}
          </HeldLine>
        ))}
      </ul>
      <div className="cluster">
        <Btn icon="upload-simple" busy={!!now} disabled={!online} onClick={() => void run()}>{t(failed.size ? 'bring_again' : 'bring_btn')}</Btn>
        {!now && <Btn kind="quiet" onClick={() => void none()}>{t('bring_drop')}</Btn>}
      </div>
    </section>
  );
}
