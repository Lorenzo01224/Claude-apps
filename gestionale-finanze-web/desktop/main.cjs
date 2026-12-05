const { app, BrowserWindow, Menu, net, protocol, session } = require('electron');
const path = require('node:path');
const { createHandler } = require('./handler.cjs');

// L'indirizzo è fisso: i dati salvati appartengono ad "app://finanze".
const HOME = 'app://finanze/index.html';
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

let window = null;

function createWindow() {
  window = new BrowserWindow({
    width: 1280, height: 820, minWidth: 420, minHeight: 560,
    title: 'Finanze', icon: path.join(__dirname, 'dist', 'icon-512.png'), show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  });
  window.once('ready-to-show', () => window.show());
  window.on('closed', () => { window = null; });
  window.loadURL(HOME);
}

// Una sola finestra: un secondo avvio riporta in primo piano quella aperta.
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.on('web-contents-created', (_, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', (event, url) => { if (!url.startsWith('app://finanze/')) event.preventDefault(); });
  });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    session.defaultSession.setPermissionRequestHandler((_, __, done) => done(false));
    protocol.handle('app', createHandler({ root: path.join(__dirname, 'dist'), fetchImpl: (...args) => net.fetch(...args) }));
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}
