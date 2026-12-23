// Files on their way, piece by piece. What has arrived is not sent or fetched again: when the
// connection breaks, and also when somebody presses «try again», it goes on where it stopped.
// The other end: server/routes/files.ts.
import { FILE_PART } from '../shared/limits';
import { ApiError, fail, isPage, offline } from './api';
import { address, credentials } from './phone';

/** Seconds to wait before another try, longer after each one in a row that came to nothing. */
const WAITS = [1, 2, 4, 8, 16, 20, 20];
/** Pieces that are on their way at the same time. */
const LANES = 3;
/** When nothing has moved for so long, the connection is dead, whatever the browser thinks. */
const SILENCE = 30_000;

/** Hears how far it is, 0 to 1, and whether it is waiting for the connection to come back. */
export type OnProgress = (part: number, waits: boolean) => void;

interface Call {
  method: 'GET' | 'POST' | 'PUT';
  path: string;
  body?: Blob | string;
  headers?: Record<string, string>;
  moved?: (bytes: number) => void;
  signal: AbortSignal;
}

async function call(o: Call): Promise<XMLHttpRequest> {
  const who = await credentials();
  return new Promise((resolve, reject) => {
    if (o.signal.aborted) return reject(new ApiError('stopped', 0));
    // fetch cannot tell how much has gone yet.
    const x = new XMLHttpRequest();
    x.open(o.method, address(o.path));
    x.responseType = 'blob';
    for (const [k, v] of Object.entries({ ...who, ...o.headers })) x.setRequestHeader(k, v);
    const stop = () => x.abort();
    let clock = setTimeout(stop, SILENCE);
    const heard = (e?: ProgressEvent) => {
      clearTimeout(clock);
      clock = setTimeout(stop, SILENCE);
      if (e) o.moved?.(e.loaded);
    };
    if (o.body) x.upload.onprogress = heard;
    else x.onprogress = heard;
    x.onloadend = async () => {
      clearTimeout(clock);
      o.signal.removeEventListener('abort', stop);
      const fine = x.status >= 200 && x.status < 300;
      const page = fine && isPage(x.getResponseHeader('content-type'));
      if (fine && !page) return resolve(x);
      try {
        if (!x.status || page) throw new ApiError(o.signal.aborted ? 'stopped' : 'network', 0);
        fail(x.status, await words(x), o.path);
      } catch (e) {
        reject(e);
      }
    };
    o.signal.addEventListener('abort', stop);
    x.send(o.body);
  });
}
/** What the answer says; one that is not JSON has nothing to tell. */
const words = async (x: XMLHttpRequest) => (x.response as Blob).text().then(JSON.parse).catch(() => ({}));

/** Until it is worth another try: at once when the browser says that the connection is back. */
const pause = (seconds: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const done = () => {
      clearTimeout(clock);
      window.removeEventListener('online', done);
      signal.removeEventListener('abort', done);
      signal.aborted ? reject(new ApiError('stopped', 0)) : resolve();
    };
    const clock = setTimeout(done, seconds * 1000);
    window.addEventListener('online', done);
    signal.addEventListener('abort', done);
    if (signal.aborted) done();
  });

/** Tries again what the connection broke, and twice what the server stumbled over. */
async function insist<T>(signal: AbortSignal, lost: () => void, work: () => Promise<T>): Promise<T> {
  for (let n = 0; ; n++) {
    try {
      return await work();
    } catch (e) {
      const broken = offline(e);
      if (n >= (broken ? WAITS.length : e instanceof ApiError && e.code === 'server_error' ? 2 : 0)) throw e;
      if (broken) lost();
      await pause(WAITS[n], signal);
    }
  }
}

/** The pieces of a file of so many bytes: where each begins, and how long it is. */
const cut = (size: number) => Array.from({ length: Math.max(1, Math.ceil(size / FILE_PART)) }, (_, seq) => ({ seq, from: seq * FILE_PART, size: Math.min(FILE_PART, size - seq * FILE_PART) }));
type Piece = ReturnType<typeof cut>[number];

/**
 * A few pieces at a time. `one` hears how much of its piece has moved; the first piece that
 * cannot be brought over stops the others.
 */
async function carry(pieces: Piece[], tell: (bytes: number, waits: boolean) => void, signal: AbortSignal, one: (p: Piece, moved: (bytes: number) => void, signal: AbortSignal) => Promise<void>) {
  const off = new AbortController();
  const stop = () => off.abort();
  signal.addEventListener('abort', stop);
  if (signal.aborted) stop();
  const moved = new Map<Piece, number>();
  const told = (waits: boolean) => tell([...moved.values()].reduce((sum, n) => sum + n, 0), waits);
  const line = pieces.values();
  try {
    await Promise.all(Array.from({ length: LANES }, async () => {
      for (const p of line) {
        await insist(off.signal, () => { moved.delete(p); told(true); }, () => one(p, (n) => { moved.set(p, Math.min(n, p.size)); told(false); }, off.signal));
        moved.set(p, p.size);
        told(false);
      }
    }));
  } finally {
    stop();
    signal.removeEventListener('abort', stop);
  }
}

