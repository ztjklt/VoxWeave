import { hasConditionalContext } from './captionScope.js'
import { captionTakesInk } from './voicePhrase.js'

// Public maps already apply permissions. Also fail closed on flagged,
// incomplete or stale objects at the instant of a camera exchange.
function approved(item) {
  return item && !item.private && !item.noRecord && !item.hidden && !item.draft &&
    !item.withdrawn && !item.provisional && !item.speakerReview && !item.review &&
    !item.checking && !item.captionCheck && !item.needsReview
}

// This path does not find new words. It can only keep ink that was already
// on an entire, unchanged, authorised final in this caption instance.
function body(cue, mark) {
  if (!approved(cue) || cue.final !== true || !cue.ink || !cue.inkSource || cue.clipped || cue.fading || cue.hold ||
      !Number.isSafeInteger(cue.serial) || cue.previous || cue.previousPhrase || cue.preview ||
      !mark || mark.provisional || !['clause', 'name', 'topic'].includes(mark.kind) ||
      !Number.isSafeInteger(mark.from) || !Number.isSafeInteger(mark.until) ||
      mark.from < 0 || mark.until <= mark.from || !captionTakesInk(cue) ||
      hasConditionalContext(cue.text) || /撤回|收回|删掉|作废|纠正|口误/u.test(cue.text)) return
  const parts = Array.from(cue.text.replace(/\s+/gu, ' '))
  if (mark.until <= parts.length && mark.stable === parts.length)
    return parts.slice(mark.from, mark.until).join('')
}

export function paintedInk(cue, visibleText) {
  const mark = cue?.inline || cue?.phrase
  if (!visibleText || !mark || (!cue.inline && !cue.box?.side) || cue.box?.slot) return
  if (body(cue, mark) === visibleText) return { mark, source: cue.inkSource, serial: cue.serial }
}

function unchangedObjects(before, after) {
  if (!before || !after || before.engineVersion !== 2 || after.engineVersion !== 2 ||
      before.sessionSection !== after.sessionSection || before.previewFocus || after.previewFocus) return false
  const valid = (world) => approved(world.byId?.get(world.activeId)) && Array.isArray(world.nodes) &&
    world.byId.size === world.nodes.length &&
    world.nodes.every((n) => approved(n) && n.id && world.byId.get(n.id) === n)
  if (!valid(before)) return false
  if (before === after) return true
  if (!Number.isSafeInteger(before.revision) || !Number.isSafeInteger(after.revision) ||
      after.revision < before.revision || !valid(after)) return false
  return before.nodes.every((n) => {
    const next = after.byId.get(n.id)
    return !!next && next.owner === n.owner && next.inside === n.inside &&
      next.label === n.label && next.detail === n.detail && next.kind === n.kind &&
      next.role === n.role && next.sourceId === n.sourceId &&
      next.recordId === n.recordId && next.speakerId === n.speakerId
  })
}

export function continueCaptionInk(cue, painted, before, after, now) {
  const mark = cue?.inline || cue?.phrase
  if (!mark || mark !== painted?.mark || cue.inkSource !== painted?.source ||
      cue.serial !== painted?.serial || !before || !after || before.mode || after.mode ||
      !after.captionHeight || !before.captionHeight || before.departingReading || after.departingReading ||
      before.scene || after.scene || !Number.isFinite(now) || !Number.isFinite(cue.settledAt) ||
      now < cue.settledAt || now - cue.settledAt > 1350 || !Number.isFinite(cue.expires) ||
      now >= cue.expires - 320 || !unchangedObjects(before.world, after.world)) return
  if (cue.inline && before.world.activeId !== after.world.activeId) return
  if (body(cue, mark)) return mark
}

// A docked line is independent of the new drawing. Beside another subject
// the original quote must match that exact public point before it can stay.
export function canKeepPosition(cue, box, camera) {
  if (!cue?.inline || !box || box.slot || !camera || camera.mode || !camera.captionHeight ||
      camera.world?.previewFocus || camera.scene) return false
  const words = body(cue, cue.inline)
  const point = camera.world?.byId?.get(camera.world.activeId)
  if (!words || !approved(point)) return false
  if (box.docked) return true
  // A quoted occurrence inside a longer label could be a denial or a
  // comparison. Accept only the entire unchanged label, not a substring.
  const label = typeof point?.label === 'string' ? point.label.replace(/\s+/gu, ' ').trim() : ''
  return !!(box.side && camera.settled &&
    !hasConditionalContext(label) && label.replace(/[。!！]+$/u, '') === words.replace(/[。!！]+$/u, ''))
}

export function retainedInk(cue, visible) {
  const mark = cue?.inline
  if (!mark || cue.fading || !Array.isArray(visible)) return
  const actual = body(cue, mark)
  if (!actual) return
  let cursor = mark.from, shown = ''
  for (const row of visible) {
    for (const {offset,glyph} of row) {
      if (!Number.isSafeInteger(offset) || typeof glyph !== 'string') return
      if (offset < mark.from || offset >= mark.until) continue
      if (offset !== cursor) return
      cursor += Array.from(glyph).length
      shown += glyph
    }
  }
  if (cursor === mark.until && shown === actual) return mark
}
