// Notifications on the lock screen of this device (Web Push).
import { api, offline } from './api';

export type PushState = 'off' | 'on' | 'denied' | 'none';
const can = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** none: this browser cannot; denied: the person said no in the browser's own question. */
export async function pushState(): Promise<PushState> {
  if (!can()) return 'none';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ? 'on' : 'off';
}
const bytes = (b64: string) => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export async function pushStart(key: string): Promise<PushState> {
  if (!can()) return 'none';
  if ((await Notification.requestPermission()) !== 'granted') return Notification.permission === 'denied' ? 'denied' : 'off';
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
  await api('POST', '/push', { endpoint: sub.endpoint });
  return 'on';
}
/** Nobody is signed in: the server may have forgotten this device, so it is told again after the next sign-in. */
export const pushForget = () => {
  try {
    localStorage.removeItem('apply_push');
  } catch {
    // A browser that keeps nothing has nothing to forget.
  }
};
/** After signing in: a device somebody else left without signing out now belongs to this person. */
export async function pushAgain(userId: number) {
  if (!can() || Notification.permission !== 'granted' || localStorage.getItem('apply_push') === String(userId)) return;
  const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  if (!sub) return;
  await api('POST', '/push', { endpoint: sub.endpoint });
  localStorage.setItem('apply_push', String(userId));
}
/** Also before signing out: the next person on this device must not get these. Fails only when the server cannot be reached. */
export async function pushStop() {
  if (!can()) return;
  const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  if (!sub) return;
  await api('DELETE', '/push', { endpoint: sub.endpoint }).catch((e) => {
    if (offline(e)) throw e;
  });
  pushForget();
  await sub.unsubscribe();
}
