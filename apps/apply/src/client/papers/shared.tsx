// Files that came without saying which paper they are: sent from another app («Ulashish» on
// Android, left in a cache by public/sw.js) or dropped on the page.
import { useEffect, useState } from 'react';
import type { Part } from '../../shared/checklist';
import type { DocType } from '../../shared/names';
import type { DocInfo, Needed } from '../../shared/types';
import { useFmt, useT } from '../context';
import { papers } from '../i18n/papers';
import { Sheet } from '../ui/float';
import { Btn, Icon } from '../ui/kit';
import { Which } from './add';

const BOX = 'apply-shared';
export interface Came { key: string; file: File }

export async function readShared(): Promise<Came[]> {
  if (!('caches' in window)) return [];
  const box = await caches.open(BOX);
  return Promise.all((await box.keys()).map(async (key) => {
    const res = (await box.match(key))!;
    const type = res.headers.get('content-type') ?? '';
    return { key: key.url, file: new File([await res.blob()], decodeURIComponent(res.headers.get('x-name') ?? 'fayl'), { type }) };
  }));
}
/** Without `keys` everything goes. */
export async function forgetShared(keys?: string[]) {
  if (!('caches' in window)) return;
  const box = await caches.open(BOX);
  for (const key of keys ?? (await box.keys())) await box.delete(key);
}

const isPicture = (x: Came) => x.file.type.startsWith('image/');

export function Arrived({ came, docs, items, open, today, onNeed, onPick, onAdd, onClose }: {
  came: Came[];
  docs: DocInfo[];
  items: Needed[];
  open: Needed[];
  today: string;
  onNeed: (i: Needed, files: Came[]) => void;
  onPick: (type: DocType, part: Part, files: Came[]) => void;
  onAdd: () => void;
  onClose: () => void;
}) {
  const t = useT(papers);
  const f = useFmt();
  // Several photos are most likely the pages of one paper; a PDF is a paper of its own.
  const [on, setOn] = useState(() => (came.some(isPicture) ? came.filter(isPicture) : came.slice(0, 1)).map((x) => x.key));
  if (!came.length) {
    return <Sheet title={t('arrived_none')} onClose={onClose} foot={<Btn onClick={onAdd}>{t('arrived_choose')}</Btn>}><p>{t('arrived_none_text')}</p></Sheet>;
  }
  const chosen = came.filter((x) => on.includes(x.key));
  const flip = (x: Came) => setOn((on.includes(x.key) ? chosen.filter((o) => o !== x) : isPicture(x) ? [...chosen.filter(isPicture), x] : [x]).map((o) => o.key));
  const words = (x: Came) => <><Thumb file={x.file} /><span className="row-main"><span className="row-title">{x.file.name}</span><span className="row-sub">{f.size(x.file.size)}</span></span></>;
  return (
    <Which
      title={t('arrived')} docs={docs} items={items} open={open} today={today} wait={!chosen.length} onClose={onClose}
      onPick={(type, part) => onPick(type, part, chosen)} onNeed={(i) => onNeed(i, chosen)}
      head={came.length === 1 ? <div className="row pa-came">{words(came[0])}</div> : (
        <section className="stack g8">
          <p>{t('arrived_pages')}</p>
          <div className="rows">{came.map((x) => <label key={x.key} className="row tick pa-came"><input type="checkbox" checked={on.includes(x.key)} onChange={() => flip(x)} />{words(x)}</label>)}</div>
          {!chosen.length && <p className="field-error" role="alert"><Icon name="warning-circle/fill" size={18} />{t('arrived_tick')}</p>}
        </section>
      )}
    />
  );
}

function Thumb({ file }: { file: File }) {
  const [url, setUrl] = useState('');
  const picture = file.type.startsWith('image/');
  useEffect(() => {
    if (!picture) return;
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file, picture]);
  return <span className="pa-thumb">{url ? <img src={url} alt="" onError={() => setUrl('')} /> : <Icon name={picture ? 'file-image' : 'file-pdf'} size={30} />}</span>;
}
