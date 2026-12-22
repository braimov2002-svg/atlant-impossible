// Before anything is saved: what will change, and what a colleague has changed meanwhile.
import { useState, type ReactNode } from 'react';
import type { University } from '../../../shared/catalog';
import { tashkentToday } from '../../../shared/dates';
import { useFmt, useT } from '../../context';
import { unis } from '../../i18n/universities';
import { Sheet } from '../../ui/float';
import { Btn, Choice, ErrorLine, Tag, Tick } from '../../ui/kit';
import { useSay, type Change } from './say';

/** What was and what will be, side by side; `more` stands under what will be. */
function Changes({ list, more }: { list: Change[]; more?: (x: Change) => ReactNode }) {
  const t = useT(unis);
  return (
    <div className="un-changes">
      {[...new Set(list.map((x) => x.part))].map((part) => (
        <section key={part}>
          <h3 className="h3">{part}</h3>
          <dl>
            {list.filter((x) => x.part === part).map((x) => (
              <div key={x.key} data-whole={!x.place || undefined}>
                {x.place && <dt>{x.place}</dt>}
                {x.place && <dd className="un-was"><span className="sr">{t('was')}: </span>{x.was ? <del>{x.was}</del> : t('nothing_there')}</dd>}
                <dd className="un-now">{x.place && <span className="sr">{t('now')}: </span>}{x.now ?? t('nothing_there')}{more?.(x)}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}

interface Saving { compared: boolean; onCompared: (yes: boolean) => void; busy: boolean; error: unknown }
function Compared({ compared, onCompared, error }: Saving) {
  const t = useT(unis);
  const f = useFmt();
  return (
    <>
      <Tick checked={compared} onChange={onCompared} hint={t('h_compared', { day: f.day(tashkentToday()) })}>{t('compared')}</Tick>
      <div className="un-failed"><ErrorLine error={error} /></div>
    </>
  );
}

/** `was` is null for a university that is not in the list yet. */
export function Review({ was, now, shown, apps, onSave, onClose, ...how }: Saving & { was: University | null; now: University; shown: boolean; apps: number; onSave: (active: boolean) => void; onClose: () => void }) {
  const t = useT(unis);
  const say = useSay();
  const [active, setActive] = useState<'yes' | 'no'>('yes');
  const list = was ? say.changes(was, now) : [];
  const gone = !!was?.programs.some((p) => !now.programs.some((x) => x.code === p.code));
  // Closing days follow the dates, and stand earlier where the papers themselves go by post.
  const moves = gone || list.some((x) => />(intakes|docs|method)\b/.test(x.key));
  return (
    <Sheet
      wide={!!was} title={was ? t('review') : t('new_title', { name: now.name })} onClose={onClose}
      foot={<><Btn kind="line" onClick={onClose}>{t('back_to_edit')}</Btn><Btn busy={how.busy} onClick={() => onSave(active === 'yes')}>{t(was ? 'save' : 'add')}</Btn></>}
    >
      <div className="stack g24">
        {was ? <Changes list={list} /> : (
          <Choice
            label={t('show_new')} value={active} onChange={setActive}
            options={[{ value: 'yes', label: t('show_new_yes') }, { value: 'no', label: t('show_new_no') }]}
          />
        )}
        {was && (
          <div className="un-after stack g8">
            <p>{t(shown ? 'at_once' : 'when_hidden')}</p>
            {apps > 0 && moves && <p>{t('follow_n', { n: apps })} {t('follow')}{gone && <> {t('follow_gone')}</>}</p>}
          </div>
        )}
        <Compared {...how} />
      </div>
    </Sheet>
  );
}

/** A programme, a paper or a round that comes or goes takes along all that is in it. */
const holds = (a: Change, b: Change) => (a.was === undefined || a.now === undefined) && b.key.startsWith(`${a.key}>`);

/** Somebody else has saved since this page was opened: nothing of theirs is lost without a word. */
export function Clash({ was, mine, theirs, who, ago, onSave, onBack, ...how }: Saving & { was: University; mine: University; theirs: University; who: string; ago: string; onSave: () => void; onBack: () => void }) {
  const t = useT(unis);
  const say = useSay();
  const own = say.changes(was, mine);
  /** What I have done to the same thing: that is what will be written. */
  const meets = (x: Change) => {
    const y = own.find((o) => o.key === x.key) ?? own.find((o) => holds(o, x)) ?? own.find((o) => holds(x, o));
    return y && (y.key !== x.key || y.now !== x.now) ? y : undefined;
  };
  const list = say.changes(was, theirs);
  const both = (x: Change) => {
    const y = meets(x);
    return y && <p className="un-mine"><Tag tone="warn">{t('clash_both')}</Tag> {!holds(x, y) && (y.now ?? t('nothing_there'))}</p>;
  };
  return (
    <Sheet wide title={t('clash')} onClose={onBack} foot={<><Btn kind="line" onClick={onBack}>{t('back_to_edit')}</Btn><Btn busy={how.busy} onClick={onSave}>{t('clash_save')}</Btn></>}>
      <div className="stack g24">
        <p className="prose">{t('clash_by', { name: who, ago })}</p>
        <Changes list={list} more={both} />
        <p className="prose">{t('clash_text')} {list.some(meets) && t('clash_mine')}</p>
        <Compared {...how} />
      </div>
    </Sheet>
  );
}
