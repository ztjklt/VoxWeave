// A full map may contain hundreds of nodes. Keep the geometry and give the
// current claim an independently sized reading line. Look up both references
// in this public revision; never carry a previous label through a withdrawal.
const allowed = (n) => n?.label && !n.private && !n.withdrawn && !n.provisional &&
  !n.speakerReview && !n.draft && !n.opening && n.public !== false && n.visible !== false && n.allowed !== false &&
  !n.redacted && !n.masked && !n.hidden && !n.removed && !n.revoked && !n.suppressed &&
  !n.captionCheck && !n.gapReview && !n.partial && n.final !== false
const point = (n) => allowed(n) && n.kind === 'note' && n.role !== 'question'
const generic = /^(?:片段|原文片段|话题)\s*\d+$/u

export function fieldOrientation(world, previousId) {
  const active = world.byId.get(world.activeId)
  if (!allowed(active)) return null
  const owner = world.byId.get(active.owner)
  const source = world.byId.get(active.performance?.id) || active
  const title = allowed(owner) && !generic.test(owner.label) ? owner.label : active.label
  const current = { id: active.id, title, label: active.label }
  let previous = world.byId.get(previousId)
  if (previous === active || previous === source || !point(previous)) previous = null
  if (!previous && Number.isFinite(source.cue)) {
    for (const candidate of world.nodes) {
      if (candidate !== active && point(candidate) && Number.isFinite(candidate.cue) && candidate.cue < source.cue &&
        (!previous || previous.cue < candidate.cue)) previous = candidate
    }
  }
  if (!previous && world.excerpts) {
    // Only chronological excerpts have an ordering guarantee. Grid order in
    // a topic collection does not establish what the speaker just discussed.
    const index = world.nodes.indexOf(source)
    if (index > 0) previous = world.nodes.slice(0, index).findLast(n => n !== active && point(n))
  }
  return { current, previous: previous && { id: previous.id, title: previous.label, label: previous.label } }
}
