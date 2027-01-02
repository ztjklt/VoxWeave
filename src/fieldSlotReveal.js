// The decoded picture is already final. Only the decorative paper fades.
// A clone has no Animation and no event listeners, including mid-reveal.
export function revealSlot(wash) {
  const paper = wash?.parentElement
  const doc = wash?.ownerDocument
  const win = doc?.defaultView
  const root = paper?.closest('.field-root')
  if (!wash?.isConnected || !root || root.dataset.motion !== 'true' ||
      doc.hidden || doc.visibilityState !== 'visible' || win?.navigator?.onLine === false ||
      !win?.MutationObserver || !wash.animate ||
      paper.closest('[hidden], [inert], [aria-hidden="true"], [data-closing], [data-frozen], [data-edge], [data-arriving], [data-arrived], [data-transfer], [data-bridge], [data-index-rest]')) return
  const media = win.matchMedia?.('screen and (prefers-reduced-motion: no-preference)')
  if (!media?.matches || paper.checkVisibility?.({
    opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true,
  }) === false) return

  const end = new AbortController()
  const options = { signal: end.signal }
  const watch = new win.MutationObserver(stop)
  let effect
  function stop() {
    if (end.signal.aborted) return
    end.abort()
    watch.disconnect()
    effect?.cancel()
  }
  try {
    // Observe only the three owners, only for the lifetime of this reveal.
    const listen = (element, keys) => {
      if (element) watch.observe(element, { attributes: true, attributeFilter: ['hidden', 'inert', 'aria-hidden', ...keys] })
    }
    listen(root, ['data-motion', 'data-frozen', 'data-closing', 'data-index-rest'])
    listen(paper.closest('.field-layer'), ['data-transfer', 'data-bridge'])
    listen(paper.closest('.field-node'), ['data-edge', 'data-arriving'])
    doc.addEventListener('visibilitychange', stop, options)
    win.addEventListener('offline', stop, options)
    win.addEventListener('pagehide', stop, options)
    media.addEventListener('change', stop, options)
    effect = wash.animate([{ opacity: 0.94 }, { opacity: 0 }], {
      duration: 180, easing: 'cubic-bezier(.22,.62,.34,1)', iterations: 1,
    })
    effect.addEventListener('finish', stop, options)
    effect.addEventListener('cancel', stop, options)
    return stop
  } catch {
    stop()
  }
}
