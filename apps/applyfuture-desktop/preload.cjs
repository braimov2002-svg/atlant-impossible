// What the site can ask of the program; described in apps/applyfuture/src/client/desktop.ts.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('applyFuture', {
  platform: process.platform,
  version: process.argv.find((a) => a.startsWith('--apply-version='))?.slice(16) ?? '',
  google: (next) => ipcRenderer.send('google', next),
  notify: (n) => ipcRenderer.send('notify', n),
  badge: (n) => ipcRenderer.send('badge', n),
  look: (l) => ipcRenderer.send('look', l),
  onOpen: (fn) => {
    ipcRenderer.removeAllListeners('open');
    ipcRenderer.on('open', (_e, link) => fn(link));
  },
});
