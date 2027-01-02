import { publishScene } from './composition.js'
import { isOutdated, manualFor } from './playbook.js'
import { excerptNumber, publicImageSource } from './publicMap.js'
import { avoidSubstitute } from './sourceMedia.js'

function validWords(card, allowed) {
  const heading = excerptNumber(card.label) ? card.label.replace(/·\d+$/u, '') : card.label
  if ([heading, card.text, card.question, card.speaker, card.host, card.group, card.tag, card.source,
    ...(card.points || [])].some(word => word && !allowed(word))) return false
  return [card.items, card.options, card.bars].every(list =>
    !list || list.every(item => validWords(item, allowed)))
}

// A private local replay archive can keep the exact original cut. Its
// publication controls may only refer to the sources still allowed now.
export function sceneAllowed(view, scene, ids = []) {
  if (!view) return true
  if (view.failed || !scene || !Array.isArray(ids) || !ids.every(view.available)) return false
  if (scene.img && !publicImageSource(scene.img)) return false
  const card = publishScene(scene, scene.theme, !view.hidden)
  if (view.blocked.size && !ids.length && !['idea', 'poll', 'brainstorm'].includes(card.kind) &&
      !view.fallback.outline.some(b => b.label === card.label)) return false
  if (card.img) {
    const live = view.fallback
    const specific = avoidSubstitute(card.text) || ids.some(id => avoidSubstitute(live.records[id]?.text))
    // A bundled illustration is no substitute for a requested original.
    // Reuse the current cue's own selection, never another topic's pixels.
    if (specific || card.img.startsWith('data:')) {
      // An ordinary cue may already own an automatically selected local image.
      const photo = ids.length === 1 && manualFor(live, { includeAutomatic: !specific }).get(ids[0])
      if (photo?.src !== card.img || (specific && photo.automatic)) return false
    }
  }
  return validWords(card, view.allowed)
}

export function publicHistory(view, history = []) {
  if (!view) return history
  if (view.failed) return []
  const { records, outline } = view.fallback
  return history.filter(shot => !isOutdated(shot, records, outline) && sceneAllowed(view, shot.scene, shot.ids))
}
