// A blackout discards the scene. Remember only whether a page was on air.
// Once a fresh, authorised packet is mounted, keep its entry effects from
// hiding the illustration a second time. Later additions animate normally.
export function projectionReturn(reloading = false) {
  let page = reloading, covered = false
  return (viewport, frame, mount) => {
    if (frame.blackout) {
      covered ||= page
      page = false
      return mount()
    }
    page = !frame.infinite && !frame.quote
    const resume = covered && page && viewport
    covered = false
    if (!resume) return mount()
    viewport.setAttribute('data-page-return', '')
    try {
      const result = mount()
      // Finish only the just-mounted board's finite reveal animations. Avoid
      // unrelated controls, looping decorations and future layout changes.
      const scene = viewport.querySelector('.board, .focus-sheet')
      for (const animation of scene?.getAnimations?.({ subtree: true }) || []) {
        if (!Number.isFinite(animation.effect?.getComputedTiming?.().endTime)) continue
        try { animation.finish() } catch { /* The node may already have left the scene. */ }
      }
      return result
    } finally {
      viewport.removeAttribute('data-page-return')
    }
  }
}
