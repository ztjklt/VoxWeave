// The recording, semantic decisions and public evidence stay in a single
// journal. Only a fully screened public graph can be divided for display.
// Never divide a transcript before withdrawal and correction checks.
const pageSize = 120
const pageTopics = 48
const edgeBudget = 16
const chapter = (label) => label && !/^(?:片段|原文片段|记录)\s*\d+$/u.test(label)
const address = (id) => /^(?:t\d{1,9}|p:r\d{1,10}:\d{1,6}|(?:number|metric):r\d{1,10})$/u.test(id)

function subjects(branch) {
  const items = []
  for (const g of branch.groups) {
    if (g.label) items.push(g)
    items.push(...g.items)
  }
  return items
}
const weight = (items) => 1 + items.reduce((n, item) => n + (item.formula ? 6 : 1), 0)

// Collections and approved lists normally fit intact. A single long list
// still needs a bounded view. Keep its actual heading in each continuation;
// no substitute title, duplicated claim or artificial relationship.
function pieces(branch, size) {
  if (size <= pageSize) return [branch]
  const parts = []
  let groups, cost, target
  function start() {
    groups = []
    parts.push({ ...branch, groups })
    cost = 1
    target = null
  }
  start()
  for (const group of branch.groups) {
    target = null
    for (const item of group.items.length ? group.items : [null]) {
      const add = item?.formula ? 6 : item ? 1 : 0
      if (cost + add + (!target && !!group.label ? 1 : 0) > pageSize) start()
      if (!target) {
        target = { ...group, items: [] }
        groups.push(target)
        if (group.label) cost++
      }
      if (item) target.items.push(item)
      cost += add
    }
  }
  return parts
}

function finish(page) {
  const labels = []
  const preview = []
  let title = '', lead = '', count = 0
  for (const { branch } of page.entries) {
    if (!title && chapter(branch.label)) title = branch.label
    labels.push(branch.label)
    let amount = 0
    for (const group of branch.groups) {
      if (group.label) labels.push(group.label)
      for (const item of group.items) {
        if (!item.text || item.poster) continue
        if (!lead) lead = item.text
        labels.push(item.text)
        amount++
      }
    }
    count += amount
    preview.push(amount)
  }
  return { index: page.index, anchor: page.anchor, title: title || lead || labels[0],
    count, preview, text: labels.join('\n'), related: [...page.related].sort((a, b) => a - b) }
}

export function needsSections(graph) {
  if (!graph?.branches?.length || graph.engineVersion !== 2) return false
  let total = 0
  for (const b of graph.branches) {
    total++
    for (const group of b.groups) total += group.items.length + Number(!!group.label)
    if (total > pageSize + 40) return true
  }
  return graph.branches.length > pageTopics + 16
}

// Generated headings can fill an entire section without any durable
// source address. A numeric selection then belongs only to the exact
// approved map and ordering that the presenter actually saw.
export function sectionSelection(selection, id, scope) {
  if (!selection || selection.id !== id) return null
  if (selection.number != null && !selection.anchor && (!scope || selection.scope !== scope)) return null
  return selection
}

