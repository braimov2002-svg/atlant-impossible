// «Which document is this?»: for a paper nobody asked for, and for files that came from another app.
import { useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { PARTS, type Part } from '../../shared/checklist';
import { DOC_TYPES, type DocType, type TeachLang } from '../../shared/names';
import type { DocInfo, Needed } from '../../shared/types';
import { useFmt, useT } from '../context';
import { papers } from '../i18n/papers';
import { DOC_ICON, DocState, useDocName } from '../ui/docs';
import { Sheet } from '../ui/float';
import { Btn, Icon, Row, Rows } from '../ui/kit';
import { Tile } from '../ui/tile';
import { groups, GROUPS } from './mine';
import { useNeedName } from './needed';
import { canRepeat, isWanted, keyOf, stateOf } from './plan';

/** Each university wants its own: only the person knows for which one this is. */
const OWN: DocType[] = ['motivation', 'other'];

export function Which({ title, docs, items, open = [], today, head, wait, onPick, onNeed, onClose }: {
  title: string;
  docs: DocInfo[];
  /** Everything that is asked for. */
  items: Needed[];
  /** What is missing right now: most likely it is one of these. */
  open?: Needed[];
  today: string;
  /** Stands above the list. */
  head?: ReactNode;
  /** Something in the head has to be answered first. */
  wait?: boolean;
  onPick: (type: DocType, part: Part) => void;
  onNeed: (i: Needed) => void;
  onClose: () => void;
}) {
  const t = useT(papers);
  const f = useFmt();
  const name = useDocName();
  const need = useNeedName();
  /** The parts of this one, or the universities that want it, are shown instead of the list. */
  const [type, setType] = useState<DocType | null>(null);
  const lines = (x: DocType) => items.filter((i) => OWN.includes(x) && i.type === x && !open.includes(i));
  const parts = useRef<HTMLDivElement>(null);
  const from = useRef<HTMLElement>(null);
  const have = (x: DocType, part: Part) => docs.filter((d) => d.type === x && d.part === part);
  const pick = (x: DocType) => {
    const wants = lines(x);
    if (x === 'motivation' && wants.length === 1) return onNeed(wants[0]);
    if (OWN.includes(x) ? !wants.length : !DOC_TYPES[x].parts) return onPick(x, 'main');
    from.current = document.activeElement as HTMLElement;
    flushSync(() => setType(x));
    parts.current!.querySelector('button')!.focus();
  };
  const back = () => {
    flushSync(() => setType(null));
    from.current?.focus();
  };
  return (
    <Sheet title={type ? f.doc(type) : title} onClose={onClose} tall={!type} foot={type && <Btn kind="line" onClick={back}>{t('back')}</Btn>}>
      <div ref={parts}>
        {type && <p className="muted">{t(OWN.includes(type) ? 'which_uni' : 'which_part')}</p>}
        {type && OWN.includes(type) && (
          <Rows>
            {lines(type).map((i) => {
              const { name: uni, slug } = i.for[0].from.university;
              return (
                <Row
                  key={keyOf(i)} onClick={() => onNeed(i)} lead={<Tile word={slug} size={44} />} title={type === 'other' ? need(i) : uni}
                  sub={<span className="pa-facts">{type === 'other' && uni}{!isWanted(i) && <DocState state={i.state} />}</span>}
                />
              );
            })}
            {type === 'other' && <Row onClick={() => onPick(type, 'main')} lead={<span className="pa-thumb pa-as-tile"><Icon name={DOC_ICON.other} size={26} /></span>} title={t('none_of_these')} />}
          </Rows>
        )}
        {type && !OWN.includes(type) && (
          <Rows>
            {PARTS.map((part) => {
              const [d] = have(type, part);
              // A translation takes the place only of the one into the same language.
              const sub = !d ? '' : part === 'translation' ? have(type, part).map((x) => f.teach(x.lang as TeachLang)).join(', ') : t('takes_place');
              return (
                <Row
                  key={part} onClick={() => onPick(type, part)} lead={<Icon name={part === 'main' ? DOC_ICON[type] : part === 'apostille' ? 'seal-check' : 'translate'} size={26} />}
                  title={t(`part_${part}`)} sub={sub} end={d && <DocState state={stateOf(d, today)} />}
                />
              );
            })}
          </Rows>
        )}
      </div>
      <div className="stack g24" hidden={!!type}>
        {head}
        {!wait && open.length > 0 && (
          <section>
            <h3 className="h3">{t('missing_now')}</h3>
            <Rows>{open.map((i) => <Row key={keyOf(i)} onClick={() => onNeed(i)} lead={<Icon name={DOC_ICON[i.type]} size={26} />} title={need(i)} sub={OWN.includes(i.type) && i.for[0] && t('for_one', { uni: i.for[0].from.university.name })} />)}</Rows>
          </section>
        )}
        {!wait && groups.map((g) => {
          // What stands above is not said twice, unless it has parts to choose from here.
          const list = GROUPS[g].filter((x) => DOC_TYPES[x].by !== 'staff' && (x === 'other' || DOC_TYPES[x].parts || !open.some((i) => i.type === x)));
          return list.length > 0 && (
            <section key={g}>
              <h3 className="h3">{t(g)}</h3>
              <Rows>
                {list.map((x) => {
                  const [d] = canRepeat(x) ? [] : have(x, 'main');
                  return <Row key={x} onClick={() => pick(x)} lead={<Icon name={DOC_ICON[x]} size={26} />} title={name({ type: x })} end={d && <DocState state={stateOf(d, today)} />} />;
                })}
              </Rows>
            </section>
          );
        })}
      </div>
    </Sheet>
  );
}
