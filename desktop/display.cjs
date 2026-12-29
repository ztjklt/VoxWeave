// The renderer does not always see screenX/Y or a resize when a window
// moves between equal-sized displays. Only signal the trusted document.
module.exports = function observeDisplay(win, screen, destination) {
  const contents = win.webContents
  let timer, queued = false
  function notify() {
    if (timer) {
      queued = true
      return
    }
    if (win.isDestroyed() || contents.isDestroyed() || contents.getURL() !== destination) return
    contents.send('zhiyu-display-change')
    timer = setTimeout(() => {
      timer = undefined
      if (queued) {
        queued = false
        notify()
      }
    }, 40)
  }
  const events = ['move', 'moved', 'restore', 'enter-full-screen', 'leave-full-screen']
  const monitors = ['display-metrics-changed', 'display-added', 'display-removed']
  for (const event of events) win.on(event, notify)
  for (const event of monitors) screen.on(event, notify)
  win.once('closed', () => {
    clearTimeout(timer)
    for (const event of events) win.off(event, notify)
    for (const event of monitors) screen.off(event, notify)
  })
}
