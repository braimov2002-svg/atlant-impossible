// The papers of one student: what is here, whether it is right, and one more in their name.
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Part } from '../../../shared/checklist';
import { DOC_TYPES, type DocType, type TeachLang, type TestKey } from '../../../shared/names';
import { isFinal } from '../../../shared/status';
import type { AppRow, DocInfo, StudentDetail } from '../../../shared/types';
import { api, ApiError } from '../../api';
import { useErrorText, useFmt, useT } from '../../context';
import { invalidate, useAction } from '../../data';
import { translator } from '../../i18n';
import { papers } from '../../i18n/papers';
import { people } from '../../i18n/people';
import { Which } from '../../papers/add';
import { groups, GROUPS } from '../../papers/mine';
import { appOf, canRepeat, endsSoon, stateOf } from '../../papers/plan';
import { setQuery } from '../../router';
import { DOC_ICON, DocState, useDocName } from '../../ui/docs';
import { confirm, Sheet, toast, useUnsaved } from '../../ui/float';
import { Banner, Btn, Choice, ErrorLine, Facts, Icon, Row, Rows, stopAtWrong, TextArea } from '../../ui/kit';
import { useMedia } from '../../ui/media';
import { UploadSheet, type UploadWhat } from '../../ui/upload';
import { FileView } from '../../ui/viewer';
import { Compare, isCompared, useDay } from './facts';

/** Uploaded by the student, and nobody has said yet whether it is right. */
export const unchecked = (s: StudentDetail, today: string) => s.documents.filter((d) => stateOf(d, today) === 'uploaded');

/** Why a paper that still counts must be renewed: its last day is near, or a passport's comes before the studies begin. */
export function renewal(d: DocInfo, apps: AppRow[], today: string) {
  if (d.status === 'rejected' || !d.expires_on || d.expires_on < today) return null;
  if (d.type === 'passport' && apps.some((a) => !isFinal(a.status) && d.expires_on! < `${a.term}-01`)) return 'ends_early';
  return endsSoon(d, today) ? 'ends' : null;
}

/** For us an uploaded paper is work, for the student it is done. */
function State({ d, today }: { d: DocInfo; today: string }) {
  const t = useT(people);
  const state = stateOf(d, today);
  return state === 'uploaded' ? <span className="doc-state need"><Icon name="magnifying-glass" size={18} />{t('to_check')}</span> : <DocState state={state} />;
}

export function Papers({ s, today }: { s: StudentDetail; today: string }) {
  const t = useT(people);
  const w = useT(papers);
  const f = useFmt();
  const name = useDocName();
  const wide = useMedia('(min-width: 600px)');
  if (!s.documents.length) return <p className="muted">{t('papers_none')}</p>;
  return (
    <div className="pp-parts">
      {groups.map((g) => {
        const list = s.documents.filter((d) => (GROUPS[g] as DocType[]).includes(d.type));
        return list.length > 0 && (
          <section key={g} className="pp-part">
            <h3 className="h3">{w(g)}</h3>
            <div className="pp-docs">
              <Rows label={w(g)}>
                {list.map((d) => {
                  const uni = appOf(d, s.apps)?.university.name;
                  const renew = renewal(d, s.apps, today);
                  const more = [d.title && d.type !== 'other' && d.title, uni && w('for_one', { uni }), renew && w(renew, { day: f.day(d.expires_on) })].filter(Boolean).join('. ');
                  const is = <State d={d} today={today} />;
                  return <Row key={d.id} onClick={() => setQuery({ doc: String(d.id) })} lead={<Icon name={DOC_ICON[d.type]} size={24} />} title={name(d)} sub={more} end={wide && is}>{!wide && is}</Row>;
                })}
              </Rows>
            </div>
          </section>
        );
      })}
    </div>
  );
}

type Why = 'blur' | 'edge' | 'pages' | 'other' | 'name' | 'old' | 'photo';
/** What is usually wrong with it. */
const whysOf = (d: DocInfo): Why[] =>
  d.type === 'photo' ? ['blur', 'photo'] : ['blur', 'edge', 'pages', 'other', ...(isCompared(d) ? ['name' as const] : []), ...(d.expires_on || d.type === 'passport' || d.type === 'language_cert' ? ['old' as const] : [])];

