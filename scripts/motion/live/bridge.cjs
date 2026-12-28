const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('audience', {
  subscribe: (handler) => ipcRenderer.on('heard', (_, event) => handler(event)),
  ready: () => ipcRenderer.send('ready'),
})
