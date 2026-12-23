// Runs before the pages of the site and gives them the phone (apps/applyfuture/src/client/phone.ts). What Capacitor has not
// is in PhonePlugin.java and PhonePlugin.swift.
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor, registerPlugin, SystemBars, SystemBarsStyle, type PluginListenerHandle } from '@capacitor/core';
import { SplashScreen } from '@capacitor/splash-screen';
import type { Phone } from '../../applyfuture/src/client/phone';

/** Set by scripts/www.mjs. */
declare const SITE: string;
declare const VERSION: string;

interface Shared { path: string; name: string; type: string }
interface PhonePlugin {
  get(o: { name: string }): Promise<{ value: string | null }>;
  set(o: { name: string; value: string | null }): Promise<void>;
  /** Puts a piece (base64) at the end of a file; without `path` a new one begins. */
  write(o: { path?: string; name: string; data: string }): Promise<{ path: string }>;
  /** In the phone's reader; fails with «no_reader». */
  open(o: { path: string; type: string }): Promise<void>;
  /** Asks where to put it; `done` is false when somebody thought better of it. */
  save(o: { path: string; name: string; type: string }): Promise<{ done: boolean }>;
  look(o: { theme: string }): Promise<void>;
  addListener(event: 'shared', fn: (o: { files: Shared[] }) => void): Promise<PluginListenerHandle>;
}
const native = registerPlugin<PhonePlugin>('Phone');

/** Files go over in pieces: a paper of 20 MB as one text would be too much for an old phone. Divisible by three, so that the pieces of base64 need no filling. */
const PIECE = 3 * 2 ** 18;
const base64 = (piece: Blob) =>
  new Promise<string>((done, no) => {
    const r = new FileReader();
    r.onload = () => done((r.result as string).split(',')[1] ?? '');
    r.onerror = () => no(r.error);
    r.readAsDataURL(piece);
  });

const STYLE = { auto: SystemBarsStyle.Default, light: SystemBarsStyle.Light, dark: SystemBarsStyle.Dark };

const phone: Phone = {
  platform: Capacitor.getPlatform() as Phone['platform'],
  version: VERSION,
  site: SITE,
  get: async (name) => (await native.get({ name })).value,
  set: (name, value) => native.set({ name, value }),
  // On an iPhone as a card over the page, which stays awake under it and is seen behind it.
  browse: (url) => Browser.open({ url, presentationStyle: innerWidth < 600 ? 'popover' : 'fullscreen' }),
  async hand(file, name, keep) {
    let path: string | undefined;
    for (let at = 0; !path || at < file.size; at += PIECE) ({ path } = await native.write({ path, name, data: await base64(file.slice(at, at + PIECE)) }));
    const type = file.type.split(';')[0] || 'application/octet-stream';
    if (keep) return (await native.save({ path, name, type })).done;
    await native.open({ path, type });
    return false;
  },
  look(theme) {
    void SystemBars.setStyle({ style: STYLE[theme] }).then(() => native.look({ theme }));
  },
  ready: () => void SplashScreen.hide(),
  onLink: (fn) =>
    void App.addListener('appUrlOpen', ({ url }) => {
      // It came from the browser over the app: that has done its work. (There may be none.)
      Browser.close().catch(() => {});
      fn(url);
    }),
  // Not closed for good: opened again, the app is where it was.
  onBack: (fn) => void App.addListener('backButton', () => void (fn() || App.minimizeApp())),
  onShared: (fn) =>
    void native.addListener('shared', async ({ files }) => {
      fn(await Promise.all(files.map(async (f) => new File([await (await fetch(Capacitor.convertFileSrc(f.path))).blob()], f.name, { type: f.type }))));
    }),
};
// In a browser these files are only tried out: there the pages do without the phone.
if (Capacitor.isNativePlatform()) Object.assign(window, { applyFuturePhone: phone });
