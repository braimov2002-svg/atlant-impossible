// The papers a programme asks for, and in what form.
import type { DocNeed } from '../../../shared/catalog';
import { DOC_TYPES, type DocType } from '../../../shared/names';
import { useFmt, useT } from '../../context';
import { places } from '../../i18n/places';
import { unis } from '../../i18n/universities';
import { useCatalog } from '../../matches';
import { Tick } from '../../ui/kit';
import { useDraft, useProgram } from './draft';
import { AddBy, At, Item, Langs, One, Words } from './fields';
import { useSay } from './say';

/** Letters of recommendation come from different people, and «other» can be anything. */
const MANY: DocType[] = ['recommendation', 'other'];
const as = <T,>(v: string) => (v === 'after' ? 'after' : v === 'yes') as T;
const is = (v: boolean | 'after' | undefined) => (v === 'after' ? 'after' : v ? 'yes' : 'no');

export function Papers({ i }: { i: number }) {
  const t = useT(unis);
  const w = useT(places);
  const f = useFmt();
  const say = useSay();
  const { p, put, at } = useProgram(i);
  const { flip } = useDraft();
  const post = useCatalog().data?.rules.post_days;
  const free = (Object.keys(DOC_TYPES) as DocType[]).filter((x) => MANY.includes(x) || !p.docs.some((d) => d.type === x));
  const add = (type: string) => {
    put({ docs: [...p.docs, { type: type as DocType, required: true }] });
    flip(`${at}.docs[${p.docs.length}]`, true);
  };
  return (
    <div className="stack g20">
      {p.docs.length > 0 && (
        <ul className="un-items" aria-label={w('papers')}>
          {p.docs.map((d, j) => {
            const path = `${at}.docs[${j}]`;
            const change = (x: Partial<DocNeed>) => put({ docs: p.docs.map((y, k) => (k === j ? { ...y, ...x } : y)) });
            return (
              <Item key={j} path={path} title={f.doc(d.type)} sub={say.paper(d)} drop={t('drop_paper')} onDrop={() => put({ docs: p.docs.filter((_, k) => k !== j) })}>
                <div className="un-pair">
                  <One path={`${path}.required`} label={t('l_required')} value={d.required ? 'yes' : 'no'} onChange={(v) => change({ required: v === 'yes' })} options={[{ value: 'yes', label: t('d_must') }, { value: 'no', label: t('d_if') }]} />
                  <One path={`${path}.later`} label={t('l_later')} value={d.later ? 'yes' : 'no'} onChange={(v) => change({ later: v === 'yes' })} options={[{ value: 'no', label: t('d_now') }, { value: 'yes', label: t('d_later') }]} />
                </div>
                {(DOC_TYPES[d.type].by === 'student' || d.direct) && (
                  <One
                    path={`${path}.direct`} label={t('l_direct')} hint={d.direct && t('h_direct')} value={d.direct ? 'yes' : 'no'} onChange={(v) => change({ direct: v === 'yes' || undefined, ...(v === 'yes' && { earned: undefined }) })}
                    options={[{ value: 'no', label: t('by_us') }, { value: 'yes', label: t('by_other') }]}
                  />
                )}
                {!d.direct && (
                  <>
                    <One
                      path={`${path}.original`} label={t('l_original')} hint={d.original === true && post ? t('h_original', { n: post }) : undefined} value={is(d.original)} onChange={(v) => change({ original: as<DocNeed['original']>(v) })}
                      options={[{ value: 'no', label: t('o_no') }, { value: 'yes', label: t('o_yes') }, { value: 'after', label: t('o_after') }]}
                    />
                    {DOC_TYPES[d.type].parts && (
                      <>
                        <One
                          path={`${path}.apostille`} label={t('l_apostille')} value={is(d.apostille)} onChange={(v) => change({ apostille: as<DocNeed['apostille']>(v) })}
                          options={[{ value: 'no', label: t('a_no') }, { value: 'yes', label: t('a_yes') }, { value: 'after', label: t('a_after') }]}
                        />
                        <Langs path={`${path}.translate`} label={t('l_translate')} hint={t('h_translate')} value={d.translate ?? []} onChange={(translate) => change({ translate })} />
                      </>
                    )}
                  </>
                )}
                {(MANY.includes(d.type) || d.earned) && !d.direct && <Tick checked={!!d.earned} onChange={(on) => change({ earned: on || undefined })} hint={t('h_earned')}>{t('l_earned')}</Tick>}
                <Words path={`${path}.note`} label={t('l_note')} optional={!d.direct && !d.earned} hint={t(d.direct ? 'h_note_direct' : 'h_note')} value={d.note} onChange={(note) => change({ note })} />
              </Item>
            );
          })}
        </ul>
      )}
      <At path={`${at}.docs`}>{() => <AddBy label={t('l_paper')} button={t('add_paper')} options={free.map((x) => ({ value: x, label: f.doc(x) }))} onAdd={add} />}</At>
    </div>
  );
}
