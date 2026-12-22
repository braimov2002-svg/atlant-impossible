// ApplyFuture for Windows and macOS: a window that opens the site. All screens, data
// and updates come from the site; this program adds its own window and icon,
// notifications of the system, the number on the icon, and signing in with Google
// through the ordinary browser (Google refuses to do it inside other programs).
const { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, nativeTheme, Notification, screen, session, shell } = require('electron');
const { createHash, randomBytes } = require('node:crypto');
const { readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const WORDS = require('./words.cjs');

// Only an unpacked copy can be pointed at another server, for tests.
const SITE = new URL((!app.isPackaged && process.env.APPLY_SITE) || 'https://applyfuture.braimov2002.workers.dev').origin;
const SCHEME = 'applyfuture';
const MAC = process.platform === 'darwin';

const ours = (url) => {
  try {
    return new URL(url).origin === SITE;
  } catch {
    return false;
  }
};

// --- what is remembered between starts: the window's place, language and theme ---

const file = () => path.join(app.getPath('userData'), 'window.json');
const state = { width: 1280, height: 860, max: false, lang: 'en', theme: 'auto' };
function remember() {
  try {
    writeFileSync(file(), JSON.stringify(state));
  } catch {
    // Without it the window only forgets its place.
  }
}
/** The old place, unless that screen is no longer connected. */
function place() {
  const { x, y, width, height } = state;
  const seen = Number.isFinite(x) && screen.getAllDisplays().some(({ workArea: a }) => x + width > a.x + 80 && x < a.x + a.width - 80 && y >= a.y - 8 && y < a.y + a.height - 40);
  return seen ? { x, y, width, height } : { width, height };
}
const words = () => WORDS[state.lang];

// --- the window --------------------------------------------------------------

let win = null;

function open() {
  nativeTheme.themeSource = state.theme === 'auto' ? 'system' : state.theme;
  win = new BrowserWindow({
    ...place(),
    minWidth: 380,
    minHeight: 560,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0f172a' : '#f8fafc',
    title: 'ApplyFuture',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      additionalArguments: [`--apply-version=${app.getVersion()}`],
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false, // it knows no Uzbek and would underline every word
      plugins: true, // the PDF viewer
      backgroundThrottling: false, // notifications also come while the window is minimised
    },
  });
  if (state.max) win.maximize();

  const keep = () => {
    if (!win || win.isMinimized() || win.isFullScreen()) return;
    state.max = win.isMaximized();
    if (!state.max) Object.assign(state, win.getBounds());
  };
  win.on('resize', keep);
  win.on('move', keep);
  win.on('close', () => {
    keep();
    remember();
  });
  win.on('closed', () => {
    win = null;
  });
  // The computer's own "back" key of a mouse or keyboard.
  win.on('app-command', (_e, cmd) => {
    if (cmd === 'browser-backward') step(win, -1);
    if (cmd === 'browser-forward') step(win, 1);
  });
  win.webContents.on('render-process-gone', () => win?.loadURL(`${SITE}/`));

  void win.loadURL(`${SITE}/`);
}

