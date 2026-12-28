const { ipcRenderer } = require('electron')
for (const type of ['playing', 'pause', 'ended']) {
  document.addEventListener(
    type,
    (event) => {
      if (event.target.matches?.('.voice-demo audio'))
        ipcRenderer.send('sample-lesson', type === 'playing' ? 'begin' : 'stop', event.target.currentTime)
    },
    true,
  )
}
