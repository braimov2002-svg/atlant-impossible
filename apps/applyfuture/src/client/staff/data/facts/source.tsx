// The page a fact is from. Whoever confirms has to have it open: the button here opens it in a new tab
// and tells the server, which keeps it for a day.
import { useRef, useState } from 'react';
import { cleanSource, SOURCE_FIELDS } from '../../../../shared/facts';
import type { TeachLang } from '../../../../shared/names';
import type { DataFact, DataSource } from '../../../../shared/types';
import { useErrorText } from '../../../context';
import { useAction } from '../../../data';
import { api, ApiError } from '../../../api';
import { confirm as ask, Sheet, toast, useUnsaved } from '../../../ui/float';
import { Btn, Choice, ErrorLine, Icon, Input, Select, stopAtWrong } from '../../../ui/kit';
import { isOpened, unlessGone, useDesk, type NewSource } from './desk';

/** 'www.example.com/guide.pdf' → 'example.com' */
export const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};

/** Opens the page in a new tab and tells the server that I am looking at it. */
export function OpenPage({ source, label, calm }: { source: DataSource; /** Where several stand on one page: names the page too. */ label?: string; /** Nobody has to: it does not stand out. */ calm?: boolean }) {
  const { words: { t }, opened } = useDesk();
  const seen = calm || isOpened(source);
  return (
    // The middle button of the mouse opens it as well, and says nothing to onClick.
    <span className="da-open" onAuxClick={(e) => e.button === 1 && void opened(source)}>
      <Btn kind={seen ? 'line' : 'main'} size="s" icon="arrow-square-out" href={source.url} onClick={() => void opened(source)} aria-label={`${t('open_page')}${label ? `: ${label}` : ''} (${t('opens_new')})`}>
        {t('open_page')}
      </Btn>
    </span>
  );
}

/** When I last opened it, or why nothing of it can be confirmed yet. */
export function OpenedLine({ source, id }: { source: DataSource; id?: string }) {
  const { words: { t, f }, unnoted } = useDesk();
  const [tone, icon, text] =
    source.kind === 'other' ? (['warn', 'warning', t('h_other')] as const)
    : unnoted(source) ? (['bad', 'warning-circle', t('opened_failed')] as const)
    : isOpened(source) ? (['ok', 'check-circle', t('opened', { ago: f.ago(source.opened_at!) })] as const)
    : (['off', 'lock-simple', t('opened_not')] as const);
  return <p className={`da-opened ${tone}`} id={id} role="status"><Icon name={icon} size={18} /><span>{text}</span></p>;
}

/** Whose page it is: what a country asks for is not on the page of an institution. */
function useWhose() {
  const { words: { t, option }, institution } = useDesk();
  return (kind: DataSource['kind']) => (kind === 'official' && !institution ? t('v_kind.official:country') : option('sources', 'kind', kind));
}

/** The head of what was taken from one page: its name, whose it is, the way to it. `source` null: nobody has said which page. */
export function SourceBar({ source, titleId, whyId, onCorrect, calm }: { source: DataSource | null; titleId?: string; whyId?: string; onCorrect?: () => void; /** Nothing of it waits to be confirmed. */ calm?: boolean }) {
  const { words: { t, f } } = useDesk();
  const whose = useWhose();
  if (!source) {
    return (
      <header className="da-source">
        <div className="da-source-main"><h3 className="h3" id={titleId}>{t('no_source')}</h3><p className="da-opened warn" id={whyId}><Icon name="warning" size={18} /><span>{t('no_source_text')}</span></p></div>
      </header>
    );
  }
  return (
    <header className="da-source">
      <div className="da-source-main">
        <h3 className="h3" id={titleId}>{source.title}</h3>
        <p className="small muted">{whose(source.kind)}, {hostOf(source.url)}{source.language ? `, ${f.inLang(source.language as TeachLang)}` : ''}</p>
        {(!calm || isOpened(source)) && <OpenedLine source={source} id={whyId} />}
      </div>
      <div className="da-source-end">
        <OpenPage source={source} label={source.title} calm={calm} />
        {onCorrect && <Btn kind="quiet" size="s" onClick={onCorrect} aria-label={`${t('edit')}: ${source.title}`}>{t('edit')}</Btn>}
      </div>
    </header>
  );
}

// --- adding and correcting a page ---------------------------------------------------

