// One final can support several points. Their display order is a layout
// decision, not evidence that the speaker replaced one assertion by another.
// Keep all comparisons here transient and within the *same* original source.
export function keepSourcePoints(groups, rows, previous, media, activeId) {
  const prior = new Map()
  for (const node of previous?.knowledge?.nodes || []) {
    if (!node.id.startsWith('p:')) continue
    const key = node.id.slice(2, node.id.lastIndexOf(':'))
    if (!groups.has(key)) continue
    if (!prior.has(key)) prior.set(key, [])
    prior.get(key).push(node)
  }
  let sources
  for (const [key, points] of groups) {
    const old = prior.get(key) || []
    if (points.length === 1 && (!old.length ||
        (old.length === 1 && old[0].id === points[0].id))) continue
    sources ??= new Map(rows.map((row) => [row.sourceId, row.text]))
    const text = sources.get(key)
    const available = new Map()
    for (const node of old) {
      if (!available.has(node.label)) available.set(node.label, [])
      available.get(node.label).push(node.id)
    }
    // Reserve unchanged points before allocating a corrected or inserted
    // one. Save media by object before swapping any keys in the same map.
    const entries = points.map((point) => ({
      point,
      id: available.get(point.text)?.shift(),
      at: text?.indexOf(point.text) ?? -1,
      content: media.get(point.id),
      active: point.id === activeId,
    }))
    if (entries.length === 1 && old.length === 1) entries[0].id = old[0].id
    const reserved = new Set(entries.map((entry) => entry.id).filter(Boolean))
    // For a fresh reconstruction, unique verbatim spans have an intrinsic
    // order even if the saved outline was rearranged before reopening.
    if (entries.every((e) => e.at >= 0 && e.at === text.lastIndexOf(e.point.text)) &&
        new Set(entries.map((e) => e.at)).size === entries.length)
      entries.sort((a, b) => a.at - b.at)
    let next = 0
    for (const e of entries) {
      if (!e.id) {
        do e.id = 'p:' + key + ':' + ++next
        while (reserved.has(e.id))
        reserved.add(e.id)
      }
      media.delete(e.point.id)
    }
    const active = entries.find((e) => e.active)
    if (active) {
      const held = previous?.graph?.activeId &&
        entries.find((e) => previous.publicIds?.get(e.id) === previous.graph.activeId)
      activeId = held && old.length === entries.length && entries.every((e) =>
        old.some((node) => node.id === e.id && node.label === e.point.text),
      ) ? held.id : active.id
    }
    for (const e of entries) {
      e.point.id = e.id
      media.set(e.id, e.content)
    }
  }
  return activeId
}
