// Where the student stands: the one next step, and everything we wait for from them.
import { useMemo, useState, type ReactNode } from 'react';
import { daysBetween, tashkentToday } from '../../../shared/dates';
import { TESTS, testName, type Lang, type TestKey } from '../../../shared/names';
import type { ProblemCode } from '../../../shared/profile';
import type { AppRow, DocInfo, StudentDetail, Thread } from '../../../shared/types';
import { api } from '../../api';
import { makeFmt, useFmt, useMe, useT } from '../../context';
import { invalidate, useAction } from '../../data';
import { translator } from '../../i18n';
import { common } from '../../i18n/common';
import { fields, problems, sections, type FieldPath } from '../../i18n/fields';
import { papers } from '../../i18n/papers';
import { people } from '../../i18n/people';
import { stateOf } from '../../papers/plan';
import { FormSheet } from '../../profile/sheet';
import { setQuery } from '../../router';
import { sectionOf, SECTIONS, type Section } from '../../sections';
import { DOC_ICON, useDocName } from '../../ui/docs';
import { toast, useUnsaved } from '../../ui/float';
import { Btn, ErrorLine, Icon, Row, Rows, Section as Part, TextArea } from '../../ui/kit';
import { isTheirs } from '../desk/words';
import { useFieldName } from './facts';
import { renewal, unchecked } from './papers';
import { dayOf } from './when';
import { useShowWrong } from './wrong';

/** Something only the student can do, and we need. What they settle with a university themselves is not among it. */
export type Want =
  | { kind: 'app'; a: AppRow }
  | { kind: 'wrong'; path: string; code: ProblemCode }
  | { kind: 'fields'; part: Section; paths: string[] }
  | { kind: 'doc'; d: DocInfo; state: 'rejected' | 'expired' | 'ends' | 'ends_early' };

/** A draft that need not be sent within a month is no worry yet. */
const NEAR = 30;
export const isNear = (a: AppRow, today: string) => a.status === 'draft' && !a.shut && !!a.send_by && daysBetween(today, a.send_by) <= NEAR;
export function wantsOf(s: StudentDetail, today: string): Want[] {
  return [
    ...s.apps.filter((a) => (a.status === 'fix' || a.status === 'accepted') && !isTheirs(a)).map((a) => ({ kind: 'app' as const, a })),
    ...s.documents.flatMap((d): Want[] => {
      const is = stateOf(d, today);
      const state = is === 'rejected' || is === 'expired' ? is : renewal(d, s.apps, today);
      return state ? [{ kind: 'doc', d, state }] : [];
    }),
    ...Object.entries(s.problems).map(([path, code]) => ({ kind: 'wrong' as const, path, code })),
    ...SECTIONS.map((part) => ({ kind: 'fields' as const, part, paths: s.missing.filter((x) => sectionOf(x) === part) })).filter((x) => x.paths.length > 0),
    ...s.apps.filter((a) => isNear(a, today)).map((a) => ({ kind: 'app' as const, a })),
  ];
}

/** A colleague keeps it. */
export const isOthers = (a: AppRow, me: number) => !!a.staff && a.staff.id !== me;
/** The next step of an application is ours; the late and the near ones first, those of a colleague last. */
export const oursFirst = (apps: AppRow[], me: number) =>
  apps.filter((a) => a.turn === 'staff').sort((a, b) => Number(isOthers(a, me)) - Number(isOthers(b, me)) || (a.due?.on ?? '9').localeCompare(b.due?.on ?? '9'));

/** A place that is lost unless the student confirms it within two weeks. */
const offerOf = (s: StudentDetail, today: string, me: number) =>
  s.apps.find((a) => a.status === 'accepted' && !isTheirs(a) && !isOthers(a, me) && !!a.offer_until && a.offer_until >= today && daysBetween(today, a.offer_until) <= 14);

export type Step = 'app' | 'papers' | 'answer' | 'ask' | 'calm';
/** The one thing for me to do now. `beside`: the conversation is in view, so an unread message needs no step of its own. */
export function stepOf(s: StudentDetail, wants: Want[], thread: Thread | undefined, today: string, me: number, beside: boolean): Step {
  const [a] = oursFirst(s.apps, me);
  if (a && !isOthers(a, me)) return 'app';
  // Whoever was written to yesterday is not written to again today.
  const asked = thread?.last.staff && daysBetween(dayOf(thread.last.at), today) < 3;
  if (offerOf(s, today, me) && !asked && !thread?.unread) return 'ask';
  // Whoever keeps an application looks through its papers too.
  if (!a && unchecked(s, today).length) return 'papers';
  if (!beside && thread?.unread) return 'answer';
  return wants.length && !asked ? 'ask' : 'calm';
}

