const { contextBridge, ipcRenderer } = require('electron')
// Only the public, validated package label crosses the presenter bridge.
const tag = process.argv.findLast(arg => arg.startsWith('--zhiyu-build=')) || ''
const match = /^--zhiyu-build=(trial|desktop)\/(\d{1,5}\.\d{1,5}\.\d{1,5})\/([a-f0-9]{10})?$/u.exec(tag)
contextBridge.exposeInMainWorld('zhiyu', {
  desktop: true,
  ...(match && { build: { trial: match[1] === 'trial', version: match[2], code: match[3] || '' } }),
  onCommand(callback) {
    const listen = (_, command) => callback(command)
    ipcRenderer.on('studio-command', listen)
    return () => ipcRenderer.removeListener('studio-command', listen)
  },
})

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
