// Atlant YMM for Windows and macOS: a window that opens the fuel and oils site.
// All screens, data and updates come from the site; this program only
// gives it an icon, its own window and a remembered sign-in.
const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('node:path');

const SITE = 'https://dizel.braimov2002.workers.dev/';
const HOST = new URL(SITE).host;

let win = null;

function open() {
  win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 380,
    minHeight: 560,
    backgroundColor: '#ffffff',
    title: "Atlant Construction — Yoqilg'i-moylash materiallari",
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });

  // Links to other sites open in the normal browser, never inside this window.
  const ours = (url) => {
    try {
      return new URL(url).host === HOST;
    } catch {
      return false;
    }
  };
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (ours(url)) return { action: 'allow' }; // e.g. an attached invoice photo
    if (/^https?:/.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!ours(url)) {
      event.preventDefault();
      if (/^https?:/.test(url)) void shell.openExternal(url);
    }
  });

  // No internet: say so, with a button to try again.
  win.webContents.on('did-fail-load', (_e, code, _desc, url, isMainFrame) => {
    if (isMainFrame && code !== -3 && url.startsWith(SITE)) void win.loadFile(path.join(__dirname, 'offline.html'));
  });

  void win.loadURL(SITE);
  win.on('closed', () => {
    win = null;
  });
}

// One window: starting the program again brings the open one forward.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.whenReady().then(() => {
    if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
    open();
    app.on('activate', () => {
      if (!win) open();
    });
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
