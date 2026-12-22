// Chrome, Edge and Samsung's browser offer to install the site, but only once, soon after it was
// opened and long before anybody asks for it: the offer is kept here for the page /install.
import { useSyncExternalStore } from 'react';
import { phone } from './phone';

interface Offer extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
/** `done`: installed just now, from this page or from the browser's own menu. */
let now: { offer: Offer | null; done: boolean } = { offer: null, done: false };
const watchers = new Set<() => void>();
const keep = (next: typeof now) => {
  now = next;
  watchers.forEach((fn) => fn());
};

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    keep({ offer: e as Offer, done: false });
  });
  window.addEventListener('appinstalled', () => keep({ offer: null, done: true }));
}

export const useOffer = () => useSyncExternalStore((fn) => (watchers.add(fn), () => void watchers.delete(fn)), () => now);

/** Opens the browser's own question. An offer is good for one: the browser makes a new one when it was turned down. */
export async function install() {
  const { offer } = now;
  if (!offer) return;
  // A browser that does not keep its offer counts as turned down: the page then shows the other way.
  const done = await offer.prompt().then(() => offer.userChoice).then((c) => c.outcome === 'accepted', () => false);
  if (now.offer === offer) keep({ offer: null, done });
}

/** Opened from its icon, without a browser around it: an installed site, or the app for iPhone and Android. */
export const inApp = () => !!phone || window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
