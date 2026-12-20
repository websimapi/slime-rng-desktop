const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('slimeDesktop', {
  connect: () => ipcRenderer.invoke('connect-websim'),
  play: target => ipcRenderer.invoke('play-slime', target),
  onGameError: callback => ipcRenderer.on('game-error', () => callback())
});
