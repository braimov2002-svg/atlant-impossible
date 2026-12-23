// The papers of one application, uploaded, replaced and opened right on its page.
import { useRef, useState } from 'react';
import { blockers, progress, type Item } from '../../shared/checklist';
import { tashkentToday } from '../../shared/dates';
import type { TeachLang } from '../../shared/names';
import type { AppDetail, DocInfo, Needed } from '../../shared/types';
import { useFmt, useT } from '../context';
import { useGet } from '../data';
import { papers } from '../i18n/papers';
import { useProfile } from '../matches';
import { Asked, useNeedName } from '../papers/needed';
import { canReplace, Opened } from '../papers/opened';
import { isBroken, isOpen, isWanted, split, stateOf, titleOf } from '../papers/plan';
import { DOC_ICON, DocState, useDocName, useExams } from '../ui/docs';
import { Sheet } from '../ui/float';
import { Btn, Fold, Icon, Meter, Section } from '../ui/kit';
import { UploadSheet, type UploadWhat } from '../ui/upload';
import { isOut } from './when';
import { isOwn, useWords } from './words';

export function useItemName() {
  const name = useNeedName();
  return (i: Item, part?: boolean) => name({ ...i, for: [] }, part);
}

export interface PaperActs {
  upload: (i: Item) => void;
  open: (i: Item) => void;
}

/** Uploading and looking at papers: what the buttons do, and the sheets they open. */
export function usePapers(a: AppDetail) {
  const t = useT(papers);
  const f = useFmt();
  const name = useDocName();
  const docs = useGet<{ documents: DocInfo[] }>('/documents').data?.documents ?? [];
  const profile = useProfile().data?.profile;
  const today = tashkentToday();
  const [up, setUp] = useState<{ item: Item; old?: DocInfo; what: UploadWhat } | null>(null);
  const [openId, setOpen] = useState(0);

  const need = (i: Item): Needed => ({ ...i, for: [{ from: { id: a.id, university: a.university, send_by: a.send_by }, note: i.note }] });
  const upload = (i: Item) => {
    const old = docs.find((d) => d.id === i.doc_id);
    const ended = (old && stateOf(old, today) === 'expired' && old.expires_on) || undefined;
    const here = docs.filter((d) => d.type === 'language_cert' && d !== old).map((d) => d.about!);
    // With one certificate in the profile it is most likely that one.
    const [exam, second] = i.type === 'language_cert' && !i.tests ? (profile?.certs ?? []).map((c) => c.test).filter((x) => !here.includes(x)) : [];
    setOpen(0);
    setUp({
      item: i, old,
      what: {
        type: i.type, part: i.part, langs: old?.lang && !isWanted(i) ? [old.lang as TeachLang] : i.langs, about: i.about ?? old?.about ?? (second ? undefined : exam), tests: i.tests, here,
        title: old?.title || (i.type === 'other' ? titleOf(f.text(i.note)) : ''), replaces: old?.id,
        reason: ended ? t('ended', { day: f.day(ended) }) : old?.status === 'rejected' ? old.reason : undefined,
        expires: (i.type === 'passport' && profile?.person.passport_expires) || ended,
      },
    });
  };
  // One after another: the next one is the first still missing after the one just uploaded.
  const last = useRef('');
  const line = blockers(a.items);
  const next = useRef<Item>(undefined);
  next.current = line.slice(line.findIndex((i) => i.key === last.current) + 1).concat(line).find((i) => i.key !== last.current);
  const opened = docs.find((d) => d.id === openId);
  const item = opened && a.items.find((i) => i.doc_id === opened.id);

  const sheets = (
    <>
      {opened && item && (
        <Sheet
          title={name(opened)} wide tall onClose={() => setOpen(0)}
          foot={canReplace(opened) && <Btn kind={isBroken({ state: stateOf(opened, today) }) ? 'main' : 'line'} icon="swap" onClick={() => upload(item)}>{t('replace')}</Btn>}
        >
          <Opened d={opened} need={need(item)} today={today} onGone={() => setOpen(0)} />
        </Sheet>
      )}
      {up && (
        <UploadSheet
          what={up.what}
          about={<>{up.old && !isWanted(up.item) && <p className="muted">{[t('takes_place'), up.old.status === 'verified' && t('swap_checked'), up.old.used > 0 && t('swap_used')].filter(Boolean).join(' ')}</p>}<Asked i={need(up.item)} /></>}
          next={line.some((i) => i.key !== up.item.key) ? { label: t('next_is'), run: () => next.current && upload(next.current) } : undefined}
          onDone={() => { last.current = up.item.key; }} onClose={() => setUp(null)}
        />
      )}
    </>
  );
  return { docs, sheets, acts: { upload, open: (i: Item) => setOpen(i.doc_id ?? 0) } as PaperActs };
}

