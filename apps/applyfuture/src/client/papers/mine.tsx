// Everything uploaded so far, grouped the way one would keep it in folders.
import { useEffect, useRef } from 'react';
import type { DocType } from '../../shared/names';
import type { AppRow, DocInfo, Needed } from '../../shared/types';
import { useFmt, useT } from '../context';
import { papers } from '../i18n/papers';
import { Link } from '../router';
import { DOC_ICON, DocState, useDocName } from '../ui/docs';
import { Btn, Empty, Icon } from '../ui/kit';
import { useMedia } from '../ui/media';
import { useDocLink } from './needed';
import { appOf, endsSoon, needFor, stateOf } from './plan';

export const GROUPS = {
  g_identity: ['passport', 'photo'],
  g_school: ['school_diploma', 'school_transcript', 'uni_diploma', 'uni_transcript', 'enrollment'],
  g_language: ['language_cert'],
  g_money: ['bank_statement', 'sponsor_letter', 'parents_income', 'birth_certificate', 'family_certificate', 'parents_passport'],
  g_letters: ['motivation', 'recommendation', 'cv', 'portfolio', 'experience', 'medical', 'criminal_record', 'application_form', 'consent_form', 'other'],
} satisfies Record<string, DocType[]>;
export type Group = keyof typeof GROUPS;
export const groups = Object.keys(GROUPS) as Group[];

export function Mine({ docs, items, apps, today, openId, beside, onAdd }: {
  docs: DocInfo[];
  /** What is asked for: some lines say more about the paper that stands there. */
  items: Needed[];
  apps: AppRow[];
  today: string;
  /** The one shown beside the list. */
  openId?: number;
  /** The list stands beside the page and has the button to add one in its head. */
  beside?: boolean;
  onAdd: () => void;
}) {
  const t = useT(papers);
  const mouse = !useMedia('(pointer: coarse)');
  const box = useRef<HTMLDivElement>(null);
  // A link may open a paper whose line is out of sight.
  useEffect(() => {
    const row = box.current?.querySelector('[aria-current]')?.getBoundingClientRect();
    if (!row) return;
    const { top, bottom } = box.current!.getBoundingClientRect();
    box.current!.scrollTop += Math.max(0, row.bottom + 16 - Math.min(bottom, window.innerHeight)) - Math.max(0, top - row.top);
  }, [openId]);
  const add = <Btn kind="soft" icon="plus" onClick={onAdd}>{t('add_other')}</Btn>;
  const hint = mouse && <p className="small muted">{t('drop_hint')}</p>;
  if (!docs.length) {
    return beside ? <div className="stack g12"><p className="muted">{t('none_text')}</p><div>{add}</div>{hint}</div>
      : <Empty icon="files" title={t('none')} action={add}>{t('none_text')}</Empty>;
  }
  return (
    <div ref={box} className={`stack g24 ${beside ? 'pa-shelf' : 'pa-all'}`}>
      {groups.map((g) => {
        const list = docs.filter((d) => (GROUPS[g] as DocType[]).includes(d.type));
        return list.length > 0 && (
          <section key={g}>
            <h3 className="h3">{t(g)}</h3>
            <ul className="pa-lines">
              {list.map((d, n) => (
                <Doc
                  key={d.id} d={d} part={n > 0 && d.part !== 'main' && list[n - 1].type === d.type} today={today} openId={openId}
                  uni={appOf(d, apps)?.university.name} early={!!needFor(d, items)?.ends}
                />
              ))}
            </ul>
          </section>
        );
      })}
      {!beside && <div>{add}</div>}
      {hint}
    </div>
  );
}

function Doc({ d, part, today, openId, uni, early }: {
  d: DocInfo;
  part: boolean;
  today: string;
  openId?: number;
  /** The one it was brought for. */
  uni?: string;
  /** Good today, but it runs out before studies begin. */
  early: boolean;
}) {
  const t = useT(papers);
  const f = useFmt();
  const name = useDocName();
  const link = useDocLink();
  return (
    <li>
      <Link className={`row pa-row pa-mine ${part ? 'pa-part' : ''}`} to={link(d.id)} replace={!!openId} aria-current={d.id === openId || undefined}>
        <Icon name={DOC_ICON[d.type]} size={26} />
        <span className="row-main">
          <span className="row-title">{name(d, part)}</span>
          {d.title && d.type !== 'other' && <span className="row-sub">{d.title}</span>}
          {uni && <span className="row-sub">{t('for_one', { uni })}</span>}
          <span className="pa-facts"><DocState state={stateOf(d, today)} quiet /><span className="muted">{f.size(d.size)}</span></span>
          <Valid d={d} today={today} early={early} />
        </span>
        <Icon name="caret-right" size={18} />
      </Link>
    </li>
  );
}

/** Until when it is good, with a warning while there is still time to get a new one. */
function Valid({ d, today, early }: { d: DocInfo; today: string; early: boolean }) {
  const t = useT(papers);
  const f = useFmt();
  if (!d.expires_on || d.status === 'rejected' || d.expires_on < today) return null;
  const day = f.day(d.expires_on);
  if (early || endsSoon(d, today)) return <span className="pa-soon"><Icon name="clock-countdown" size={18} />{t(early ? 'ends_early' : 'ends', { day })}</span>;
  return <span className="row-sub">{t('valid', { day })}</span>;
}
