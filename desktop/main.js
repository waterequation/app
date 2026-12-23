// The Windows program: the same web app, kept inside the program, in its own window.
const { app, BrowserWindow, Menu, net, protocol, session, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const HOME = 'app://water-equation/';
const ROOT = path.join(__dirname, 'app');
// A fixed address of its own, so saved work stays with the program through updates.
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

let main = null;
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (main) { if (main.isMinimized()) main.restore(); main.focus(); } });

const outside = (url) => { if (/^https:\/\//.test(url)) void shell.openExternal(url); };

function open() {
  main = new BrowserWindow({ width: 1320, height: 860, minWidth: 380, minHeight: 500, backgroundColor: '#f3f6fa', title: 'Water Equation', icon: path.join(__dirname, 'app', 'icon-512.png'), show: false });
  main.once('ready-to-show', () => { main.maximize(); main.show(); });
  main.on('closed', () => { main = null; });
  void main.loadURL(HOME);
}

app.on('web-contents-created', (_e, page) => {
  // Previews open in a window of the program. Everything else on the internet opens in the normal browser.
  page.setWindowOpenHandler(({ url }) => {
    if (url === 'about:blank' || url === '' || url.startsWith('blob:app://')) return { action: 'allow', overrideBrowserWindowOptions: { width: 900, height: 860, title: 'Preview', autoHideMenuBar: true, minWidth: 380 } };
    outside(url);
    return { action: 'deny' };
  });
  page.on('will-navigate', (e, url) => { if (!url.startsWith(HOME) && !url.startsWith('blob:app://')) { e.preventDefault(); outside(url); } });
  page.on('will-prevent-unload', (e) => {
    const { dialog } = require('electron');
    const leave = dialog.showMessageBoxSync(BrowserWindow.fromWebContents(page), { type: 'question', message: 'Close without saving your changes?', buttons: ['Close', 'Stay'], defaultId: 1, cancelId: 1 }) === 0;
    if (leave) e.preventDefault();
  });
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(process.platform === 'darwin' ? undefined : null);
  protocol.handle('app', (req) => {
    const url = new URL(req.url);
    const file = path.join(ROOT, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
    if (url.host !== 'water-equation' || !file.startsWith(ROOT + path.sep) || !fs.existsSync(file)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).href);
  });
  session.defaultSession.setPermissionRequestHandler((_page, what, answer) => answer(['clipboard-sanitized-write', 'persistent-storage', 'fullscreen'].includes(what)));
  // PDFs go straight to Downloads, and the folder opens with the file picked out, ready to drag into WhatsApp.
  session.defaultSession.on('will-download', (_e, item) => {
    const folder = app.getPath('downloads'), { name, ext } = path.parse(item.getFilename());
    let file = path.join(folder, name + ext);
    for (let n = 2; fs.existsSync(file); n++) file = path.join(folder, `${name} (${n})${ext}`);
    item.setSavePath(file);
    item.once('done', (_x, state) => { if (state === 'completed') shell.showItemInFolder(file); });
  });
  open();
  if (app.isPackaged) {
    const { autoUpdater } = require('electron-updater');
    const check = () => autoUpdater.checkForUpdatesAndNotify().catch(() => {});
    autoUpdater.on('error', () => {});
    void check(); setInterval(check, 4 * 60 * 60 * 1000);
  }
});
app.on('window-all-closed', () => app.quit());
