// «Is this paper right?» One after another: the paper large, beside it what it has to agree with.
import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { certsFor, needOf } from '../../../shared/catalog';
import type { Item } from '../../../shared/checklist';
import { TESTS, type DocType, type TestKey } from '../../../shared/names';
import type { AppDetail, StudentDetail } from '../../../shared/types';
import { api, ApiError } from '../../api';
import { useDetails } from '../../applications/details';
import { Blank } from '../../applications/typing';
import { papersOf } from '../../applications/zip';
import { makeFmt, useErrorText, useFmt, useT } from '../../context';
import { invalidate, put, useAction, useGet, type Query } from '../../data';
import { translator } from '../../i18n';
import { desk } from '../../i18n/desk';
import { go, setQuery, useRoute } from '../../router';
import { Guide } from '../../ui/docs';
import { confirm, toast, useUnsaved } from '../../ui/float';
import { Banner, Btn, Empty, ErrorLine, Icon, IconBtn, Page, Show, TextArea } from '../../ui/kit';
import { useMedia } from '../../ui/media';
import { FileView } from '../../ui/viewer';
import { standsIn } from './details';
import { PaperState, useItemName, useWish } from './papers';

type Why = 'blur' | 'face' | 'edge' | 'pages' | 'other' | 'name' | 'data' | 'old' | 'soon' | 'stale' | 'sign' | 'sum' | 'uni' | 'photo' | 'apostille' | 'seal' | 'lang';
const SCAN: Why[] = ['blur', 'edge', 'pages', 'other'];
const OWN: Partial<Record<DocType, Why[]>> = {
  passport: ['data', 'old', 'soon'], language_cert: ['name', 'data', 'old'], motivation: ['uni'], recommendation: ['uni', 'sign'], bank_statement: ['name', 'sum', 'stale', 'sign'],
  sponsor_letter: ['name', 'sign'], parents_income: ['name', 'stale', 'sign'], enrollment: ['name', 'stale', 'sign'], medical: ['name', 'stale', 'sign'], criminal_record: ['name', 'stale'], family_certificate: ['name', 'stale'], cv: ['data'], portfolio: [],
};
const reasonsFor = ({ type, part }: Item): Why[] =>
  part === 'apostille' ? [...SCAN, 'apostille'] : part === 'translation' ? [...SCAN, 'name', 'seal', 'lang'] : type === 'photo' ? ['face', 'photo'] : [...SCAN, ...(OWN[type] ?? ['name', 'data'])];

