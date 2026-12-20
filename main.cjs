const { app, BrowserWindow, ipcMain, Menu, protocol, net, safeStorage, session, shell } = require('electron');
const { readFile, rename, unlink, writeFile } = require('node:fs/promises');
const { createHash } = require('node:crypto');
const { join, resolve, sep } = require('node:path');
const { pathToFileURL } = require('node:url');
const { api, linkAccount, projects } = require('./oauth.cjs');

const scheme = 'slime-game';
const gameURL = scheme + '://local/index.html';
protocol.registerSchemesAsPrivileged([{ scheme, privileges: {
  standard: true, secure: true, supportFetchAPI: true, corsEnabled: true
} }]);

let window;
let account;
let connecting = false;
const accountFile = () => join(app.getPath('userData'), 'desktop-account.bin');

function credentialStorageAvailable() {
  return safeStorage.isEncryptionAvailable() &&
    !(process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text');
}

async function readAccount() {
  if (!credentialStorageAvailable()) return null;
  try {
    const value = JSON.parse(safeStorage.decryptString(await readFile(accountFile())));
    if (Object.hasOwn(projects, value.target) && /^[a-f0-9]{64}$/.test(value.token) && value.account?.id) return value;
  } catch {}
  return null;
}

async function keepAccount(value) {
  if (!credentialStorageAvailable()) return false;
  const temporary = accountFile() + '.tmp';
  await writeFile(temporary, safeStorage.encryptString(JSON.stringify(value)), { mode: 0o600 });
  await rename(temporary, accountFile());
  return true;
}

function sessionName() {
  if (!account) return 'persist:slime-game-guest';
  return 'persist:slime-game-' + createHash('sha256')
    .update(account.target + ':' + account.account.id).digest('hex').slice(0, 32);
}

function openGame() {
  const partition = sessionName();
  const gameSession = session.fromPartition(partition);
  gameSession.setPermissionRequestHandler((_contents, _permission, reply) => reply(false));
  gameSession.setPermissionCheckHandler(() => false);
  if (!gameSession.protocol.isProtocolHandled(scheme)) {
    gameSession.protocol.handle(scheme, request => {
      const url = new URL(request.url);
      const root = resolve(process.resourcesPath, 'game');
      const filename = resolve(root, '.' + decodeURIComponent(url.pathname));
      if (url.hostname !== 'local' || !filename.startsWith(root + sep)) return new Response('', { status: 404 });
      return net.fetch(pathToFileURL(filename).href);
    });
  }
  const prior = window;
  window = new BrowserWindow({
    title: 'Slime RNG', width: 1320, height: 900, autoHideMenuBar: true,
    webPreferences: { partition, preload: join(__dirname, 'preload.cjs'),
      sandbox: true, contextIsolation: true, nodeIntegration: false }
  });
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (new URL(url).protocol === 'https:') void shell.openExternal(url).catch(() => {});
    return { action: 'deny' };
  });
  window.loadURL(gameURL).catch(console.error);
  if (prior && !prior.isDestroyed()) prior.destroy();
}

function trusted(event) {
  return event.sender === window?.webContents && event.senderFrame?.url === gameURL;
}

if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  account = await readAccount();
  ipcMain.handle('slime-save', (event, route, method, payload) => {
    if (!trusted(event) || route !== 'save' || !['GET', 'PUT'].includes(method)) return { status: 403, data: {} };
    if (!account) return { status: 401, data: {} };
    return api(account.target, route, method, payload, account.token);
  });
  ipcMain.handle('slime-account', event => trusted(event) ? account?.account ?? null : null);
  ipcMain.handle('slime-connect', async (event, target) => {
    if (!trusted(event) || connecting || account || !Object.hasOwn(projects, target)) {
      return { ok: false, error: 'A connection is already active.' };
    }
    connecting = true;
    try {
      const connected = await linkAccount(target, url => shell.openExternal(url),
        code => event.sender.send('slime-status', 'Approve in your browser. Code: ' + code));
      const persisted = await keepAccount(connected);
      account = connected;
      setTimeout(() => {
        openGame();
        if (!persisted) window.webContents.once('did-finish-load', () =>
          window.webContents.send('slime-status', 'Connected for this run. The system keyring is unavailable.'));
      }, 50);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error.message };
    } finally {
      connecting = false;
    }
  });
  ipcMain.handle('slime-disconnect', async event => {
    if (!trusted(event) || !account) return;
    await api(account.target, 'session', 'DELETE', undefined, account.token).catch(() => {});
    await unlink(accountFile()).catch(error => { if (error.code !== 'ENOENT') throw error; });
    account = null;
    setTimeout(openGame, 50);
  });
  app.on('second-instance', () => window?.focus());
  openGame();
});
app.on('window-all-closed', () => app.quit());