/** What the server has of a file that is still waiting for its form. */
const sent = new WeakMap<Blob, { id: number; there: Set<number> }>();

/** Sends a file ahead of its form and answers its number. */
async function ahead(file: Blob, tell: (bytes: number, waits: boolean) => void, signal: AbortSignal): Promise<number> {
  const pieces = cut(file.size);
  const put = (method: 'POST' | 'PUT', path: string, p: Piece, moved: (bytes: number) => void, stop: AbortSignal, headers?: Call['headers']) =>
    call({ method, path, headers, body: file.slice(p.from, p.from + p.size), moved, signal: stop });
  if (!sent.has(file)) {
    const headers = { 'x-name': encodeURIComponent(file instanceof File ? file.name : ''), 'x-size': String(file.size) };
    await carry([pieces[0]], tell, signal, async (p, moved, stop) => {
      const { id } = await words(await put('POST', '/files', p, moved, stop, headers));
      sent.set(file, { id, there: new Set([0]) });
    });
  }
  const { id, there } = sent.get(file)!;
  const before = pieces.reduce((sum, p) => sum + (there.has(p.seq) ? p.size : 0), 0);
  tell(before, false);
  await carry(pieces.filter((p) => !there.has(p.seq)), (n, waits) => tell(before + n, waits), signal, async (p, moved, stop) => {
    await put('PUT', `/files/${id}/${p.seq}`, p, moved, stop);
    there.add(p.seq);
  });
  return id;
}

/**
 * Sends a form with files; it carries their numbers. It hears 1 when all of them are there and
 * only the form is still on its way.
 */
export async function upload<T = any>(path: string, fields: Record<string, string | number | Blob | Blob[] | undefined>, onProgress?: OnProgress, signal = new AbortController().signal): Promise<T> {
  const files = Object.values(fields).flat().filter((x) => x instanceof Blob);
  const total = files.reduce((sum, x) => sum + x.size, 0) || 1;
  const forget = () => files.forEach((x) => sent.delete(x));
  for (let n = 0; ; n++) {
    try {
      const ids = new Map<unknown, number>();
      let before = 0;
      for (const x of files) {
        ids.set(x, await ahead(x, (bytes, waits) => onProgress?.(Math.min(0.99, (before + bytes) / total), waits), signal));
        before += x.size;
      }
      const number = (x: unknown) => ids.get(x) ?? x;
      const body = JSON.stringify(Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, Array.isArray(v) ? v.map(number) : number(v)])));
      const moved = () => onProgress?.(1, false);
      const post = () => call({ method: 'POST', path, body, headers: { 'content-type': 'application/json' }, moved, signal });
      moved();
      // By the numbers of its files the server knows a form that comes twice; one without files goes only once.
      const answer = await words(await (files.length ? insist(signal, () => onProgress?.(1, true), post) : post()));
      forget();
      return answer;
    } catch (e) {
      // They have waited so long for the form that the server has cleared them away.
      if (n || !(e instanceof ApiError && e.code === 'file_gone')) throw e;
      forget();
    }
  }
}

/** Fetches a file: '/documents/7/file'. */
export async function download(path: string, onProgress?: OnProgress, signal = new AbortController().signal): Promise<File> {
  const got: Blob[] = [];
  let size = 0;
  let type = '';
  let name = '';
  const get = async (p: Piece, moved: (bytes: number) => void, stop: AbortSignal) => {
    const x = await call({ method: 'GET', path, headers: { range: `bytes=${p.from}-${p.from + p.size - 1}` }, moved, signal: stop });
    got[p.seq] = x.response;
    // 'bytes 0-524287/1258291'; without it the whole file has come.
    size = Number(x.getResponseHeader('content-range')?.split('/')[1]) || got[p.seq].size;
    type = x.getResponseHeader('content-type') ?? '';
    name = decodeURIComponent(/filename\*=UTF-8''([^;]+)/.exec(x.getResponseHeader('content-disposition') ?? '')?.[1] ?? '');
  };
  await carry([{ seq: 0, from: 0, size: FILE_PART }], (_, waits) => onProgress?.(size && got[0].size / size, waits), signal, get);
  await carry(cut(size).filter((p) => p.from >= got[0].size), (n, waits) => onProgress?.((got[0].size + n) / size, waits), signal, get);
  return new File(got, name, { type });
}

/** Hands over a file that was made here: a browser saves it, the phone app takes the click for itself (phone-app.tsx). */
export function give(file: Blob, name: string) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: name, hidden: true });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