/** `?doc=7`: the paper, what the profile says, and the verdict. After it comes the next one that nobody has looked at. */
export function PaperSheet({ s, d, today, onSwap }: { s: StudentDetail; d: DocInfo; today: string; onSwap: (what: UploadWhat) => void }) {
  const t = useT(people);
  const w = useT(papers);
  const f = useFmt();
  const fullDay = useDay();
  const errorText = useErrorText();
  const name = useDocName();
  const mouse = useMedia('(pointer: fine)');
  const { busy, error, run, clear } = useAction();
  // What was typed outlives «cancel»: the button stands right beside the one that sends.
  const [no, setNo] = useState<{ id: number; text: string; open: boolean; tried?: boolean }>();
  const why = no?.open && no.id === d.id ? no : null;
  const typed = !!why?.text.trim();
  const free = useUnsaved(typed);
  const state = stateOf(d, today);
  const renew = renewal(d, s.apps, today);
  const left = unchecked(s, today).filter((x) => x.id !== d.id);
  const shut = () => setQuery({ doc: null });
  const close = async () => {
    if (await free()) shut();
  };

  const page = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (box.current) {
      box.current.scrollIntoView({ block: 'nearest' });
      // On a phone the keyboard would cover the ready-made reasons.
      return box.current.querySelector<HTMLElement>(mouse ? 'textarea' : 'input')!.focus({ preventScroll: true });
    }
    // Each paper begins at its name, also so that a key still held down does not judge the next one.
    const sheet = page.current!.closest('dialog')!;
    sheet.querySelector('h2')!.focus();
    sheet.querySelector('.sheet-body')!.scrollTop = 0;
  }, [d.id, !!why, mouse]);

  const judge = (status: 'verified' | 'rejected', reason = '') =>
    run(async () => {
      try {
        await api('POST', `/documents/${d.id}/review`, { status, reason, was: d.status });
      } catch (x) {
        if (!(x instanceof ApiError && ['doc_replaced', 'doc_judged'].includes(x.code))) throw x;
        // Changed under our hands: the page shows the one that is there now, and what a colleague said about it.
        toast(errorText(x), { tone: 'warn' });
        if (x.code === 'doc_replaced') shut();
        return invalidate();
      }
      const next = state === 'uploaded' ? left[0] : undefined;
      toast(t(status === 'rejected' ? 'was_wrong' : next || state !== 'uploaded' ? 'was_right' : 'all_checked'));
      setQuery({ doc: next ? String(next.id) : null });
      invalidate();
    });
  const sendBack = () => {
    if (typed) return void judge('rejected', why!.text.trim());
    flushSync(() => setNo({ ...why!, tried: true }));
    stopAtWrong(box.current!);
  };
  const remove = async () => {
    if (!(await confirm({ title: w('delete_q'), text: t('delete_final'), yes: t('remove'), danger: true }))) return;
    await run(async () => {
      await api('DELETE', `/documents/${d.id}`);
      toast(w('deleted'));
      shut();
      invalidate();
    });
  };
  const swap = () => onSwap({ type: d.type, part: d.part, langs: d.lang ? [d.lang as TeachLang] : undefined, about: d.about || undefined, tests: d.type === 'language_cert' && d.about ? [d.about as TestKey] : undefined, title: d.title || undefined, replaces: d.id, reason: d.status === 'rejected' ? d.reason : undefined, expires: d.expires_on ?? undefined });

  const whys = whysOf(d);
  const theirs = translator<typeof people>(s.lang, people);
  const say = (x: Why) => theirs(`s_${x}`);
  /** The sentences of the chosen reasons, and what was typed besides them. */
  const pick = (now: Why[]) => {
    const own = whys.reduce((text, x) => text.replace(say(x), ''), why!.text);
    setNo({ ...why!, text: [...now.map(say), own].join(' ').replace(/ {2,}/g, ' ').trim() });
  };
  // For a moment after one verdict there is no next: whoever presses twice would judge a paper they have not seen.
  const [seen, setSeen] = useState(d.id);
  useEffect(() => {
    const timer = setTimeout(() => setSeen(d.id), 700);
    return () => clearTimeout(timer);
  }, [d.id]);
  const off = busy || seen !== d.id;
  const right = <Btn icon="check" busy={busy} disabled={off} onClick={() => void judge('verified')}>{t(state === 'uploaded' ? 'right' : 'mark_right')}</Btn>;
  const wrong = <Btn kind="line" icon="x" disabled={off} onClick={() => { clear(); setNo({ id: d.id, text: no?.id === d.id ? no.text : '', open: true }); }}>{t('wrong')}</Btn>;
  const deeds = state === 'uploaded' ? <>{left.length > 0 && <p className="muted small">{t('more_left', { n: left.length })}</p>}{wrong}{right}</>
    : <>{(d.by_staff || state !== 'verified') && <Btn kind="line" icon="swap" disabled={busy} onClick={swap}>{t('replace')}</Btn>}{!d.by_staff && (state === 'rejected' ? right : wrong)}</>;
  return (
    <Sheet
      wide tall title={name(d)} onClose={() => void close()}
      foot={why ? <><Btn kind="line" disabled={busy} onClick={() => setNo({ ...why, open: false })}>{t('cancel')}</Btn><Btn kind="danger" type="submit" form="pp-why" busy={busy}>{t('reject')}</Btn></>
        : <div className="pp-verdict">{deeds}</div>}
    >
      <div className="pp-paper" ref={page}>
        <div className="pp-paper-view"><FileView url={`/documents/${d.id}/file`} name={d.name} mime={d.mime} size={d.size} /></div>
        <div className="stack g24">
          {why ? (
            <form ref={box} id="pp-why" className="stack" noValidate onSubmit={(x) => { x.preventDefault(); sendBack(); }}>
              <Choice many label={t('reason')} options={whys.map((x) => ({ value: x, label: t(`q_${x}`) }))} value={whys.filter((x) => why.text.includes(say(x)))} onChange={pick} />
              <TextArea
                rows={4} maxLength={500} label={t('reason_label')} hint={t('reads', { lang: t(`in_${s.lang}`) })} error={why.tried && !typed && t('reason_need')} lang={s.lang}
                value={why.text} onChange={(text) => setNo({ ...why, text })}
              />
              <p className="small muted">{t('reject_text')}</p>
              <ErrorLine error={error} />
            </form>
          ) : (
            <>
              <div className="stack g8">
                {state === 'rejected' ? <Banner tone="bad" title={w('why')}>{d.reason}</Banner>
                  : state === 'expired' ? <Banner tone="bad">{w('ended', { day: f.day(d.expires_on) })}</Banner>
                  : <div><State d={d} today={today} /></div>}
                {state === 'uploaded' && <p>{t(d.type === 'photo' ? 'look_photo' : isCompared(d) ? 'look' : 'look_only')}</p>}
                {renew && <Banner tone="warn">{w(renew, { day: f.day(d.expires_on) })}</Banner>}
              </div>
              <ErrorLine error={error} />
            </>
          )}
          {isCompared(d) && <Compare s={s} d={d} />}
          {!why && (
            <>
              <Facts items={[
                [t('name_of'), d.type !== 'other' && d.title],
                // The profile above says the same of a passport.
                [w('f_valid'), state !== 'expired' && !renew && d.expires_on && !(d.type === 'passport' && d.expires_on === s.profile.person.passport_expires) && fullDay(d.expires_on)],
                [w('f_uploaded'), f.day(d.created_at)],
                [w('f_by'), d.by_staff ? w('our_staff') : t('student')],
                [w('f_checked'), !d.by_staff && d.reviewed_at && f.day(d.reviewed_at)],
                [w('f_used'), d.used || null],
              ]} />
              {d.by_staff && (d.used ? <p className="muted">{w('locked')}</p> : <div><Btn kind="danger" size="s" icon="trash" busy={busy} onClick={() => void remove()}>{w('delete_btn')}</Btn></div>)}
            </>
          )}
        </div>
      </div>
    </Sheet>
  );
}

