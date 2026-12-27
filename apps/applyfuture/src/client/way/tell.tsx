// The one large field the page begins with, and the papers that may stand in for typing. A paper is read on the device;
// what it says is shown first, and counts only once the person has said that it is right.
import { useEffect, useId, useRef, useState } from 'react';
import { isWhole, kindOf, paperOf, UNKNOWN } from '../../shared/kind';
import { FILE_MAX } from '../../shared/limits';
import { TELL_MAX, tell, withFacts } from '../../shared/tell';
import { hold, packsOf } from '../choose/device';
import { handIn } from '../choose/hand';
import { KeepHint, KeepIn, keepingOf, type Keeping } from '../choose/keep';
import { useApp, useErrorText, useT } from '../context';
import { invalidate, stillHere } from '../data';
import { choose } from '../i18n/choose';
import { common } from '../i18n/common';
import { way } from '../i18n/way';
import { isPdf, isPicture, joinedFile, readyFile } from '../papers/make';
import { PAGES_MAX, READ_ACCEPT, readPaper, ReadError, type Paper, type ReadProblem, type ReadStep } from '../read';
import { useDocName } from '../ui/docs';
import { toast } from '../ui/float';
import { Btn, ErrorLine, Icon, IconBtn, Spinner, Tick } from '../ui/kit';
import { Link } from '../router';
import { changeOf, paperFacts, type PaperFact } from './facts';
import { leave } from './store';
import type { MyWay } from './use';
import { useChipText } from './words';

interface Sheet {
  id: number;
  name: string;
  step: ReadStep | null;
  paper?: Paper;
  facts: (PaperFact & { on: boolean })[];
  wrong?: ReadProblem;
  stop: AbortController;
  file: File;
  /** Whether it is to be kept among the documents, and as what. A paper nobody can read may be kept as well. */
  keep?: Keeping;
  /** It can be read, but is too large to be kept. */
  large?: boolean;
  /** What it says is among the answers already; only the paper itself is still to be kept. */
  taken?: boolean;
  /** How much of it has gone, 0 to 1. */
  sent?: number;
  failed?: unknown;
}
/** What cannot be opened by us cannot be opened by anybody we would give it to. */
const USELESS: ReadProblem[] = ['type', 'big', 'broken', 'locked'];
let last = 0;

