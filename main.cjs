const { app, BrowserWindow, ipcMain, Menu, protocol, net, safeStorage, session, shell } = require('electron');
const { readFile, rename, writeFile } = require('node:fs/promises');
const { createHash } = require('node:crypto');
const { join, resolve, sep } = require('node:path');
const { pathToFileURL } = require('node:url');
const { api, projects } = require('./oauth.cjs');
const { linkProject } = require('./link.cjs');

const scheme = 'slime-game';
const gameURL = scheme + '://local/index.html';
const launcherPath = join(__dirname, 'launcher.html');
const launcherURL = pathToFileURL(launcherPath).href;
protocol.registerSchemesAsPrivileged([{ scheme, privileges: {
  standard: true, secure: true, supportFetchAPI: true, corsEnabled: true
} }]);

let window;
let account;
let connecting;
let selected = 'production';
let accounts = {};
let launchStates = {};
const accountFile = () => join(app.getPath('userData'), 'desktop-account.bin');
const selectionFile = () => join(app.getPath('userData'), 'slime-project.txt');

function credentialStorageAvailable() {
  return safeStorage.isEncryptionAvailable() &&
    !(process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text');
}

async function readAccounts() {
  if (!credentialStorageAvailable()) return {};
  try {
    const stored = JSON.parse(safeStorage.decryptString(await readFile(accountFile())));
    const values = stored.target ? { [stored.target]: stored } : stored;
    return Object.fromEntries(Object.entries(values).filter(([target, value]) =>
      Object.hasOwn(projects, target) && /^[a-f0-9]{64}$/.test(value.token) && value.account?.id));
  } catch { return {}; }
}

async function keepAccounts() {
  if (!credentialStorageAvailable()) return;
  const temporary = accountFile() + '.tmp';
  await writeFile(temporary, safeStorage.encryptString(JSON.stringify(accounts)), { mode: 0o600 });
  await rename(temporary, accountFile());
}

async function checkProjects() {
  const results = await Promise.all(Object.keys(projects).map(async target => {
    const connected = accounts[target]?.account?.username;
    try {
      const health = await api(target, 'health');
      const available = health.status === 200 && health.data.device;
      const message = available ? (connected ? 'Connected as @' + connected : 'Websim sync available')
        : 'Cloud sync awaits the project update';
      return [target, { available, connected: !!connected, message }];
    } catch { return [target, { available: false, connected: !!connected, message: 'Cloud sync is temporarily unavailable' }]; }
  }));
  launchStates = Object.fromEntries(results);
  if (!launchStates[selected]?.available) {
    selected = Object.keys(launchStates).find(target => launchStates[target].available) || selected;
  }
  return { selected, projects: launchStates };
}

function sessionName() {
  if (!account) return 'persist:slime-game-guest-' + selected;
  return 'persist:slime-game-' + createHash('sha256')
    .update(account.target + ':' + account.account.id).digest('hex').slice(0, 32);
}

function openLauncher() {
  const prior = window;
  window = new BrowserWindow({
    title: 'Slime RNG Launcher', width: 560, height: 465, minWidth: 430, minHeight: 420,
    backgroundColor: '#110f1c', autoHideMenuBar: true,
    webPreferences: { preload: join(__dirname, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false }
  });
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.on('closed', () => connecting?.abort());
  window.loadFile(launcherPath).catch(console.error);
  if (prior && !prior.isDestroyed()) prior.destroy();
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
  const gameWindow = window;
  let closing = false;
  gameWindow.on('close', event => {
    if (!account || closing) return;
    event.preventDefault();
    closing = true;
    const content = gameWindow.webContents;
    const finish = () => {
      clearTimeout(expiry);
      ipcMain.removeListener('slime-flushed', flushed);
      if (!gameWindow.isDestroyed()) gameWindow.destroy();
    };
    const flushed = event => { if (event.sender === content) finish(); };
    const expiry = setTimeout(finish, 5000);
    ipcMain.on('slime-flushed', flushed);
    content.send('slime-flush');
  });
  gameWindow.once('ready-to-show', () => {
    if (!gameWindow.isDestroyed()) { gameWindow.show(); gameWindow.focus(); }
  });
  gameWindow.loadURL(gameURL).catch(console.error);
  if (prior && !prior.isDestroyed()) prior.destroy();
}

function trusted(event, url = gameURL) {
  return event.sender === window?.webContents && event.senderFrame?.url === url;
}

if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  accounts = await readAccounts();
  selected = accounts.production ? 'production' : accounts.development ? 'development' : selected;
  try {
    const preference = await readFile(selectionFile(), 'utf8');
    if (Object.hasOwn(projects, preference)) selected = preference;
  } catch {}
  ipcMain.handle('slime-save', (event, route, method, payload) => {
    if (!trusted(event) || route !== 'save' || !['GET', 'PUT'].includes(method)) return { status: 403, data: {} };
    if (!account) return { status: 401, data: {} };
    return api(account.target, route, method, payload, account.token);
  });
  ipcMain.handle('slime-account', event => trusted(event) ? account?.account ?? null : null);
  ipcMain.handle('slime-launcher-state', event => trusted(event, launcherURL) ? checkProjects() : null);
  ipcMain.handle('slime-cancel', event => { if (trusted(event, launcherURL)) connecting?.abort(); });
  ipcMain.handle('slime-launcher', event => { if (trusted(event)) openLauncher(); });
  ipcMain.handle('slime-start', async (event, target, offline) => {
    if (!trusted(event, launcherURL) || connecting || !Object.hasOwn(projects, target)) {
      return { ok: false, error: 'Please select a project.' };
    }
    selected = target;
    await writeFile(selectionFile(), target, { mode: 0o600 }).catch(() => {});
    if (offline === true) {
      account = null;
      setTimeout(openGame, 50);
      return { ok: true };
    }
    if (!launchStates[target]?.available) return { ok: false, error: 'Cloud sync is currently unavailable for this project.' };
    const controller = new AbortController();
    connecting = controller;
    try {
      let connected = accounts[target];
      if (connected) {
        const existing = await api(target, 'save', 'GET', undefined, connected.token);
        if (existing.status === 401) connected = null;
        else if (existing.status !== 200) throw new Error('Could not load the project save. You can retry or play offline.');
        else connected.account = existing.data.account;
      }
      if (!connected) {
        connected = await linkProject(target, url => shell.openExternal(url),
          code => event.sender.send('slime-status', 'Choose Connect in your browser. Code: ' + code), controller.signal);
        accounts[target] = connected;
        await keepAccounts();
      }
      controller.signal.throwIfAborted();
      account = connected;
      setTimeout(openGame, 50);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: controller.signal.aborted ? 'Connection cancelled.' : error.message };
    } finally {
      connecting = null;
    }
  });
  app.on('second-instance', () => window?.focus());
  openLauncher();
});
app.on('window-all-closed', () => app.quit());
