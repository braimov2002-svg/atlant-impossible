// All papers of an application as one ZIP, named so that anybody at the university finds their way.
import { DOC_TYPES, TESTS, type TestKey } from '../../../shared/names';
import type { Item } from '../../../shared/checklist';
import type { AppDetail, DocInfo, StudentDetail } from '../../../shared/types';
import { ApiError, offline } from '../../api';
import { download } from '../../files';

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

/** `items`: each paper once, in the order of the list. `step` hears how many are here. */
export async function zipOf(a: AppDetail, who: StudentDetail, items: Item[], step: (n: number) => void) {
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
  const url = URL.createObjectURL(new Blob([zipSync(out, { level: 0 }) as BlobPart], { type: 'application/zip' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: `${whose}_${latin(a.university.slug)}_${a.term}.zip` });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