export function Next({ step, s, wants, thread, today, onAsk, onTalk }: {
  step: Step; s: StudentDetail; wants: Want[]; thread: Thread | undefined; today: string; onAsk: () => void; onTalk: () => void;
}) {
  const t = useT(people);
  const f = useFmt();
  const me = useMe();
  const panel = (title: string, text: ReactNode, btn: ReactNode) => (
    <section className="panel brand pp-next"><h2 className="h1">{title}</h2><p className="lead">{text}</p>{btn}</section>
  );
  const [a] = oursFirst(s.apps, me.id);
  switch (step) {
    case 'app': {
      const uni = a.university.name;
      return panel(
        t(a.due ? `do_${a.due.what}` : 'do_go_on'),
        <>
          {a.due ? t(a.due.late ? 'do_late' : 'do_day', { uni, day: f.day(a.due.on) }) : t('do_state', { uni, status: f.status(a.status) })}
          {!a.staff && ` ${t('do_free')}`}
        </>,
        <Btn size="l" to={`/staff/queue/${a.id}`}>{t('open_app')}</Btn>,
      );
    }
    case 'papers': {
      const list = unchecked(s, today);
      return panel(t('do_papers', { n: list.length }), t('do_papers_text'), <Btn size="l" onClick={() => setQuery({ doc: String(list[0].id) })}>{t('do_papers_btn')}</Btn>);
    }
    case 'answer':
      return panel(t('do_answer'), <span className="pp-quote">{thread!.last.body}</span>, <Btn size="l" onClick={onTalk}>{t('do_answer_btn')}</Btn>);
    case 'ask': {
      const offer = offerOf(s, today, me.id);
      return panel(t('do_ask'), offer ? t('do_ask_offer', { uni: offer.university.name, day: f.day(offer.offer_until) }) : t('do_ask_text', { n: wants.length }), <Btn size="l" onClick={onAsk}>{t('remind')}</Btn>);
    }
  }
  const at = s.apps.filter((x) => x.turn === 'university');
  return (
    <div className="pp-calm">
      <Icon name="check-circle/fill" size={26} />
      <p>
        <b>{t('calm')}</b>
        <span className="muted">
          {a ? t('calm_other', { uni: a.university.name, name: a.staff!.name })
            : wants.length ? t('calm_asked', { when: f.ago(thread!.last.at) })
            : at.length ? t('calm_uni', { uni: at.map((x) => x.university.name).join(', ') })
            : t(!s.apps.length ? 'calm_none' : s.apps.some((x) => x.status === 'draft') ? 'calm_draft' : s.apps.some((x) => x.turn === 'student') ? 'calm_turn' : 'calm_done')}
        </span>
      </p>
    </div>
  );
}

/** So many stand there at once; the rest behind a press, or the applications would be out of sight. */
const FEW = 6;
/**
 * Gaps and papers that stand in the way; a press leads to the place where we could settle it ourselves.
 * What an application waits for stands on its own line, see apps.tsx.
 */