export function Check({ q, back }: { q: Query<AppDetail>; back: string }) {
  const t = useT(desk);
  const key = useRoute().query.get('check');
  const wide = useMedia('(min-width: 600px)');
  const a = q.data;
  const who = useGet<StudentDetail>(a ? `/staff/students/${a.student!.id}` : null);
  const name = useItemName(who.data?.documents);
  /** Refusals that were begun, by paper: looking at the next one loses nothing. */
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const papers = a ? papersOf(a.items) : [];
  useUnsaved(papers.some((x) => (drafts[x.doc_id!]?.trim() || x.reason) !== x.reason));

  // Two lines may share one paper: either of them opens it.
  const asked = a?.items.find((i) => i.key === key)?.doc_id;
  const known = papers.findIndex((i) => i.doc_id === asked);
  const at = known >= 0 ? known : Math.max(0, papers.findIndex((i) => i.state === 'uploaded'));
  const i = papers[at] as Item | undefined;
  // Pinned to it: when a colleague checks one meanwhile, nothing moves under one's eyes.
  useEffect(() => {
    if (i && i.key !== key) setQuery({ check: i.key });
  }, [i?.key, key]);
  const show = (n: number) => {
    setQuery({ check: papers[n].key });
    window.scrollTo(0, 0);
  };
  const next = async () => {
    const rest = [...papers.slice(at + 1), ...papers.slice(0, at)].find((x) => x.state === 'uploaded');
    if (rest) return show(papers.indexOf(rest));
    await go(back, { replace: true });
    toast(t('check_all'));
  };
  const walk = i && (
    <div className="dk-walk">
      <IconBtn icon="caret-left" label={t('paper_prev')} disabled={!at} onClick={() => show(at - 1)} />
      <span className="figure" aria-label={t('paper_at', { n: at + 1, total: papers.length })}>{at + 1} / {papers.length}</span>
      <IconBtn icon="caret-right" label={t('paper_next')} disabled={at === papers.length - 1} onClick={() => show(at + 1)} />
    </div>
  );
  return (
    // On a phone the name of the paper needs the whole head.
    <Page title={i ? name(i) : t('check_title')} back={back} width="full" actions={wide && walk}>
      <Show q={q} lines={10}>
        {(app) => (i ? (
          <div className="dk-page">
            <div className="dk-whose">
              <p className="muted">{app.student?.name}, {app.university.name}</p>
              {!wide && walk}
              <ol className="route mini" aria-hidden>{papers.map((x, n) => <li key={x.key} className={n === at ? 'now' : x.state === 'uploaded' ? 'next' : x.state === 'verified' ? 'done' : 'done bad'}><span className="st-dot" /></li>)}</ol>
            </div>
            <Paper key={i.doc_id} a={app} i={i} who={who} draft={drafts[i.doc_id!]} setDraft={(v) => setDrafts(({ [i.doc_id!]: _, ...rest }) => (v === undefined ? rest : { ...rest, [i.doc_id!]: v }))} onNext={next} onStep={(d) => papers[at + d] && show(at + d)} back={back} />
          </div>
        ) : <Empty icon="files" title={t('check_nothing')} action={<Btn to={back}>{t('check_back')}</Btn>}>{t('check_nothing_text')}</Empty>)}
      </Show>
    </Page>
  );
}

