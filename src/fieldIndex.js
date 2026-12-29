// Only read the current public layout. In particular a recording's speaker
// name, the private transcript and its saved chapter hints never enter here.
const generic = /^(?:片段|原文片段|记录|话题)\s*\d+$/u
const eligible = (n) => !!n && typeof n.id === 'string' && n.id && n.id !== 'root' &&
  !n.private && !n.withdrawn && !n.provisional && !n.speakerReview && !n.draft &&
  !n.hidden && !n.noRecord && !n.review && !n.checking && !n.captionCheck && !n.needsReview &&
  !n.opening && !n.cover && [n.x,n.y,n.w,n.h].every(Number.isFinite) &&
  n.w > 0 && n.h > 0
const titleOf = (n) => typeof n?.label === 'string' ? n.label.trim() : ''
const noted = (n) => !!(n.poster || n.hasNotes || n.image)
const noteLabel = (n) => titleOf(n) || (n.image || n.poster ? '配图' : n.formula ? '公式' : '')

// The same checks govern the index, its detail list and a late click.
// A visible-looking child cannot grant access to a withdrawn parent.
function available(world, n) {
  if (!eligible(n) || world.byId.get(n.id) !== n) return false
  const owner = world.byId.get(n.owner)
  if (!eligible(owner) || owner.kind !== 'core' || owner.id !== owner.owner) return false
  if (!n.inside || n.inside === n.owner || n.inside === n.id) return true
  const parent = world.byId.get(n.inside)
  return eligible(parent) && parent.owner === n.owner
}

function related(world, point, mark) {
  if (!available(world, point) || !available(world, mark)) return false
  return point.id === mark.id || point.owner === mark.id ||
    (mark.kind === 'group' && point.owner === mark.owner && point.inside === mark.id)
}

function branchRows(world) {
  const ids = new Set(), duplicates = new Set()
  for (const n of world.nodes) {
    if (ids.has(n.id)) duplicates.add(n.id)
    ids.add(n.id)
  }
  const safe = (n) => eligible(n) && !duplicates.has(n.id) && world.byId.get(n.id) === n
  const branches = new Map()
  for (const hub of world.nodes) {
    if (!safe(hub) || hub.kind !== 'core' || hub.owner !== hub.id) continue
    branches.set(hub.id, { hub, members: [], points: [] })
  }
  for (const n of world.nodes) {
    if (!safe(n) || n.kind === 'core') continue
    const branch = branches.get(n.owner)
    if (!branch) continue
    if (n.inside && n.inside !== n.owner && n.inside !== n.id) {
      const group = world.byId.get(n.inside)
      if (!safe(group) || group.owner !== n.owner) continue
    }
    branch.members.push(n)
    if (n.kind === 'note') branch.points.push(n)
  }
  const rows = []
  for (const { hub, members, points } of branches.values()) {
    const title = titleOf(hub)
    const named = title && !generic.test(title)
    // When a neutral byline is all we know, quote the first public point.
    // Never make up a heading or use machine-generated text to name a claim.
    const lead = points.find((p) => titleOf(p))
    const target = named || !lead ? hub : lead
    const label = titleOf(target)
    if (!label) continue
    rows.push({ id: target.id, mark: hub.id, label,
      quote: target !== hub, subject: !!named,
      examples: points.filter(noteLabel).length, evidence: noted(hub) || members.some(noted),
      members: [hub.id, ...members.map((n) => n.id)] })
  }
  if (rows.length !== 1 || branches.size !== 1) return rows
  const { hub, members, points } = branches.values().next().value
  if (points.length < 2) return rows
  // A single semantic collection may contain many real subheadings. Retain
  // every group in source order, including ungrouped points and image notes.
  const groups = members.filter((n) => n.kind === 'group' && titleOf(n))
  const named = new Set(groups.length > 1 ? groups.map((n) => n.id) : [])
  const items = []
  for (const n of members) {
    const group = named.has(n.id)
    if (!group && (n.kind !== 'note' || named.has(n.inside))) continue
    const label = group ? titleOf(n) : noteLabel(n)
    if (!label) continue
    const inside = group ? points.filter((p) => p.inside === n.id) : []
    items.push({ id: n.id, mark: n.id, label, quote: !group, subject: group,
      examples: inside.filter(noteLabel).length, evidence: noted(n) || inside.some(noted),
      members: [n.id, ...inside.map((p) => p.id)] })
  }
  if (items.length < 2) return rows
  // The chapter itself owns only the heading marker; its details must
  // still include every point counted by the chapter button.
  if (rows[0].subject) items.unshift({ ...rows[0], entries: rows[0].members, members: [hub.id] })
  return items
}

