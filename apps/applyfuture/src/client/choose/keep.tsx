// «Keep it in my documents»: said at a paper that was read in the first field, with what kind of paper it is; and the list of those
// a visitor keeps on this device.
import { useRef } from 'react';
import { PARTS, type Part } from '../../shared/checklist';
import { isWhole, paperOf, UNKNOWN, type Kind } from '../../shared/kind';
import { DOC_TYPES, TEACH_LANGS, TESTS, type DocType, type TeachLang, type TestKey } from '../../shared/names';
import { useApp, useErrorText, useFmt, useT } from '../context';
import { choose } from '../i18n/choose';
import { common } from '../i18n/common';
import { DOC_ICON, useDocName } from '../ui/docs';
import { toast } from '../ui/float';
import { Icon, IconBtn, Select, Tick } from '../ui/kit';
import { drop, sameKind, useHeld, type Held } from './device';
import { useHere } from './here';
import '../css/choose.css';

export interface Keeping {
  on: boolean;
  kind: Kind;
  /** As we recognised it: while it stands we say so. */
  seen: Kind;
  /** The button was pressed before everything was said. */
  early?: boolean;
}
export const keepingOf = (seen: Kind): Keeping => ({ on: false, kind: seen, seen });

const TYPES = (Object.keys(DOC_TYPES) as DocType[]).filter((x) => DOC_TYPES[x].by === 'student');

/** What is said once above the files: where a paper goes that is kept. */
export function KeepHint() {
  const t = useT(choose);
  const { user } = useApp();
  return <p className="wy-hint">{t(user ? 'keep_mine' : 'keep_guest')}</p>;
}

export function KeepIn({ name, pdf, value: v, pages, off, onChange }: {
  /** Of the file. */
  name: string;
  /** A PDF is no photo of a face. */
  pdf: boolean;
  value: Keeping;
  /** The files that are said to be the same paper, this one among them, and whether they can become one. */
  pages?: { names: string[]; join: boolean };
  off?: boolean;
  onChange: (v: Keeping) => void;
}) {
  const t = useT(choose);
  const c = useT(common);
  const f = useFmt();
  const { docs } = useHere();
  const { kind } = v;
  const set = (change: Partial<Kind>) => onChange({ ...v, kind: { ...kind, ...change } });
  const paper = isWhole(kind) ? paperOf(kind, name) : null;
  const old = paper && docs.some((d) => sameKind({ ...d, about: d.about ?? '' }, paper));
  return (
    <fieldset className="ch-keep" disabled={off} aria-label={`${t('keep')}: ${name}`}>
      <Tick checked={v.on} onChange={(on) => onChange({ ...v, on })}>{t('keep')}</Tick>
      {v.on && (
        <div className="ch-kind">
          <Select
            label={t('kind')} value={kind.type} onChange={(type) => onChange({ ...v, kind: { ...UNKNOWN, type: type as DocType | '', part: kind.type ? 'main' : kind.part, about: type === v.seen.type ? v.seen.about : '' } })}
            hint={!v.seen.type ? !kind.type && t('kind_unseen') : kind.type === v.seen.type && t('kind_seen')} error={pages && !pages.join ? t('pages_clash', { list: pages.names.join(', ') }) : v.early && !kind.type && t('kind_need')}
            options={TYPES.filter((x) => !pdf || x !== 'photo').map((x) => ({ value: x, label: f.doc(x) }))}
          />
          {kind.type === 'language_cert' && (
            <Select
              label={t('kind_exam')} value={kind.about} onChange={(about) => set({ about: about as Kind['about'] })} error={v.early && !kind.about && t('kind_exam_need')}
              options={[...(Object.keys(TESTS) as TestKey[]).map((x) => ({ value: x as string, label: f.test(x) })), { value: 'none', label: t('kind_exam_other') }]}
            />
          )}
          {kind.type && DOC_TYPES[kind.type].parts && <Select label={t('kind_part')} empty={false} value={kind.part} onChange={(part) => set({ part: part as Part })} options={PARTS.map((x) => ({ value: x, label: c(`part_${x}`) }))} />}
          {kind.type && DOC_TYPES[kind.type].parts && kind.part === 'translation' && (
            <Select
              label={t('kind_lang')} value={kind.lang} onChange={(lang) => set({ lang: lang as Kind['lang'] })} error={v.early && !kind.lang && t('kind_lang_need')}
              options={(Object.keys(TEACH_LANGS) as TeachLang[]).map((x) => ({ value: x, label: f.teach(x) }))}
            />
          )}
          {pages?.join && <p className="ch-old"><Icon name="info/fill" size={18} />{t('pages_join', { list: pages.names.join(', ') })}</p>}
          {old && <p className="ch-old"><Icon name="info/fill" size={18} />{t('instead')}</p>}
        </div>
      )}
    </fieldset>
  );
}

/** One paper on this device: what it is, its file, and a way to be rid of it. */
export function HeldLine({ d, off, onDrop, children }: { d: Held; off?: boolean; onDrop: () => void; children?: React.ReactNode }) {
  const t = useT(choose);
  const f = useFmt();
  const doc = useDocName()(d);
  return (
    <li data-held={d.type}>
      <Icon name={DOC_ICON[d.type]} size={26} />
      <div><b>{doc}</b><span className="muted">{d.name}, {f.size(d.size)}</span>{children}</div>
      <IconBtn icon="trash" label={t('held_drop', { doc })} disabled={off} onClick={onDrop} />
    </li>
  );
}
/** Takes one away; the focus goes to the neighbour, or to where the caller says. */
export function useDropHeld(list: { current: HTMLUListElement | null }) {
  const error = useErrorText();
  return async (id: number, i: number) => {
    try {
      await drop(id);
      requestAnimationFrame(() => {
        const left = list.current?.querySelectorAll<HTMLElement>('.icon-btn');
        (left?.[Math.min(i, left.length - 1)] ?? document.getElementById('main'))?.focus({ preventScroll: true });
      });
    } catch (e) {
      toast(error(e), { tone: 'bad' });
    }
  };
}

/** What a visitor keeps on this device. */
export function HeldPapers() {
  const t = useT(choose);
  const { user } = useApp();
  const held = useHeld();
  const list = useRef<HTMLUListElement>(null);
  const away = useDropHeld(list);
  if (user || !held?.length) return null;
  return (
    <section className="ch-held" aria-label={t('held')}>
      <h2 className="h3">{t('held')}</h2>
      <p className="muted">{t('held_text')}</p>
      <ul ref={list}>{held.map((d, i) => <HeldLine key={d.id} d={d} onDrop={() => void away(d.id, i)} />)}</ul>
    </section>
  );
}
