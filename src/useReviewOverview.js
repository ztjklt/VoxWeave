import { useLayoutEffect, useRef } from 'react'

// Only the presenter has a ticket. No transcript, speaker, review audio or
// capture state is sent to the projector. The ordinary public view is used.
export function useReviewOverview({ ticket, sessionId, state, camera, view, blocked }) {
  const seen = useRef(null)
  const automatic = useRef(null)
  useLayoutEffect(() => {
    if (!ticket) {
      seen.current = null
      return
    }
    if (ticket === seen.current) return
    seen.current = ticket
    const api = camera.current
    if (blocked || view || !sessionId || !api?.fitDuringReview || document.hidden) return
    // Finish short reviews in place. A deliberate user action cancels the
    // one chance to move, even if the speaker then returns to follow.
    const events = ['pointerdown', 'wheel', 'keydown', 'pagehide']
    const cancel = () => {
      clearTimeout(timeout)
      for (const event of events) window.removeEventListener(event, cancel, true)
      window.removeEventListener('blur', cancel)
      document.removeEventListener('visibilitychange', cancel)
    }
    const timeout = setTimeout(() => {
      cancel()
      if (document.hidden || camera.current !== api ||
          document.activeElement?.matches('input,textarea,select,[contenteditable="true"]') ||
          document.getSelection()?.isCollapsed === false ||
          document.querySelector('dialog[open],[aria-modal="true"]')) return
      const overview = api.fitDuringReview()
      if (overview) automatic.current = { api, sessionId, overview }
    }, 1800)
    for (const event of events) window.addEventListener(event, cancel, { capture:true, passive:true })
    // The stop button loses focus when it disables itself. Capturing its
    // non-bubbling blur would cancel every review initiated by a click.
    window.addEventListener('blur', cancel)
    document.addEventListener('visibilitychange', cancel)
    return cancel
  }, [ticket, sessionId, camera, blocked, view])

  // Only the exact untouched automatic fit can yield to a new recording.
  // A later manual overview is a different object, even at the same zoom.
  useLayoutEffect(() => {
    const last = automatic.current
    if (!last) return
    if (last.api !== camera.current || last.sessionId !== sessionId || view !== last.overview || blocked) {
      automatic.current = null
      return
    }
    if (state.startsWith('正在收音')) {
      automatic.current = null
      if (last.api.current?.mode === last.overview) last.api.follow()
    }
  }, [state, camera, sessionId, blocked, view])
}
