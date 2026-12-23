// Papers in words and pictures: their names, their state, and how to get them.
import { useEffect, useState } from 'react';
import type { ItemState, Part } from '../../shared/checklist';
import type { DocType, TeachLang, TestKey, Text3 } from '../../shared/names';
import type { Needed } from '../../shared/types';
import { useApp, useFmt, useT, type Fmt } from '../context';
import { useGet } from '../data';
import { dict } from '../i18n';
import { Btn, Fold, Icon, Row, Rows, Section } from './kit';
import type { IconName } from './icons';

export const DOC_ICON: Record<DocType, IconName> = {
  passport: 'identification-card', photo: 'user-focus', school_diploma: 'certificate', school_transcript: 'exam', uni_diploma: 'graduation-cap', uni_transcript: 'exam', enrollment: 'student',
  language_cert: 'translate', moi: 'student', motivation: 'note-pencil', recommendation: 'signature', cv: 'user', bank_statement: 'bank', sponsor_letter: 'handshake', parents_income: 'coins',
  birth_certificate: 'baby', family_certificate: 'users-three', parents_passport: 'users', medical: 'heartbeat', criminal_record: 'gavel', portfolio: 'palette', experience: 'suitcase',
  application_form: 'clipboard-text', consent_form: 'signature', other: 'file-text',
};

const texts = dict({
  cert: ['{test} sertifikati', 'Сертификат {test}', '{test} certificate'],
  apostille_of: ['{doc}: apostil', '{doc}: апостиль', '{doc}: apostille'],
  translation_of: ['{doc}: tarjimasi', '{doc}: перевод', '{doc}: translation'],
  translation_to: ['{doc}: {langs} tiliga tarjimasi', '{doc}: перевод, {langs}', '{doc}: translation, {langs}'],
  apostille: ['Apostili', 'Апостиль', 'Its apostille'],
  translation: ['Tarjimasi', 'Перевод', 'Its translation'],
  translation_in: ['Tarjimasi: {langs} tiliga', 'Перевод: {langs}', 'Its translation: {langs}'],
  or: [' yoki ', ' или ', ' or '],
  s_verified: ['Tasdiqlangan', 'Подтверждено', 'Approved'],
  s_uploaded: ['Yuklangan', 'Загружено', 'Uploaded'],
  s_missing: ['Yuklash kerak', 'Нужно загрузить', 'To be uploaded'],
  s_rejected: ['Almashtirish kerak', 'Нужно заменить', 'Has to be replaced'],
  s_expired: ["Muddati o'tgan", 'Срок истёк', 'Expired'],
  s_optional: ['Shart emas', 'Необязательно', 'Optional'],
  s_staff: ["Xodimimiz to'ldiradi", 'Заполнит наш сотрудник', 'Our staff fill it in'],
  s_own: ["O'zingiz to'ldirasiz", 'Заполняете сами', 'You fill it in yourself'],
  s_later: ['Keyinroq kerak bo\'ladi', 'Понадобится позже', 'Needed later'],
  s_direct: ['Boshqa odam yuboradi', 'Отправит другой человек', 'Sent by somebody else'],
  write: ['Xodimga yozish', 'Написать сотруднику', 'Write to our staff'],
  guide: ['Bu qanday hujjat, qayerdan olinadi?', 'Что это за документ и где его взять?', 'What is this and where do I get it?'],
  guide_where: ['Qayerdan olinadi', 'Где взять', 'Where to get it'],
  guide_tips: ["Nimaga e'tibor berish kerak", 'На что обратить внимание', 'What to watch for'],
});

interface Paper {
  type: DocType;
  part?: Part;
  lang?: string;
  langs?: TeachLang[];
  title?: string;
  /** Of a certificate: its exam, or those that would do. */
  about?: string;
  tests?: TestKey[];
}
/** `part`: only what sets it apart from the paper itself, for a line right under that one. */
export function docName(f: Fmt, t: ReturnType<typeof useT<typeof texts>>, p: Paper, part?: boolean) {
  const exam = p.type === 'language_cert' && (p.about || (p.tests?.length === 1 && p.tests[0]));
  const doc = exam ? t('cert', { test: f.test(exam as TestKey) }) : p.type === 'other' && p.title ? p.title : f.doc(p.type);
  if (p.part === 'apostille') return t(part ? 'apostille' : 'apostille_of', { doc });
  if (p.part !== 'translation') return doc;
  const langs = (p.lang ? [p.lang as TeachLang] : (p.langs ?? [])).map((l) => f.teach(l)).join(t('or'));
  return langs ? t(part ? 'translation_in' : 'translation_to', { doc, langs }) : t(part ? 'translation' : 'translation_of', { doc });
}
/** docs({ type: 'school_diploma', part: 'translation', langs: ['en', 'ko'] }) → «Attestat…: ingliz yoki koreys tiliga tarjimasi» */
export function useDocName() {
  const t = useT(texts);
  const f = useFmt();
  return (p: Paper, part?: boolean) => docName(f, t, p, part);
}
/** «IELTS, TOEFL iBT yoki TOPIK» */
export function useExams() {
  const t = useT(texts);
  const f = useFmt();
  return (tests: TestKey[]) => tests.map((x) => f.test(x)).join(', ').replace(/, (?=[^,]*$)/, t('or'));
}

