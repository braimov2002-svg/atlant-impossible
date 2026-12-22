// The papers a programme asks for, and which of them the student already has.
import { Fragment } from 'react';
import type { Program } from '../../shared/catalog';
import { matchNeeds, needsOf, progress, type Item } from '../../shared/checklist';
import { tashkentToday } from '../../shared/dates';
import type { Evaluation } from '../../shared/match';
import type { Profile } from '../../shared/profile';
import type { DocInfo } from '../../shared/types';
import { useApp, useFmt, useT } from '../context';
import { useGet } from '../data';
import { places } from '../i18n/places';
import { DOC_ICON, DocState, useDocName } from '../ui/docs';
import { Fold, Icon, Meter, Section } from '../ui/kit';

/** A paper with its apostille and translation, as they are handed in together. */
const together = (items: Item[]) => {
  const out: Item[][] = [];
  for (const i of items) i.part === 'main' ? out.push([i]) : out.at(-1)?.push(i);
  return out;
};

export function Papers({ program, profile, ev, place }: { program: Program; profile: Profile; ev: Evaluation; place: string }) {
  const { user } = useApp();
  const t = useT(places);
  const mine = user?.role === 'student';
  const { data } = useGet<{ documents: DocInfo[] }>(mine ? '/documents' : null);
  // With too low a score a certificate is no use here: the requirements say so, and it is not counted as ready either.
  const enough = (d: DocInfo) => {
    const scores = profile.certs.filter((c) => c.test === d.about);
    return !scores.length || scores.some((c) => c.score >= (program.tests.find((n) => n.test === c.test)?.min ?? 0));
  };
  const items = matchNeeds(needsOf(program, profile), (data?.documents ?? []).filter(enough), tashkentToday(), { place, term: ev.intake?.term });
  const all = together(items);
  const now = all.filter((g) => g.some((i) => i.required && !i.later));
  const later = all.filter((g) => !now.includes(g));
  const { done, total } = progress(items);
  return (
    <Section title={t('papers')}>
      <div className="stack g12">
        {data && total > 0 && <div className="pl-have"><p>{t('papers_have', { done, total })}</p><Meter value={done} max={total} label={t('papers')} /></div>}
        <List groups={now} states={!!data} none={!done} />
        {items.some((i) => i.usual) && <p className="small muted">{t('papers_usual')}</p>}
        {later.length > 0 && <Fold title={t('papers_more', { n: later.length })}><List groups={later} states={!!data} none={!done} /></Fold>}
      </div>
    </Section>
  );
}

/** `none`: nothing is there yet. «To be uploaded» on every line would say nothing then, and look like a button. */
function List({ groups, states, none }: { groups: Item[][]; states: boolean; none: boolean }) {
  const t = useT(places);
  const f = useFmt();
  const name = useDocName();
  return (
    <ul className="pl-papers">
      {groups.map(([main, ...parts]) => (
        <li key={main.key}>
          <Icon name={DOC_ICON[main.type]} />
          <div className="pl-paper">
            {[main, ...parts].map((i, n) => (
              <Fragment key={i.key}>
                {n ? <span>{name(i, true)}</span> : <b>{name(i)}</b>}
                {states && !(none && i.state === 'missing' && !i.later) && <span className="pl-paper-state"><DocState state={i.state} later={i.later} direct={i.direct} /></span>}
              </Fragment>
            ))}
            {main.ends && <span className="small pl-across">{t('ends', { day: f.day(main.ends) })}</span>}
            {(main.original || main.after) && <span className="small muted pl-across">{t(main.original ? 'by_post' : 'after')}</span>}
            {main.note && <span className="small muted pl-across">{f.text(main.note)}</span>}
          </div>
        </li>
      ))}
    </ul>
  );
}
