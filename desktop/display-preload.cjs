const { contextBridge, ipcRenderer } = require('electron')

if (process.isMainFrame) {
  // A page may only subscribe and unsubscribe. Never forward IPC arguments,
  // coordinates, command controls or the Electron event object.
  const listeners = new Set()
  const notify = () => {
    for (const listener of listeners) listener()
  }
  contextBridge.exposeInMainWorld('zhiyuDisplay', {
    subscribe(callback) {
      if (typeof callback !== 'function') return
      if (!listeners.size) ipcRenderer.on('zhiyu-display-change', notify)
      listeners.add(callback)
      return () => {
        if (listeners.delete(callback) && !listeners.size)
          ipcRenderer.removeListener('zhiyu-display-change', notify)
      }
    },
  })
}