/** What the student sends to the university by post, its own forms with their signature too, and the day by which it has to be there. */
export const postOf = (a: Pick<AppDetail, 'items' | 'term' | 'full_program' | 'close_on'>) => ({
  items: a.items.filter((i) => i.original && !i.direct),
  until: a.full_program.intakes.find((i) => i.term === a.term)?.docs_by ?? a.close_on,
  /** That day is the one to post them. */
  marked: !!a.full_program.intakes.find((i) => i.term === a.term)?.postmark,
});

const twin = (i: Item) => i.key.split(':')[0];
/** A paper stands together with its apostille and its translation. */
export function groupsOf(items: Item[]) {
  const out = new Map<string, Item[]>();
  for (const i of items) out.set(twin(i), [...(out.get(twin(i)) ?? []), i]);
  return [...out.values()];
}
const isTodo = (i: Item) => (isOpen(i) && i.required && !i.later) || isBroken(i);

/** Before it is sent: what is missing first, the rest folded. */
export function Papers({ a, acts }: { a: AppDetail; acts: PaperActs }) {
  const t = useWords()(a);
  const p = useT(papers);
  const name = useItemName();
  const { done, total } = progress(a.items);
  const all = groupsOf(a.items.filter((i) => !i.staff));
  // A line that has just been filled stays where it is, ticked, until the page is left.
  const kept = useRef(new Set<string>());
  for (const g of all) if (g.some(isTodo)) kept.current.add(twin(g[0]));
  const todo = all.filter((g) => kept.current.has(twin(g[0]))).sort((x, y) => Number(y.some(isBroken)) - Number(x.some(isBroken)));
  const rest = all.filter((g) => !todo.includes(g));
  const extra = rest.filter((g) => g.some((i) => i.state === 'optional'));
  const later = rest.filter((g) => !extra.includes(g) && g.some(isOpen));
  const ready = rest.filter((g) => !extra.includes(g) && !later.includes(g));
  const staff = a.items.filter((i) => i.staff && !i.direct);
  const originals = a.items.filter((i) => i.original && !i.staff);
  // Behind a closed door no paper is the next thing to do.
  const first = a.blocks.some((b) => b !== 'documents' && b !== 'profile') ? undefined : blockers(a.items).find(isBroken) ?? blockers(a.items)[0];
  const list = (groups: Item[][]) => groups.map((g) => <Group key={twin(g[0])} items={g} first={first} acts={acts} />);
  const names = (items: Item[]) => items.map((i) => name(i)).join(', ');
  return (
    <Section id="ap-papers" title={t('docs')} action={<span className="tab-num muted">{done} / {total}</span>}>
      <Meter value={done} max={total} label={t('docs')} />
      {todo.length > 0 && <div role="list" className="ap-papers">{list(todo)}</div>}
      {later.length > 0 && <div className="ap-more"><h3 className="h3">{p('later')}</h3><p className="muted">{p('later_text')}</p><div role="list" className="ap-papers">{list(later)}</div></div>}
      {extra.length > 0 && <Fold title={p('extra', { n: extra.length })}><p className="muted">{p('extra_text')}</p><div role="list" className="ap-papers">{list(extra)}</div></Fold>}
      {ready.length > 0 && <Fold title={t('ready_list')} open={!todo.length && !a.missing.length}><div role="list" className="ap-papers">{list(ready)}</div></Fold>}
      {(originals.length > 0 || staff.length > 0) && (
        <div className="ap-more small muted stack g4">
          {originals.length > 0 && <p>{t('originals', { docs: names(originals) })}</p>}
          {staff.length > 0 && <p>{p(isOwn(a) ? 'own_fill' : 'staff_fill', { docs: names(staff) })}</p>}
        </div>
      )}
    </Section>
  );
}

