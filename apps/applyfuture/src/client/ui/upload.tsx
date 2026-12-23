// Handing in one paper: a photo, several photos made into one PDF, or a ready file.
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { Part } from '../../shared/checklist';
import { addDays, tashkentToday } from '../../shared/dates';
import { FILE_MAX } from '../../shared/limits';
import { certEnds } from '../../shared/rounds';
import { TEACH_LANGS, TESTS, type DocType, type TeachLang, type TestKey, type Text3 } from '../../shared/names';
import { ApiError } from '../api';
import { useFmt, useT } from '../context';
import { invalidate, useAction } from '../data';
import { upload } from '../files';
import { dict } from '../i18n';
import { useProfile } from '../matches';
import { useDrop } from '../papers/drop';
import { Pages, type PageShot } from '../papers/pages';
import { go, useGuard } from '../router';
import { draw, openPicture, pdfOf, toJpeg, type Picture } from '../scan';
import { Guide, useDocName, useExams, useGuide } from './docs';
import { confirm, Sheet, toast, unask } from './float';
import { Banner, Btn, DateField, ErrorLine, Fold, Icon, Input, Meter, Select, Spinner, stopAtWrong } from './kit';
import { useMedia } from './media';
import '../css/papers.css';

const texts = dict({
  photo: ['Suratga olish', 'Сфотографировать', 'Take a photo'],
  file: ['Fayl tanlash', 'Выбрать файл', 'Choose a file'],
  drop: ['Faylni shu yerga tashlang', 'Перетащите файл сюда', 'Drop the file here'],
  drop_or: ['yoki tanlang', 'или выберите', 'or choose it'],
  picture_kinds: ['JPG yoki PNG rasm, 10 MB gacha', 'Фото JPG или PNG, до 10 МБ', 'A JPG or PNG picture, up to 10 MB'],
  how: ['Qanday suratga olish kerak?', 'Как правильно сфотографировать?', 'How do I take a good photo?'],
  check: [
    "Rasmni bosib kattalashtiring: varaqning to'rt cheti ko'rinsin, eng mayda yozuv ham o'qilsin.",
    'Нажмите на фото, чтобы увеличить: должны быть видны все края листа и читаться самый мелкий текст.',
    'Press the picture to enlarge it: all four edges have to show, and the smallest text has to be readable.',
  ],
  one_pdf: ["{n} sahifa bitta PDF bo'lib yuklanadi.", '{n} {n:страница загрузится|страницы загрузятся|страниц загрузятся} одним PDF.', '{n} {n:page is|pages are} uploaded as one PDF.'],
  opening: ['Rasm ochilmoqda', 'Открываем фото', 'Opening the picture'],
  add_shot: ['Yana suratga olish', 'Сфотографировать ещё', 'Take another photo'],
  add_page: ["Rasm qo'shish", 'Добавить фото', 'Add a picture'],
  other_picture: ['Boshqa rasm tanlash', 'Выбрать другое фото', 'Choose another picture'],
  other_file: ['Boshqa fayl tanlash', 'Выбрать другой файл', 'Choose another file'],
  exam: ['Imtihon', 'Экзамен', 'Exam'],
  exam_asked: ['Bu yerga kerak: {list}', 'Здесь нужен: {list}', 'Needed here: {list}'],
  exam_here: ["Avval yuklangan shunday sertifikat o'rniga qo'yiladi.", 'Заменит такой же сертификат, загруженный ранее.', 'It replaces the certificate of this exam you uploaded before.'],
  exam_other: ['Boshqa sertifikat', 'Другой сертификат', 'Another certificate'],
  language: ['Qaysi tilga tarjima qilingan', 'На какой язык переведено', 'Translated into'],
  expires: ['Amal qilish muddati', 'Действителен до', 'Valid until'],
  expires_hint: ["Hujjatda yozilgan bo'lsa", 'Если указано в документе', 'If it is written on the document'],
  renewed: [
    "Pasport yangi bo'lsa, raqami va sanalarini profilda ham almashtiring: universitet formasi uchun ma'lumotlar o'sha yerdan olinadi.",
    'Если паспорт новый, замените его номер и даты и в профиле: данные для анкеты университета берутся оттуда.',
    "If the passport is new, change its number and dates in your profile too: the details for the university's form come from there.",
  ],
  profile: ['Profilni ochish', 'Открыть профиль', 'Open the profile'],
  name: ['Bu qanday hujjat', 'Что это за документ', 'What it is'],
  name_from: ['Kimdan', 'От кого', 'From whom'],
  making: ['Fayl tayyorlanmoqda', 'Готовим файл', 'Preparing the file'],
  uploading: ['Yuklanmoqda: {n}%', 'Загружаем: {n}%', 'Uploading: {n}%'],
  uploaded: ['Hujjat yuklandi', 'Документ загружен', 'Document uploaded'],
  stop_q: ["Yuklash to'xtatilsinmi?", 'Остановить загрузку?', 'Stop the upload?'],
  stop: ["To'xtatish", 'Остановить', 'Stop'],
  go_on: ['Davom etsin', 'Продолжать', 'Keep uploading'],
  lose_q: ['{n} ta rasm hali yuklanmagan', '{n} фото ещё не {n:загружено|загружены|загружены}', '{n} {n:picture is|pictures are} not uploaded yet'],
  lose_text: ["Chiqib ketsangiz, qaytadan suratga olish yoki tanlash kerak bo'ladi.", 'Если выйти, придётся снимать или выбирать заново.', 'If you leave, you will have to do it all again.'],
  // one file or several
  unreadable: ['Ochilmadi: {names}. JPG yoki PDF qilib saqlab, qaytadan tanlang.', 'Не открывается: {names}. Сохраните в JPG или PDF и выберите снова.', 'Could not be opened: {names}. Save as JPG or PDF and choose again.'],
  wrong_kind: ["To'g'ri kelmaydi: {names}. PDF, JPG yoki PNG kerak. Word faylini avval PDF qilib saqlang.", 'Не подойдёт: {names}. Нужен PDF, JPG или PNG. Файл Word сначала сохраните как PDF.', 'This will not do: {names}. It has to be a PDF, JPG or PNG. Save a Word file as PDF first.'],
  picture_only: ['Bu yerga PDF emas, JPG yoki PNG rasm kerak.', 'Здесь нужен не PDF, а фото JPG или PNG.', 'This has to be a JPG or PNG picture, not a PDF.'],
  one_file: ['Bir martada yo bitta PDF, yo bir nechta rasm yuklanadi.', 'За один раз загружается либо один PDF, либо несколько фото.', 'Upload either one PDF or several pictures at a time.'],
  not_pdf: [
    "{names} bo'sh yoki buzilgan PDF. Uni qaytadan saqlang yoki sahifalarining rasmini tanlang.",
    '{names}: этот PDF пустой или повреждён. Сохраните его заново или выберите фото страниц.',
    '{names} is an empty or damaged PDF. Save it again, or choose pictures of its pages.',
  ],
  too_big: [
    'Fayl 10 MB dan katta. Uni kichikroq qilib saqlang yoki sahifalarining rasmini tanlang: ilova ulardan ixcham PDF qiladi.',
    'Файл больше 10 МБ. Сохраните его в меньшем размере или выберите фото страниц: приложение соберёт из них небольшой PDF.',
    'The file is larger than 10 MB. Save a smaller copy, or choose pictures of its pages: the app turns them into a small PDF.',
  ],
  need_exam: ['Imtihonni tanlang.', 'Выберите экзамен.', 'Choose the exam.'],
  need_lang: ['Tarjima tilini tanlang.', 'Выберите язык перевода.', 'Choose the language of the translation.'],
  need_day: ['Yangi hujjatda yozilgan muddatni kiriting.', 'Укажите срок, который написан в новом документе.', 'Enter the date written on the new document.'],
  past_day: ["Bu kun o'tib ketgan. Amaldagi hujjatni yuklang.", 'Этот срок уже прошёл. Загрузите действующий документ.', 'That day has passed. Upload a document that is still valid.'],
  why: ['Nega almashtirish kerak', 'Почему нужно заменить', 'Why it has to be replaced'],
});

