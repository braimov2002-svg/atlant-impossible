// Shows a document: a picture or a PDF, inside the page where the browser can.
import { useCallback, useEffect, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { ApiError } from '../api';
import { useFmt, useT } from '../context';
import { dict } from '../i18n';
import { picturesOf } from '../scan';
import { Btn, ErrorLine, Icon, Spinner } from './kit';
import '../css/papers.css';

const texts = dict({
  bigger: ['{name}: kattalashtirish', '{name}: увеличить', '{name}: enlarge'],
  smaller: ['{name}: kichraytirish', '{name}: уменьшить', '{name}: make smaller'],
});

export function useMedia(query: string) {
  const watch = useCallback((fn: () => void) => {
    const m = window.matchMedia(query);
    m.addEventListener('change', fn);
    return () => m.removeEventListener('change', fn);
  }, [query]);
  return useSyncExternalStore(watch, () => window.matchMedia(query).matches);
}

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

/** What our own scanner makes is named after the paper (upload.tsx); its pages can be shown as pictures anywhere. */
const SCAN = /^[a-z_]+\.pdf$/;

export function FileView({ url, name, mime, size }: { /** '/documents/7/file' */ url: string; name: string; mime: string; size?: number }) {
  const t = useT(texts);
  const f = useFmt();
  const [shown, show] = useState<{ urls: string[]; pdf: boolean } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const pdf = mime === 'application/pdf';
  // Phones open a PDF in their own reader; there is no room for one inside the page.
  const reader = useMedia('(min-width: 900px)') && (navigator as { pdfViewerEnabled?: boolean }).pdfViewerEnabled !== false;
  const read = !pdf || reader || SCAN.test(name);
  const address = `/api${url}`;
  useEffect(() => {
    if (!read) return;
    let live = true;
    let urls: string[] = [];
    show(null);
    setError(null);
    (async () => {
      const res = await fetch(address, { credentials: 'same-origin' });
      if (!res.ok) throw new ApiError(res.status === 404 ? 'not_found' : 'server_error', res.status);
      const file = await res.blob();
      const pages = pdf ? picturesOf(new Uint8Array(await file.arrayBuffer())) : null;
      if (!live) return;
      urls = (pages ?? [file]).map((x) => URL.createObjectURL(x));
      show({ urls, pdf: pdf && !pages });
    })().catch((e) => live && setError(e instanceof ApiError ? e : new ApiError('network', 0)));
    return () => {
      live = false;
      urls.forEach((x) => URL.revokeObjectURL(x));
    };
  }, [address, pdf, read]);
  return (
    <div className="stack g12">
      <div className="view">
        {error ? <ErrorLine error={error} />
          : !read || (shown?.pdf && !reader) ? <div className="view-pdf"><Icon name="file-pdf" size={56} /><Btn kind="line" href={address}>{t('open')}</Btn></div>
          : !shown ? <Spinner size={32} />
          : shown.pdf ? <iframe src={`${shown.urls[0]}#navpanes=0&view=FitH`} title={name} />
          : <Zoom key={shown.urls[0]} name={name}>{shown.urls.map((x) => <img key={x} src={x} alt="" />)}</Zoom>}
      </div>
      <div className="split">
        <span className="small muted clip">{name}{size ? `, ${f.size(size)}` : ''}</span>
        <Btn kind="quiet" size="s" icon="download-simple" href={`${address}?download=1`} download={name}>{t('download')}</Btn>
      </div>
    </div>
  );
}