/** A paper that reached us another way: by Telegram, or on the table. */
export function AddPaper({ s, today, what: known, onClose }: { s: StudentDetail; today: string; what?: UploadWhat; onClose: () => void }) {
  const t = useT(people);
  const f = useFmt();
  const [what, setWhat] = useState(known);
  if (what) return <UploadSheet what={what} student={s.id} onClose={onClose} />;
  const pick = (type: DocType, part: Part) => {
    const same = s.documents.filter((d) => d.type === type && d.part === part);
    setWhat({
      type, part,
      here: type === 'language_cert' ? same.flatMap((d) => d.about || []) : undefined,
      expires: type === 'passport' ? s.profile.person.passport_expires || undefined : undefined,
      replaces: !canRepeat(type) && part !== 'translation' ? same[0]?.id : undefined,
    });
  };
  const ours = (Object.keys(DOC_TYPES) as DocType[]).filter((x) => DOC_TYPES[x].by === 'staff');
  return (
    <Which
      title={t('add_paper')} docs={s.documents} items={[]} today={today} onPick={pick} onNeed={() => {}} onClose={onClose}
      head={(
        <>
          <p className="muted">{t('add_text')}</p>
          <section>
            <h3 className="h3">{t('g_ours')}</h3>
            <Rows>{ours.map((x) => <Row key={x} onClick={() => pick(x, 'main')} lead={<Icon name={DOC_ICON[x]} size={26} />} title={f.doc(x)} />)}</Rows>
          </section>
        </>
      )}
    />
  );
}
