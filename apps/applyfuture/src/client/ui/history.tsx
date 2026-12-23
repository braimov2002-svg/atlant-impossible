// What has happened with an application, and the letters the university has sent.
import { useState, type ReactNode } from 'react';
import type { AppDetail, AppEvent, Letter } from '../../shared/types';
import { MARKS, STATUSES } from '../../shared/status';
import { useApp, useFmt, useT } from '../context';
import { dict } from '../i18n';
import { Sheet } from './float';
import type { IconName } from './icons';
import { Banner, Btn, Icon, Row, Rows, STATUS_TONE, Tag } from './kit';
import { FileView } from './viewer';

const texts = dict({
  letter_came: ['Xat keldi', 'Пришло письмо', 'A letter arrived'],
  not_seen: ["Xodimlarimiz bu xatni hali ko'rmagan. Pul so'ralsa to'lamang, avval bizga yozing.", 'Наши сотрудники ещё не видели это письмо. Если просят заплатить, сначала напишите нам.', 'Our staff have not looked at this letter yet. If it asks for money, write to us before paying.'],
  changed: ["O'zgartirildi: {what}", 'Изменено: {what}', 'Changed: {what}'],
  new_paper: ['Yangi hujjat: {doc}', 'Новый документ: {doc}', 'New document: {doc}'],
  only_staff: ["Faqat xodimlar ko'radi", 'Видят только сотрудники', 'Only staff can see this'],
  unusual: ['Odatdagi tartibdan tashqari', 'Вне обычного порядка', 'Out of the usual order'],
  system: ['Tizim', 'Система', 'The system'],
  by_student: ['Talaba belgilagan', 'Отметка студента', 'Marked by the student'],
  by_you: ['Siz belgilagansiz', 'Ваша отметка', 'Marked by you'],
  undone: ['Hali topshirilmagan ekan', 'Всё-таки ещё не подана', 'Not submitted after all'],
  earlier: ["Oldingilarini ko'rsatish ({n})", 'Показать более ранние ({n})', 'Show earlier ones ({n})'],
  f_staff_id: ["mas'ul xodim", 'ответственный', 'staff member in charge'],
  f_app_number: ['ariza raqami', 'номер заявки', 'application number'],
  f_sent_at: ['topshirilgan kun', 'день подачи', 'day of submission'],
  f_courier: ['yetkazib berish xizmati', 'служба доставки', 'courier'],
  f_tracking: ['trek raqami', 'трек-номер', 'tracking number'],
  f_expected_on: ['kutilayotgan javob kuni', 'ожидаемый день ответа', 'expected answer day'],
  f_interview_at: ['suhbat vaqti', 'время собеседования', 'interview time'],
  f_interview_place: ['suhbat joyi', 'место собеседования', 'interview place'],
  f_offer_until: ['javob berishning oxirgi kuni', 'последний день ответа на предложение', 'last day to answer the offer'],
  no_subject: ['Mavzusiz xat', 'Письмо без темы', 'A letter without a subject'],
  files_n: ['{n} ta fayl', '{n} {n:файл|файла|файлов}', '{n} {n:file|files}'],
  no_text: ["Xatda matn yo'q, faqat fayl bor.", 'В письме нет текста, только файл.', 'The letter has no text, only a file.'],
  new_letter: ['Yangi', 'Новое', 'New'],
});
type Key = keyof typeof texts;

/** The student has taken their own «sent» back. Our staff never do so without a word. */
const isUndone = (steps: AppEvent[], i: number) => {
  const [was, e] = [steps[i - 1], steps[i]];
  return !!e?.unusual && !e.note && was?.status === 'sent' && !!e.by && e.by.id === was.by?.id;
};

/** The words with which an application came to where it stands, and those that were added there. The reason of a refused paper may have been put better since. */
export function lastWord(a: AppDetail): AppEvent | undefined {
  const steps = a.events.filter((e) => e.kind === 'status').filter((_, i, all) => !isUndone(all, i) && !isUndone(all, i + 1));
  const here = steps.slice(steps.map((e) => e.status !== a.status).lastIndexOf(true) + 1);
  const last = here.at(-1);
  if (last && here.length > 1) return { ...last, note: here.filter((e) => e.note && !e.doc).map((e) => e.note).join('\n') };
  const now = last?.doc ? a.items.filter((i) => i.type === last.doc && i.state === 'rejected').map((i) => i.reason) : [];
  return last && now.length && !now.includes(last.note) ? { ...last, note: now[0] } : last;
}

