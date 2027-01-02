import { packFieldBookmark, readFieldBookmark } from './fieldBookmark.js'

// Panning is real work but a tour or temporary spotlight is not. During
// layout, reuse only a bookmark bound to exactly this source and session.
export function workingBookmark(data, projection, camera, last) {
  const ready = !!projection && !projection.failed && camera?.projection === projection
  const next = ready ? packFieldBookmark(data, camera) : undefined
  if (next && !camera.view?.tour && !camera.view?.temporary) return next
  return readFieldBookmark(data, last) || next
}

// Only pointer movement is coalesced. A change to the transcript, speaker
// notes or active section must be recorded without waiting for a pan to end.
export function archiveStep(cursor, revision, restoredView, session) {
  const previous = cursor.intent
  const opening = cursor.opening
  cursor.opening = null
  if (!previous && opening && opening === session) {
    // The layout effect applies the validated bookmark before the next
    // render. Neither this render nor that one is an edit to the source.
    cursor.intent = { ...revision, view: restoredView ?? revision.view, opened: true }
    return 'opened'
  }
  const same = previous?.content === revision.content && previous.section === revision.section
  if (same && previous.opened && previous.view === revision.view) return 'opened'
  cursor.intent = revision
  return same ? 'drag' : 'write'
}

export function scheduleArchive(step, save) {
  let request, timer, cancelled = false
  function flush() {
    if (cancelled) return false
    clearTimeout(timer)
    return request ??= save()
  }
  if (step === 'drag') timer = setTimeout(flush, 300)
  else flush()
  return {
    flush,
    cancel() {
      cancelled = true
      clearTimeout(timer)
    },
  }
}
