// What the Windows / macOS program adds (apps/apply-desktop/preload.cjs); undefined in a browser.
export interface Desktop {
  platform: 'win32' | 'darwin' | 'linux';
  version: string;
  /** Opens the ordinary browser for Google and comes back signed in. */
  google: (next: string) => void;
  /** A notification of the system; a press on it opens `link` in the window. */
  notify: (n: { title: string; body: string; link: string }) => void;
  /** The number on the program's icon. */
  badge: (n: number) => void;
}
export const desktop = typeof window === 'undefined' ? undefined : (window as unknown as { atlantApply?: Desktop }).atlantApply;
