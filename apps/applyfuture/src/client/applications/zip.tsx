// All papers of an application as one ZIP, named so that anybody at the university finds their way.
import { useState } from 'react';
import type { Item } from '../../shared/checklist';
import { DOC_TYPES, TESTS, type TestKey } from '../../shared/names';
import type { AppDetail, DocInfo, StudentDetail } from '../../shared/types';
import { ApiError, offline } from '../api';
import { useT } from '../context';
import { useAction } from '../data';
import { download, give } from '../files';
import { typing } from '../i18n/typing';
import { Btn, ErrorLine, Icon, type BtnProps } from '../ui/kit';

const EXT: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
/** Latin letters and digits only: other letters do not survive every system. */
const latin = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f'`‘’ʻʼ]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

const nameOf = ({ person: p }: StudentDetail['profile'], name: string) => latin(`${p.surname} ${p.given}`) || latin(name) || 'student';

/** 03_School_leaving_certificate_apostille_KARIMOVA_MALIKA */
function fileName(i: Item, n: number, doc: DocInfo | undefined, whose: string) {
  const exam = i.type === 'language_cert' && doc?.about ? TESTS[doc.about as TestKey]?.name : '';
  const own = i.type === 'other' ? latin(doc?.title ?? '') : '';
  const what = exam ? `${latin(exam)}_certificate` : own || latin(DOC_TYPES[i.type].names[2]);
  return [String(n).padStart(2, '0'), what, i.part === 'main' ? '' : i.part, i.part === 'translation' ? doc?.lang : '', whose].filter(Boolean).join('_');
}

/** Each paper once, in the order of the list: one may stand at two lines. */
export function papersOf(items: Item[]) {
  const seen = new Set<number>();
  return items.filter((i) => i.doc_id !== null && !seen.has(i.doc_id) && seen.add(i.doc_id));
}

/** Whose papers they are. */
type Whose = Pick<StudentDetail, 'name' | 'profile' | 'documents'>;
/** `items`: each paper once, in the order of the list. `step` hears how many are here. */
async function zipOf(a: AppDetail, who: Whose, items: Item[], step: (n: number) => void) {
  const { zipSync } = await import('fflate');
  const whose = nameOf(who.profile, who.name);
  const out: Record<string, Uint8Array> = {};
  // One after another: together they may be a hundred megabytes.
  for (const [n, i] of items.entries()) {
    step(n);
    const file = await download(`/documents/${i.doc_id}/file`).catch((e) => {
      throw new ApiError(offline(e) ? 'network' : 'zip_file', 0, { item: i });
    });
    out[`${fileName(i, n + 1, who.documents.find((d) => d.id === i.doc_id), whose)}.${EXT[file.type] ?? 'pdf'}`] = new Uint8Array(await file.arrayBuffer());
  }
  // Scans are packed already; doing it again only takes time.
  give(new Blob([zipSync(out, { level: 0 }) as BlobPart], { type: 'application/zip' }), `${whose}_${latin(a.university.slug)}_${a.term}.zip`);
}

/** The button for it, and what to say when it did not work; `name` calls a paper as the page around does. */
export function useZip(a: AppDetail, who: Whose | undefined, name: (i: Item) => string) {
  const t = useT(typing);
  const { busy, error, run } = useAction();
  const [n, setN] = useState(0);
  const here = papersOf(a.items);
  // Which paper it was says more than that something went wrong.
  const failed = error instanceof ApiError && error.code === 'zip_file' && t('zip_failed', { doc: name(error.data.item as Item) });
  return {
    button: (look: Pick<BtnProps, 'kind' | 'size'>) => here.length > 0 && <Btn {...look} icon="download-simple" busy={busy} disabled={!who} onClick={() => void (who && run(() => zipOf(a, who, here, setN)))}>{busy ? t('zip_busy', { n: n + 1, total: here.length }) : t('zip')}</Btn>,
    failed: failed ? <p className="field-error" role="alert"><Icon name="warning-circle/fill" size={18} />{failed}</p> : <ErrorLine error={error} />,
  };
}
