// What the app for iPhone and Android adds (apps/applyfuture-mobile/src/bridge.ts); undefined in a browser. Its screens are
// those of the site, but they are inside the app: for them the server is another site, and a session has a key, not a cookie.
export interface Phone {
  platform: 'ios' | 'android';
  version: string;
  /** The server's address, without a slash at the end. */
  site: string;
  /** The phone's own safe (Keychain, Keystore). `mark`: somebody has been in this account here before; `trip`: on the way to Google. */
  get: (name: Kept) => Promise<string | null>;
  set: (name: Kept, value: string | null) => Promise<void>;
  /** A page in the phone's browser, over the app. */
  browse: (url: string) => Promise<void>;
  /** Shows a file in the phone's own reader; `keep`: asks where to put it. True when it was put there. */
  hand: (file: Blob, name: string, keep: boolean) => Promise<boolean>;
  /** The clock and the battery above the page follow the app's theme. */
  look: (theme: 'auto' | 'light' | 'dark') => void;
  /** The first page is drawn, the picture of the start may go. */
  ready: () => void;
  /** A link that opened the app: applyfuture://… or one of the site. */
  onLink: (fn: (url: string) => void) => void;
  /** Files «shared» from another app (Android). */
  onShared: (fn: (files: File[]) => void) => void;
  /** Android's «back»; false when there is nothing to go back to: the app then leaves the screen. */
  onBack: (fn: () => boolean) => void;
}
export type Kept = 'key' | 'mark' | 'trip';
export const phone = typeof window === 'undefined' ? undefined : (window as unknown as { applyFuturePhone?: Phone }).applyFuturePhone;

/** Where the site is, for links that leave this device. */
export const site = () => phone?.site ?? window.location.origin;
/** Where a call goes: '/auth/state' → '/api/auth/state', from the phone app with the server's address before it. */
export const address = (path: string) => `${phone?.site ?? ''}/api${path}`;

let key: Promise<string | null> | undefined;
/** What tells the server who is asking. A browser sends its cookie by itself. */
export async function credentials(path = ''): Promise<Record<string, string>> {
  if (!phone) return {};
  const mine = await (key ??= phone.get('key').catch(() => null));
  const mark = path === '/auth/login' ? await phone.get('mark').catch(() => null) : null;
  return { ...(mine && { authorization: `Bearer ${mine}` }), ...(mark && { 'x-applyfuture-mark': mark }) };
}
/** Somebody has signed in, or out (null). Should the safe fail, the session lasts until the app is closed. */
export async function keepKey(value: string | null, mark?: string) {
  if (!phone) return;
  key = Promise.resolve(value);
  await phone.set('key', value).catch(() => {});
  if (mark) await phone.set('mark', mark).catch(() => {});
}
