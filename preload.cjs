const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('slimeDesktop', {
  request: (route, method, payload) => ipcRenderer.invoke('slime-save', route, method, payload),
  account: () => ipcRenderer.invoke('slime-account'),
  launcherState: () => ipcRenderer.invoke('slime-launcher-state'),
  launcher: () => ipcRenderer.invoke('slime-launcher'),
  cancelLink: () => ipcRenderer.invoke('slime-cancel'),
  startGame: (target, offline) => ipcRenderer.invoke('slime-start', target, offline),
  onFlush: callback => ipcRenderer.on('slime-flush', async () => {
    try { await callback(); } finally { ipcRenderer.send('slime-flushed'); }
  }),
  onStatus: callback => ipcRenderer.on('slime-status', (_event, text) => callback(text))
});
