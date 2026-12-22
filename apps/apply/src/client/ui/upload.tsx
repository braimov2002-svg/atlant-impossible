// Handing in one paper: a photo, several photos made into one PDF, or a ready file.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Part } from '../../shared/checklist';
import { TEACH_LANGS, type DocType, type TeachLang, type Text3 } from '../../shared/names';
import { ApiError, upload } from '../api';
import { useFmt, useT } from '../context';
import { invalidate, useAction } from '../data';
import { dict } from '../i18n';
import { draw, openPicture, pdfOf, toJpeg, type Picture } from '../scan';
import { Guide, useDocName } from './docs';
import { confirm, Sheet, toast } from './float';
import { Banner, Btn, DateField, ErrorLine, Icon, IconBtn, Input, Meter, Select } from './kit';

const texts = dict({
  photo: ['Suratga olish', 'Сфотографировать', 'Take a photo'],
  file: ['Fayl tanlash', 'Выбрать файл', 'Choose a file'],
  drop: ['Faylni shu yerga tashlang', 'Перетащите файл сюда', 'Drop the file here'],
  drop_or: ['yoki tanlang', 'или выберите', 'or choose it'],
  picture_only: ['JPG yoki PNG rasm, 10 MB gacha', 'Фото JPG или PNG, до 10 МБ', 'A JPG or PNG picture, up to 10 MB'],
  pages: ['{n} sahifa', '{n} {n:страница|страницы|страниц}', '{n} {n:page|pages}'],
  page_n: ['{n}-sahifa', 'Страница {n}', 'Page {n}'],
  one_pdf: ["Hamma sahifalar bitta PDF bo'lib yuklanadi.", 'Все страницы загрузятся одним PDF.', 'All pages are uploaded as one PDF.'],
  add_shot: ['Yana suratga olish', 'Сфотографировать ещё', 'Take another photo'],
  add_page: ["Rasm qo'shish", 'Добавить фото', 'Add a picture'],
  turn: ["O'ngga burish", 'Повернуть вправо', 'Turn right'],
  drop_page: ['Sahifani olib tashlash', 'Убрать страницу', 'Remove the page'],
  other_file: ['Boshqa fayl tanlash', 'Выбрать другой файл', 'Choose another file'],
  language: ['Qaysi tilga tarjima qilingan', 'На какой язык переведено', 'Translated into'],
  expires: ['Amal qilish muddati', 'Действителен до', 'Valid until'],
  expires_hint: ["Hujjatda yozilgan bo'lsa", 'Если указано в документе', 'If it is written on the document'],
  name: ['Nomi', 'Название', 'Name'],
  name_from: ['Kimdan', 'От кого', 'From whom'],
  uploading: ['Yuklanmoqda, {n}%', 'Загружаем, {n}%', 'Uploading, {n}%'],
  uploaded: ['Hujjat yuklandi', 'Документ загружен', 'Document uploaded'],
  stop: ["Yuklashni to'xtatasizmi?", 'Прервать загрузку?', 'Stop the upload?'],
  stop_yes: ["To'xtatish", 'Прервать', 'Stop'],
  unreadable: ['Bu rasm ochilmadi. Uni JPG qilib saqlab, qaytadan tanlang.', 'Это фото не открылось. Сохраните его как JPG и выберите снова.', 'This picture could not be opened. Save it as JPG and choose it again.'],
  one_file: ['Bir martada bitta PDF yuklanadi.', 'За один раз загружается один PDF.', 'One PDF at a time.'],
  wrong_kind: ['Faqat PDF, JPG yoki PNG fayl yuklanadi.', 'Можно загрузить только PDF, JPG или PNG.', 'Only PDF, JPG and PNG files can be uploaded.'],
  too_big: ['Fayl 10 MB dan katta. Kichikroq qilib saqlang yoki suratga oling.', 'Файл больше 10 МБ. Сохраните его меньшего размера или сфотографируйте.', 'The file is larger than 10 MB. Save a smaller one or take a photo.'],
  need_lang: ['Tarjima tilini tanlang.', 'Выберите язык перевода.', 'Choose the language of the translation.'],
});

