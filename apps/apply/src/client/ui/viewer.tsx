// Shows a document: a picture or a PDF, inside the page where the browser can.
import { useEffect, useState } from 'react';
import { ApiError } from '../api';
import { useFmt, useT } from '../context';
import { common } from '../i18n/common';
import { Btn, ErrorLine, Icon, Spinner } from './kit';

/** Phones open a PDF in their own reader; there is no room for one inside the page. */
const inlinePdf = () => window.matchMedia('(min-width: 900px)').matches && (navigator as { pdfViewerEnabled?: boolean }).pdfViewerEnabled !== false;

export function FileView({ url, name, mime, size }: { /** '/documents/7/file' */ url: string; name: string; mime: string; size?: number }) {
  const t = useT(common);
  const f = useFmt();
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const pdf = mime === 'application/pdf';
  const inside = !pdf || inlinePdf();
  const address = `/api${url}`;
  useEffect(() => {
    if (!inside) return;
    let live = true;
    let made = '';
    setSrc(null);
    setError(null);
    fetch(address, { credentials: 'same-origin' })
      .then(async (res) => {
        if (!res.ok) throw new ApiError(res.status === 404 ? 'not_found' : 'server_error', res.status);
        made = URL.createObjectURL(await res.blob());
        if (live) setSrc(made);
        else URL.revokeObjectURL(made);
      })
      .catch((e) => live && setError(e instanceof ApiError ? e : new ApiError('network', 0)));
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [address, inside]);
  return (
    <div className="stack g12">
      <div className="view">
        {error ? <ErrorLine error={error} />
          : !inside ? <div className="view-pdf"><Icon name="file-pdf" size={56} /><b>{name}</b><Btn href={address} icon="arrow-up-right">{t('open')}</Btn></div>
          : !src ? <Spinner size={32} />
          : pdf ? <iframe src={src} title={name} />
          : <img src={src} alt={name} />}
      </div>
      <div className="split">
        <span className="small muted clip">{name}{size ? `, ${f.size(size)}` : ''}</span>
        <Btn kind="quiet" size="s" icon="download-simple" href={`${address}?download=1`} download={name}>{t('download')}</Btn>
      </div>
    </div>
  );
}
