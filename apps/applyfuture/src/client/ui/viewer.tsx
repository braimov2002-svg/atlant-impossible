// Shows a document: a picture or a PDF, inside the page where the browser can.
import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { useFmt, useT } from '../context';
import { download } from '../files';
import { dict } from '../i18n';
import { phone } from '../phone';
import { picturesOf } from '../scan';
import { Btn, ErrorLine, Icon, Spinner } from './kit';
import { apple, useMedia } from './media';
import '../css/papers.css';

const texts = dict({
  bigger: ['{name}: kattalashtirish', '{name}: увеличить', '{name}: enlarge'],
  smaller: ['{name}: kichraytirish', '{name}: уменьшить', '{name}: make smaller'],
  opening: ['Ochilmoqda: {n}%', 'Открываем: {n}%', 'Opening: {n}%'],
  damaged: ["Rasm ochilmadi. Fayl buzilgan bo'lishi mumkin.", 'Изображение не открылось. Возможно, файл повреждён.', 'The picture does not open. The file may be damaged.'],
});

/** A picture that grows when it is pressed; the place that was pressed stays in the middle. */
export function Zoom({ name, children }: { name: string; children: ReactNode }) {
  const t = useT(texts);
  const [big, setBig] = useState(false);
  const flip = (e: MouseEvent<HTMLButtonElement>) => {
    const box = e.currentTarget.parentElement!;
    const r = e.currentTarget.getBoundingClientRect();
    // Pressed with the keyboard, it has no place: then the middle.
    const [x, y] = e.detail ? [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] : [0.5, 0];
    flushSync(() => setBig(!big));
    box.scrollTo(x * box.scrollWidth - box.clientWidth / 2, y * box.scrollHeight - box.clientHeight / 2);
  };
  return <div className={`pa-zoom ${big ? 'big' : ''}`}><button type="button" aria-label={t(big ? 'smaller' : 'bigger', { name })} onClick={flip}>{children}</button></div>;
}

/** «school_diploma.pdf»: made by our own scanner (upload.tsx). Its pages can be shown as pictures anywhere, and its name is for the university. */
const SCAN = /^[a-z_]+\.pdf$/;

export function FileView({ url, name, mime, size }: { /** '/documents/7/file' */ url: string; name: string; mime: string; size?: number }) {
  const t = useT(texts);
  const f = useFmt();
  /** `file`: all of it, as it came; `pages`: what is to be seen, unless a reader has to show it. */
  const [shown, show] = useState<{ file: string; pages: string[] | null } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [damaged, setDamaged] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const [way, setWay] = useState({ part: 0, waits: false });
  const pdf = mime === 'application/pdf';
  // Phones open a PDF in their own reader; there is no room for one inside the page.
  const reader = useMedia('(min-width: 900px)') && (navigator as { pdfViewerEnabled?: boolean }).pdfViewerEnabled !== false && !phone;
  const scan = SCAN.test(name);
  const read = !pdf || reader || scan;
  const said = scan ? 'PDF' : name;
  const address = `/api${url}`;
  useEffect(() => {
    if (!read) return;
    const off = new AbortController();
    const urls: string[] = [];
    const keep = (x: Blob) => (urls.push(URL.createObjectURL(x)), urls.at(-1)!);
    show(null);
    setError(null);
    setDamaged(false);
    setDrawn(false);
    setWay({ part: 0, waits: false });
    (async () => {
      const whole = await download(url, (part, waits) => off.signal.aborted || setWay({ part, waits }), off.signal);
      const pages = pdf ? picturesOf(new Uint8Array(await whole.arrayBuffer())) : [];
      if (off.signal.aborted) return;
      const file = keep(whole);
      show({ file, pages: pages && (pdf ? pages.map(keep) : [file]) });
    })().catch((e) => off.signal.aborted || setError(e));
    return () => {
      off.abort();
      urls.forEach((x) => URL.revokeObjectURL(x));
    };
  }, [url, pdf, read]);
  const says = (part: number) => (way.waits ? t('waiting') : part > 0 && part < 1 && t('opening', { n: Math.round(part * 100) }));
  return (
    <div className="stack g12">
      {/* Said at every quarter, not at every number. */}
      <p className="sr" role="status">{read && !shown && !error && says(Math.floor(way.part * 4) / 4)}</p>
      {/* Its place is kept from the start: what stands below does not slip away from under a finger when the picture comes. */}
      <div className={`view ${read && !error && !damaged && (!shown || (shown.pages && !drawn)) ? 'view-soon' : ''}`}>
        {error ? <ErrorLine error={error} />
          : damaged ? <p className="view-wait" role="alert">{t('damaged')}</p>
          : !read || (shown && !shown.pages && !reader) ? <div className="view-pdf"><Icon name="file-pdf" size={56} /><Btn kind="line" href={address}>{t('open')}</Btn></div>
          : !shown ? <div className="view-wait"><Spinner size={32} />{says(way.part)}</div>
          : !shown.pages ? <iframe src={`${shown.file}#navpanes=0&view=FitH`} title={said} />
          : <Zoom key={shown.file} name={said}>{shown.pages.map((x) => <img key={x} src={x} alt="" onLoad={() => setDrawn(true)} onError={() => setDamaged(true)} />)}</Zoom>}
      </div>
      <div className="split">
        <span className="small muted clip">{said}{size ? `, ${f.size(size)}` : ''}</span>
        {/* What is here already is not fetched again. Only on an iPhone: an app on its home screen may refuse to save it from memory. */}
        <Btn kind="quiet" size="s" icon="download-simple" href={((phone || !apple()) && shown?.file) || `${address}?download=1`} download={name}>{t('download')}</Btn>
      </div>
    </div>
  );
}
