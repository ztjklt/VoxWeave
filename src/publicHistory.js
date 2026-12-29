import { publishScene } from './composition.js'
import { isOutdated } from './playbook.js'
import { excerptNumber, publicImageSource } from './publicMap.js'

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
  if (card.img?.startsWith('data:') && !Object.values(view.fallback.photos || {})
    .some(photo => photo?.src === card.img)) return false
  return validWords(card, view.allowed)
}

export function publicHistory(view, history = []) {
  if (!view) return history
  if (view.failed) return []
  const { records, outline } = view.fallback
  return history.filter(shot => !isOutdated(shot, records, outline) && sceneAllowed(view, shot.scene, shot.ids))
}
