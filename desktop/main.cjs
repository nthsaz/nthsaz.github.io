// Desktop shell for O Último Dobre: one window showing the built game from dist/, nothing else.
const { app, BrowserWindow, Menu, ipcMain, session } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const PAGE = path.join(__dirname, '..', 'dist', 'index.html');
const STATE = () => path.join(app.getPath('userData'), 'window.json');
const readState = () => { try { return { fullscreen: true, ...JSON.parse(fs.readFileSync(STATE(), 'utf8')) }; } catch { return { fullscreen: true }; } };

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required'); // the title may toll before the first click
app.commandLine.appendSwitch('force_high_performance_gpu'); // laptops with two video cards
// The game talks to nobody, and neither should the browser inside it.
for (const s of ['disable-background-networking', 'disable-component-update', 'disable-domain-reliability', 'no-pings']) app.commandLine.appendSwitch(s);

if (!app.requestSingleInstanceLock()) app.quit(); // two copies would fight over the same save
else {
  let win = null;
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    session.defaultSession.setSpellCheckerEnabled(false); // otherwise it downloads a dictionary
    session.defaultSession.setSpellCheckerLanguages([]);
    win = new BrowserWindow({
      width: 1280, height: 720, minWidth: 800, minHeight: 450, show: false,
      title: 'O Último Dobre', backgroundColor: '#0b1113', fullscreen: readState().fullscreen,
      icon: path.join(__dirname, 'icon.png'),
      webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false },
    });
    const toggle = () => win.setFullScreen(!win.isFullScreen());
    const keep = () => { try { fs.writeFileSync(STATE(), JSON.stringify({ fullscreen: win.isFullScreen() })); } catch { /* only a preference */ } };
    win.once('ready-to-show', () => win.show());
    win.on('enter-full-screen', keep);
    win.on('leave-full-screen', keep);
    win.webContents.on('before-input-event', (e, k) => {
      if (k.type === 'keyDown' && !k.isAutoRepeat && (k.key === 'F11' || (k.key === 'Enter' && k.alt))) { e.preventDefault(); toggle(); }
    });
    // The game has no links and no server: whatever tries to leave the page is refused.
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', e => e.preventDefault());
    win.webContents.session.setPermissionRequestHandler((_, permission, done) => done(['pointerLock', 'fullscreen', 'keyboardLock'].includes(permission)));
    ipcMain.on('desktop:quit', () => app.quit());
    ipcMain.on('desktop:fullscreen', toggle);
    win.loadFile(PAGE);
  });
  app.on('window-all-closed', () => app.quit());
}