/** `onTold`: something new is known; the page leads there. */
export function TellBox({ me, onTold }: { me: MyWay; onTold: () => void }) {
  const t = useT(way);
  const c = useT(common);
  const k = useT(choose);
  const { user } = useApp();
  const errorText = useErrorText();
  const docName = useDocName();
  const { fact: name } = useChipText();
  const id = useId();
  const area = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const papers = useRef<HTMLElement>(null);
  const [text, setText] = useState('');
  const [note, setNote] = useState<'' | 'empty_text' | 'nothing'>('');
  const [failed, setFailed] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const more = me.chips.length > 0;
  /** Once something is known the field makes room for the result; a press brings it back. */
  const [wide, setWide] = useState(false);
  const field = !more || wide || !!text;

  const known = useRef(me.profile);
  known.current = me.profile;
  const open = useRef(sheets);
  open.current = sheets;
  useEffect(() => () => open.current.forEach((s) => s.stop.abort()), []);
  const change = (key: number, news: Partial<Sheet>) => setSheets((all) => all.map((s) => (s.id === key ? { ...s, ...news } : s)));

  /** Keeps what is new. Only then is the field emptied: what did not arrive is not lost. */
  async function keep(facts: Parameters<typeof withFacts>[0], done: () => void) {
    setBusy(true);
    setFailed(null);
    try {
      const news = changeOf(me.profile, withFacts(facts, me.profile));
      if (Object.keys(news).length) await me.tell(news);
      done();
      onTold();
    } catch (e) {
      setFailed(e);
    } finally {
      setBusy(false);
    }
  }
  function send() {
    if (!text.trim()) {
      setNote('empty_text');
      return area.current?.focus();
    }
    const told = tell(text);
    if (!told.found.length && !told.asks.length && !told.without.length) {
      setNote('nothing');
      return area.current?.focus();
    }
    setNote('');
    void keep(told.found, () => { leave(told); setText(''); setWide(false); });
  }

  /** One after the other: a phone has the memory for one. */
  async function read(files: File[]) {
    const all = files.map((file) => ({ file, sheet: { id: ++last, name: file.name, step: null, facts: [], file, stop: new AbortController() } as Sheet }));
    setSheets((old) => [...old, ...all.map((x) => x.sheet)]);
    // On a phone what happens now stands below the edge: the page goes there, or it would look as if nothing had come.
    requestAnimationFrame(() => {
      papers.current?.focus({ preventScroll: true });
      papers.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
    // Staff have no documents of their own.
    const keeps = !user || user.role === 'student';
    const { uni, school } = known.current;
    const upper = uni ? true : school.finished !== null || school.kind ? false : null;
    for (const { file, sheet } of all) {
      // A photo is made smaller; a PDF stays as large as it is.
      const large = isPdf(file) && file.size > FILE_MAX;
      const keepAs = (seen: Parameters<typeof keepingOf>[0]) => (!keeps ? {} : large ? { large } : { keep: keepingOf(seen) });
      try {
        const paper = await readPaper(file, { signal: sheet.stop.signal, onStep: (step) => change(sheet.id, { step }) });
        const facts = paperFacts(paper.text, paper.doubtful);
        const tests = facts.flatMap(({ fact }) => (fact.at === 'certs' ? [fact.value.test] : []));
        change(sheet.id, { paper, facts: facts.map((x) => ({ ...x, on: !x.unsure })), ...keepAs(kindOf(paper.text, { tests, upper })) });
      } catch (e) {
        const code = e instanceof ReadError ? e.code : 'broken';
        if (code !== 'stopped') change(sheet.id, { wrong: code, ...(USELESS.includes(code) ? {} : keepAs(UNKNOWN)) });
      }
    }
  }
  const drop = (s: Sheet) => {
    s.stop.abort();
    setSheets((all) => all.filter((x) => x !== s));
    picker.current?.focus();
  };
  const ready = sheets.filter((s) => s.facts.length && !s.taken);
  const keeping = sheets.filter((s) => s.keep?.on);
  const ticked = ready.flatMap((s) => s.facts.filter((x) => x.on).map((x) => x.fact));

  /** What is to be kept, each paper once. Photos of the same one become its pages; of two ready files only one could stay. */
  const packs = packsOf(keeping.flatMap((s) => (isWhole(s.keep!.kind) ? [{ s, paper: paperOf(s.keep!.kind, s.file.name) }] : [])));
  const joins = (pack: (typeof packs)[number]) => pack.every((x) => isPicture(x.s.file) && !isPdf(x.s.file)) && pack[0].paper.type !== 'photo';
  const pagesOf = (s: Sheet) => {
    const pack = packs.find((p) => p.length > 1 && p.some((x) => x.s === s));
    return pack && { names: pack.map((x) => x.s.name), join: joins(pack) };
  };
  /** As they are sent. The same file again at the next try: the server knows one that comes twice by it (files.ts). */
  const made = useRef(new Map<string, File>());

  const list = useRef<HTMLUListElement>(null);
  /** First what the papers say, then the papers themselves: the last day of a certificate is counted from the answers. */
  async function take() {
    if (busy) return;
    if (keeping.some((s) => !isWhole(s.keep!.kind)) || packs.some((p) => p.length > 1 && !joins(p))) {
      setSheets((all) => all.map((s) => (s.keep?.on ? { ...s, keep: { ...s.keep, early: true } } : s)));
      return requestAnimationFrame(() => list.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus());
    }
    const here = stillHere();
    setBusy(true);
    setFailed(null);
    try {
      if (ticked.length) {
        const news = changeOf(me.profile, withFacts(ticked, me.profile));
        if (Object.keys(news).length) await me.tell(news);
        setSheets((all) => all.flatMap((s) => (!ready.includes(s) ? [s] : s.keep?.on ? [{ ...s, taken: true }] : [])));
      }
      let left = 0;
      const done: string[] = [];
      for (const pack of packs) {
        if (!here()) return;
        const [{ s: { keep, file }, paper }] = pack;
        const ids = pack.map((x) => x.s.id);
        const all = (news: Partial<Sheet>) => ids.forEach((key) => change(key, news));
        const as = `${paper.type} ${ids}`;
        all({ sent: 0, failed: undefined });
        try {
          const ready = made.current.get(as) ?? (await (pack.length > 1 ? joinedFile(pack.map((x) => x.s.file), paper.type) : readyFile(file, paper.type)));
          made.current.set(as, ready);
          if (user) await handIn(ready, paper, (sent) => all({ sent }));
          else await hold(ready, keep!.kind);
          made.current.delete(as);
          setSheets((old) => old.filter((s) => !ids.includes(s.id)));
          done.push(docName(paper));
        } catch (e) {
          left++;
          all({ sent: undefined, failed: e });
        }
      }
      if (done.length) toast(done.length > 1 ? k(user ? 'kept_mine_n' : 'kept_guest_n', { n: done.length }) : k(user ? 'kept_mine' : 'kept_guest', { doc: done[0] }));
      if (user && done.length) await invalidate();
      // One that could not be kept is looked at first; otherwise the way goes on to what is new.
      if (left) return;
      if (ticked.length) onTold();
      else picker.current?.focus();
    } catch (e) {
      setFailed(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="wy-tell">
      <form onSubmit={(e) => { e.preventDefault(); send(); }}>
        {field && <>
        <label className="wy-label" htmlFor={id}>{t(more ? 'tell_more' : 'tell')}</label>
        {!more && <p id={`${id}-hint`} className="wy-hint">{t('tell_hint')}</p>}
        <textarea
          ref={area} id={id} className={`input wy-text${more ? ' more' : ''}`} maxLength={TELL_MAX} value={text} rows={more ? 2 : 4} aria-invalid={!!note || undefined}
          aria-describedby={[!more && `${id}-hint`, `${id}-example`, note && `${id}-note`].filter(Boolean).join(' ')}
          onChange={(e) => { setText(e.target.value); setNote(''); }}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); } }}
        />
        </>}
        <p id={`${id}-note`} className="field-error" role="alert" hidden={!note}>{note && <><Icon name="warning-circle/fill" size={18} />{t(note)}</>}</p>
        {!more && (
          <p className="wy-example"><span id={`${id}-example`}>{t('example_label')} <q>{t('example')}</q></span>{!text && <button type="button" className="link" onClick={() => { setText(t('example')); setNote(''); area.current?.focus(); }}>{t('example_use')}</button>}</p>
        )}
        <div className="wy-do">
          {field
            ? <Btn type="submit" size={more ? 'm' : 'l'} busy={busy}>{t(more ? 'go_more' : 'go')}</Btn>
            : <Btn kind="line" icon="pencil-simple" onClick={() => { setWide(true); requestAnimationFrame(() => area.current?.focus()); }}>{t('write_more')}</Btn>}
          <span className="wy-add">
            <input ref={picker} id={`${id}-file`} className="sr" type="file" accept={READ_ACCEPT} multiple aria-describedby={`${id}-paper`} onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ''; if (files.length) void read(files); }} />
            <label htmlFor={`${id}-file`} className={`btn line ${more ? 'm' : 'l'}`}><Icon name="file-text" size={20} />{t('add_paper')}</label>
          </span>
        </div>
        <p id={`${id}-paper`} className={`wy-hint small${field ? '' : ' sr'}`}>{t('paper_hint')}</p>
        {failed ? <ErrorLine error={failed} /> : null}
        {!more && <p className="wy-hint">{t('rather')} <Link className="link" to="/study/answers">{t('rather_go')}</Link></p>}
      </form>
      {sheets.length > 0 && (
        <section className="wy-papers" ref={papers} tabIndex={-1} aria-label={t('papers')}>
          <h2 className="h2">{t('papers')}</h2>
          {ready.length > 0 && <p>{t('confirm')}</p>}
          {sheets.some((s) => s.keep) && <KeepHint />}
          <ul ref={list}>
            {sheets.map((s) => (
              <li key={s.id}>
                <div className="wy-paper"><Icon name="file-text" size={20} /><b>{s.name}</b><IconBtn icon="x" label={!s.paper && !s.wrong ? `${t('stop')}: ${s.name}` : t('drop_paper', { name: s.name })} onClick={() => drop(s)} /></div>
                <div role="status">
                  {s.wrong
                    ? <p className="field-error"><Icon name="warning-circle/fill" size={18} />{t(`read_${s.wrong as Exclude<ReadProblem, 'stopped'>}`)}</p>
                    : !s.paper
                      ? <p className="wy-reading"><Spinner />{s.step?.step === 'read' ? t('reading', { page: s.step.page, pages: Math.min(s.step.pages, PAGES_MAX) }) : s.step ? t('reading_load') : c('loading')}</p>
                      : !s.facts.length && !s.taken && <p>{t('no_facts')}</p>}
                  {s.paper && s.facts.length > 0 && !s.taken && s.paper.way === 'photo' && <p className="small muted">{t('photo')}</p>}
                  {s.paper && s.paper.read < s.paper.pages && <p className="small muted">{t('part', { read: s.paper.read, pages: s.paper.pages })}</p>}
                </div>
                {!s.taken && s.facts.map((x, i) => (
                  <Tick key={i} checked={x.on} hint={x.unsure ? t('unsure') : undefined} onChange={(on) => change(s.id, { facts: s.facts.map((y, j) => (j === i ? { ...y, on } : y)) })}>{name(x.fact)}</Tick>
                ))}
                {s.keep && <KeepIn name={s.name} pdf={isPdf(s.file)} value={s.keep} pages={pagesOf(s)} off={s.sent !== undefined} onChange={(keep) => change(s.id, { keep, failed: undefined })} />}
                {s.large && <p className="small muted">{k('keep_large')}</p>}
                {s.sent !== undefined && <p className="wy-reading" role="status"><Spinner />{user ? k('sending_n', { n: Math.floor(s.sent * 4) * 25 }) : k('keeping')}</p>}
                {s.failed ? <p className="field-error" role="alert"><Icon name="warning-circle/fill" size={18} />{errorText(s.failed)}</p> : null}
              </li>
            ))}
          </ul>
          {ready.length + keeping.length > 0 && <div><Btn busy={busy} disabled={!ticked.length && !keeping.length} onClick={() => void take()}>{!keeping.length ? t('take') : k(ticked.length ? 'keep_too' : 'keep_btn')}</Btn></div>}
        </section>
      )}
    </div>
  );
}
