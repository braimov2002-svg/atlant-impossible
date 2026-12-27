// Reads the words of a certificate, diploma or transcript on the device itself: the file goes nowhere.
// It gives back plain text; what the text says about a person is for shared/tell.ts, and is shown to be confirmed.
// This file is all a page carries: what reads a PDF or a photo is fetched when the first one is chosen.
import { ReadError } from './error';

export { ReadError, type ReadProblem } from './error';

/** What was read. The lines stand as on the paper; a tab in a line is a wide gap, as between the columns of a table. */
export interface Paper {
  text: string;
  /** `text`: the letters stood in the PDF itself. `photo`: they were recognised from a picture, and any of them may be wrong. */
  way: 'text' | 'photo';
  /** 0 to 100, how sure the recognition is of itself on the whole; 100 for the letters of a PDF. */
  sure: number;
  /** Words of `text` the recognition was not sure of, a number among them must not be taken without asking. */
  doubtful: string[];
  /** Pages of the file, and how many of them gave words (at most PAGES_MAX are looked at, of pictures PHOTOS_MAX). */
  pages: number;
  read: number;
}

/** `load`: the reader itself is on its way (once, up to 2 MB). `read`: page `page` of `pages` is being read. */
export type ReadStep = { step: 'load' } | { step: 'read'; page: number; pages: number };

export interface ReadOptions {
  onStep?: (now: ReadStep) => void;
  /** Stops at once; the promise then ends with ReadError 'stopped'. */
  signal?: AbortSignal;
}

/** A larger file would take the memory of a phone. */
export const READ_MAX = 30 * 1024 * 1024;
export const PAGES_MAX = 12;
export const PHOTOS_MAX = 4;

/** For the file field: what can be read. */
export const READ_ACCEPT = 'application/pdf,image/*';

/** Reads one PDF or picture. It always ends with a Paper that has words in it, or with a ReadError that says why not. */
export async function readPaper(file: Blob, options: ReadOptions = {}): Promise<Paper> {
  const { signal } = options;
  if (signal?.aborted) throw new ReadError('stopped');
  if (file.size > READ_MAX) throw new ReadError('big');
  if (!file.size) throw new ReadError('broken');
  let head: string;
  try {
    // The name and type a phone gives are often wrong. Some programs write a few lines before a PDF begins.
    head = new TextDecoder('latin1').decode(await file.slice(0, 1024).arrayBuffer());
  } catch {
    throw new ReadError('broken'); // taken away meanwhile, or it lies in a cloud that does not answer
  }
  if (signal?.aborted) throw new ReadError('stopped');
  options.onStep?.({ step: 'load' });
  let stop = () => {};
  const stopped = new Promise<never>((_, reject) => signal?.addEventListener('abort', (stop = () => reject(new ReadError('stopped')))));
  try {
    const read = head.includes('%PDF-') ? part(() => import('./pdf')).then((m) => m.readPdf) : part(() => import('./photo')).then((m) => m.readPhoto);
    return await Promise.race([read.then((go) => go(file, options)), stopped]);
  } catch (e) {
    throw e instanceof ReadError ? e : new ReadError('broken', { cause: e });
  } finally {
    signal?.removeEventListener('abort', stop);
  }
}

/** A piece of the app: what does not come is the line, what comes and does not run is an old browser. */
async function part<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (e) {
    throw new ReadError(e instanceof SyntaxError || e instanceof ReferenceError ? 'unsupported' : 'network', { cause: e });
  }
}
