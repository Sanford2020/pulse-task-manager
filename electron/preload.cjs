'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  const listener = (_event, data) => {
    try { callback(data); } catch (err) { console.error(err); }
  };
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('pulse', {
  getBootstrap: () => ipcRenderer.invoke('pulse:get-bootstrap'),
  command: (action, payload) => ipcRenderer.invoke('pulse:command', action, payload),
  onSnapshot: callback => subscribe('pulse:snapshot', callback),
  onHello: callback => subscribe('pulse:hello', callback),
  onAgentStatus: callback => subscribe('pulse:agent-status', callback),
  onWindowState: callback => subscribe('pulse:win-state', callback),
  windowMinimize: () => ipcRenderer.invoke('win:minimize'),
  windowToggleMaximize: () => ipcRenderer.invoke('win:toggle-maximize'),
  windowClose: () => ipcRenderer.invoke('win:close'),
  windowGetState: () => ipcRenderer.invoke('win:get-state'),
  setAlwaysOnTop: value => ipcRenderer.invoke('win:set-always-on-top', value),
  setAutoLaunch: value => ipcRenderer.invoke('app:set-auto-launch', value),
  relaunchAdmin: () => ipcRenderer.invoke('app:relaunch-admin'),
  showInFolder: targetPath => ipcRenderer.invoke('app:show-in-folder', targetPath),
  openExternal: url => ipcRenderer.invoke('app:open-external', url),
  copyText: text => ipcRenderer.invoke('app:copy', text),
  exportReport: () => ipcRenderer.invoke('app:export-report'),
  quit: () => ipcRenderer.invoke('app:quit')
});