export function fieldIndex(world, size, orientation) {
  if (!size || !orientation?.current || world?.engineVersion !== 2 ||
      !world.extent || !world.byId || !Array.isArray(world.nodes) ||
      !available(world, world.byId.get(orientation.current.id))) return
  const { width, height, top } = size
  const e = world.extent
  if (![width, height, top, e.x, e.y, e.w, e.h].every(Number.isFinite) ||
      width < 1 || height < 224 || e.w < 1 || e.h < 1) return
  const fit = Math.min(width / e.w, height / e.h)
  const type = Math.max(14, Math.ceil(26 * width / 1920))
  if (world.nodes.every((n) => !eligible(n) || (n.font || 40) * fit >= type)) return
  const rows = branchRows(world)
  if (rows.length < 2) return
  const current = orientation.current.id, previous = orientation.previous?.id
  for (const [i, item] of rows.entries()) {
    item.number = i + 1
    item.current = item.members.includes(current)
    item.previous = item.members.includes(previous)
  }
  // Keep the title, count and page controls on one line. The map needs
  // room for both locator shapes and a numbered branch. Size by text so
  // narrow presenter and viewer windows can both use the reading view.
  const minColumn = Math.ceil(type * 17.25)
  const minMap = Math.ceil(type * 5.5)
  if (width < minColumn + minMap) return
  const fraction = rows.length <= 7 ? .48 : rows.length <= 28 ? .56 : .64
  const room = Math.max(minColumn, Math.round(width * fraction))
  const map = width - room
  return indexPage({ width, height, top, map, room, type, rows, scale: Math.min(map / e.w, height / e.h) })
}

// The join badge occupies only a corner of the reading column. Repaginate
// that column without moving, rescaling or hiding any part of the map.
export function indexPage(layout, inset = 0) {
  const { height, room, type, rows } = layout
  const header = Math.ceil(type * 2.35)
  const listHeight = height - header - Math.max(0, inset) - 8
  const hidden = listHeight < Math.max(27, type * 1.69)
  // Give even the longest directory two lines per entry. Balance pages
  // so the active chapter never sits alone on the last page after a resize.
  const columns = Math.max(1, Math.floor((room - type) / (type * 12.1)))
  const maxRows = Math.max(1, Math.floor(listHeight / Math.max(32, type * 3.12)))
  const count = Math.ceil(rows.length / Math.ceil(rows.length / (maxRows * columns)))
  const cols = Math.max(1, Math.min(columns, Math.ceil(count / Math.max(1, Math.floor(listHeight / (type * 2.8))))))
  const across = Math.max(cols, Math.ceil(count / maxRows))
  const down = Math.ceil(count / across)
  const line = Math.min(type * 4.25, listHeight / down)
  const pages = Math.ceil(rows.length / count)
  const page = Math.max(0, Math.floor(rows.findIndex((row) => row.current) / count))
  return { ...layout, hidden, header, across, down, line: Math.max(0, line), count, pages, page }
}

