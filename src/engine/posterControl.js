// Presenter gestures only. A missing/late ticket may never turn the
// "remove" gesture into another operation or resume a paused projection.
export function posterShortcut(event) {
  if (!event?.isTrusted || event.defaultPrevented || event.repeat || event.isComposing ||
      event.keyCode === 229 || !event.altKey || !event.shiftKey || event.ctrlKey ||
      event.metaKey || event.getModifierState?.('AltGraph')) return
  const path = event.composedPath?.() || [event.target]
  if (path.some(node => node?.isContentEditable || node?.matches?.(
    'input, textarea, select, [role="textbox"], [role="combobox"], [role="searchbox"], dialog, [inert]',
  ))) return
  if (event.code === 'KeyH') return 'remove'
  if (event.code === 'KeyB') return 'pause'
}

function originalSource(scene, id) {
  if (!id || scene?.activeId !== id) return
  let found
  for (const branch of scene.branches) {
    for (const group of branch.groups) {
      for (const point of group.items) {
        if (point.id !== id) continue
        if (found || !point.poster || point.posterPartial || !point.image) return
        found = point.image
      }
    }
  }
  return found
}

// A decoded thumbnail, another page, or pixels left over from the
// preceding render cannot establish readiness for this gesture.
export function posterImageState(graph, image, width, height) {
  const src = originalSource(graph, graph?.activeId)
  if (!src || !image?.isConnected || image.getAttribute('src') !== src) return
  if (!image.complete) return 'loading'
  if (!image.naturalWidth || !image.naturalHeight || image.currentSrc !== src) return
  const box = image.getBoundingClientRect()
  if (box.width > 0 && box.height > 0 && box.right > 0 && box.bottom > 0 &&
      box.left < width && box.top < height) return 'ready'
}

// This identifies visible pixels, not a speech target. The emergency
// action never receives a card ID, a grant, a record, or a hold array.
export function focusedOriginal(session, projection, graph, art) {
  const id = graph?.activeId
  if (!id || graph.revision == null || !session?.id || projection?.sessionId !== session.id || projection.failed ||
      art?.sessionId !== session.id || art.focusId !== id || art.revision !== graph.revision ||
      !art.visible?.some(p => p.pointId === id)) return false
  const src = originalSource(graph, id)
  return !!src && originalSource(projection.graph, id) === src && !!projection.posterSources?.includes(src)
}
