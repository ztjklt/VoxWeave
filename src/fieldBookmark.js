import { rebindCollections, sameArchiveSource } from './engine/collectionMemory.js'

// Only a local, validated canvas may supply a bookmark. Public v1, v2, …
// identify one presentation and can be assigned to different objects after
// a cold restart. Keep structural source addresses, never labels or images.
const address = (id) =>
  typeof id === 'string' && /^(?:photo:)?(?:t\d{1,9}|p:r\d{1,10}:\d{1,6}|(?:number|metric):r\d{1,10})$/.test(id)
const coordinate = (n) => Number.isFinite(n) && Math.abs(n) <= 1e6
const viewId = (id) => typeof id === 'string' && /^v[1-9]\d{0,8}$/.test(id)

// An overview has no selection. Before a live split, locate only the plain
// focus directly below it. A public number alone cannot name a destination.
function overviewSource(id, projection, graph) {
  if (!projection?.publicIds || projection.failed || graph?.engineVersion !== 2 ||
      Object.hasOwn(graph.aliases || {}, id) ||
      !graph.branches?.some(b => b.id === id || b.groups.some(g => g.items.some(p => p.id === id)))) return
  let key
  for (const [candidate, value] of projection.publicIds) {
    if (value !== id) continue
    if (key || !address(candidate) || candidate.startsWith('photo:')) return
    key = candidate
  }
  const point = key && projection.knowledge?.nodes?.find(n => n.id === key)
  if (point?.status === 'confirmed' && point.refs?.length) return point
}

function overviewRef({ sourceId, revision, start, end }) {
  if (/^r[1-9]\d{0,9}$/.test(sourceId) && Number.isSafeInteger(revision) && revision > 0 &&
      Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0 && start < end)
    return [sourceId, revision, start, end].join('/')
}

export function checkedOverviewFocus(id, prior, projection, graph) {
  if (!viewId(id) || !projection?.sessionId || prior?.projection?.sessionId !== projection.sessionId) return
  const old = overviewSource(id, prior.projection, prior.graph)
  const next = old && overviewSource(id, projection, graph)
  if (!next || next.id !== old.id) return
  // Keep at least one unchanged proof. A withdrawal, replacement in the same
  // slot or an edited source alone must never revive a previous target.
  const current = new Set(next.refs.map(overviewRef).filter(Boolean))
  if (old.refs.some(ref => current.has(overviewRef(ref)))) return id
}

// A tour may momentarily visit an earlier chapter. Saving or closing
// during playback must not turn that stop into a permanent manual choice.
export function selectedSection(section, view) {
  const chosen = section?.manual || (view && !view.tour && !view.temporary)
  if (chosen && address(section?.anchor)) return section.anchor
}

// A local section is addressed by its original topic or a verified point.
// Never persist the position in the page list, which changes on withdrawal.
function validSection(data, id, owners) {
  if (!address(id)) return false
  if (/^t\d+$/.test(id)) return owners.has(id) && data.outline?.some(b => b.topicId === id)
  const source = /^(?:metric|number|p):(r[1-9]\d*)(?::[1-9]\d*)?$/.exec(id)?.[1]
  if (!source || !Array.isArray(data.engineV2.sources)) return false
  const index = data.engineV2.sources.findIndex(row => Array.isArray(row) && row[0] === source)
  const record = index >= 0 && data.records?.[index]
  return !!record && !(record.withdrawn || record.private || record.partial || record.draft || record.speakerReview)
}

function translate(view, key) {
  if (!view || view.tour || view.temporary) return
  if (view.fit === true)
    return view.overview === 'complete' ? { fit: true, overview: 'complete' } : { fit: true }
  if (view.focusId) {
    const focusId = key(view.focusId)
    if (focusId) return { focusId }
    return
  }
  if (view.anchor) {
    const a = view.anchor
    if (!Array.isArray(a.ids) || !a.ids.length || a.ids.length > 500) return
    const primaryId = key(a.primaryId)
    const ids = [...new Set(a.ids.map(key))]
    if (!primaryId || !ids.includes(primaryId) || !ids.every(Boolean)) return
    const padding = Number.isFinite(a.padding) ? Math.min(0.32, Math.max(0.06, a.padding)) : 0.13
    return { anchor: { primaryId, ids, padding } }
  }
  const { x, y, w, h, k } = view.region || view
  if (!coordinate(x) || !coordinate(y)) return
  if (view.region) {
    if ([w, h].every((v) => coordinate(v) && v > 0)) return { region: { x, y, w, h } }
  } else if (Number.isFinite(k) && k >= 0.0001 && k <= 100) return { x, y, k }
}

export function readFieldBookmark(data, value) {
  if (!value || value.schema !== 1 || data.needsReview || value.id !== data.id ||
      !data.engineV2?.checksum || value.source !== data.engineV2.checksum ||
      !Array.isArray(value.points) || value.points.length > 10000) return
  const points = []
  const known = new Set()
  for (const tuple of value.points) {
    if (!Array.isArray(tuple) || tuple.length !== 5) return
    const [id, slot, x, y, side] = tuple
    if (!address(id) || known.has(id) || !coordinate(x) || !coordinate(y) ||
        !Number.isInteger(slot) || slot < 0 || slot >= 20000 || (side !== 1 && side !== -1)) return
    points.push([id, slot, x, y, side])
    known.add(id)
  }
  const view = translate(value.view, (id) => address(id) ? id : undefined)
  const primary = address(value.primary) ? value.primary : null
  if (!points.length && !value.section) return
  if (value.section != null && !validSection(data, value.section, known)) return
  return {
    schema: 1, id: data.id, source: data.engineV2.checksum, points,
    ...(value.section && { section: value.section }),
    ...(view && (view.fit || view.anchor || view.focusId || (points.length && primary)) && { view, primary }),
  }
}