// Expose addresses only to the local view/bookmark. The publishing path
// receives the numbered graph from sectionGraph, never this index.
export function sectionIndex(graph, projection, rows) {
  if (!needsSections(graph) || !projection?.publicIds || projection.failed) return

  const inverse = new Map()
  for (const [id, key] of projection.publicIds) if (address(id)) inverse.set(key, id)
  const ordinal = new Map(rows?.map((r, i) => [r.sourceId, i]))
  const order = new Map()
  for (const node of projection.knowledge?.nodes || []) {
    let first = Infinity
    for (const ref of node.refs || []) first = Math.min(first, ordinal.get(ref.sourceId) ?? Infinity)
    if (first < Infinity) order.set(projection.publicIds.get(node.id), first)
  }

  const entries = []
  for (const b of graph.branches) {
    const parts = pieces(b, weight(subjects(b)))
    for (const branch of parts) {
      const members = subjects(branch)
      const ids = [branch.id, ...members.map((m) => m.id)]
      // One heading may occur in multiple continuations. Its first public
      // occurrence owns the heading. Each other part has its own point.
      // A group inside a collection has no independent field placement.
      // Prefer the root, then one of its actual points for a saved address.
      const anchors = members.filter((m) => !m.items).map((m) => m.id)
      if (parts.length === 1) anchors.unshift(branch.id)
      const start = anchors.reduce((n, id) => Math.min(n, order.get(id) ?? Infinity), Infinity)
      entries.push({ branch, ids, anchors, start, cost: weight(members), ordinal: entries.length })
    }
  }
  // Display rank changes while a subject is being discussed. The original
  // order determines its chapter. A later correction stays at its source.
  entries.sort((a, b) => a.start - b.start)
  const pages = [], byAnchor = new Map(), byId = new Map(), owner = new Map()
  for (const entry of entries) {
    let page = pages.at(-1)
    if (!page || page.entries.length >= pageTopics || page.cost + entry.cost > pageSize ||
        page.entries.some((e) => e.branch.id === entry.branch.id)) {
      page = { index: pages.length, entries: [], cost: 0, related: new Set() }
      pages.push(page)
    }
    page.entries.push(entry)
    page.cost += entry.cost
    for (const id of entry.anchors) {
      const key = inverse.get(id)
      if (key && !byAnchor.has(key)) {
        byAnchor.set(key, page.index)
        page.anchor ??= key
      }
    }
    for (const id of entry.ids) {
      if (byId.has(id)) continue
      byId.set(id, page.index)
      owner.set(id, entry)
    }
  }
  if (pages.length < 2) return

  for (const link of [...(graph.links || []), ...(graph.connections || []).filter((e) => e.verified)]) {
    const a = byId.get(link.from), b = byId.get(link.to)
    if (a == null || b == null || a === b) continue
    pages[a].related.add(b)
    pages[b].related.add(a)
  }
  // A spoken return or correction can make an older chapter current.
  const latest = byId.get(graph.activeId) ?? pages.length - 1
  // An ordinal names one original piece before the source-order sort.
  // Together with the approved graph, this sequence describes every page,
  // including adjacent and cross-page references, without a lossy hash.
  const partition = pages.map(p => p.entries.map(e => e.ordinal).join('.')).join('/')
  return { pages, owner, byId, byAnchor, latest, overview: pages.map(finish),
    sourceBranches: graph.branches, partition }
}

function fields(data, ids) {
  if (!data) return data
  const result = {}
  for (const id of ids) if (Object.hasOwn(data, id)) result[id] = data[id]
  return result
}

function lastClaim(branch) {
  for (let i = branch.groups.length - 1; i >= 0; i--) {
    const point = branch.groups[i].items.findLast((p) => p.text && !p.poster)
    if (point) return point.id
  }
  return branch.id
}

// A collection can occupy most of its page. Give the next page one real
// line of context without copying every claim or detaching a formula from
// its variables. The source and IDs come from this approved graph only.
function previousClaim(entry) {
  const { branch } = entry
  for (let i = branch.groups.length - 1; i >= 0; i--) {
    const group = branch.groups[i]
    const point = group.items.findLast((p) =>
      typeof p.text === 'string' && p.text.trim() && !p.poster && !p.image && !p.variable && !p.formula)
    if (!point) continue
    return {
      branch: { ...branch, groups: [{ ...group, items: [point] }] },
      ids: [branch.id, group.id, point.id].filter(Boolean),
    }
  }
}

// An adjacent claim may be visible on both sides of a page boundary. A
// click should zoom in place while that exact claim is still approved and
// present. A withdrawn page address must never select its new occupant.
export function heldSection(graph, index, before, pinned) {
  if (!index) return
  const old = index.byAnchor.get(before?.anchor)
  const owner = index.byId.get(pinned)
  if (old != null && owner != null && owner !== old) {
    const part = sectionGraph(graph, index, old)
    if (part.branches.some(b => b.id === pinned ||
        b.groups.some(g => g.id === pinned || g.items.some(m => m.id === pinned)))) return old
  }
  return owner ?? old ?? (before ? index.latest : 0)
}

