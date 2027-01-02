// The recording, semantic decisions and public evidence stay in a single
// journal. Only a fully screened public graph can be divided for display.
// Never divide a transcript before withdrawal and correction checks.
const pageSize = 120
const pageTopics = 48
const edgeBudget = 16
const chapter = (label) => label && !/^(?:片段|原文片段|记录)\s*\d+$/u.test(label)
const address = (id) => /^(?:t\d{1,9}|p:r\d{1,10}:\d{1,6}|(?:number|metric):r\d{1,10})$/u.test(id)

// Keep the public order of all ids. Only the root of an unsplit topic
// and its actual points can anchor a section, never a group heading.
function sectionEntry(branch, ordinal, order, whole) {
  const ids = [branch.id], anchors = whole ? [branch.id] : []
  let start = whole ? order.get(branch.id) ?? Infinity : Infinity
  let cost = 1
  for (const group of branch.groups) {
    if (group.label) {
      ids.push(group.id)
      cost += group.formula ? 6 : 1
    }
    for (const item of group.items) {
      ids.push(item.id)
      cost += item.formula ? 6 : 1
      if (!item.items) {
        anchors.push(item.id)
        start = Math.min(start, order.get(item.id) ?? Infinity)
      }
    }
  }
  return { branch, ids, anchors, start, cost, ordinal }
}

// Collections and approved lists normally fit intact. A single long list
// still needs a bounded view. Keep its actual heading in each continuation;
// no substitute title, duplicated claim or artificial relationship.
function pieces(branch) {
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

function finish(page, proof) {
  const labels = []
  const preview = proof ? null : []
  let title = '', lead = '', count = 0
  for (const { branch } of page.entries) {
    if (!proof && !title && chapter(branch.label)) title = branch.label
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
    preview?.push(amount)
  }
  if (proof) return { anchor: page.anchor, count, text: labels.join('\n') }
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
  return indexSections(graph, projection, rows, false)
}

// Rebuild the same pages, addresses, counts and text for every proof.
// Only navigation needs the reverse carry map, cross-page links and the
// partition string. The row positions belong to this synchronous read.
export function sectionProofIndex(graph, projection, rows) {
  return indexSections(graph, projection, rows, true)
}

function indexSections(graph, projection, rows, reading) {
  if (!needsSections(graph) || !projection?.publicIds || projection.failed) return

  // A navigation anchor may be structurally usable even when it cannot
  // prove ownership. Count competing addresses of every type for proofs.
  const inverse = new Map(), owners = reading ? new Map() : null
  for (const [id, key] of projection.publicIds) {
    if (address(id)) inverse.set(key, id)
    if (owners) owners.set(key, owners.has(key) ? null : id)
  }
  const ordinal = new Map()
  if (rows) for (let i = 0; i < rows.length; i++) ordinal.set(rows[i].sourceId, i)
  const order = new Map(), byPublicId = reading ? new Map() : null
  for (const node of projection.knowledge?.nodes || []) {
    const id = projection.publicIds.get(node.id)
    if (owners && id && owners.get(id) === node.id)
      byPublicId.set(id, byPublicId.has(id) ? null : node)
    let first = Infinity
    for (const ref of node.refs || []) first = Math.min(first, ordinal.get(ref.sourceId) ?? Infinity)
    if (first < Infinity) order.set(id, first)
  }

  const entries = []
  for (const b of graph.branches) {
    const entry = sectionEntry(b, entries.length, order, true)
    if (entry.cost <= pageSize) entries.push(entry)
    else {
      const parts = pieces(b)
      for (const part of parts) entries.push(sectionEntry(part, entries.length, order, parts.length === 1))
    }
  }
  // Display rank changes while a subject is being discussed. The original
  // order determines its chapter. A later correction stays at its source.
  entries.sort((a, b) => a.start - b.start)
  const pages = [], byAnchor = new Map(), byId = new Map(), owner = reading ? null : new Map()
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
      owner?.set(id, entry)
    }
  }
  if (pages.length < 2) return

  // A spoken return or correction can make an older chapter current.
  const latest = byId.get(graph.activeId) ?? pages.length - 1
  if (reading) return { pages, byId, latest, ordinal, owners, byPublicId, overview: pages.map(p => finish(p, true)) }

  for (const link of [...(graph.links || []), ...(graph.connections || []).filter((e) => e.verified)]) {
    const a = byId.get(link.from), b = byId.get(link.to)
    if (a == null || b == null || a === b) continue
    pages[a].related.add(b)
    pages[b].related.add(a)
  }
  // An ordinal names one original piece before the source-order sort.
  // Together with the approved graph, this sequence describes every page,
  // including adjacent and cross-page references, without a lossy hash.
  const partition = pages.map(p => p.entries.map(e => e.ordinal).join('.')).join('/')
  return { pages, owner, byId, byAnchor, latest, overview: pages.map(p => finish(p, false)),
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
