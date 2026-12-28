const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('zhiyu', {
  desktop: true,
  onCommand: () => () => {},
})

contextBridge.exposeInMainWorld('productTest', {
  receive(callback) {
    const receive = (_, packet) => callback(packet)
    ipcRenderer.on('product-input', receive)
    return () => ipcRenderer.removeListener('product-input', receive)
  },
  report: (event) => ipcRenderer.send('product-report', event),
})
