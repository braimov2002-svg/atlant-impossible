// What the Windows / macOS program adds (apps/applyfuture-desktop/preload.cjs); undefined in a browser.
import type { Lang } from '../shared/names';
import type { Theme } from './context';

export interface Desktop {
  platform: 'win32' | 'darwin' | 'linux';
  version: string;
  /** Opens the ordinary browser for Google and comes back signed in. */
  google: (next: string) => void;
  /** A notification of the system; a press on it brings the window forward and calls onOpen. */
  notify: (n: { title: string; body: string; link: string }) => void;
  /** The number on the program's icon. */
  badge: (n: number) => void;
  /** The program's menu, questions and title bar follow the app's language and theme. */
  look: (l: { lang: Lang; theme: Theme }) => void;
  onOpen: (fn: (link: string) => void) => void;
}
export const desktop = typeof window === 'undefined' ? undefined : (window as unknown as { applyFuture?: Desktop }).applyFuture;

/** The newest program there is (apps/applyfuture-desktop/package.json); an older one is told so on /install. */
export const NEWEST = '1.0.0';
export const outdated = () => !!desktop && desktop.version.localeCompare(NEWEST, 'en', { numeric: true }) < 0;