const STATE: Record<ItemState, { icon: IconName; tone: string }> = {
  verified: { icon: 'check-circle/fill', tone: 'ok' },
  uploaded: { icon: 'check-circle', tone: 'ok' },
  missing: { icon: 'upload-simple', tone: 'need' },
  rejected: { icon: 'warning-circle/fill', tone: 'bad' },
  expired: { icon: 'warning/fill', tone: 'bad' },
  optional: { icon: 'minus', tone: 'off' },
  staff: { icon: 'pencil-simple', tone: 'off' },
};
/**
 * «Tasdiqlangan», «Almashtirish kerak» … with its own shape. `later`: a required paper that may come
 * after sending. `direct`: somebody else sends it. `quiet`: among uploaded papers, where «uploaded» is nothing special.
 * `own`: the student submits the application, and so fills in the forms that our staff fill in for a partner.
 */
export function DocState({ state, later, direct, quiet, own }: { state: ItemState; later?: boolean; direct?: boolean; quiet?: boolean; own?: boolean }) {
  const t = useT(texts);
  const as = direct ? 'direct' : later && state === 'missing' ? 'later' : state;
  const { icon, tone } = as === 'direct' ? { icon: 'paper-plane-tilt' as IconName, tone: 'off' } : as === 'later' ? { icon: 'clock' as IconName, tone: 'off' } : STATE[as];
  return <span className={`doc-state ${quiet && state === 'uploaded' ? 'off' : tone}`}><Icon name={icon} size={18} />{t(as === 'staff' && own ? 's_own' : `s_${as}`)}</span>;
}
/** What somebody else sends to the university, such as a letter by a teacher: nothing to upload, and the note says who does it and what we have to know. */
export function OthersSend({ items, ask }: { items: { key: string; type: DocType; uni?: string; note?: Text3 | null }[]; /** Opens the talk about one application; otherwise the page of messages. */ ask?: () => void }) {
  const t = useT(texts);
  const f = useFmt();
  return items.length > 0 && (
    <Section title={t('s_direct')}>
      <Rows>{items.map((i) => <Row key={i.key} lead={<span className="row-top"><Icon name={DOC_ICON[i.type]} size={26} /></span>} title={f.doc(i.type)} sub={i.uni}><span>{f.text(i.note)}</span></Row>)}</Rows>
      <div><Btn kind="soft" icon="chat-circle-text" to={ask ? undefined : '/messages'} onClick={ask}>{t('write')}</Btn></div>
    </Section>
  );
}

/** What all open applications together still ask for, each paper once (shared/checklist.ts, mergeItems). */
export const useNeeded = () => useGet<{ needed: Needed[] }>('/applications/needed');

export interface GuideEntry { what: Text3; where: Text3; tips: Text3; sources: string[] }
export type GuideKey = DocType | 'apostille' | 'translation' | 'scan';
let loaded: Record<GuideKey, GuideEntry> | null = null;
/** How to get each paper in Uzbekistan (shared/doc-guide.json); loaded when first needed. */
export function useGuide(key: GuideKey): GuideEntry | null {
  const [guide, set] = useState(loaded);
  useEffect(() => {
    if (!loaded) void import('../../shared/doc-guide.json').then((m) => set((loaded = m.default as unknown as Record<GuideKey, GuideEntry>)), () => {});
  }, []);
  return guide?.[key] ?? null;
}
/** «Bu qanday hujjat, qayerdan olinadi?» – opens on a press. */
export function Guide({ type, part = 'main', open }: { type: DocType; part?: Part; open?: boolean }) {
  const t = useT(texts);
  const f = useFmt();
  const { lang } = useApp();
  const g = useGuide(part === 'main' ? type : part);
  if (!g) return null;
  return (
    <Fold title={t('guide')} open={open}>
      <div className="stack g12" lang={lang}>
        <p>{f.text(g.what)}</p>
        <div><b>{t('guide_where')}</b><p>{f.text(g.where)}</p></div>
        <div><b>{t('guide_tips')}</b><p>{f.text(g.tips)}</p></div>
      </div>
    </Fold>
  );
}
