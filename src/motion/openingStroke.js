// Only the approved caption channel can start the stroke. An audio level,
// an unconfirmed private draft or a repeated decoder update is not a cue.
// The state contains no words, amplitude samples, timestamps or speaker IDs.
// A reconnect can replace the caption channel without replacing the opening.
// Keep a single local flag on the mounted opening and finish in place when
// interrupted. Returning to the talk must not play another introduction.
export function openingStroke(channel, reduced, render, pass = { used: false }) {
  let moving = false
  function settle() {
    moving = false
    render(reduced.matches || !channel?.subscribe || pass.used ? 'still' : 'rest')
  }
  settle()
  const stop = channel?.subscribe?.(event => {
    if (event.clear || event.hold || event.paused || event.withdrawn || event.private ||
        event.speakerReview || event.clipped) {
      if (moving) settle()
      return
    }
    if (pass.used || typeof event.text !== 'string' || !event.text.trim() ||
        (event.expires != null && !(event.expires > Date.now()))) return
    pass.used = true
    if (!reduced.matches) {
      moving = true
      render('drawing')
    }
  })
  reduced.addEventListener('change', settle)
  return () => {
    reduced.removeEventListener('change', settle)
    stop?.()
  }
}
