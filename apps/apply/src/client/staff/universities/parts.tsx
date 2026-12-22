// What stands around the form: its parts as stations, the state the university is in, and what has to be put right.
import { useEffect, useRef, type ReactNode } from 'react';
import { tashkentToday } from '../../../shared/dates';
import { isOpen } from '../../../shared/match';
import type { Program } from '../../../shared/catalog';
import { useFmt, useT } from '../../context';
import { places } from '../../i18n/places';
import { unis } from '../../i18n/universities';
import { Banner, Btn, Icon } from '../../ui/kit';
import type { UniFile } from './check';
import { useDraft, type Part } from './draft';
import { Wrong } from './fields';
import { Checked } from './list';
import { partOf, useSay, type Problem } from './say';

export function PartName({ part }: { part: Part }) {
  const t = useT(unis);
  const w = useT(places);
  const f = useFmt();
  const { u } = useDraft();
  return typeof part === 'number' ? f.text(u.programs[part].name) || t('no_name') : part === 'general' ? t('general') : w('sources');
}

/** The parts of the page, one under another like the stops of a line. */
export function Parts({ part, show, onAdd }: { part: Part; show: (part: Part) => void; onAdd: () => void }) {
  const t = useT(unis);
  const f = useFmt();
  const say = useSay();
  const { u, problems, errorAt } = useDraft();
  const parts: Part[] = ['general', 'sources', ...u.programs.keys()];
  const today = tashkentToday();
  /** When one can apply next: that is what gets old first. */
  const dates = (p: Program) => {
    const next = p.intakes.find((n) => n.term && isOpen(n, today));
    return next ? say.intake(next) : t(p.intakes.some((n) => n.term) ? 'i_over' : 'no_dates');
  };
  const about = (x: Part) => (typeof x === 'number' ? dates(u.programs[x]) : x === 'sources' ? t('n_sources', { n: u.sources.length }) : [u.city, u.country && f.country(u.country)].filter(Boolean).join(', '));

  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    // With many programmes the open one may be far down the list. The sheet opens only after this, hence the wait.
    const id = requestAnimationFrame(() => {
      const box = nav.current!.closest('.un-side, .sheet-body')!;
      const [all, on] = [box, nav.current!.querySelector('[aria-current]')!].map((x) => x.getBoundingClientRect());
      if (on.top < all.top || on.bottom > Math.min(all.bottom, innerHeight)) box.scrollTop += on.top - all.top - all.height / 3;
    });
    return () => cancelAnimationFrame(id);
  }, [part]);
  return (
    <nav ref={nav} aria-label={t('parts')}>
      <ol className="route col un-parts">
        {parts.map((x) => (
          <li key={x} className={x === part ? 'now' : ''}>
            <span className="st-dot" />
            <button type="button" className="un-part" aria-current={x === part ? 'step' : undefined} onClick={() => show(x)}>
              <b><PartName part={x} /></b>
              {problems.some((p) => partOf(p.path) === x && errorAt(p.path)) ? <Wrong>{t('has_wrong')}</Wrong> : <small>{about(x)}</small>}
            </button>
          </li>
        ))}
        <li className="next">
          <span className="st-dot"><Icon name="plus" size={14} /></span>
          <button type="button" className="un-part" onClick={onAdd}><b>{t('add_program')}</b></button>
        </li>
      </ol>
    </nav>
  );
}

/** Who sees it, and how old its numbers are. */
export function State({ file, apps, check }: { file: UniFile; apps: number; /** The button that confirms, while nothing is being changed. */ check: ReactNode }) {
  const t = useT(unis);
  return (
    <div className="un-state">
      <div>
        <span className={`mark ${file.active ? 'ok' : 'off'}`}>{t(file.active ? 'shown' : 'not_shown')}</span>
        {file.active && <Btn kind="line" size="s" icon="arrow-up-right" href={`/u/${file.data.slug}`}>{t('view')}</Btn>}
      </div>
      <div><Checked u={file.data} />{check}</div>
      {(apps > 0 || file.edited_by) && <p className="small muted">{[apps > 0 && t('n_apps', { n: apps }), file.edited_by && t('last_edit', { name: file.edited_by.name })].filter(Boolean).join('. ')}</p>}
    </div>
  );
}

/** Every mistake in words; a press leads to its field. */
export function Trouble({ list, lead }: { list: Problem[]; lead: (path: string) => void }) {
  const t = useT(unis);
  return (
    <Banner tone="bad" title={t('fix', { n: list.length })}>
      <ul className="un-wrongs">{list.map((x) => <li key={x.path + x.text}><button type="button" onClick={() => lead(x.path)}><b>{x.place}</b> {x.text}</button></li>)}</ul>
    </Banner>
  );
}