function show() {
  if (!win) return open();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function step(w, n) {
  const h = w?.webContents.navigationHistory;
  if (n < 0 && h?.canGoBack()) h.goBack();
  if (n > 0 && h?.canGoForward()) h.goForward();
}

// Other sites, mail and phone links open in their own programs, never in this window.
function outside(url) {
  if (/^(https?|mailto|tel|tg):/i.test(url)) void shell.openExternal(url);
}
// All this is for every window: the first one, and those opened from it.
app.on('web-contents-created', (_e, page) => {
  page.setWindowOpenHandler(({ url }) => {
    // E.g. a document. It stays when the first window is closed: something typed in it may not be saved yet.
    if (ours(url)) return { action: 'allow', outlivesOpener: true, overrideBrowserWindowOptions: { autoHideMenuBar: true, width: 1000, height: 860 } };
    outside(url);
    return { action: 'deny' };
  });
  page.on('will-navigate', (e) => {
    if (ours(e.url)) return;
    e.preventDefault();
    outside(e.url);
  });
  page.on('will-redirect', (e) => {
    if (e.isMainFrame && !ours(e.url)) e.preventDefault();
  });
  page.on('will-attach-webview', (e) => e.preventDefault());
  // No internet: say so; the page tries again by itself.
  page.on('did-fail-load', (_ev, code, _text, url, isMainFrame) => {
    if (isMainFrame && code !== -3 && ours(url)) void page.loadFile(path.join(__dirname, 'offline.html'), { query: { lang: state.lang, to: url } });
  });
  // Something typed is not saved yet: without this question the window would just not close.
  page.on('will-prevent-unload', (e) => {
    const w = words();
    const go = dialog.showMessageBoxSync(BrowserWindow.fromWebContents(page), { type: 'question', message: w.unsaved, buttons: [w.stay, w.leave], defaultId: 0, cancelId: 0, noLink: true });
    if (go === 1) e.preventDefault();
  });
  page.on('context-menu', (_ev, p) => {
    const w = words();
    const items = p.isEditable
      ? [{ role: 'cut', label: w.cut, enabled: p.editFlags.canCut }, { role: 'copy', label: w.copy, enabled: p.editFlags.canCopy }, { role: 'paste', label: w.paste, enabled: p.editFlags.canPaste }]
      : p.selectionText.trim()
        ? [{ role: 'copy', label: w.copy }]
        : [];
    if (items.length) Menu.buildFromTemplate(items).popup();
  });
});

function menu() {
  const w = words();
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(MAC ? [{ role: 'appMenu' }] : []),
      {
        label: w.edit,
        submenu: [
          { role: 'undo', label: w.undo }, { role: 'redo', label: w.redo }, { type: 'separator' },
          { role: 'cut', label: w.cut }, { role: 'copy', label: w.copy }, { role: 'paste', label: w.paste }, { role: 'selectAll', label: w.all },
        ],
      },
      {
        label: w.view,
        submenu: [
          // `front` is the window the person is looking at.
          { label: w.back, accelerator: MAC ? 'Cmd+[' : 'Alt+Left', click: (_i, front) => step(front, -1) },
          { label: w.forward, accelerator: MAC ? 'Cmd+]' : 'Alt+Right', click: (_i, front) => step(front, 1) },
          { label: w.reload, accelerator: 'CmdOrCtrl+R', click: (_i, front) => front?.webContents.reload() },
          { type: 'separator' },
          { role: 'zoomIn', label: w.larger, accelerator: 'CmdOrCtrl+=' }, { role: 'zoomOut', label: w.smaller }, { role: 'resetZoom', label: w.normal },
          { type: 'separator' },
          { role: 'togglefullscreen', label: w.full },
          ...(MAC ? [] : [{ type: 'separator' }, { role: 'quit', label: w.quit }]),
        ],
      },
      ...(MAC ? [{ role: 'windowMenu' }] : []),
    ]),
  );
}

// --- what the site may ask for (preload.cjs) ----------------------------------

const fromUs = (e) => ours(e.senderFrame?.url ?? '');
const text = (v, max) => String(v ?? '').slice(0, max);

ipcMain.on('look', (e, look) => {
  if (!fromUs(e)) return;
  if (Object.hasOwn(WORDS, look?.lang)) state.lang = look.lang;
  if (['auto', 'light', 'dark'].includes(look?.theme)) state.theme = look.theme;
  nativeTheme.themeSource = state.theme === 'auto' ? 'system' : state.theme;
  menu();
  remember();
});

const shown = new Set(); // a notification that is thrown away early would lose its click
ipcMain.on('notify', (e, n) => {
  if (!fromUs(e) || !Notification.isSupported()) return;
  const note = new Notification({ title: text(n?.title, 200), body: text(n?.body, 500) });
  const link = text(n?.link, 500);
  const drop = () => shown.delete(note);
  shown.add(note);
  note.on('click', () => {
    drop();
    show();
    if (/^\/(?![/\\])/.test(link)) win?.webContents.send('open', link);
  });
  note.on('close', drop);
  note.show();
  if (win && !win.isFocused()) win.flashFrame(true);
});

