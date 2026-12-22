// Everything the screens know about the server's address, errors and uploads.

export class ApiError extends Error {
  constructor(
    public code: string,
    public status: number,
    /** The rest of the answer: { blocks: […] }, { id: 7 }, … */
    public data: Record<string, any> = {},
  ) {
    super(code);
  }
}

/** The server was not reached: nothing has happened there. */
export const offline = (e: unknown) => e instanceof ApiError && e.code === 'network';

/** Fired when the server says the session is over; the app then shows the sign-in page. */
export const SIGNED_OUT = 'apply:signed-out';
/** Fired when the person has to agree to a new privacy text first. */
export const NEEDS_CONSENT = 'apply:consent';

function fail(status: number, data: Record<string, any>, path: string): never {
  const code = typeof data?.error === 'string' ? data.error : status === 401 ? 'unauthorized' : status === 429 ? 'too_many' : 'server_error';
  if (status === 401 && !path.startsWith('/auth/')) window.dispatchEvent(new Event(SIGNED_OUT));
  if (status === 403 && code === 'consent') window.dispatchEvent(new Event(NEEDS_CONSENT));
  throw new ApiError(code, status, data);
}

/** Calls /api. Throws ApiError with the server's code; 'network' when there is no answer. */
export async function api<T = any>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
      // The browser may keep the list of universities, but asks each time whether it is still right.
      cache: 'no-cache',
    });
  } catch {
    throw new ApiError('network', 0);
  }
  const data = (await res.json().catch(() => {
    // Cut off on the way: what was to be read is as good as not there; what was to be done is done.
    if (res.ok && method === 'GET') throw new ApiError('network', 0);
    return {};
  })) as Record<string, any>;
  return res.ok ? (data as T) : fail(res.status, data, path);
}

/** Sends a form with files; `onProgress` hears a number from 0 to 1, `signal` stops it. */
export function upload<T = any>(path: string, fields: Record<string, string | number | Blob | Blob[] | undefined>, onProgress?: (part: number) => void, signal?: AbortSignal): Promise<T> {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined) continue;
    for (const x of Array.isArray(v) ? v : [v]) x instanceof Blob ? form.append(k, x, x instanceof File ? x.name : 'file') : form.append(k, String(x));
  }
  return new Promise((resolve, reject) => {
    // fetch cannot tell how much has been sent yet.
    const x = new XMLHttpRequest();
    x.open('POST', `/api${path}`);
    x.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    x.onerror = () => reject(new ApiError('network', 0));
    x.onabort = () => reject(new ApiError('stopped', 0));
    signal?.addEventListener('abort', () => x.abort());
    x.onload = () => {
      let data: any = {};
      try {
        data = JSON.parse(x.responseText);
      } catch {
        // An answer that is not JSON has nothing to tell.
      }
      if (x.status >= 200 && x.status < 300) return resolve(data);
      try {
        fail(x.status, data, path);
      } catch (e) {
        reject(e);
      }
    };
    x.send(form);
  });
}

/** '?q=…&page=2', leaving out what is empty. */
export function qs(params: Record<string, string | number | null | undefined>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== null && v !== undefined && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
}
