const { contextBridge, ipcRenderer } = require('electron');
const call = (name) => async (...a) => {
  const r = await ipcRenderer.invoke(name, ...a);
  if (r.error) throw new Error(r.error);
  return r.value;
};
contextBridge.exposeInMainWorld('app', {
  ...Object.fromEntries(['load', 'sell', 'kit', 'space', 'maps', 'tasks', 'findItems', 'getState', 'setState', 'claudeStatus', 'setUpClaude', 'dropShots',
    'shots', 'readShots', 'addShots', 'pickFolder', 'pasteShot', 'startScan', 'questMap', 'mapList', 'guns', 'ammo', 'trades', 'autoStatus', 'saveView', 'forgetScreens'].map((n) => [n, call(n)])),
  onScan: (f) => ipcRenderer.on('scan', (_e, s) => f(s)),
  onAuto: (f) => ipcRenderer.on('auto', (_e, s) => f(s)),
  onAutoView: (f) => ipcRenderer.on('autoView', (_e, s) => f(s)),
  onAutoRead: (f) => ipcRenderer.on('autoRead', (_e, s) => f(s)),
  onShot: (f) => ipcRenderer.on('shot', () => f()),
});
