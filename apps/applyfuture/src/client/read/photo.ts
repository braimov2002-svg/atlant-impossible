// A photo or a scan: its words are recognised in a worker of its own (photo.worker.ts).
import core from 'tesseract.js-core/tesseract-core-lstm.wasm?url';
import { openPicture } from '../scan';
import eng from './data/eng.traineddata?url';
import rus from './data/rus.traineddata?url';
import { ReadError } from './error';
import type { Paper, ReadOptions } from './index';
import type { Seen } from './lines';
import type { Answer, Ask } from './photo.worker';
import PhotoWorker from './photo.worker?worker';

/** Points on the long side: on an A4 page the letters are then about as high as Tesseract likes them. */
export const LONG = 2200;
/** With less on the page there is nothing to go by. */
const LEAST = { good: 12, sure: 60 };
/** A page that takes longer has no letters on it, only a pattern. */
const PATIENCE = 60_000;
/** The reader holds about a hundred megabytes: it goes when nothing more comes. */
const IDLE = 60_000;

let worker: Worker | undefined;
let idle: ReturnType<typeof setTimeout> | undefined;
let line: Promise<unknown> = Promise.resolve();
const close = () => {
  clearTimeout(idle);
  worker?.terminate();
  worker = undefined;
};

function ask(points: ImageData, signal?: AbortSignal): Promise<Seen> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new ReadError('stopped'));
    if (typeof WebAssembly === 'undefined') return reject(new ReadError('unsupported'));
    clearTimeout(idle);
    const reader = (worker ??= new PhotoWorker());
    const done = (problem?: ReadError) => {
      clearTimeout(clock);
      signal?.removeEventListener('abort', stop);
      reader.onmessage = reader.onerror = null;
      // It cannot be interrupted while it reads.
      if (problem) close();
      else idle = setTimeout(close, IDLE);
      if (problem) reject(problem);
    };
    const stop = () => done(new ReadError('stopped'));
    const clock = setTimeout(() => done(new ReadError('unclear')), PATIENCE);
    signal?.addEventListener('abort', stop);
    reader.onmessage = ({ data }: MessageEvent<Answer>) => {
      if ('problem' in data) return done(new ReadError(data.problem));
      done();
      resolve(data.seen);
    };
    reader.onerror = () => done(new ReadError('network'));
    const { width, height, data } = points;
    const what: Ask = { urls: { core, eng, rus }, width, height, points: data.buffer as ArrayBuffer };
    reader.postMessage(what, [what.points]);
  });
}

/** Recognises the words on a canvas, one page after another also when several files are read at once. */
export function see(canvas: HTMLCanvasElement, signal?: AbortSignal): Promise<Seen> {
  const next = line.then(() => {
    const points = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    canvas.width = 0; // Apple's browsers keep the memory of a canvas for long
    return ask(points, signal);
  });
  line = next.catch(() => {});
  return next;
}

/** Whether there is enough to go by. */
export const readable = (seen: Seen) => seen.good >= LEAST.good && seen.sure >= LEAST.sure;

export async function readPhoto(file: Blob, { onStep, signal }: ReadOptions): Promise<Paper> {
  const img = await openPicture(file).catch((e) => {
    throw new ReadError(file.type.startsWith('image/') ? 'broken' : 'type', { cause: e });
  });
  // A small picture (a certificate cut out of a screen) is made larger as well.
  const k = Math.min(2, LONG / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * k));
  canvas.height = Math.max(1, Math.round(img.height * k));
  const x = canvas.getContext('2d', { willReadFrequently: true })!;
  x.fillStyle = '#fff'; // under a PNG one can see through
  x.fillRect(0, 0, canvas.width, canvas.height);
  x.imageSmoothingQuality = 'high';
  x.drawImage(img, 0, 0, canvas.width, canvas.height);
  img.close();
  onStep?.({ step: 'read', page: 1, pages: 1 });
  const seen = await see(canvas, signal);
  if (!readable(seen)) throw new ReadError('unclear');
  return { text: seen.text, way: 'photo', sure: seen.sure, doubtful: seen.doubtful, pages: 1, read: 1 };
}
