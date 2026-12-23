// Everything the screens know about the server's answers and its errors. Files: files.ts.
import { setClock } from '../shared/dates';
import { address, credentials, keepKey, phone } from './phone';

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

/** No answer came. What was only read is not here; what was sent may have arrived all the same (`tried` in useAction). */
export const offline = (e: unknown) => e instanceof ApiError && e.code === 'network';
/** Nobody can say whether it was done: no answer came, or one that is not about what was asked. */
export const unsure = (e: unknown) => offline(e) || (e instanceof ApiError && e.status >= 500);
/** A page where our answer should be: the wifi of a hotel or a station wants something first, and nothing has reached us. */
export const isPage = (type: string | null | undefined) => !!type?.startsWith('text/html');

/** Fired when the server says the session is over; the app then shows the sign-in page. */
/** With `detail: 'gone'` there is no account to sign in to any more. */
export const SIGNED_OUT = 'apply:signed-out';
/** Fired when the person has to agree to a new privacy text first. */
export const NEEDS_CONSENT = 'apply:consent';

/** What an answer that is no «yes» means: throws the ApiError, and tells the app when the session is over. */
export function fail(status: number, data: Record<string, any>): never {
  // Whoever asks too often gets a code of ours; without one it is Cloudflare, whose limit for the whole day is reached.
  const code = typeof data?.error === 'string' ? data.error : status === 401 ? 'unauthorized' : status === 429 ? 'quota' : 'server_error';
  if (code === 'unauthorized') window.dispatchEvent(new Event(SIGNED_OUT)); // a wrong password has a code of its own
  if (status === 403 && code === 'consent') window.dispatchEvent(new Event(NEEDS_CONSENT));
  throw new ApiError(code, status, data);
}

/** Longer than any answer takes: a line that is dead without saying so must not leave a button turning for ever. */
const PATIENCE = 60_000;

/** Calls /api. Throws ApiError with the server's code; 'network' when there is no answer. */
export async function api<T = any>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
  let res: Response;
  const who = await credentials(path);
  try {
    res = await fetch(address(path), {
      method,
      headers: body === undefined ? who : { ...who, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
      // The browser may keep the list of universities, but asks each time whether it is still right.
      cache: 'no-cache',
      signal: AbortSignal.timeout?.(PATIENCE), // older phones have none
    });
  } catch {
    throw new ApiError('network', 0);
  }
  if (res.ok && isPage(res.headers.get('content-type'))) throw new ApiError('network', 0);
  // Not from an answer that a cache may have kept: it tells the time of another day.
  const at = /no-store/.test(res.headers.get('cache-control') ?? '') && Date.parse(res.headers.get('date') ?? '');
  if (at) setClock(at - Date.now());
  const data = (await res.json().catch(() => {
    // Cut off on the way: what was to be read is as good as not there; what was to be done is done.
    if (res.ok && method === 'GET') throw new ApiError('network', 0);
    return {};
  })) as Record<string, any>;
  if (!res.ok) return fail(res.status, data);
  // In the phone app the key of a new session is in the answer, where a browser gets a cookie.
  if (phone && typeof data.key === 'string') await keepKey(data.key, data.mark);
  if (path === '/auth/logout' || path === '/auth/delete') await keepKey(null);
  return data as T;
}

/** '?q=…&page=2', leaving out what is empty. */
export function qs(params: Record<string, string | number | null | undefined>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== null && v !== undefined && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
}