export function Wanted({ wants, action }: { wants: Exclude<Want, { kind: 'app' }>[]; action?: ReactNode }) {
  const t = useT(people);
  const w = useT(papers);
  const part = useT(sections);
  const wrong = useT(problems);
  const field = useFieldName();
  const name = useDocName();
  const f = useFmt();
  const [all, setAll] = useState(false);
  if (!wants.length) return null;
  const shown = all || wants.length <= FEW + 1 ? wants : wants.slice(0, FEW);
  return (
    <Part title={t('wanted')} action={action}>
      <Rows>
        {shown.map((x) => {
          if (x.kind === 'fields') return <Row key={x.part} onClick={() => setQuery({ edit: x.part })} lead={<Icon name="note-pencil" size={24} />} title={t('w_fields', { part: part(x.part) })} sub={x.paths.map(field).join(', ')} />;
          if (x.kind === 'wrong') return <Row key={x.path} onClick={() => setQuery({ edit: sectionOf(x.path) })} lead={<Icon name="warning-circle" size={24} />} title={t('w_wrong', { what: field(x.path) })} sub={wrong(x.code)} />;
          const day = f.day(x.d.expires_on);
          return <Row key={x.d.id} onClick={() => setQuery({ doc: String(x.d.id) })} lead={<Icon name={DOC_ICON[x.d.type]} size={24} />} title={name(x.d)} sub={x.state === 'ends' || x.state === 'ends_early' ? w(x.state, { day }) : t('w_swap', { why: x.state === 'rejected' ? x.d.reason : w('ended', { day }) })} />;
        })}
      </Rows>
      {shown !== wants && <Btn kind="line" size="s" className="pp-rest" onClick={() => setAll(true)}>{t('w_more', { n: wants.length - FEW })}</Btn>}
    </Part>
  );
}

/** Everything we wait for as a message, in the words and the language of the student. */
function reminder(s: StudentDetail, wants: Want[], lang: Lang, today: string) {
  const t = translator<typeof people & typeof common>(lang, people, common);
  const field = translator<typeof fields>(lang, fields);
  const how = translator<typeof problems>(lang, problems);
  const f = makeFmt(lang);
  const paper = (d: DocInfo) => {
    const doc = d.type === 'other' && d.title ? d.title : d.type === 'language_cert' && d.about && d.about in TESTS ? `${f.doc(d.type)} (${testName(d.about as TestKey, lang)})` : f.doc(d.type);
    return d.part === 'main' ? doc : `${doc} (${t(`part_${d.part}`).toLowerCase()})`;
  };
  const lines = wants.map((x) => {
    if (x.kind === 'fields') return t('r_fields', { list: x.paths.map((p) => field(p as FieldPath)).join(', ') });
    if (x.kind === 'wrong') return t('r_wrong', { what: field(x.path.replace(/^certs\..*/, 'certs') as FieldPath), how: how(x.code) });
    if (x.kind === 'doc') return x.state === 'rejected' ? t('r_swap', { doc: paper(x.d), why: x.d.reason }) : t(x.state === 'expired' ? 'r_ended' : `r_${x.state}`, { doc: paper(x.d), day: f.day(x.d.expires_on) });
    const uni = x.a.university.name;
    return x.a.status === 'fix' ? t('r_fix', { uni }) : x.a.status === 'accepted' ? (x.a.offer_until && x.a.offer_until >= today ? t('r_offer_day', { uni, day: f.day(x.a.offer_until) }) : t('r_offer', { uni })) : x.a.send_by! < today ? t('r_draft_late', { uni }) : t('r_draft', { uni, day: f.day(x.a.send_by) });
  });
  return [t('r_hello', { name: s.name }), '', ...lines.map((x, i) => `${i + 1}. ${x}`), '', t('r_bye')].join('\n');
}

export function Reminder({ s, wants, onClose }: { s: StudentDetail; wants: Want[]; onClose: () => void }) {
  const t = useT(people);
  const first = useMemo(() => reminder(s, wants, s.lang, tashkentToday()), []); // written once: the page may read itself anew meanwhile
  const [text, setText] = useState(first);
  const [tried, setTried] = useState(false);
  const { busy, error, run } = useAction();
  const empty = tried && !text.trim();
  const box = useShowWrong(empty);
  const free = useUnsaved(text !== first);
  const close = async () => {
    if (await free()) onClose();
  };
  const send = () => {
    setTried(true);
    if (!text.trim()) return;
    void run(async (ago) => {
      await api('POST', '/messages', { body: text.trim(), student_id: s.id, tried: ago });
      invalidate('/messages', '/staff/threads');
      toast(t('r_sent'));
      onClose();
    });
  };
  return (
    <FormSheet title={t('r_title')} yes={t('send')} busy={busy} onClose={() => void close()} onSend={send}>
      <div ref={box}>
        <TextArea
          rows={12} maxLength={4000} lang={s.lang} label={t('r_label')} hint={t('reads', { lang: t(`in_${s.lang}`) })} value={text} onChange={setText}
          error={empty && t('r_empty')}
        />
      </div>
      <ErrorLine error={error} />
    </FormSheet>
  );
}