export interface UploadWhat {
  type: DocType;
  part?: Part;
  /** For a translation: what the university takes; any language when left out. */
  langs?: TeachLang[];
  /** What it is for: `Item.about`; of a certificate the exam, if that is known. */
  about?: string;
  /** Of a certificate: the exams that count. */
  tests?: TestKey[];
  /** Of a certificate: the exams that have one already; a new one takes its place. */
  here?: string[];
  /** The university's or our staff's remark. */
  note?: Text3;
  /** The document it takes the place of. */
  replaces?: number;
  /** What was wrong with that one. */
  reason?: string;
  /** The last day that is known already: the passport's from the profile, or that of the old one. Once it has passed, the new one has to be entered. */
  expires?: string;
  /** For papers with a name of their own (NAMED): what to call it. */
  title?: string;
}
const EXPIRES: DocType[] = ['passport', 'language_cert', 'medical', 'criminal_record'];
const NAMED: DocType[] = ['other', 'recommendation', 'portfolio', 'experience'];
/** Below this the letters of an A4 sheet are hard to read. */
const SMALL = 900;

// Windows does not know what a HEIC is and tells no type: then the name decides.
const isPdf = (x: File) => x.type === 'application/pdf' || /\.pdf$/i.test(x.name);
/** As the server looks at it: an empty file or a web page saved as «.pdf» is none. */
const isRealPdf = async (x: File) => new TextDecoder('latin1').decode(await x.slice(0, 1024).arrayBuffer()).includes('%PDF-');
const isPicture = (x: File) => (x.type ? x.type.startsWith('image/') : /\.(jpe?g|png|webp|heic|heif|avif|gif|bmp|tiff?)$/i.test(x.name));
let lastId = 0;

