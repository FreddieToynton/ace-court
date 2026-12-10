const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  isDesktop: true,
  platform: process.platform,
  host: (name) => ipcRenderer.invoke('lan:host', name),
  stopHost: () => ipcRenderer.invoke('lan:stop'),
  discover: () => ipcRenderer.invoke('lan:discover'),
  ips: () => ipcRenderer.invoke('lan:ips'),
  fullscreen: () => ipcRenderer.invoke('app:fullscreen'),
  quit: () => ipcRenderer.invoke('app:quit'),
});