export interface UploadWhat {
  type: DocType;
  part?: Part;
  /** For a translation: what the university takes; any language when left out. */
  langs?: TeachLang[];
  /** The university's or our staff's remark. */
  note?: Text3;
  /** The document it takes the place of. */
  replaces?: number;
  /** What is already known: the passport's last day from the profile. */
  expires?: string;
}
const MAX = 10 * 1024 * 1024;
const EXPIRES: DocType[] = ['passport', 'language_cert', 'medical', 'criminal_record'];
const NAMED: DocType[] = ['other', 'recommendation', 'portfolio', 'experience'];

interface PageShot { id: number; blob: Blob; turns: number }
let lastId = 0;

/** Photos as one PDF; smaller and smaller until it fits. A «photo» stays a picture: universities ask for a JPG. */
async function build(pages: PageShot[], type: DocType): Promise<File> {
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
    if (blob.size <= MAX) return new File([blob], single ? 'foto.jpg' : `${type}.pdf`, { type: blob.type });
  }
  throw new ApiError('file_big', 413);
}

export function UploadSheet({ what, student, onClose, onDone }: { what: UploadWhat; /** For staff: whose document it is. */ student?: number; onClose: () => void; onDone?: (id: number) => void }) {
  const t = useT(texts);
  const f = useFmt();
  const name = useDocName();
  const { busy, error, run, clear } = useAction();
  const [pdf, setPdf] = useState<File | null>(null);
  const [pages, setPages] = useState<PageShot[]>([]);
  const [trouble, setTrouble] = useState('');
  const [noLang, setNoLang] = useState(false);
  const [lang, setLang] = useState<string>(what.langs?.length === 1 ? what.langs[0] : '');
  const [expires, setExpires] = useState(what.expires ?? '');
  const [title, setTitle] = useState('');
  const [sent, setSent] = useState(0);
  const [over, setOver] = useState(false);
  const picture = what.type === 'photo';

  const take = useCallback(async (files: File[]) => {
    if (!files.length) return;
    setTrouble('');
    clear();
    const ready = files.filter((x) => x.type === 'application/pdf' || /\.pdf$/i.test(x.name));
    if (ready.length) {
      if (picture) return setTrouble(t('picture_only'));
      if (ready.length > 1) return setTrouble(t('one_file'));
      if (ready[0].size > MAX) return setTrouble(t('too_big'));
      setPages([]);
      return setPdf(ready[0]);
    }
    if (files.some((x) => x.type && !x.type.startsWith('image/'))) return setTrouble(t('wrong_kind'));
    const shots: PageShot[] = [];
    for (const x of picture ? files.slice(0, 1) : files) {
      try {
        const img = await openPicture(x);
        const { jpeg } = await toJpeg(draw(img, 0, 2400), 0.92);
        img.close();
        shots.push({ id: ++lastId, blob: new Blob([jpeg], { type: 'image/jpeg' }), turns: 0 });
      } catch {
        setTrouble(t('unreadable'));
      }
    }
    if (!shots.length) return;
    setPdf(null);
    setPages((old) => (picture ? shots : [...old, ...shots]));
  }, [clear, picture, t]);

  // A picture copied elsewhere can be pasted.
  useEffect(() => {
    const paste = (e: ClipboardEvent) => void take([...(e.clipboardData?.files ?? [])]);
    document.addEventListener('paste', paste);
    return () => document.removeEventListener('paste', paste);
  }, [take]);

  const chosen = !!pdf || pages.length > 0;
  const send = () =>
    run(async () => {
      if (what.part === 'translation' && !lang) return setNoLang(true);
      setSent(0);
      const file = pdf ?? (await build(pages, what.type));
      const { id } = await upload<{ id: number }>('/documents', { file, type: what.type, part: what.part ?? 'main', lang: lang || undefined, title: title || undefined, expires_on: expires || undefined, replaces: what.replaces, student }, setSent);
      invalidate();
      toast(t('uploaded'));
      onDone?.(id);
      onClose();
    });
  const close = async () => {
    if (busy && !(await confirm({ title: t('stop'), yes: t('stop_yes'), no: t('stay'), danger: true }))) return;
    onClose();
  };

  return (
    <Sheet
      title={name({ ...what, lang: undefined })} onClose={() => void close()}
      foot={chosen && (busy
        ? <div className="stack g8 grow"><span>{t('uploading', { n: Math.round(sent * 100) })}</span><Meter value={Math.round(sent * 100)} label={t('upload')} /></div>
        : <Btn icon="upload-simple" onClick={() => void send()}>{t('upload')}</Btn>)}
    >
      <div
        className="stack g20" onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void take([...e.dataTransfer.files]); }}
      >
        {what.note && <Banner>{f.text(what.note)}</Banner>}
        {!chosen && (
          <div className={`drop ${over ? 'over' : ''}`}>
            <p className="drop-words"><b>{t('drop')}</b> {t('drop_or')}</p>
            <div className="drop-ways">
              <Pick className="drop-camera" camera icon="camera" onPick={take}>{t('photo')}</Pick>
              <Pick icon="folder-simple" many={!picture} pdf={!picture} onPick={take}>{t('file')}</Pick>
            </div>
            <p className="small muted">{t(picture ? 'picture_only' : 'file_kinds')}</p>
          </div>
        )}
        {pdf && (
          <div className="row"><Icon name="file-pdf" size={34} /><span className="row-main"><span className="row-title clip">{pdf.name}</span><span className="row-sub">{f.size(pdf.size)}</span></span><IconBtn icon="x" label={t('other_file')} disabled={busy} onClick={() => setPdf(null)} /></div>
        )}
        {pages.length > 0 && (
          <div className="stack g12">
            <ul className="shots">
              {pages.map((p, i) => (
                <li key={p.id}>
                  <Shot shot={p} label={t('page_n', { n: i + 1 })} />
                  <div className="shot-tools">
                    <IconBtn icon="arrow-clockwise" size={20} label={t('turn')} disabled={busy} onClick={() => setPages(pages.map((x) => (x.id === p.id ? { ...x, turns: (x.turns + 1) % 4 } : x)))} />
                    <IconBtn icon="trash" size={20} label={t('drop_page')} disabled={busy} onClick={() => setPages(pages.filter((x) => x.id !== p.id))} />
                  </div>
                </li>
              ))}
            </ul>
            {!picture && !busy && (
              <div className="cluster g8">
                <Pick className="drop-camera" camera quiet icon="camera" onPick={take}>{t('add_shot')}</Pick>
                <Pick quiet many icon="plus" onPick={take}>{t('add_page')}</Pick>
              </div>
            )}
            {pages.length > 1 && <p className="small muted">{t('pages', { n: pages.length })}. {t('one_pdf')}</p>}
          </div>
        )}
        {trouble && <Banner tone="bad" title={trouble} />}
        {chosen && what.part === 'translation' && what.langs?.length !== 1 && (
          <Select label={t('language')} value={lang} onChange={setLang} error={noLang && !lang && t('need_lang')} options={(what.langs ?? (Object.keys(TEACH_LANGS) as TeachLang[])).map((l) => ({ value: l, label: f.teach(l) }))} />
        )}
        {chosen && (what.part ?? 'main') === 'main' && NAMED.includes(what.type) && <Input label={t(what.type === 'recommendation' ? 'name_from' : 'name')} optional value={title} onChange={setTitle} maxLength={120} />}
        {chosen && (what.part ?? 'main') === 'main' && EXPIRES.includes(what.type) && <DateField label={t('expires')} optional hint={t('expires_hint')} value={expires} onChange={setExpires} />}
        <ErrorLine error={error} />
        <Guide type={what.type} part={what.part} />
      </div>
    </Sheet>
  );
}