// Match the physical map, including letterboxing. When nearby branches have
// coincident centres, move the index number, never the branch. A short leader
// marks the exact origin. Current and previous location pins keep priority.
export function indexPins(world, layout, rows, orientation) {
  const { map, height, scale, type } = layout
  const { x, y } = world.extent
  const pos = (n) => ({ x: (n.x - x) * scale + map / 2, y: (n.y - y) * scale + height / 2 })
  const w = Math.ceil(Math.max(type * 1.4, 23))
  const h = Math.ceil(Math.max(type * 1.12, 19))
  const placed = locationPins(world, layout, orientation)
  const pins = []
  const fits = (x, y) => x >= w / 2 + 1 && y >= h / 2 + 1 &&
    x <= map - w / 2 - 1 && y <= height - h / 2 - 1 &&
    !placed.some((p) => Math.abs(p.x - x) < w / 2 + (p.radius || w / 2) + 1 &&
      Math.abs(p.y - y) < h / 2 + (p.radius || h / 2) + 1)
  const ranked = [...rows].sort((a,b) => Number(b.current) - Number(a.current) ||
    Number(b.previous) - Number(a.previous) || a.number - b.number)
  for (const row of ranked) {
    const hub = world.byId.get(row.mark)
    if (!hub) continue
    const origin = pos(hub)
    let pin
    if (fits(origin.x, origin.y)) pin = origin
    if (!pin) {
      let best = Infinity
      for (let y = h / 2 + 2; y < height - h / 2 - 1; y += h + 2) {
        for (let x = w / 2 + 2; x < map - w / 2 - 1; x += w + 2) {
          const distance = (x - origin.x) ** 2 + (y - origin.y) ** 2
          if (distance >= best || !fits(x, y)) continue
          pin = { x, y }
          best = distance
        }
      }
    }
    if (!pin) continue
    placed.push(pin)
    pins.push({ ...pin, w, h, origin, row })
  }
  return pins.sort((a,b) => a.row.number - b.row.number)
}

// A single camera still covers the full public board. Reserve the reading
// lane in world units so a drag, a box selection or a wheel zoom continues
// to use exactly the same screen-to-map conversion as the visible points.
export function indexBounds(world, width, height, orientation) {
  const plan = fieldIndex(world, { width, height, top: 0 }, orientation)
  if (!plan || !(plan.scale > 0)) return
  const { x, y, w, h } = world.extent
  const space = plan.room / plan.scale
  return { x: x + space / 2, y, w: w + space, h }
}

// Resolve a row directly against the currently mounted map. Reusing a public
// number after a withdrawal is not a reason to apply an old click to its heir.
export function indexTarget(api, world, row) {
  const current = api?.current
  return !!(current?.mode?.fit && !current.selecting && current.world === world &&
    related(world, world.byId.get(row?.id), world.byId.get(row?.mark)))
}

export function branchPoints(world, row) {
  const entries = []
  const mark = world.byId.get(row.mark)
  for (const id of row.entries || row.members) {
    const n = world.byId.get(id)
    if (related(world, n, mark) && n.kind === 'note' && noteLabel(n))
      entries.push({ id, label: noteLabel(n), evidence: noted(n) })
  }
  return entries
}


// A very small cell can put a locator on the frame edge or on top of the
// neighbouring one. Keep the outline in place. Move just the marker and
// connect it back to the exact corner, preserving both shape and identity.
export function locationPins(world, layout, orientation) {
  const { map, height, type, scale } = layout
  const size = Math.max(12, Math.round(type * .68))
  const radius = Math.ceil(size * .71) + 4
  const space = radius * 2 + 3
  const clamp = (x, limit) => Math.max(radius, Math.min(limit - radius, x))
  const markers = []
  for (const kind of ['current', 'previous']) {
    const n = world.byId.get(orientation[kind]?.id)
    if (!available(world, n)) continue
    const origin = {
      x: (n.x - n.w / 2 - world.extent.x) * scale + map / 2,
      y: (n.y - n.h / 2 - world.extent.y) * scale + height / 2,
    }
    const p = { x: clamp(origin.x, map), y: clamp(origin.y, height) }
    const other = markers[0]
    if (other && Math.abs(p.x - other.x) < space && Math.abs(p.y - other.y) < space) {
      const distance = (q) => Math.hypot(q.x - origin.x, q.y - origin.y)
      const shifted = [
        { x: p.x, y: other.y - space }, { x: p.x, y: other.y + space },
        { x: other.x - space, y: p.y }, { x: other.x + space, y: p.y },
      ].filter((z) => z.x >= radius && z.y >= radius && z.x <= map - radius && z.y <= height - radius)
        .sort((a, b) => distance(a) - distance(b))[0]
      if (shifted) Object.assign(p, shifted)
    }
    markers.push({ ...p, origin, kind, size, radius })
  }
  return markers
}
