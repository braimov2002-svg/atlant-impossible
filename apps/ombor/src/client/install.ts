// Home-screen install: Chrome/Edge/Android hand us an install prompt that we show as our own button.
// iPhone/iPad have no prompt, so they get a hint to use Share → Add to Home Screen.

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<unknown> };

let deferred: PromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((f) => f());

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferred = e as PromptEvent;
  notify();
});
window.addEventListener('appinstalled', () => {
  deferred = null;
  notify();
});

export const onInstallChange = (f: () => void) => {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
};

export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent);

export const canInstall = () => deferred !== null;

export async function promptInstall() {
  if (!deferred) return;
  const e = deferred;
  await e.prompt();
  await e.userChoice;
  deferred = null;
  notify();
}
