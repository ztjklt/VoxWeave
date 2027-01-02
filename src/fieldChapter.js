import { publicFieldPoint, collectionHeading } from './fieldIndex.js'

// The printed chapter tab is part of a real node. Keep the public graph,
// navigation ids, spoken phrase and the clickable extent unchanged.
const serial = /^片段\s*(\d{1,4})$/u
const width = s => Array.from(s).reduce((v, c) => v + (/^[ -~]$/u.test(c) ? .64 : 1), 0)

export function chapterTabs(world) {
  const tabs = new Map()
  if (!world.narration || !world.simpleMotion || world.bridge) return tabs
  const groups = new Map()
  const sections = []
  const current = new Map()
  const repeated = new Set()
  for (const n of world.nodes) {
    if (current.has(n.id)) repeated.add(n.id)
    current.set(n.id, n)
    if (n.kind === 'group' && n.composition === 'section' && serial.test(n.label))
      sections.push(n)
    // A chronological excerpt can be regrouped as an island, or be
    // temporarily revisited by the camera. Its ordinal does not change.
    if (n.kind !== 'note') continue
    if (!groups.has(n.owner)) groups.set(n.owner, [])
    groups.get(n.owner).push(n)
  }
  for (const [id, points] of groups) {
    const hub = world.byId.get(id)
    if (!hub || hub.kind !== 'core' || hub.w < 136 || hub.h < 58 || hub.image || hub.artSlot || hub.hasNotes || hub.collection ||
        hub.mark || hub.subtitle || hub.poster || hub.annotation || hub.performance || hub.formula) continue
    const index = serial.exec(hub.sequenceLabel || hub.label)?.[1]
    if (!index) continue
    if (!hub.compact && hub.sequenceLabel) continue
    const title = hub.sequenceLabel ? hub.label.trim() : ''
    if (title && (width(title) > 9 || /[\n\r]/u.test(title))) continue
    const single = points.length === 1 && points[0]
    // A question can be typeset as a question. Do not generate a summary
    // by cutting the first few characters out of the sentence.
    const question = hub.compact && single && (single.role === 'question' || /[?？]$/u.test(single.label))
    const head = title || (question ? '提问' : '')
    const number = index.padStart(2, '0')
    const size = Math.min(39, Math.floor((hub.w - 78) / Math.max(1, width(head) * 1.04)))
    if (!head || size >= 20)
      tabs.set(id, { number, head, size, reverse: hub.side < 0 })
  }
  // Regrouping can turn the former island into a numbered section.
  // Link the number to its current, visible parent without coining a
  // title, copying speech from a sibling or changing any graph key.
  if (!sections.length) return tabs
  const present = n => publicFieldPoint(n) &&
    !repeated.has(n.id) && current.get(n.id) === n && world.byId.get(n.id) === n
  const children = new Map()
  for (const [owner, points] of groups) {
    for (const n of points) {
      if (!n.inside || world.byId.get(n.inside)?.owner !== owner) continue
      if (!children.has(n.inside)) children.set(n.inside, [])
      children.get(n.inside).push(n)
    }
  }
  for (const n of sections) {
    const members = children.get(n.id)
    if (n.inside !== n.id || n.owner !== n.linkTo || !members?.some(present) || n.w < 180 || n.h < 65 ||
        !present(n) || n.arc || n.sectionCaption || n.image || n.artSlot ||
        n.annotation || n.hasNotes || n.poster || n.formula || n.performance) continue
    const index = serial.exec(n.label)?.[1]
    const hub = world.byId.get(n.owner)
    if (!index || !present(hub) || hub.kind !== 'core' || hub.owner !== hub.id ||
        hub.poster || hub.annotation || hub.image || hub.formula || hub.arc) continue
    const title = n.inCollection || hub.collection
      ? members.every(present) && collectionHeading(world, n, hub, members)
      : !hub.subtitle && typeof hub.label === 'string' && hub.label.trim()
    if (!title || width(title) > 9 || !/^[\p{Letter}][\p{Letter}\d ·-]*$/u.test(title) ||
        /^(?:原文片段|片段|记录|话题|发言人)\s*\d+$/u.test(title)) continue
    const size = Math.min(36, Math.floor((n.w - 90) / (width(title) * 1.08)))
    if (size >= 22)
      tabs.set(n.id, {number: index.padStart(2, '0'), head: title, size, reverse: n.column === 0})
  }
  return tabs
}
