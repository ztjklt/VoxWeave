import { archiveCurtain, coverForWrite } from './archiveCurtain.js'

// A disagreement must not turn into an edit. While the presenter checks
// the scope, use the existing blank frame on every connected display.
// This latch retains no text. A receipt authorizes no publication.
export function projectionReview(timeout = 2200) {
  const cover = archiveCurtain()
  let controller, current
  const reset = () => {
    const old = controller
    current = controller = undefined
    old?.abort()
  }
  return {
    blocked: () => !!current,
    stamp(message) {
      if (controller && !message.cover) cover.stamp(message)
    },
    accept(message) {
      return !!controller && cover.accept(message)
    },
    async pause({mask, present, resend, guard, changed, win = globalThis.window}) {
      if (controller) return
      const task = controller = new AbortController()
      const timer = setTimeout(() => task.abort(), timeout)
      current = { state:'checking' }
      const hide = () => mask(current)
      let state
      try {
        await coverForWrite((apply, signal) => cover.protect(apply, signal, present, resend, win),
          hide, task.signal, win, guard)
        state = 'ready'
      } catch {
        // An overlapping archive check may have rejected a second
        // reservation before mask(). Keep our own output closed too.
        state = 'unconfirmed'
      } finally {
        clearTimeout(timer)
      }
      if (task !== controller) return
      controller = undefined
      current = {state}
      if (state === 'unconfirmed') mask(current)
      else changed(current)
    },
    allow(ticket) {
      if (!current || ticket !== current || current.state !== 'ready') return false
      reset()
      return true
    },
    reset,
  }
}