/** Who did it. What the university has answered, a student writes down themselves: that is their mark and not our word. `student`: whose application it is, for our staff. */
export function useWho(student?: number) {
  const t = useT(texts);
  const { user } = useApp();
  const staff = user!.role !== 'student';
  const theirs = staff ? student : user!.id;
  return (e: AppEvent) =>
    e.by && e.by.id === theirs && e.kind === 'status' && (e.unusual || (MARKS as readonly string[]).includes(e.status!)) ? t(staff ? 'by_student' : 'by_you') : e.by?.name ?? (staff ? t('system') : '');
}

/** Newest first. The student sees no private notes: the server leaves them out. */
export function History({ events, student, first = 5 }: { events: AppEvent[]; student?: number; first?: number }) {
  const t = useT(texts);
  const f = useFmt();
  const { user } = useApp();
  const staff = user!.role !== 'student';
  const whose = useWho(student);
  const [all, setAll] = useState(false);
  const list = [...events].reverse();
  const steps = events.filter((e) => e.kind === 'status');
  const look = (e: AppEvent): { icon: IconName; tone: string; title: string } => {
    if (e.kind === 'letter') return { icon: 'envelope-simple', tone: 'plain', title: t('letter_came') };
    if (e.kind === 'note') return { icon: 'note-pencil', tone: 'off', title: '' };
    if (e.kind === 'edit' && e.doc) return { icon: 'file-text', tone: 'plain', title: t('new_paper', { doc: f.doc(e.doc) }) };
    if (e.kind === 'edit') return { icon: 'pencil-simple', tone: 'off', title: t('changed', { what: e.note.split(',').map((k) => (`f_${k}` in texts ? t(`f_${k}` as Key) : k)).join(', ') }) };
    if (isUndone(steps, steps.indexOf(e))) return { icon: 'arrow-counter-clockwise', tone: 'off', title: t('undone') };
    const tone = STATUS_TONE[e.status!];
    return { icon: tone === 'ok' ? 'check-circle/fill' : tone === 'warn' ? 'warning/fill' : tone === 'bad' ? 'x-circle/fill' : 'flag', tone, title: f.name(STATUSES[e.status!]) + (e.doc ? `: ${f.doc(e.doc)}` : '') };
  };
  return (
    <div className="stack g8">
      <ol className="history">
        {list.slice(0, all ? undefined : first).map((e) => {
          const { icon, tone, title } = look(e);
          return (
            <li key={e.id} className={tone}>
              <Icon name={icon} size={20} />
              <div>
                {title && <b>{title}</b>}
                {e.note && e.kind !== 'edit' && <p>{e.note}</p>}
                <small>{[whose(e), f.moment(e.at)].filter(Boolean).join(', ')}</small>
                {staff && (!e.public || e.unusual) && (
                  <span className="cluster g8">{!e.public && e.kind !== 'edit' && <Tag><Icon name="lock-simple" size={14} />{t('only_staff')}</Tag>}{e.unusual && <Tag tone="warn">{t('unusual')}</Tag>}</span>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {!all && list.length > first && <div className="history-more"><Btn kind="quiet" size="s" onClick={() => setAll(true)}>{t('earlier', { n: list.length - first })}</Btn></div>}
    </div>
  );
}

/** The university's letters; a press opens one. `foot`: what our staff can do with it. */
export function Letters({ letters, foot }: { letters: Letter[]; foot?: (letter: Letter, close: () => void) => ReactNode }) {
  const t = useT(texts);
  const f = useFmt();
  const [open, setOpen] = useState<number | null>(null);
  const letter = letters.find((l) => l.id === open);
  return (
    <>
      <Rows>
        {letters.map((l) => (
          <Row
            key={l.id} onClick={() => setOpen(l.id)} lead={<Icon name="envelope-simple" size={26} />} title={l.subject || t('no_subject')}
            sub={[l.from, f.moment(l.created_at), l.files.length ? t('files_n', { n: l.files.length }) : ''].filter(Boolean).join(', ')}
            end={foot && !l.handled ? <Tag tone="warn">{t('new_letter')}</Tag> : undefined}
          />
        ))}
      </Rows>
      {letter && (
        <Sheet title={letter.subject || t('no_subject')} wide onClose={() => setOpen(null)} foot={foot?.(letter, () => setOpen(null))}>
          <div className="stack g20">
            <p className="small muted">{letter.from}, {f.moment(letter.created_at)}</p>
            {/* Anybody can write to the student's address in the name of a university. */}
            {!foot && letter.source === 'mail' && !letter.handled && <Banner tone="warn">{t('not_seen')}</Banner>}
            {letter.body ? <p className="letter-body">{letter.body}</p> : <p className="muted">{t('no_text')}</p>}
            {letter.files.map((x) => <FileView key={x.id} url={`/letters/${letter.id}/files/${x.id}`} name={x.name} mime={x.mime} size={x.size} />)}
          </div>
        </Sheet>
      )}
    </>
  );
}