/** After sending: what the university will still want. What went there by the student's own hand went without us; only what comes later is still ahead. */
export function OwedPapers({ a, acts }: { a: AppDetail; acts: PaperActs }) {
  const p = useT(papers);
  const owed = a.items.filter((i) => !i.staff && i.required && isOpen(i) && (i.later || !isOut(a)));
  if (!owed.length) return null;
  return <Section title={p(owed.every((i) => i.later) ? 'later' : 'needed')}><div role="list" className="ap-papers">{groupsOf(owed).map((g) => <Group key={twin(g[0])} items={g} acts={acts} />)}</div></Section>;
}
/** And everything it was sent. */
export function SentPapers({ a, acts }: { a: AppDetail; acts: PaperActs }) {
  const t = useWords()(a);
  const sent = a.items.filter((i) => !i.staff && i.doc_id && !isBroken(i));
  if (!sent.length) return null;
  return <Fold title={t('sent_papers', { n: sent.length })}><div role="list" className="ap-papers">{groupsOf(sent).map((g) => <Group key={twin(g[0])} items={g} acts={acts} />)}</div></Fold>;
}

function Group({ items, first, acts }: { items: Item[]; first?: Item; acts: PaperActs }) {
  const now = items.some((i) => !i.later);
  return <>{items.map((i, n) => <Line key={i.key} i={i} part={n > 0 && i.part !== 'main'} waits={now && i.later} first={i === first} acts={acts} />)}</>;
}

/** The whole line can be pressed; its button is what the keyboard and the screen reader get. */
function Line({ i, part, waits, first, acts }: { i: Item; /** Stands under its paper with a short name. */ part: boolean; /** Only later, unlike the paper it stands with. */ waits: boolean; first: boolean; acts: PaperActs }) {
  const t = useT(papers);
  const f = useFmt();
  const name = useItemName();
  const exams = useExams();
  const said = f.text(i.note);
  const note = i.type === 'other' ? split(said)[1] : said || (i.tests && i.tests.length > 1 && exams(i.tests));
  const broken = isBroken(i);
  const wanted = isWanted(i);
  const does = t(broken ? 'replace' : 'upload');
  return (
    <div role="listitem" className={`row ap-paper ${part ? 'ap-part' : ''}`}>
      <Icon name={DOC_ICON[i.type]} size={26} />
      <span className="row-main">
        <span className="row-title">{i.doc_id && !broken ? <button type="button" className="ap-whole" onClick={() => acts.open(i)}>{name(i, part)}</button> : name(i, part)}</span>
        {broken && (i.reason ? <span className="doc-state bad ap-why"><Icon name="warning-circle/fill" size={18} />{i.reason}</span> : <DocState state={i.state} />)}
        {wanted && note && <span className="row-sub ap-hint">{note}</span>}
        {wanted && i.usual && <span className="row-sub">{t('usual')}</span>}
        {wanted && waits && <DocState state="missing" later />}
        {i.ends && !broken && <span className="doc-state warn"><Icon name="warning/fill" size={18} />{t('ends_early', { day: f.day(i.ends) })}</span>}
      </span>
      {wanted
        ? <Btn kind={first ? 'main' : 'soft'} size="s" icon={broken ? 'swap' : 'upload-simple'} className="ap-press ap-whole" aria-label={`${name(i)}: ${does}`} onClick={() => acts.upload(i)}>{does}</Btn>
        : <DocState state={i.state} later={i.later} />}
    </div>
  );
}
