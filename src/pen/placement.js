import { artWithheld } from './intent.js'
import { unavailable } from '../motion/utterance.js'

// Match only a unique, already public point. Do not seek through private
// source rows or borrow the following utterance when the map changes.
export function visiblePoint(graph, id) {
  if (!graph?.narrated || graph.bridge || !id || artWithheld(graph)) return
  let match
  for (const branch of graph.branches || []) for (const group of branch.groups || []) {
    for (const item of group.items || []) {
      if (item.id !== id) continue
      if (match || artWithheld(branch) || artWithheld(group) || artWithheld(item) || unavailable(item) || item.generated || item.poster || item.hasNotes || item.artSlot ||
          item.formula || item.mark || item.variable || item.image && !item.autoPhoto ||
          item.actorId || item.listPart ||
          !item.text?.trim()) return
      match = item.text
    }
  }
  return match
}

// Re-evaluate the public outline on every render and when applying a choice.
// Existing photos can be deliberately replaced, never removed by this check.
export function availablePlacement(approval, session, label, anchor) {
  const target = approval?.fallback || session
  if ((approval && (approval.failed || artWithheld(approval))) || artWithheld(target)) return false
  if (!label) return !anchor
  const rows = target.outline?.filter(b=>b.label === label)
  if (rows?.length !== 1 || artWithheld(rows[0])) return false
  return !anchor || rows[0].points?.filter(point=>point === anchor).length === 1
}

export function inkPlacement(approval, word) {
  if (!word || approval?.failed || !approval?.fallback || artWithheld(approval) || artWithheld(approval.fallback)) return
  const { outline = [], photos } = approval.fallback
  const same = v => typeof v === 'string' && v.trim().replace(/。$/u,'') === word.trim().replace(/。$/u,'')
  const hints = outline.flatMap(b=>b.points?.filter(same).map(anchor=>({label:b.label,anchor})) || [])
  if (hints.length !== 1) return
  const [only] = hints
  if (!only.label || photos?.[only.label] || !availablePlacement(approval, null, only.label, only.anchor)) return
  return only
}
