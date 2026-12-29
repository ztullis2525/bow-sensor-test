const { contextBridge, ipcRenderer } = require('electron');
const call = (name) => async (...a) => {
  const r = await ipcRenderer.invoke(name, ...a);
  if (r.error) throw new Error(r.error);
  return r.value;
};
contextBridge.exposeInMainWorld('app', {
  ...Object.fromEntries(['load', 'sell', 'kit', 'maps', 'tasks', 'findItems', 'getState', 'setState', 'setKey',
    'shots', 'readShots', 'addShots', 'pickFolder', 'pasteShot'].map((n) => [n, call(n)])),
  onShot: (f) => ipcRenderer.on('shot', () => f()),
});
