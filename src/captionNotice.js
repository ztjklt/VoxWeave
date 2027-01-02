// Presenter control only. This store holds one boolean. No text, source,
// author, reason or session identifier goes to either caption transport.
export function captionNotice() {
  let hidden = false, timer
  const listeners = new Set()
  function show(next) {
    if (hidden === next) return
    hidden = next
    for (const listener of listeners) {
      // A broken local control cannot interrupt the privacy path.
      try { listener() } catch { listeners.delete(listener) }
    }
  }
  function reset() {
    clearTimeout(timer)
    timer = undefined
    show(false)
  }
  return {
    reset,
    withhold() {
      if (!listeners.size) return
      clearTimeout(timer)
      timer = setTimeout(reset, 2600)
      show(true)
    },
    getSnapshot: () => hidden,
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
        if (!listeners.size) reset()
      }
    },
  }
}
