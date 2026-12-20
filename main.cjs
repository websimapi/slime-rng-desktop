const { app, BrowserWindow, ipcMain, shell, session } = require('electron');
const { pathToFileURL } = require('node:url');
const { join } = require('node:path');
const { connectWebsim } = require('./oauth.cjs');

const projects = {
  production: 'https://websim.com/@Miiso/slime-rng',
  development: 'https://websim.com/p/kept6zv2fhg8j01ro6po'
};
const launcherPath = join(__dirname, 'launcher.html');
let launcher;
let game;
let connecting = false;

function launchGame(target) {
  if (!Object.hasOwn(projects, target)) throw new Error('Unknown Slime RNG project.');
  if (game && !game.isDestroyed()) game.close();
  const partition = 'persist:slime-rng-' + target;
  const gameSession = session.fromPartition(partition);
  gameSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  gameSession.setPermissionCheckHandler(() => false);
  game = new BrowserWindow({
    title: 'Slime RNG',
    width: 1320,
    height: 900,
    webPreferences: { partition, sandbox: true, contextIsolation: true, nodeIntegration: false }
  });
  game.webContents.on('will-navigate', (event, url) => {
    if (new URL(url).protocol !== 'https:') event.preventDefault();
  });
  game.webContents.setWindowOpenHandler(({ url }) => {
    if (url === 'about:blank' || new URL(url).protocol === 'https:') return { action: 'allow' };
    return { action: 'deny' };
  });
  game.loadURL(projects[target]).catch(() => {
    if (launcher && !launcher.isDestroyed()) launcher.webContents.send('game-error');
  });
}

function trusted(event) {
  return event.sender === launcher?.webContents &&
    event.senderFrame?.url === pathToFileURL(launcherPath).href;
}

app.whenReady().then(() => {
  launcher = new BrowserWindow({
    width: 570, height: 535, minWidth: 420, minHeight: 490, title: 'Slime RNG',
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      sandbox: true, contextIsolation: true, nodeIntegration: false
    }
  });
  launcher.webContents.on('will-navigate', event => event.preventDefault());
  launcher.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  ipcMain.handle('connect-websim', async event => {
    if (!trusted(event) || connecting) return { ok: false, message: 'A sign-in is already running.' };
    connecting = true;
    try {
      await connectWebsim(url => shell.openExternal(url));
      return { ok: true };
    } catch (error) {
      return { ok: false, message: error.message };
    } finally {
      connecting = false;
    }
  });
  ipcMain.handle('play-slime', (event, target) => {
    if (trusted(event)) launchGame(target);
  });
  launcher.loadFile(launcherPath);
});
app.on('window-all-closed', () => app.quit());