interface PaperProps {
  a: AppDetail;
  i: Item;
  who: Query<StudentDetail>;
  /** The refusal that is being written; undefined while none is. */
  draft: string | undefined;
  setDraft: (v: string | undefined) => void;
  onNext: () => Promise<void> | void;
  onStep: (by: 1 | -1) => void;
  back: string;
}
function Paper({ a, i, who: { data: who, error: lost }, draft, setDraft, onNext, onStep, back }: PaperProps) {
  const t = useT(desk);
  const f = useFmt();
  const errorText = useErrorText();
  const mouse = useMedia('(pointer: fine)');
  const id = useId();
  const { busy, error, run, clear } = useAction();
  const [early, setEarly] = useState(false);
  const doc = who?.documents.find((d) => d.id === i.doc_id);
  const refusing = draft !== undefined;
  const open = i.state === 'uploaded';
  /** Why it was refused before: said again, it can be put better. */
  const was = i.state === 'rejected' ? i.reason : '';

  // The keyboard and a screen reader go on at the new paper, not at the button of the last one.
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => head.current?.focus({ preventScroll: true }), []);
  const all = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLFormElement>(null);
  const began = useRef(false);
  useEffect(() => {
    // Given up: the keys go on working here.
    if (!refusing) return void (began.current && head.current?.focus({ preventScroll: true }));
    began.current = true;
    box.current?.scrollIntoView({ block: 'nearest' });
    // On a phone the keyboard would cover the ready-made reasons.
    if (mouse) box.current?.querySelector('textarea')?.focus({ preventScroll: true });
  }, [refusing, mouse]);

  const judge = (status: 'verified' | 'rejected', reason = '') => run(async () => {
    try {
      await api('POST', `/documents/${i.doc_id}/review`, { status, reason, was: doc?.status });
    } catch (x) {
      if (!(x instanceof ApiError && ['doc_replaced', 'doc_judged'].includes(x.code))) throw x;
      // The student or a colleague was quicker: the page shows how it stands now.
      toast(errorText(x), { tone: 'warn' });
      return invalidate();
    }
    setDraft(undefined);
    put<AppDetail>(`/applications/${a.id}`, (old) => old && { ...old, items: old.items.map((x) => (x.doc_id === i.doc_id ? { ...x, state: status, reason } : x)) });
    invalidate();
    await onNext();
  });
  const right = () => void (open || i.state === 'rejected' ? judge('verified') : onNext());
  const wrong = () => { clear(); setDraft(was); };
  const refuse = () => {
    const why = draft?.trim();
    if (!why) return setEarly(true);
    // Nothing new to say: the student is not told twice.
    if (why === was) return setDraft(undefined);
    void judge('rejected', why);
  };

  // Letters and digits work only while one is at the paper, and none of them judges it by itself: 1 goes to the button, Enter presses it.
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || !(e.target instanceof HTMLElement) || e.target.closest('input, textarea, select') || document.querySelector('dialog[open]')) return;
      const here = !refusing && doc && all.current?.contains(e.target);
      const act = { '1': here && (() => all.current!.querySelector<HTMLElement>('.dk-yes')?.focus()), '2': here && wrong, ArrowLeft: () => onStep(-1), ArrowRight: () => onStep(1), Escape: () => void (refusing ? drop() : go(back)) }[e.key];
      if (!act || busy) return;
      e.preventDefault();
      act();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  });

  const key = (k: string) => mouse && <kbd className="dk-key" aria-hidden>{k}</kbd>;
  const lang = who?.lang ?? 'uz';
  const say = translator<typeof desk>(lang, desk);
  const inTheirs = makeFmt(lang);
  const sentence = (k: Why) => say(`r_${k}_text`, { uni: a.university.name, langs: (i.langs ?? []).map((l) => inTheirs.teach(l)).join(', ') });
  const toggle = (k: Why) => {
    const s = sentence(k);
    const now = draft ?? '';
    setDraft((now.includes(s) ? now.replace(s, '') : `${now} ${s}`).replace(/ {2,}/g, ' ').trim());
  };
  /** Words of one's own are not thrown away without a question; the ready-made ones are pressed again in a moment. */
  const drop = async () => {
    const own = draft !== was && reasonsFor(i).reduce((s, k) => s.replace(sentence(k), ''), draft ?? '').trim();
    if (!own || (await confirm({ title: t('unsaved'), text: t('unsaved_hint'), yes: t('leave'), no: t('stay'), danger: true }))) setDraft(undefined);
  };
  return (
    <div className="dk-check" ref={all} tabIndex={-1}>
      <div>
        {doc ? <FileView url={`/documents/${doc.id}/file`} name={doc.name} mime={doc.mime} size={doc.size} />
          : lost ? <ErrorLine error={lost} />
          : who ? <div className="view"><div className="view-pdf"><Icon name="file-text" size={56} /><p>{t('paper_old')}</p><Btn kind="line" href={`/api/documents/${i.doc_id}/file`}>{t('open')}</Btn></div></div>
          : <div className="view" aria-busy />}
      </div>
      <div className="dk-verdict">
        <div className="dk-against">
          <Against head={head} a={a} i={i} who={who} about={doc?.about ?? ''} expires={doc?.expires_on ?? ''} />
          <Guide type={i.type} part={i.part} />
        </div>
        {refusing ? (
          <form ref={box} className="dk-judge stack" noValidate onSubmit={(e) => { e.preventDefault(); refuse(); }} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); void drop(); } }}>
            <div className="stack g8" role="group" aria-labelledby={`${id}why`}>
              <h3 className="h3" id={`${id}why`}>{t('why')}</h3>
              <div className="cluster g8">
                {reasonsFor(i).map((k) => {
                  const on = draft.includes(sentence(k));
                  return <button key={k} type="button" className="dk-reason" aria-pressed={on} onClick={() => toggle(k)}><Icon name={on ? 'check' : 'plus'} size={16} />{t(`r_${k}`)}</button>;
                })}
              </div>
            </div>
            <TextArea label={t('why_label')} hint={t('why_hint', { lang: t(`lang_${lang}`) })} lang={lang} rows={3} maxLength={500} value={draft} onChange={setDraft} error={early && !draft.trim() && t('need_why_paper')} />
            <p className="small muted">{t(was ? 'back_again' : ['submitted', 'preparing'].includes(a.status) ? 'back_now' : a.status === 'fix' ? 'back_fix' : 'back_not')}{(doc?.used ?? 0) > 1 && ` ${t('back_others', { n: doc!.used - 1 })}`}</p>
            <ErrorLine error={error} />
            <div className="dk-choice"><Btn kind="line" disabled={busy} onClick={() => void drop()}>{t('cancel')}</Btn><Btn type="submit" kind="danger" busy={busy}>{t('send_back')}</Btn></div>
          </form>
        ) : (
          // The second click of a double click would judge the next paper unseen.
          <div className="dk-judge" onClickCapture={(e) => e.detail > 1 && e.stopPropagation()}>
            {!open && <p className="dk-judged"><PaperState i={i} />{doc?.by_staff ? <small className="muted">{t('by_us')}</small> : doc?.reviewed_at && <small className="muted">{f.day(doc.reviewed_at)}</small>}</p>}
            {was && <p className="dk-quote">{was}</p>}
            {i.state === 'rejected' && a.status === 'fix' && <p className="small muted">{t('after_all')}</p>}
            <ErrorLine error={error} />
            <div className="dk-choice">
              <Btn kind="line" icon={was ? undefined : 'x'} disabled={busy || !doc} onClick={wrong}>{t(was ? 'wrong_again' : 'wrong')}{key('2')}</Btn>
              <Btn className="dk-yes" icon={open || i.state === 'rejected' ? 'check' : undefined} busy={busy} disabled={!doc} onClick={right}>{t(open ? 'right' : i.state === 'rejected' ? 'right_after_all' : 'paper_next')}{key('1')}</Btn>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** What stands in the profile, and what this university wants of the paper. */
function Against({ head, a, i, who, about, expires }: { head: RefObject<HTMLHeadingElement | null>; a: AppDetail; i: Item; who: StudentDetail | undefined; about: string; expires: string }) {
  const t = useT(desk);
  const f = useFmt();
  const wish = useWish()(i);
  const details = useDetails();
  // Where the paper does not say which exam it is, the student's own that this line takes.
  const exam = about || who?.profile.certs.find((c) => i.tests?.includes(c.test))?.test;
  const lines = who ? standsIn(details(a, who), i.type, exam) : [];
  const wanted = certsFor(a.full_program).filter((x) => i.tests?.includes(x.test));
  const funds = needOf(a.full_program, 'funds')?.value;
  const more: [string, string][] = [
    // That of a passport stands in the profile.
    ...(expires && i.type !== 'passport' ? [[t('valid_until'), f.day(expires)] as [string, string]] : []),
    ...(i.type === 'language_cert' && wanted.length ? [[t('exams'), wanted.map((x) => f.result(x.test, x.min)).join(', ')] as [string, string]] : []),
    ...(i.type === 'bank_statement' && funds ? [[t('funds'), f.money(funds.amount, funds.currency)] as [string, string]] : []),
  ];
  const bare = who && !lines.length && !more.length;
  const unknown = i.type === 'language_cert' && who && about in TESTS && !who.profile.certs.some((c) => c.test === about);
  return (
    <>
      <h2 className="h3" ref={head} tabIndex={-1}>{t(bare ? 'look_at' : 'compare_with')}</h2>
      {bare ? <p>{t(i.type === 'photo' ? 'look_photo' : 'look_only')}</p> : (
        <dl className="dk-match">
          {/* As it stands in papers: 12.04.2008 */}
          {lines.map((l) => <div key={l.key}><dt>{l.label}</dt><dd>{l.values?.at(-1) ?? <Blank />}</dd></div>)}
          {more.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
      )}
      {unknown && <Banner tone="warn">{t('cert_unknown', { test: f.test(about as TestKey) })}</Banner>}
      {i.ends && <Banner tone="warn">{t('p_ends', { day: f.day(i.ends) })}</Banner>}
      {(wish || i.note) && <div className="dk-wish"><h3 className="h3">{t('uni_wants')}</h3>{wish && <p>{wish}</p>}{i.note && <p>{f.text(i.note)}</p>}</div>}
      {i.usual && <p className="small muted">{t('p_usual')}</p>}
    </>
  );
}