/** Photos as one PDF; smaller and smaller until it fits. A «photo» stays a picture: universities ask for a JPG. */
async function build(pages: PageShot[], type: DocType): Promise<File> {
  if (type === 'photo' && !pages[0].turns) return new File([pages[0].blob], 'foto.jpg', { type: 'image/jpeg' });
  for (const [long, quality] of [[2000, 0.82], [1600, 0.72], [1300, 0.6]] as const) {
    const list: Picture[] = [];
    // One after another: a phone cannot hold ten opened photos at once.
    for (const p of pages) {
      const img = await openPicture(p.blob);
      list.push(await toJpeg(draw(img, p.turns, long), quality));
      img.close();
    }
    const single = type === 'photo';
    const blob = single ? new Blob([list[0].jpeg], { type: 'image/jpeg' }) : pdfOf(list);
    if (blob.size <= FILE_MAX) return new File([blob], single ? 'foto.jpg' : `${type}.pdf`, { type: blob.type });
  }
  throw new ApiError('file_big', 413);
}

export function UploadSheet({ what, student, files, about, next, onClose, onDone }: {
  what: UploadWhat;
  /** For staff: whose document it is. */
  student?: number;
  /** Already chosen elsewhere. */
  files?: File[];
  /** More about it: who asks for it and what they say. */
  about?: ReactNode;
  /** What to offer in the message after it. */
  next?: { label: string; run: () => void };
  onClose: () => void;
  onDone?: (id: number) => void;
}) {
  const t = useT(texts);
  const f = useFmt();
  const name = useDocName();
  const exams = useExams();
  const form = useId();
  const touch = useMedia('(pointer: coarse)');
  const { busy, error, run, clear } = useAction();
  const cert = what.type === 'language_cert';
  const [pdf, setPdf] = useState<File | null>(null);
  const [pages, setPages] = useState<PageShot[]>([]);
  const [opening, setOpening] = useState(false);
  const [trouble, setTrouble] = useState('');
  /** «Yuklash» was pressed before everything was filled in. */
  const [early, setEarly] = useState(false);
  const [lang, setLang] = useState<string>(what.langs?.length === 1 ? what.langs[0] : '');
  /** 'none': not one of those we know. It becomes an «other» paper, or it would count for the exam that is asked for. */
  const [exam, setExam] = useState<string>(what.about || (what.tests?.length === 1 ? what.tests[0] : ''));
  const today = tashkentToday();
  // The day of the test stands in the profile already.
  const certs = useProfile().data?.profile.certs.filter((c) => cert && c.test === exam) ?? [];
  const known = certs.map(certEnds).sort().at(-1) || what.expires || '';
  const renewed = what.type === 'passport' && (what.part ?? 'main') === 'main' && !!what.replaces;
  // A passport that ends soon gives way to a new one: the day of the old one is not offered for it.
  const ended = !!known && known < (renewed ? addDays(today, 183) : today);
  /** null: nobody has touched the date yet. */
  const [typed, setTyped] = useState<string | null>(null);
  const expires = typed ?? (ended ? '' : known);
  const [title, setTitle] = useState(what.title ?? '');
  /** How much has gone, 0 to 1, and whether the connection is lost; null while the file is being made. */
  const [way, setWay] = useState<{ part: number; waits: boolean } | null>(null);
  /** The file made of these pictures. A second try sends the same one, and goes on where the first one stopped. */
  const made = useRef<{ pages: PageShot[]; file: File }>(null);
  const body = useRef<HTMLFormElement>(null);
  const stop = useRef<AbortController>(null);
  const began = useRef(0);
  const live = useRef(true);
  // A new version of a certificate is one of the same exam.
  const asksExam = cert && !(what.replaces && what.tests?.length === 1);
  const strange = cert && exam === 'none';
  const paper = strange ? { type: 'other' as const } : cert ? { type: what.type, about: exam } : what;
  const picture = what.type === 'photo';
  const main = (what.part ?? 'main') === 'main';
  const asksLang = what.part === 'translation' && what.langs?.length !== 1;
  const asksDay = main && EXPIRES.includes(paper.type);
  const chosen = !!pdf || pages.length > 0;
  const noLang = asksLang && !lang && t('need_lang');
  const noExam = asksExam && !exam && t('need_exam');
  const noDay = asksDay && (expires ? expires < today && t('past_day') : ended && t('need_day'));

  const take = useCallback(async (list: File[]) => {
    if (!list.length || busy) return;
    clear();
    setTrouble('');
    const names = (some: File[]) => some.slice(0, 3).map((x) => x.name).join(', ') + (some.length > 3 ? ` +${some.length - 3}` : '');
    if (list.some(isPdf)) {
      if (picture) return setTrouble(t('picture_only'));
      if (list.length > 1 || pages.length) return setTrouble(t('one_file'));
      if (list[0].size > FILE_MAX) return setTrouble(t('too_big'));
      return (await isRealPdf(list[0])) ? setPdf(list[0]) : setTrouble(t('not_pdf', { names: names(list) }));
    }
    const others = list.filter((x) => !isPicture(x));
    const shots: PageShot[] = [];
    const closed: File[] = [];
    setOpening(true);
    for (const x of list.filter(isPicture).slice(0, picture ? 1 : 100)) {
      try {
        const img = await openPicture(x);
        const { jpeg } = await toJpeg(draw(img, 0, 2400), 0.92);
        const { width, height } = img;
        shots.push({ id: ++lastId, blob: new Blob([jpeg], { type: 'image/jpeg' }), width, height, thumb: draw(img, 0, 160).toDataURL('image/jpeg', 0.7), turns: 0, small: !picture && Math.max(width, height) < SMALL });
        img.close();
      } catch {
        closed.push(x);
      }
    }
    setOpening(false);
    setTrouble([others.length && t(picture ? 'picture_only' : 'wrong_kind', { names: names(others) }), closed.length && t('unreadable', { names: names(closed) })].filter(Boolean).join(' '));
    if (!shots.length) return;
    setPdf(null);
    setPages((old) => (picture ? shots : [...old, ...shots]));
  }, [busy, clear, f, pages.length, picture, t]);

  // A picture copied elsewhere can be pasted.
  useEffect(() => {
    const paste = (e: ClipboardEvent) => void take([...(e.clipboardData?.files ?? [])]);
    document.addEventListener('paste', paste);
    return () => document.removeEventListener('paste', paste);
  }, [take]);
  const over = useDrop((list) => void take(list), true);
  const given = useRef(files);
  useEffect(() => {
    live.current = true;
    void take(given.current ?? []);
    given.current = [];
    return () => void (live.current = false);
  }, []); // once, with what was there when the sheet opened
  // The button of the moment, for those who work with the keyboard.
  const now = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (chosen) now.current?.querySelector('button')?.focus({ preventScroll: true });
  }, [chosen, busy]);

  const send = async () => {
    flushSync(() => setEarly(true));
    if (stopAtWrong(body.current!)) return;
    await run(async () => {
      const { signal } = (stop.current = new AbortController());
      began.current = Date.now();
      setWay(null);
      try {
        if (!pdf && made.current?.pages !== pages) made.current = { pages, file: await build(pages, what.type) };
        signal.throwIfAborted();
        const { id } = await upload<{ id: number }>('/documents', {
          file: pdf ?? made.current!.file, type: paper.type, part: what.part ?? 'main', lang: lang || undefined, about: paper.about || undefined, title: title || undefined,
          expires_on: (asksDay && expires) || undefined, replaces: strange ? undefined : what.replaces, student,
        }, (part, waits) => setWay({ part, waits }), signal);
        // Until it is read anew the list behind goes on asking for this very paper, and somebody quick would upload it again.
        await Promise.race([invalidate(), new Promise((ok) => setTimeout(ok, 5000))]);
        toast(t('uploaded'), { action: renewed && !student && expires !== known ? { label: t('profile'), run: () => void go('/profile/person') } : next });
        if (!live.current) return;
        leaving.current = async () => true;
        onDone?.(id);
        onClose();
      } catch (e) {
        if (!signal.aborted) throw e;
        // To stop it was their own wish; it may have arrived all the same.
        invalidate();
      } finally {
        unask();
      }
    });
  };
  /** What was chosen stays. The second press of a double one on «Yuklash» lands here too. */
  const halt = () => Date.now() - began.current > 800 && stop.current!.abort();
  /** Whether the sheet may go: asks first where something would be lost. */
  const leave = async () => {
    if (busy) {
      if (!(await confirm({ title: t('stop_q'), text: pages.length > 0 ? t('lose_text') : undefined, yes: t('stop'), no: t('go_on'), danger: true }))) return false;
      stop.current!.abort();
    } else if (pages.length) return confirm({ title: t('lose_q', { n: pages.length }), text: t('lose_text'), yes: t('leave'), no: t('stay'), danger: true });
    return true;
  };
  const leaving = useRef(leave);
  leaving.current = leave;
  const close = async () => void ((await leave()) && onClose());

  const going = (part: number) => (!way ? t('making') : way.waits ? t('waiting') : part < 1 ? t('uploading', { n: Math.round(part * 100) }) : t('saving'));
  const kinds = t(picture ? 'picture_kinds' : 'file_kinds');
  const camera = <Pick camera icon="camera" kind={picture ? 'line' : 'main'} onPick={take}>{t('photo')}</Pick>;
  const folder = <Pick first icon="folder-simple" kind={touch && !picture ? 'line' : 'main'} many={!picture} pdf={!picture} onPick={take}>{t('file')}</Pick>;
  // Each with a key: a «stop» that turns into the «upload» button under the finger would send everything again.
  const foot = busy ? (
    <div key="going" ref={now} className="pa-going">
      <span>{going(way?.part ?? 0)}</span>
      <Btn kind="quiet" size="s" busy={way?.part === 1 && !way.waits} onClick={halt}>{t('stop')}</Btn>
      <Meter value={Math.round((way?.part ?? 0) * 100)} label={t('upload')} />
    </div>
  ) : opening ? (
    <p className="pa-wait"><Spinner />{t('opening')}</p>
  ) : chosen ? (
    <div key="send" ref={now} className="pa-foot"><ErrorLine error={error} /><Btn icon="upload-simple" type="submit" form={form}>{t(error ? 'retry' : 'upload')}</Btn></div>
  ) : touch ? (
    <div className="pa-foot">{picture ? <>{camera}{folder}</> : <>{folder}{camera}</>}<p className="small muted">{kinds}</p></div>
  ) : null;

  return (
    <Sheet title={name(paper)} onClose={() => void close()} foot={foot}>
      {(busy || pages.length > 0) && <Keep ask={leaving} />}
      {/* Said at every quarter, not at every number. */}
      <p className="sr" role="status">{busy ? going(Math.floor((way?.part ?? 0) * 4) / 4) : opening && t('opening')}</p>
      <form id={form} ref={body} className="stack g20" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        {what.reason && <Banner tone="bad" title={t('why')}>{what.reason}</Banner>}
        {what.note && <Banner>{f.text(what.note)}</Banner>}
        {!chosen && !touch && (
          <div className={`drop ${over ? 'over' : ''}`}>
            <p><b>{t('drop')}</b> {t('drop_or')}</p>
            {folder}
            <p className="small muted">{kinds}</p>
          </div>
        )}
        {pdf && (
          <div className="row pa-file">
            <Icon name="file-pdf" size={36} />
            <span className="row-main"><span className="row-title">{pdf.name}</span><span className="row-sub">{f.size(pdf.size)}</span></span>
            {!busy && <Pick icon="swap" kind="quiet" pdf many={!picture} onPick={take}>{t('other_file')}</Pick>}
          </div>
        )}
        {pages.length > 0 && (
          <Pages pages={pages} onChange={setPages} off={busy}>
            {!busy && (
              <div className="cluster g8">
                {touch && !picture && <Pick camera icon="camera" kind="soft" onPick={take}>{t('add_shot')}</Pick>}
                <Pick icon={picture ? 'swap' : 'plus'} kind={touch ? 'quiet' : 'soft'} many={!picture} onPick={take}>{t(picture ? 'other_picture' : 'add_page')}</Pick>
              </div>
            )}
            {!picture && <p className="small muted">{t('check')}{pages.length > 1 && <><br />{t('one_pdf', { n: pages.length })}</>}</p>}
          </Pages>
        )}
        {trouble && <Banner tone="bad">{trouble}</Banner>}
        {chosen && asksLang && (
          <Select label={t('language')} value={lang} onChange={setLang} error={early && noLang} options={(what.langs ?? (Object.keys(TEACH_LANGS) as TeachLang[])).map((l) => ({ value: l, label: f.teach(l) }))} />
        )}
        {chosen && asksExam && (
          <Select
            label={t('exam')} value={exam} onChange={setExam} error={early && noExam}
            hint={what.tests && !what.tests.includes(exam as TestKey) ? t('exam_asked', { list: exams(what.tests) }) : what.here?.includes(exam) && t('exam_here')}
            options={[...[...new Set([...(what.tests ?? []), ...(Object.keys(TESTS) as TestKey[])])].map((x) => ({ value: x, label: f.test(x) })), { value: 'none', label: t('exam_other') }]}
          />
        )}
        {chosen && main && NAMED.includes(paper.type) && <Input label={t(paper.type === 'recommendation' ? 'name_from' : 'name')} optional value={title} onChange={setTitle} maxLength={120} />}
        {chosen && asksDay && <DateField label={t('expires')} optional={!ended} hint={!ended && t('expires_hint')} error={early && noDay} value={expires} onChange={setTyped} />}
        {chosen && renewed && !student && <Banner>{t('renewed')}</Banner>}
        {about}
        {!chosen && <div><Guide type={what.type} part={what.part} />{touch && !picture && <HowTo />}</div>}
      </form>
    </Sheet>
  );
}

