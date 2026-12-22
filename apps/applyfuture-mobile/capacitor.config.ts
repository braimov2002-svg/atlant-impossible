import type { CapacitorConfig } from '@capacitor/cli';

// The server of the tests stands on this computer and has no certificate: then the pages must not be https either.
const plain = process.env.APPLY_SITE?.startsWith('http://');

const config: CapacitorConfig = {
  appId: 'com.applyfuture.app',
  appName: 'ApplyFuture',
  webDir: 'www',
  // Letters of the interface may be made bigger with two fingers, as in a browser.
  zoomEnabled: true,
  server: { androidScheme: plain ? 'http' : 'https', cleartext: plain, errorPath: 'old.html' },
  // The oldest browser the pages are built for: vite.config.ts of the site.
  android: { path: 'android', minWebViewVersion: 105, webContentsDebuggingEnabled: !!plain },
  ios: { path: 'ios', webContentsDebuggingEnabled: !!plain, allowsLinkPreview: false },
  plugins: {
    // It stays until the first page is drawn (bridge.ts, ready); the time is for a page that never comes.
    SplashScreen: { launchAutoHide: true, launchShowDuration: 8000, launchFadeOutDuration: 200 },
    SystemBars: { initialViewportFitValueHint: 'cover' },
  },
};
export default config;
