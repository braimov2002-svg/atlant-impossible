// A PDF: the letters that stand in it, and where there are none (a scan) the pages as pictures.
// PDF.js (Mozilla, Apache-2.0), the build for older browsers.
import { getDocument, PDFWorker, Util, type PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import PdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker';
import openjpeg from 'pdfjs-dist/wasm/openjpeg.wasm?url';
import { ReadError } from './error';
import { PAGES_MAX, PHOTOS_MAX, type Paper, type ReadOptions } from './index';
import { legible, lost, type Seen } from './lines';
import { textOf } from './pdf-text';

/** Pictures some scanners write need a decoder of their own; for the others PDF.js has one inside. */
class Decoders {
  async fetch({ filename }: { filename: string }) {
    if (filename !== 'openjpeg.wasm') throw new Error(filename);
    const res = await fetch(openjpeg);
    if (!res.ok || res.headers.get('content-type')?.startsWith('text/html')) throw new Error(filename);
    return new Uint8Array(await res.arrayBuffer());
  }
}

let line: Promise<unknown> = Promise.resolve();

/** One file after another: PDF.js counts the pages of all open files in one place. */
export function readPdf(file: Blob, options: ReadOptions): Promise<Paper> {
  const next = line.then(() => read(file, options));
  line = next.catch(() => {});
  return next;
}

async function read(file: Blob, { onStep, signal }: ReadOptions): Promise<Paper> {
  if (signal?.aborted) throw new ReadError('stopped');
  const data = new Uint8Array(await file.arrayBuffer());
  const port = new PdfWorker();
  const worker = PDFWorker.create({ port });
  const loading = getDocument({ data, worker, WasmFactory: Decoders, isEvalSupported: false, enableXfa: false, verbosity: 0 });
  let stop = () => {};
  const stopped = new Promise<never>((_, reject) => {
    stop = () => reject(new ReadError('stopped'));
    signal?.addEventListener('abort', stop);
    // Its script did not come: PDF.js would wait for ever.
    port.addEventListener('error', () => reject(new ReadError('network')));
  });
  const or = <T>(work: Promise<T>) => Promise.race([work, stopped]);
  stopped.catch(() => {});
  try {
    const pdf = await or(loading.promise);
    const pages = pdf.numPages;
    const texts: string[] = [];
    const seen: Seen[] = [];
    let photos = 0;
    let done = 0;
    for (let page = 1; page <= Math.min(pages, PAGES_MAX); page++) {
      onStep?.({ step: 'read', page, pages: Math.min(pages, PAGES_MAX) });
      const p = await or(pdf.getPage(page));
      const text = textOf(await or(p.getTextContent()), p.getViewport({ scale: 1 }).transform, Util.transform);
      if (legible(text)) {
        texts.push(text);
        done++;
      } else if (photos < PHOTOS_MAX) {
        const { see, readable, LONG } = await photo();
        const got = await see(await or(draw(p, LONG)), signal);
        photos++;
        // A few words the PDF itself has (a name in a form) are sure, those in the picture come after them.
        const words = lost(text) ? [] : [text];
        if (readable(got)) {
          seen.push(got);
          words.push(got.text);
        }
        const all = words.filter(Boolean).join('\n');
        if (all) {
          texts.push(all);
          done++;
        }
      }
      p.cleanup();
    }
    if (!texts.length) throw new ReadError('unclear');
    return {
      text: texts.join('\n'),
      way: seen.length ? 'photo' : 'text',
      sure: Math.min(100, ...seen.map((s) => s.sure)),
      doubtful: [...new Set(seen.flatMap((s) => s.doubtful))],
      pages,
      read: done,
    };
  } catch (e) {
    if (e instanceof ReadError) throw e;
    throw new ReadError((e as Error)?.name === 'PasswordException' ? 'locked' : 'broken', { cause: e });
  } finally {
    signal?.removeEventListener('abort', stop);
    void loading.destroy().catch(() => {}).finally(() => port.terminate());
  }
}

const photo = () =>
  import('./photo').catch((e) => {
    throw new ReadError('network', { cause: e });
  });

async function draw(page: PDFPageProxy, long: number): Promise<HTMLCanvasElement> {
  const { width, height } = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(6, long / Math.max(width, height)) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  await page.render({ canvas, viewport }).promise;
  return canvas;
}