/** «Back» and a reload ask as the close button does. Only while it is needed: the page below may have a question of its own. */
function Keep({ ask }: { ask: { current: () => Promise<boolean> } }) {
  useGuard(useCallback(() => ask.current(), [ask]));
  return null;
}

function HowTo() {
  const t = useT(texts);
  const f = useFmt();
  const g = useGuide('scan');
  return g && <Fold title={t('how')}><div className="stack g12"><p>{f.text(g.where)}</p><p>{f.text(g.tips)}</p></div></Fold>;
}

/** A button that opens the camera or the list of files; `first`: what the sheet is there for. */
function Pick({ children, icon, first, camera, many, pdf, kind, onPick }: { children: string; icon: 'camera' | 'folder-simple' | 'plus' | 'swap'; first?: boolean; camera?: boolean; many?: boolean; pdf?: boolean; kind: 'main' | 'line' | 'soft' | 'quiet'; onPick: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Btn kind={kind} size={kind === 'soft' || kind === 'quiet' ? 's' : 'm'} icon={icon} data-first={first} onClick={() => input.current!.click()}>{children}</Btn>
      <input
        ref={input} type="file" hidden multiple={many} accept={pdf ? 'application/pdf,image/*' : 'image/*'} {...(camera ? { capture: 'environment' as const } : {})}
        onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ''; onPick(files); }}
      />
    </>
  );
}
