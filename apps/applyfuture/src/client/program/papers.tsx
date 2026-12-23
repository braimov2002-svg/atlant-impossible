// The papers: which ones, in what form, and which of them the student has already.
import { commonProof, sameProof } from '../../shared/catalog';
import { matchNeeds, needsOf, placeOf, progress, type Item } from '../../shared/checklist';
import type { Found } from '../../shared/find';
import type { Profile } from '../../shared/profile';
import { senderOf } from '../../shared/status';
import type { DocInfo } from '../../shared/types';
import { useApp, useFmt, useT } from '../context';
import { program as words } from '../i18n/program';
import { Origin } from '../ui/checks';
import { split } from '../papers/plan';
import { DOC_ICON, DocState, useDocName } from '../ui/docs';
import { Btn, Icon, Meter } from '../ui/kit';
import { Part } from './part';

export function Papers({ x, profile, docs, today }: { x: Found; profile: Profile; docs: DocInfo[]; today: string }) {
  const { user } = useApp();
  const t = useT(words);
  const f = useFmt();
  const name = useDocName();
  const student = user?.role === 'student';
  const { university: u, program: p } = x;
  const items = matchNeeds(needsOf(p, profile), docs, today, { place: placeOf(u.id, p.code), term: x.intake?.term });
  const { done, total } = progress(items);

  // A paper with its apostille and its translation is one thing to get.
  const papers = new Map<string, Item[]>();
  for (const i of items) {
    const key = i.key.split(':')[0];
    papers.set(key, [...(papers.get(key) ?? []), i]);
  }
  // Most of the list is from one page and one day: then that is said once, below it.
  const most = commonProof(p.docs.map((d) => d.proof));
  const nth = (i: Item, list: Item[]) => list.filter((y) => y.type === i.type && y.part === 'main').indexOf(i);
  const own = senderOf(u.submit) === 'student';

  /** `said`: the words beside it tell already that it comes later. */
  const state = (i: Item, said: boolean) => {
    const later = i.later && !said;
    // That it is not there yet is plain from the count above and from what stands at the others.
    if (student && !i.direct) return i.state === 'missing' && !later ? null : <DocState state={i.state} {...{ later, own }} />;
    if (i.part === 'main' && profile.extra.ready?.includes(i.type)) return <span className="doc-state ok"><Icon name="check-circle" size={18} />{t('has')}</span>;
    // What there is to say to anybody: that it is optional, comes later, or is not theirs to bring.
    return i.state === 'optional' || i.state === 'staff' || later ? <DocState state={i.state} direct={i.direct} {...{ later, own }} /> : null;
  };
  return (
    <Part id="papers" title={t('papers')} brief={!p.docs.length ? t('undetermined') : [student && total > 0 ? t('papers_have', { done, total }) : t('b_papers', { n: papers.size }), p.unlisted?.length && t('papers_short')].filter(Boolean).join(', ')}>
      <div className="stack">
        {!p.docs.length && <p className="pg-hint">{t('papers_unknown')}</p>}
        {p.docs.length > 0 && !!p.unlisted?.length && <p className="pg-hint">{[t('papers_gap'), ...p.unlisted.map((d) => f.text(d.note))].filter(Boolean).join(' ')}</p>}
        {student && total > 0 && (
          <div className="pg-ready"><Meter value={done} max={total} label={t('papers')} /><span className="small muted">{t('papers_have', { done, total })}</span></div>
        )}
        <ul className="pg-papers">
          {[...papers].map(([key, parts]) => {
            const main = parts[0];
            const listed = p.docs.filter((d) => d.type === main.type)[nth(main, items)];
            // A paper of no usual kind is called what the university calls it, here as in the student's own list.
            const [title, note] = main.type === 'other' && main.note ? split(f.text(main.note)) : [undefined, f.text(main.note)];
            return (
              <li key={key}>
                <Icon name={DOC_ICON[main.type]} size={24} />
                <div className="pg-paper">
                  {parts.map((i) => {
                    const after = i.part === 'apostille' && listed?.apostille === 'after';
                    return (
                      <p key={i.key} className="pg-part">
                        <span>{i.part === 'main' ? <b>{name({ ...i, title })}</b> : name(i, true)}{after && `, ${t('apostille_after')}`}</span>
                        {state(i, after)}
                      </p>
                    );
                  })}
                  {main.original && <p className="small muted">{t('by_post')}</p>}
                  {main.after && <p className="small muted">{t('after')}</p>}
                  {main.usual && p.docs.length > 0 && <p className="small muted">{t('usual')}</p>}
                  {main.ends && <p className="small pg-old">{t('ends', { day: f.day(main.ends) })}</p>}
                  {note && <p className="small">{note}</p>}
                  {listed?.proof && !sameProof(listed.proof, most) && <Origin proof={listed.proof} sources={u.sources} term={listed.term} />}
                </div>
              </li>
            );
          })}
        </ul>
        {most && <p className="pg-rest">{!p.docs.every((d) => sameProof(d.proof, most)) && <span className="small muted">{t('papers_rest')}</span>}<Origin proof={most} sources={u.sources} /></p>}
        {student && done < total && <div><Btn kind="line" size="s" icon="upload-simple" to="/docs">{t('papers_upload')}</Btn></div>}
      </div>
    </Part>
  );
}
