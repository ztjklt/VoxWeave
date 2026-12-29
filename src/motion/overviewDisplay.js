// A viewport can contain many drawings. Only the public markers currently
// shown in its overview subscribe. The last unsubscribe releases everything.
const viewports = new WeakMap()

function observe(viewport) {
  const host = viewport.ownerDocument.defaultView
  const native = host.zhiyuDisplay?.subscribe
  const listeners = new Map()
  const geometry = () => [
    viewport.clientWidth,
    viewport.clientHeight,
    host.devicePixelRatio,
    host.visualViewport?.scale,
  ].join('/')
  let last = geometry()
  let latest = 0
  let timer, positionTimer

  function schedule() {
    host.clearTimeout(timer)
    // A marker replaced during the delay paints itself from its new data.
    // Do not retain the outgoing action, canvas or callback in this timeout.
    const cutoff = latest
    timer = host.setTimeout(() => {
      if (!viewport.isConnected || !viewport.clientWidth || !viewport.clientHeight) return
      for (const [id, repaint] of listeners) if (id <= cutoff) repaint()
    }, 80)
  }
  function resize() {
    const next = geometry()
    if (next !== last) {
      last = next
      schedule()
    }
  }
  const size = new host.ResizeObserver(resize)
  size.observe(viewport)
  host.addEventListener('resize', resize)
  host.visualViewport?.addEventListener('resize', resize)
  const unsubscribe = native?.(schedule)
  if (!unsubscribe) {
    // Browser windows can change displays with no resize. Read only window
    // metrics here, never the layout of every object on the board.
    const position = () => [host.screenX, host.screenY, host.devicePixelRatio].join('/')
    let previous = position()
    positionTimer = host.setInterval(() => {
      const next = position()
      if (next !== previous) {
        previous = next
        schedule()
      }
    }, 400)
  }

  return repaint => {
    const id = ++latest
    listeners.set(id, repaint)
    return () => {
      if (!listeners.delete(id) || listeners.size) return
      viewports.delete(viewport)
      size.disconnect()
      host.removeEventListener('resize', resize)
      host.visualViewport?.removeEventListener('resize', resize)
      unsubscribe?.()
      if (positionTimer !== undefined) host.clearInterval(positionTimer)
      host.clearTimeout(timer)
    }
  }
}

export function observeOverview(viewport, repaint) {
  let subscribe = viewports.get(viewport)
  if (!subscribe) {
    subscribe = observe(viewport)
    viewports.set(viewport, subscribe)
  }
  return subscribe(repaint)
}