// For an intentional local copy only, after canvasData has rechecked the
// source. This never changes the bookmark in the other open document.
export function rebindFieldBookmark(copy, original) {
  if (copy === original) return copy
  const book = sameArchiveSource(copy, original) && readFieldBookmark(original, original.fieldBookmark)
  if (book) copy.fieldBookmark = { ...book, id: copy.id }
  else delete copy.fieldBookmark
  return rebindCollections(copy, original)
}

// Re-entering a section in the same session can reuse geometry. Do not keep
// an old graph, an image, a sentence or the full projection in that cache.
export function fieldVisit(position) {
  const { graph, view, projection, primary, section } = position || {}
  if (!graph?.placements || graph.engineVersion !== 2 ||
      !projection?.sessionId || projection.failed || !projection.publicIds) return
  const inverse = new Map()
  for (const [id, key] of projection.publicIds) if (address(id) && viewId(key)) inverse.set(key, id)
  const points = []
  for (const { id } of graph.branches) {
    const p = graph.placements[id]
    if (p && inverse.has(id)) points.push([inverse.get(id), graph.slots?.[id], p.x, p.y, p.side])
  }
  const entry = address(section) && projection.publicIds.get(section)
  const found = entry && graph.branches.some(b => b.id === entry ||
    b.groups.some(g => g.id === entry || g.items.some(item => item.id === entry)))
  if (!points.length && !found) return
  return {
    id: projection.sessionId, points, ...(found && { section }),
    view: translate(view, (id) => inverse.get(id)), primary: inverse.get(primary),
  }
}

export function packFieldBookmark(data, position) {
  if (!data.engineV2 || position?.projection?.sessionId !== data.id) return
  const visit = fieldVisit(position)
  if (visit) return readFieldBookmark(data, { ...visit, schema: 1, source: data.engineV2.checksum })
}

// New speech may split the map under a presenter who has already zoomed
// in. Carry a position only after translating it through the structural
// addresses in both projections. Clicking a different section explicitly
// clears the view, so that case uses the destination's own saved geometry.
export function restoreSectionVisit(prior, view, destination, projection, graph) {
  if (!prior || prior.projection.sessionId !== projection?.sessionId ||
      (prior.graph.sessionSection ?? 0) === (graph?.sessionSection ?? 0)) return
  const visit = view ? fieldVisit({ ...prior, view, section: undefined }) : destination
  return restoreFieldBookmark(visit, projection, graph)
}

// A reconstructed collection can straddle a different page boundary.
// Prefer its original page, including an overlapping neighbour. Redirect
// only a verified local selection, never a crop or a deleted address.
export function recoverSectionBookmark(book, index, projection, pageGraph) {
  if (!book?.section || !index || !projection?.publicIds || projection.failed ||
      book.id !== projection.sessionId) return
  const from = index.byAnchor.get(book.section)
  const chosen = book.view?.focusId || book.view?.anchor?.primaryId
  if (from == null || !address(chosen)) return
  const to = index.byId.get(projection.publicIds.get(chosen))
  const anchor = index.pages[to]?.anchor
  if (to == null || to === from || !address(anchor) || index.byAnchor.get(anchor) !== to) return
  if (restoreFieldBookmark(book, projection, pageGraph(from))?.view) return
  const next = { ...book, section: anchor, points: [] }
  // restoreFieldBookmark translates every selected point and the new
  // section entry through this session's current public graph.
  if (restoreFieldBookmark(next, projection, pageGraph(to))?.view) return next
}

export function restoreFieldBookmark(book, projection, graph) {
  if (!book || book.id !== projection?.sessionId || projection.failed ||
      graph?.engineVersion !== 2 || !projection.publicIds) return
  const visible = new Set()
  const owners = new Set()
  for (const b of graph.branches) {
    owners.add(b.id)
    visible.add(b.id)
    for (const group of b.groups) {
      if (group.label) visible.add(group.id)
      for (const item of group.items) visible.add(item.id)
    }
  }
  const key = (id) => {
    const v = projection.publicIds.get(id)
    if (viewId(v) && visible.has(v)) return v
  }
  if (book.section && !key(book.section)) return
  const slots = Object.create(null)
  const placements = Object.create(null)
  for (const [id, slot, x, y, side] of book.points) {
    const v = key(id)
    if (!owners.has(v)) continue
    slots[v] = slot
    placements[v] = { x, y, side }
  }
  // Generated headings can have no permanent structural address at all.
  // A confirmed child still identifies the section, never a freehand crop.
  const positioned = !!Object.keys(placements).length
  if (!positioned && !book.section) return
  const view = translate(book.view, key)
  if (view?.anchor) view.anchor.revision = graph.revision
  const available = view && (view.focusId || view.anchor || view.fit || (positioned && key(book.primary)))
  return { slots, placements, view: available ? view : null }
}