// Keep both endpoints of the currently discussed relation nearby. A recap
// may cite several sections. Carry its exact, currently approved items so
// the independent display can still validate a page solely from this frame.
export function sectionGraph(graph, index, number) {
  // The index holds references to approved branches. If a newer public
  // graph replaces them, an older index must never reintroduce their text.
  if (index && index.sourceBranches !== graph?.branches) return graph
  const page = index?.pages[number]
  if (!page) return graph
  const entries = [...page.entries]
  const topics = new Set(entries.map((e) => e.branch.id))
  const ids = new Set(entries.flatMap((e) => e.ids))
  const add = (entry, before = false) => {
    if (!entry || topics.has(entry.branch.id)) return
    topics.add(entry.branch.id)
    if (before) entries.unshift(entry)
    else entries.push(entry)
    for (const id of entry.ids) ids.add(id)
  }
  const active = ids.has(graph.activeId) ? graph.activeId : lastClaim(entries.at(-1).branch)
  if (graph.bridge && graph.bridge.focus === active) {
    add(index.owner.get(graph.bridge.from))
    add(index.owner.get(graph.bridge.to))
  }
  let allowance = edgeBudget
  const carry = new Set()
  for (const edge of [...(graph.links || []), ...(graph.connections || []).filter((e) => e.verified)]) {
    const other = edge.from === active ? edge.to : edge.to === active ? edge.from : null
    const entry = other && index.owner.get(other)
    if (!entry || ids.has(other) || carry.has(other)) continue
    if (!topics.has(entry.branch.id) && entry.cost <= allowance) {
      add(entry)
      allowance -= entry.cost
    } else if (allowance >= 3) {
      // A cited claim can live in a large collection. Preserve its real
      // group, heading and unique ID without duplicating the collection.
      carry.add(other)
      allowance -= 3
    }
  }
  // Retain context across a boundary. Those neighbours still have just
  // one permanent home in the overview and in the complete export.
  if (number > 0) {
    const older = index.pages[number - 1].entries
    for (let i = older.length - 1; i >= 0 && i >= older.length - 3; i--) {
      const entry = older[i]
      if (topics.has(entry.branch.id)) continue
      if (entry.cost > allowance) {
        // Explicit links always have priority. Don't add another claim if
        // the last group is already represented by a cross-page reference.
        if (i === older.length - 1 && allowance >= 3 && !entry.ids.some((id) => carry.has(id))) {
          add(previousClaim(entry), true)
        }
        break
      }
      add(entry, true)
      allowance -= entry.cost
    }
  }
  const branches = entries.map((e) => e.branch)
  for (const { id } of graph.closing?.items || []) carry.add(id)
  for (const id of carry) {
    if (ids.has(id)) continue
    const source = index.owner.get(id)?.branch
    if (!source) continue
    if (id === source.id) {
      branches.push({ ...source, groups: [] })
      ids.add(id)
      continue
    }
    const group = source.groups.find((g) => g.id === id || g.items.some((m) => m.id === id))
    if (!group) continue
    const item = group.items.find((m) => m.id === id)
    const n = branches.findIndex((b) => b.id === source.id)
    const part = n < 0 ? { ...source, groups: [] } : branches[n]
    const same = part.groups.find((g) => g.id === group.id)
    const groups = same
      ? part.groups.map((g) => g !== same || !item ? g : { ...g, items: [...g.items, item] })
      : [...part.groups, { ...group, items: item ? [item] : [] }]
    branches[n < 0 ? branches.length : n] = { ...part, groups }
    for (const key of [id, source.id, group.id]) ids.add(key)
  }
  const within = (e) => ids.has(e.from) && ids.has(e.to)
  const part = { ...graph, branches, activeId: active, sessionSection: number,
    links: (graph.links || []).filter(within),
    weights: fields(graph.weights, ids),
    aliases: Object.fromEntries(Object.entries(graph.aliases || {}).filter(([, to]) => ids.has(to))) }
  if (graph.resources) part.resources = fields(graph.resources, ids)
  if (graph.connections) part.connections = graph.connections.filter(within)
  if (graph.affinities) part.affinities = graph.affinities.filter(within)
  if (graph.storyOrder) part.storyOrder = graph.storyOrder.filter((id) => ids.has(id))
  if (graph.companions) part.companions = graph.companions.filter((id) => ids.has(id))
  if (graph.bridge && (graph.bridge.focus !== active || !within(graph.bridge))) delete part.bridge
  if (graph.shortFocus && !ids.has(graph.shortFocus)) delete part.shortFocus
  return part
}