/** A button that opens the camera or the file list. */
function Pick({ children, icon, camera, many, pdf, quiet, className, onPick }: { children: string; icon: 'camera' | 'folder-simple' | 'plus'; camera?: boolean; many?: boolean; pdf?: boolean; quiet?: boolean; className?: string; onPick: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Btn kind={quiet ? 'quiet' : camera ? 'main' : 'line'} size={quiet ? 's' : 'm'} icon={icon} className={className} onClick={() => input.current!.click()}>{children}</Btn>
      <input
        ref={input} type="file" hidden multiple={many} accept={camera ? 'image/*' : pdf ? 'application/pdf,image/jpeg,image/png' : 'image/jpeg,image/png'} {...(camera ? { capture: 'environment' as const } : {})}
        onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ''; onPick(files); }}
      />
    </>
  );
}

function Shot({ shot, label }: { shot: PageShot; label: string }) {
  const box = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let live = true;
    void openPicture(shot.blob).then((img) => {
      const small = draw(img, shot.turns, 480);
      img.close();
      const c = box.current;
      if (!live || !c) return;
      c.width = small.width;
      c.height = small.height;
      c.getContext('2d')!.drawImage(small, 0, 0);
    });
    return () => void (live = false);
  }, [shot]);
  return <canvas ref={box} role="img" aria-label={label} />;
}