const KINDS = SOURCE_FIELDS.kind.of as readonly DataSource['kind'][];
export const EMPTY: NewSource = { url: '', title: '', kind: 'official', language: null };
/** The state of the four fields of a page; `check` answers the clean page, or null and shows what is wrong. */
export function useSourceFields(first: NewSource = EMPTY) {
  // Only what is typed is kept: what one begins with may arrive later.
  const [typed, setTyped] = useState<Partial<NewSource>>({});
  const value: NewSource = { ...first, ...typed };
  const [problems, setProblems] = useState<string[]>([]);
  return {
    value, problems,
    dirty: JSON.stringify(value) !== JSON.stringify(first),
    set: (some: Partial<NewSource>) => {
      setTyped((old) => ({ ...old, ...some }));
      setProblems((old) => old.filter((p) => !Object.keys(some).includes(p.split(':')[0])));
    },
    reset: () => (setTyped({}), setProblems([])),
    check: (): NewSource | null => {
      const { row, problems: found } = cleanSource({ ...value });
      setProblems(found);
      return found.length ? null : (row as unknown as NewSource);
    },
    /** What the server has found wrong. */
    take: (e: unknown) => {
      const list = e instanceof ApiError && Array.isArray(e.data?.problems) ? (e.data.problems as string[]) : [];
      setProblems(list);
      return list.length > 0;
    },
  };
}
export type SourceState = ReturnType<typeof useSourceFields>;
export function SourceFields({ state: { value, problems, set }, held = [] }: { state: SourceState; /** Facts that were compared with this very page: another address is another page, unless it has moved. */ held?: DataFact[] }) {
  const [moved, setMoved] = useState(false);
  const fixed = held.length > 0;
  const { words: { t, f, field, hint, problem } } = useDesk();
  const whose = useWhose();
  const wrong = (k: string) => {
    const p = problems.find((x) => x.startsWith(`${k}:`));
    return p && problem('sources', p, { ...value }).text;
  };
  return (
    <>
      <Input key={String(moved)} autoFocus={moved} label={field('sources', 'url')} hint={!fixed ? undefined : !moved ? t('h_url_fixed') : `${t('h_url_moved', { n: held.length })}${held.some((x) => x.table === 'accreditations') ? ` ${t('h_url_moved_gone')}` : ''}`} disabled={fixed && !moved} error={wrong('url')} type="url" inputMode="url" autoComplete="off" value={value.url} onChange={(url) => set({ url })} placeholder="https://" data-first={!fixed || undefined} />
      {fixed && !moved && <div><Btn kind="line" size="s" onClick={() => setMoved(true)}>{t('page_moved')}</Btn></div>}
      <Input label={field('sources', 'title')} hint={hint('sources', 'title')} error={wrong('title')} autoComplete="off" value={value.title} onChange={(title) => set({ title })} data-first={fixed} />
      <Choice label={field('sources', 'kind')} hint={value.kind === 'other' ? t('h_other') : undefined} error={wrong('kind')} options={KINDS.map((v) => ({ value: v, label: whose(v), disabled: fixed && v !== value.kind }))} value={value.kind} onChange={(kind) => set({ kind })} />
      <Select
        label={field('sources', 'language')} optional empty={t('unknown')} value={value.language ?? ''} onChange={(v) => set({ language: v || null })}
        options={(SOURCE_FIELDS.language.of as readonly TeachLang[]).map((v) => ({ value: v, label: f.upper(f.teach(v)) }))}
      />
    </>
  );
}

/** Adds a page to the institution or the country, or corrects one; `source` leaves it out: a new one. */
export function SourceSheet({ source, onClose }: { source?: DataSource; onClose: () => void }) {
  const { words: { t }, addSource, facts, renew } = useDesk();
  const errorText = useErrorText();
  const state = useSourceFields(source ? { url: source.url, title: source.title, kind: source.kind, language: source.language } : undefined);
  const { busy, error, run } = useAction();
  const body = useRef<HTMLDivElement>(null);
  const free = useUnsaved(state.dirty);
  const leave = async () => (await free()) && onClose();
  const used = source ? facts.filter((x) => x.source_id === source.id) : [];
  const held = used.filter((x) => x.state !== 'draft');
  const save = () =>
    run(async (tried) => {
      const page = state.check();
      if (!page) return void requestAnimationFrame(() => stopAtWrong(body.current!));
      try {
        if (source) {
          await api('PATCH', `/data/sources/${source.id}`, { was: source, ...page, moved: held.length > 0, tried });
          await renew();
        } else await addSource(page, tried);
      } catch (e) {
        if (state.take(e)) return;
        // Somebody has corrected it meanwhile: the list behind this sheet shows how it is now.
        if (e instanceof ApiError && (e.code === 'changed' || e.code === 'source_in_use')) await renew();
        throw e;
      }
      toast(t('saved'), { tone: 'ok' });
      onClose();
    });
  const drop = async () => {
    if (!source || !(await ask({ title: t('drop_ask', { x: source.title }), yes: t('drop_fact'), danger: true }))) return;
    try {
      await api('DELETE', `/data/sources/${source.id}`).catch(unlessGone);
      await renew();
      onClose();
    } catch (e) {
      toast(errorText(e), { tone: 'bad' });
    }
  };
  return (
    <Sheet
      title={source ? t('correct_x', { x: t('sources') }) : t('add_source')} onClose={() => void leave()}
      foot={
        <>
          {source && !used.length && <Btn kind="quiet" onClick={() => void drop()}>{t('drop_fact')}</Btn>}
          <Btn busy={busy} onClick={() => void save()}>{t(source ? 'save' : 'save_source')}</Btn>
        </>
      }
    >
      <div className="stack g20" ref={body}><SourceFields state={state} held={held} /><ErrorLine error={error} /></div>
    </Sheet>
  );
}