/** Windows shows a small picture on the taskbar button: a red dot. */
function dot() {
  const size = 32;
  const px = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const far = Math.hypot((i % size) - 15.5, Math.floor(i / size) - 15.5);
    const a = Math.max(0, Math.min(1, 14 - far));
    // Blue, green, red, opacity; colours are stored already multiplied by the opacity.
    px.set([0x45 * a, 0x28 * a, 0xcf * a, 255 * a].map(Math.round), i * 4);
  }
  return nativeImage.createFromBitmap(px, { width: size, height: size });
}
ipcMain.on('badge', (e, n) => {
  if (!fromUs(e)) return;
  const count = Math.max(0, Math.min(999, Number(n) || 0));
  if (process.platform === 'win32') win?.setOverlayIcon(count ? dot() : null, count ? `${count}` : '');
  else app.setBadgeCount(count);
});

// Google: the browser gets only the hash of a secret made here. It comes back with a
// code through applyfuture://login?code=…, which is worth nothing without the secret,
// or with …?error=… when it did not work out there.
let trip = null;
ipcMain.on('google', (e, next) => {
  if (!fromUs(e)) return;
  trip = { verifier: randomBytes(32).toString('base64url'), next: text(next, 300) || '/', until: Date.now() + 15 * 60_000 };
  const q = new URLSearchParams({ desktop: createHash('sha256').update(trip.verifier).digest('base64url'), lang: state.lang });
  void shell.openExternal(`${SITE}/api/auth/google/start?${q}`);
});
function comeBack(link) {
  show();
  let q = null;
  try {
    const u = new URL(link);
    if (u.protocol === `${SCHEME}:` && u.host === 'login') q = u.searchParams;
  } catch {
    // Not a link of ours.
  }
  // Nobody here has asked for it: any page or chat can hold such a link.
  if (!q || !trip || Date.now() > trip.until) return;
  const { verifier, next } = trip;
  const code = q.get('code');
  const error = text(q.get('error'), 40);
  // The header tells the server that the program itself asks: a link in a chat cannot send one.
  if (code) void win?.loadURL(`${SITE}/api/auth/desktop?${new URLSearchParams({ code, verifier, next })}`, { extraHeaders: 'x-applyfuture-desktop: 1' });
  else if (error) void win?.loadURL(`${SITE}/login?${new URLSearchParams({ error, next })}`);
}
const linkIn = (args) => args.find((a) => a.startsWith(`${SCHEME}://`));

// --- start -------------------------------------------------------------------

/** `ApplyFuture --check`: does the installed program start at all? Used when installers are built. */
function check() {
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  setTimeout(() => app.exit(1), 30_000);
  w.loadFile(path.join(__dirname, 'offline.html')).then(() => app.exit(0), () => app.exit(1));
}

if (process.argv.includes('--check')) {
  void app.whenReady().then(check);
} else if (!app.requestSingleInstanceLock()) {
  // One window: starting the program again brings the open one forward.
  app.quit();
} else {
  try {
    Object.assign(state, JSON.parse(readFileSync(file(), 'utf8')));
  } catch {
    // The first start.
  }
  if (!Object.hasOwn(WORDS, state.lang)) state.lang = 'uz';
  if (!['auto', 'light', 'dark'].includes(state.theme)) state.theme = 'auto';
  app.setAppUserModelId('com.applyfuture.app');
  if (app.isPackaged) app.setAsDefaultProtocolClient(SCHEME);
  app.on('second-instance', (_e, args) => {
    const link = linkIn(args);
    link ? comeBack(link) : show();
  });
  app.on('open-url', (e, link) => {
    e.preventDefault();
    void app.whenReady().then(() => comeBack(link));
  });
  void app.whenReady().then(() => {
    const may = new Set(['media', 'notifications', 'clipboard-sanitized-write', 'fullscreen']);
    session.defaultSession.setPermissionRequestHandler((_page, what, done, about) => done(ours(about.requestingUrl) && may.has(what)));
    session.defaultSession.setPermissionCheckHandler((_page, what, origin) => ours(origin) && may.has(what));
    menu();
    if (!win) open();
    app.on('activate', show);
  });
  app.on('browser-window-focus', () => win?.flashFrame(false));
  app.on('window-all-closed', () => {
    if (!MAC) app.quit();
  });
}
