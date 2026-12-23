// Everything we have of a student as one ZIP. It is put together here: the server may not work that long on one answer.
import { tashkentToday } from '../../shared/dates';
import type { Export } from '../../shared/types';
import { api } from '../api';
import { download, give } from '../files';

/** `step` hears which file is on its way, and of how many. */
export async function takeAll(step: (n: number, total: number) => void) {
  const [{ strToU8, zipSync }, all] = await Promise.all([import('fflate'), api<Export>('GET', '/auth/export')]);
  const files = [
    ...all.documents.map((of) => ({ of, path: `/documents/${of.id}/file` })),
    ...all.letters.flatMap((l) => l.files.map((of) => ({ of, path: `/letters/${l.id}/files/${of.id}` }))),
  ];
  const out: Record<string, Uint8Array> = {};
  // One after another: together they may be a hundred megabytes.
  for (const [i, { of, path }] of files.entries()) {
    step(i + 1, files.length);
    // Several may have the same name. The list calls them as they are called here.
    of.name = `${String(i + 1).padStart(2, '0')}_${of.name}`;
    out[of.name] = new Uint8Array(await (await download(path)).arrayBuffer());
  }
  out['ApplyFuture.json'] = strToU8(JSON.stringify(all, null, 2));
  give(new Blob([zipSync(out, { level: 0 }) as BlobPart], { type: 'application/zip' }), `ApplyFuture_${tashkentToday()}.zip`);
}
