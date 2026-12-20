const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('slimeDesktop', {
  request: (route, method, payload) => ipcRenderer.invoke('slime-save', route, method, payload),
  account: () => ipcRenderer.invoke('slime-account'),
  connect: target => ipcRenderer.invoke('slime-connect', target),
  disconnect: () => ipcRenderer.invoke('slime-disconnect'),
  onStatus: callback => ipcRenderer.on('slime-status', (_event, text) => callback(text))
});
