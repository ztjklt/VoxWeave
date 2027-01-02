import { compactHeading, indexPhrases, plainOpening, plainTopic } from './indexPhrase.js'
import { openFragment, standalone } from './engine/clauseCoverage.js'
import { evidenceScope } from './engine/evidence.js'
import { headingTerms, publicTerms } from './engine/publicTerms.js'
import { reportText } from './reportPolicy.js'
import { disputed, isQuestion, unreliable } from './statementChecks.js'

// Only read the current public layout. In particular a recording's speaker
// name, the private transcript and its saved chapter hints never enter here.
const generic = /^(?:片段|原文片段|记录|话题)\s*\d+$/u
const eligible = (n) => !!n && typeof n.id === 'string' && n.id && n.id !== 'root' &&
  n.public !== false && n.visible !== false && n.allowed !== false && !n.revoked && !n.removed &&
  !n.masked && !n.redacted && !n.suppressed && !n.partial && !n.gapReview && n.final !== false &&
  !n.private && !n.withdrawn && !n.provisional && !n.speakerReview && !n.draft &&
  !n.hidden && !n.noRecord && !n.review && !n.checking && !n.captionCheck && !n.needsReview &&
  !n.opening && !n.cover && [n.x,n.y,n.w,n.h].every(Number.isFinite) &&
  n.w > 0 && n.h > 0
export { eligible as publicFieldPoint }
const withheld = n => !n || n.covered || n.unverified || n.visibility === 'private' || n.repair?.falseStart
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

// Move a locator, never the underlying words. Only a content-free opening
// can yield and only to its immediate neighbour within the same group.
const preamble = /^(?:(?:嗯+|呃+)[，, ]*)?(?:那个|然后呢|也就是说|(?:接下来)?我(?:想|要)说的是)[，,。…\s]*$/u
const groupOf = n => n.inside || n.owner
function openingQuote(points, world, totals) {
  const first = points.find(p => titleOf(p))
  if (!first || !preamble.test(titleOf(first))) return first
  const next = points[points.indexOf(first) + 1]
  if (!next || first.inside !== next.inside || noted(first) || first.formula) return first
  // A later correction or an example must reach the scoped chooser
  // before the original two-line shortcut can move the anchor.
  if (spokenIndex(world) && (totals.get(groupOf(first)) !== 2 || !plainNote(first) || !plainNote(next) ||
      !plainOpening(first, next) || !unchanged(world.byId.get(next.owner)) ||
      (next.inside && !unchanged(world.byId.get(next.inside))))) return first
  const text = titleOf(next)
  return !/[，,：:；;！？!?“”「」\n]|[。]./u.test(text) &&
    standalone(text.replace(/。$/u,''),text) ? next : first
}

function branchRows(world, totals = new Map()) {
  const ids = new Set(), duplicates = new Set()
  for (const n of world.nodes) {
    if (ids.has(n.id)) duplicates.add(n.id)
    ids.add(n.id)
    if (n.kind === 'note') totals.set(groupOf(n), (totals.get(groupOf(n)) || 0) + 1)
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
    const lead = named ? null : openingQuote(points, world, totals)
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
  // Splitting a single section into individual notes must not orphan
  // its heading. Keep the notes' own current/previous markers separate.
  const sole = groups.length === 1 && ![world, hub, groups[0]].some(withheld) ? groups[0] : null
  if (rows[0].subject) {
    items.unshift({ ...rows[0], entries: rows[0].members, members: sole ? [hub.id, sole.id] : [hub.id] })
  } else if (sole) {
    const inside = points.filter(p => p.inside === sole.id)
    items.unshift({ id: sole.id, mark: sole.id, label: titleOf(sole), quote: false, subject: true,
      examples: inside.filter(noteLabel).length, evidence: noted(sole) || inside.some(noted),
      members: [sole.id], entries: [sole.id, ...inside.map(p => p.id)] })
  }
  return items
}

// Once separate excerpts become sections of one collection, their different
// sequence numbers alone no longer distinguish the subject matter. Keep
// the section and its printed number. Only repeat a complete, already
// displayed short line, never a caption, a source hint or part of a line.
const numberedSection = row => row.subject && row.id === row.mark && /^片段 [1-9]\d{0,3}$/u.test(row.label)
const unchanged = n => n && !n.imported && !n.manual && !n.edited && !n.editing && !n.custom &&
  !n.covered && !n.unverified && !n.repair && n.visibility !== 'private'
function sectionQuote(world, row, point) {
  if (!world.simpleMotion || !world.narration || world.bridge || !unchanged(world)) return false
  const section = world.byId.get(row.mark)
  const owner = world.byId.get(section?.owner)
  if (!unchanged(section) || !unchanged(owner) || !owner.collection || !section.inCollection ||
      section.kind !== 'group' || section.composition !== 'section' || section.label !== row.label ||
      section.inside !== section.id || section.linkTo !== owner.id) return false
  if (!unchanged(point) || point.kind !== 'note' || point.role !== 'claim' || !point.narratedExcerpt ||
      point.inside !== section.id || point.linkTo !== section.id || point.owner !== owner.id ||
      !point.inCollection || noted(point) || point.artSlot || point.generated || point.formula ||
      point.dictatedName || point.mark || point.detail || point.replyTo || point.listPart) return false
  const text = titleOf(point)
  return point.text === text && /^[\p{Script=Han}]{5,11}[。！]?$/u.test(text) &&
    !/^(?:[这那他她它我你您谁]|然后|所以|因为|但是|为了|至于|比如|接着|此外|还有|要是|只有|只要)/u.test(text) &&
    !preamble.test(text) && !openFragment(text) && !isQuestion(text) &&
    !unreliable.test(text) && !disputed.test(text) && !evidenceScope(text) && reportText(text)
}

// A section can move under a shared topic. Its number remains the
// destination. Repeat the public title only when this section itself
// supplies the same words. Never use another section or the transcript.
export function collectionHeading(world, section, owner, members) {
  if (!world.simpleMotion || !world.narration || world.bridge || world.engineVersion !== 2 ||
      !unchanged(world) || !unchanged(owner) || !unchanged(section) ||
      !available(world, section) || !available(world, owner) || !owner.collection ||
      owner.kind !== 'core' || owner.id !== section.owner || owner.arc || owner.annotation ||
      owner.image || owner.poster || owner.formula || owner.hasNotes || owner.artSlot ||
      !section.inCollection || section.composition !== 'section' ||
      section.linkTo !== owner.id || section.inside !== section.id ||
      !members?.length) return
  const title = titleOf(owner)
  if (!/^[\p{Script=Han}]{2,8}$/u.test(title) || !headingTerms(title).includes(title)) return
  let confirmed = false
  for (const [i, point] of members.entries()) {
    const line = titleOf(point)
    if (!related(world, point, section) || point.ordinal !== i + 1 ||
        point.linkTo !== section.id || point.inside !== section.id || !point.inCollection ||
        point.role !== 'claim' || !point.narratedExcerpt || point.detail ||
        point.text !== line || point.mark || !plainNote(point) ||
        !plainTopic(point) || openFragment(line)) return
    if (line !== title && line.includes(title) &&
        (publicTerms(line).includes(title) || line.startsWith(title) &&
          /^(?:已经|正在|一直|刚刚|即将|需要|现在|今天|明天|今年|的|又|也|要|将|在|会|是)/u.test(line.slice(title.length)))) {
      confirmed = true
    }
  }
  return confirmed ? title : undefined
}

// Two topics can have the same printed heading. Add a distinguishing
// quotation to the locator. Clicking the quotation should return to it.
// Leave the graph and ink intact. Use the current public map only.
function distinguish(world, rows, repeated) {
  const key = text => text.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase()
  const titles = new Map()
  const numbered = Symbol('numbered sections')
  for (const row of rows) {
    if (numberedSection(row)) continue
    const title = key(row.label)
    if (!titles.has(title)) titles.set(title, [])
    titles.get(title).push(row)
  }
  // A named neighbour also disqualifies a shared phrase. Its own title
  // stays on the regular path, whether supplied by the speaker or inferred.
  if (rows.some(numberedSection))
    titles.set(numbered, rows.filter(r => r.subject && world.byId.get(r.mark)?.kind === 'group'))
  for (const [title, peers] of titles) {
    if (title !== numbered) {
      if (peers.length < 2) continue
      // A repeated spoken heading keeps its text. Its extra quotation
      // needs the same scope, width and destination checks as other rows.
      if (repeated) {
        for (const row of peers) repeated.add(row)
        continue
      }
    }
    const mentions = new Map()
    const choices = peers.map(row => {
      const quotes = new Map()
      const points = branchPoints(world, row)
      for (const { id } of points) {
        const label = titleOf(world.byId.get(id))
        if (!label || preamble.test(label) || generic.test(label)) continue
        const value = key(title === numbered ? label.replace(/[。！]$/u, '') : label)
        if (value === title || quotes.has(value)) continue
        quotes.set(value, { id, label })
        mentions.set(value, (mentions.get(value) || 0) + 1)
      }
      // Do not jump over a lead-in or an attribution to promote its
      // example. A later correction also rules out a stand-alone locator.
      if (title === numbered && (!numberedSection(row) || points.length !== row.members.length - 1 ||
          !points.every(({ id }, i) => {
            const point = world.byId.get(id)
            return point.ordinal === i + 1 && sectionQuote(world, row, point)
          }))) return []
      return quotes
    })
    for (const [i, row] of peers.entries()) {
      for (const [word, quote] of choices[i]) {
        if (mentions.get(word) !== 1) continue
        row.locatorLabel = row.label + ' · ' + quote.label
        row.locatorId = quote.id
        break
      }
    }
  }
}

// A directory entry can own several excerpts after related remarks are
// regrouped. The two locators need their own original numbers. Do not use
// the title, a sibling, the current page or the row's position as evidence.
function locatorExcerpt(world, id) {
  if (!world.narration || !world.simpleMotion || world.bridge || !id) return
  const point = world.byId.get(id)
  if (!available(world, point)) return
  const owner = world.byId.get(point.owner)
  const nested = point.inside && point.inside !== point.owner
  const section = nested ? world.byId.get(point.inside) : owner
  if (nested && (section?.kind !== 'group' || section.inside !== section.id ||
      section.owner !== owner.id || !available(world, section))) return
  const label = nested ? section.label : owner.sequenceLabel || owner.label
  const match = typeof label === 'string' && /^片段\s*([1-9]\d{0,3})$/u.exec(label)
  if (!match) return
  // Obsolete owners and ambiguous identities never supply a new label.
  const path = new Set([id, section.id, owner.id])
  const seen = new Set()
  for (const node of world.nodes) {
    if (!path.has(node.id)) continue
    if (seen.has(node.id) || node !== world.byId.get(node.id)) return
    seen.add(node.id)
  }
  if (seen.size === path.size) return match[1].padStart(2, '0')
}

// The directory position is a navigation key, not a chapter number. A
// continuing ledger can absorb one chapter without renumbering the next.
// Keep the actual numbers only for a one-to-one run of public chapters.
function printedChapters(world, rows) {
  if (!world.narration || !world.simpleMotion || world.bridge || !unchanged(world) ||
      rows.length > 99 || rows.length < 2) return
  const numbers = []
  for (const row of rows) {
    const hub = world.byId.get(row.mark)
    if (!unchanged(hub) || hub.kind !== 'core' || hub.collection || hub.id !== hub.owner ||
        row.members.some(id => world.byId.get(id)?.kind === 'group')) return
    const excerpt = locatorExcerpt(world, row.mark)
    if (!excerpt || excerpt.length !== 2 || +excerpt <= (numbers.at(-1) || 0)) return
    numbers.push(+excerpt)
  }
  if (numbers.some((n,i) => n !== i+1))
    rows.forEach((row,i) => { row.chapterNumber = numbers[i] })
}

const spokenIndex = world => world.narration && !world.bridge && unchanged(world)
function plainNote(n, caption = false) {
  if (!unchanged(n) || noted(n) || n.artSlot || n.generated || n.formula || n.dictatedName ||
      n.replyTo || n.listPart || n.folio) return false
  const label = titleOf(n)
  const text = Object.getOwnPropertyDescriptor(n, 'text')
  return label && !/[\r\n]/u.test(label) && (!text || text.value === label ||
    (caption && typeof text.value === 'string')) && reportText(label)
}
const pageSources = new WeakMap()
const phraseSources = new WeakMap()

// The first visible note sets the group boundary. An omitted/ambiguous
// member is a gap, not permission to splice its neighbours together.
function phraseRows(page, context) {
  const { world, orientation, rows, totals, repeated } = context
  const groups = rows.map(row => {
    if ((!row.quote && !repeated.has(row)) || row.locatorId || row.entries) return
    const anchor = world.byId.get(row.id)
    const mark = world.byId.get(row.mark)
    if (!related(world, anchor, mark) || titleOf(anchor) !== row.label) return
    if (row.subject ? anchor !== mark : anchor.kind !== 'note') return
    const owner = world.byId.get(anchor.owner)
    const section = row.subject ? mark : world.byId.get(groupOf(anchor))
    if (!unchanged(owner) || !unchanged(section) || (section !== owner &&
      (section.kind !== 'group' || section.owner !== owner.id))) return
    const nodes = row.members.map(id => world.byId.get(id))
      .filter(n => n?.kind === 'note' && groupOf(n) === section.id)
    if (!nodes.length || ((row.subject || mark !== anchor) && nodes.length !== totals.get(section.id))) return
    const caption = row.quote && repeated.has(row) && nodes[0] === anchor && compactHeading(row.label)
    const points = []
    for (const n of nodes) {
      if (!related(world, n, mark) || n.owner !== anchor.owner || !plainNote(n, caption)) return
      points.push({ id: n.id, label: titleOf(n), role: n.role })
    }
    const place = row.current ? orientation.current : row.previous ? orientation.previous : null
    if (place && (world.activeId !== orientation.current.id ||
        !points.some(p => p.id === place.id && p.label === place.label))) return
    return { points, focus: place?.id, owner, section, anchor, caption }
  })
  const choices = indexPhrases(page, groups)
  return rows.map((row, i) => {
    const quote = choices[i]
    if (!quote) return row
    const selected = { ...row, locatorId: quote.id, locatorLabel: quote.label }
    const source = world.byId.get(quote.id)
    phraseSources.set(selected, { context, source, label: titleOf(source), group: groups[i],
      active: world.activeId, inset: page.inset })
    return selected
  })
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
  const totals = new Map()
  const rows = branchRows(world, totals)
  if (rows.length < 2) return
  const repeated = spokenIndex(world) && new Set()
  printedChapters(world, rows)
  distinguish(world, rows, repeated)
  const current = orientation.current.id, previous = orientation.previous?.id
  for (const [i, item] of rows.entries()) {
    item.number = i + 1
    item.current = item.members.includes(current)
    item.previous = item.members.includes(previous)
    if (item.current) {
      const excerpt = locatorExcerpt(world, current)
      if (excerpt && Number(excerpt) !== item.number) item.currentExcerpt = excerpt
    }
    if (item.previous) {
      const excerpt = locatorExcerpt(world, previous)
      if (excerpt && Number(excerpt) !== item.number) item.previousExcerpt = excerpt
    }
  }
  // Keep the title, count and page controls on one line. The map needs
  // room for both locator shapes and a numbered branch. Size by text so
  // narrow presenter and viewer windows can both use the reading view.
  const minColumn = Math.ceil(type * 17.25)
  const minMap = Math.ceil(type * 5.5)
  if (width < minColumn + minMap) return
  const room = Math.max(minColumn, Math.round(width * indexShare(rows.length)))
  const map = width - room
  const layout = { width, height, top, map, room, type, rows, scale: Math.min(map / e.w, height / e.h) }
  if (repeated && (repeated.size || rows.some(row => row.quote)))
    pageSources.set(layout, { world, orientation, rows, totals, repeated, size: { width, height, top } })
  return indexPage(layout)
}

const indexShare = count => count <= 7 ? .48 : count <= 28 ? .56 : .64

// At desktop widths the column minimum is already covered by its share.
// Leave a pixel for rounding. Derive this ceiling from the public world,
// not the post-fit height: changing the header cannot toggle its own rule.
export function indexFitHeight(world) {
  if (!world?.simpleMotion || world.bridge || world.engineVersion !== 2 || !world.byId || !Array.isArray(world.nodes)) return
  const { w, h } = world.extent || {}
  if (![w, h].every(n => Number.isFinite(n) && n >= 1)) return
  const count = branchRows(world).length
  if (count < 2) return
  const percent = 100 - Math.round(indexShare(count) * 100)
  return `calc((${percent}cqw - 1px) * ${h / w})`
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
  const result = { ...layout, hidden, header, across, down, line: Math.max(0, line), count, pages, page }
  const context = pageSources.get(layout)
  if (context) {
    pageSources.set(result, context)
    result.rows = hidden ? context.rows : phraseRows({ ...result, rows: context.rows, inset }, context)
  }
  return result
}

// Only the visible columns share the title strip. Keep page capacity,
// row order and the map transform independent of the last page's length.
export function indexColumns({ across, down }, rows) {
  return rows.length ? Math.min(across, Math.ceil(rows.length / down)) : across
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

// Describe a visible number and its real branch together. The map pane
// includes the camera's empty margins. If collision avoidance moved the
// pin across a third, keep only the direction the two positions agree on.
// These hints reuse the space under the serial reserved for current/previous.
export function indexPinDirections(layout, pins) {
  const { map, height, type, line, hidden, rows } = layout
  const hints = new Map()
  if (hidden || ![map, height, type, line].every(n => Number.isFinite(n) && n > 0) ||
      line < Math.max(42, type * 2.8)) return hints
  function sector(value, span) {
    return value < span / 3 ? -1 : value > span * 2 / 3 ? 1 : 0
  }
  const zones = new Set()
  for (const { x, y, origin, row } of pins) {
    if (rows[row.number - 1] !== row || ![x, y, origin.x, origin.y].every(Number.isFinite) ||
        origin.x < 0 || origin.x > map || origin.y < 0 || origin.y > height) continue
    const horizontal = sector(x, map), vertical = sector(y, height)
    const sameX = horizontal === sector(origin.x, map)
    const sameY = vertical === sector(origin.y, height)
    const side = sameX && horizontal ? (horizontal < 0 ? '左' : '右') : ''
    const level = sameY && vertical ? (vertical < 0 ? '上' : '下') : ''
    const hint = side ? side + (level || '侧') : level ? level + '方' : sameX && sameY ? '中部' : ''
    if (!hint) continue
    zones.add(hint)
    if (!row.current && !row.previous) hints.set(row, hint)
  }
  // A repeated location on every row would give no help finding a number.
  if (zones.size < 2) hints.clear()
  return hints
}

// Hover is temporary. A keyboard choice can resume underneath it, while an
// open sheet owns the highlight. Resolve the number only on this page and
// recheck the public branch before asking the ink layer to trace its cards.
export function indexPairedRow(world, layout, pins, { scope, pointing, focused, expanded }) {
  if (layout.hidden || withheld(world)) return
  const choice = pointing?.scope === scope ? pointing : focused?.scope === scope ? focused : null
  const number = expanded?.number ?? choice?.number
  if (!number) return
  const row = layout.rows[number - 1]
  if (!row || (expanded && expanded !== row) || !pins.some(p => p.row === row)) return
  const mark = world.byId.get(row.mark)
  for (const id of row.members) {
    const n = world.byId.get(id)
    if (!related(world, n, mark) || withheld(n) || withheld(world.byId.get(n.owner)) ||
        (n.inside && withheld(world.byId.get(n.inside)))) return
  }
  return row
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

export function indexDestination(api, world, row) {
  if (!indexTarget(api, world, row)) return
  if (row.readingOf) {
    const same = indexFocusLine(world, row.readingOf, row.orientation)
    if (same !== row.readingOf && same.id === row.id && same.label === row.label) return row.id
    return
  }
  const proof = phraseSources.get(row)
  if (proof) {
    // Recheck source identity and the full label (including what was
    // omitted), surrounding scope and uniqueness at the time of the click.
    const { context, active, source, label, group, inset } = proof
    if (context.world !== world || active !== world.activeId ||
        world.byId.get(row.locatorId) !== source || titleOf(source) !== label) return
    const full = fieldIndex(world, context.size, context.orientation)
    if (!full) return
    const fresh = (inset ? indexPage(full, inset) : full).rows[row.number - 1]
    const next = phraseSources.get(fresh)?.group
    if (next && next.anchor === group.anchor && next.owner === group.owner && next.section === group.section &&
        fresh.id === row.id && fresh.mark === row.mark && fresh.label === row.label &&
        fresh.current === row.current && fresh.previous === row.previous &&
        fresh.locatorId === row.locatorId && fresh.locatorLabel === row.locatorLabel) return row.locatorId
    return
  }
  if (!row.locatorId) return row.id
  // A stale locator can never redirect a press to a replacement note.
  if (numberedSection(row)) {
    const rows = branchRows(world)
    distinguish(world, rows)
    const fresh = rows.find(r => r.id === row.id)
    if (fresh?.locatorId === row.locatorId && fresh.locatorLabel === row.locatorLabel) return row.locatorId
    return
  }
  const point = branchPoints(world, row).find(p => p.id === row.locatorId)
  if (point && row.locatorLabel === row.label + ' · ' + point.label) return point.id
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

// In a multi-quote chapter the index normally starts at its opening
// sentence. When the ribbon points to another public sentence, the coloured
// row must describe and visit that exact point. Preserve named headings,
// disambiguating locators and the ordered list of all quotes.
export function indexFocusLine(world, row, orientation) {
  const place = row?.current ? 'current' : row?.previous ? 'previous' : null
  const point = place && orientation?.[place]
  if (!point || !world?.narration || world.bridge || world.engineVersion !== 2 ||
      orientation.current?.id !== world.activeId || !row.quote || row.subject ||
      row.locatorId || row.readingOf || row.examples < 2 || point.id === row.id ||
      !row.members?.includes(point.id)) return row
  const n = world.byId.get(point.id)
  const first = world.byId.get(row.id)
  const hub = world.byId.get(row.mark)
  if (!related(world, n, hub) || !related(world, first, hub) ||
      n.kind !== 'note' || first.kind !== 'note' || first.owner !== n.owner ||
      titleOf(n) !== point.label || !point.label || titleOf(first) !== row.label) return row
  const source = n.inside ? world.byId.get(n.inside) : hub
  if ([n, source, first, hub, world.byId.get(n.owner)].some(p =>
    !p || p.covered || p.unverified || p.visibility === 'private' || p.repair?.falseStart)) return row
  return { ...row, id: n.id, label: point.label, readingOf: row, orientation }
}

// The chapter is a destination in its own right. Keep it outside the
// numbered excerpts and do not carry a locator for a different note.
export function indexHeading(world, row, orientation) {
  // A chapter can own an active section even when the directory lists
  // only the chapter. The heading above its notes is a separate link.
  const current = orientation?.current
  if (row?.current && current && current.id === world.activeId && current.id !== row.id &&
      row.members?.includes(current.id) && !withheld(world)) {
    const n = world.byId.get(current.id), mark = world.byId.get(row.mark)
    const entry = world.byId.get(row.id)
    if (related(world, entry, mark) && titleOf(entry) === row.label &&
        related(world, n, mark) && (n.kind === 'group' || n.kind === 'core') &&
        ![n, mark, entry, world.byId.get(n.owner)].some(withheld) &&
        titleOf(n) && titleOf(n) === current.label?.trim())
      return { id: n.id, mark: row.mark, label: titleOf(n) }
  }
  if (!row?.subject || row.id !== row.mark) return
  const n = world.byId.get(row.mark)
  if (!available(world, n) || !['core', 'group'].includes(n.kind) || titleOf(n) !== row.label ||
      [n, world.byId.get(n.owner)].some(withheld)) return
  return { id: n.id, mark: n.id, label: row.label }
}

export function canExpandIndex(world, row, orientation) {
  return row.examples > 1 || (row.examples === 1 &&
    (row.subject || !!indexHeading(world, row, orientation)))
}

// Capture the displayed path at render, not just a reusable public ID.
// Resolve it again on activation, including the provenance of a longer quote.
export function indexDetailLink(world, row, point, approved, text = point.label) {
  const node = world.byId.get(point.id), mark = world.byId.get(row.mark)
  const owner = world.byId.get(node?.owner), parent = world.byId.get(node?.inside)
  const { activeId, revision } = world
  return () => {
    if (world.revision !== revision || world.activeId !== activeId || withheld(world) ||
        !related(world, node, mark) || node.id !== point.id || mark.id !== row.mark ||
        !owner || world.byId.get(node.owner) !== owner ||
        world.byId.get(node.inside) !== parent || [node, mark, owner].some(withheld) ||
        (node.inside && withheld(parent))) return
    if (point.mark) {
      if (!row.members.includes(node.id) || !['core', 'group'].includes(node.kind) ||
          titleOf(node) !== point.label) return
    } else if (node.kind !== 'note' || !(row.entries || row.members).includes(node.id) ||
        noteLabel(node) !== point.label || indexReading(world, row, point, approved) !== text) return
    return { id: point.id, mark: row.mark }
  }
}

function publicQuote(world, row, n) {
  const mark = world.byId.get(row.mark)
  if (world.engineVersion !== 2 || world.bridge || !unchanged(world) || !related(world, n, mark) ||
      !n.panel || n.kind !== 'note' || n.performance ||
      n.listPart || n.formula || n.poster || n.folio || n.dictatedName ||
      !unchanged(n) || !unchanged(mark) || !unchanged(world.byId.get(n.owner)) ||
      (n.inside && !unchanged(world.byId.get(n.inside)))) return
  const label = titleOf(n)
  // Do not look up a transcript, inherited field or deferred content.
  const line = Object.getOwnPropertyDescriptor(n, 'detail')?.value
  if (label && label === n.text && typeof line === 'string' && line.length <= 56 &&
      line !== label && line !== label + '。' &&
      line.includes(label) && line.indexOf(label) === line.lastIndexOf(label) &&
      reportText(label) && reportText(line)) return line
}

function printed(copy, line) {
  return !!line && copy?.isConnected && copy.textContent === line &&
    !copy.closest('[hidden], [inert], [aria-hidden="true"]') &&
    copy.parentElement?.getAttribute('aria-label')?.includes(line)
}

// A map may contain ancillary or ineligible details. Only a plain quote
// already printed in this card and its accessible name can be read here.
// No quote or strong reference to the previous page survives in state.
export function mountedIndexQuotes(api, world, row) {
  const root = api?.element
  if (!root?.isConnected || typeof WeakRef !== 'function' || world.engineVersion !== 2 || world.bridge ||
      api.current?.mode?.overview === 'complete' || !indexTarget(api, world, row)) return
  const members = new Set((row.entries || row.members).filter(id => {
    const n = world.byId.get(id)
    return n?.panel && n.kind === 'note' && Object.getOwnPropertyDescriptor(n, 'detail')?.value
  }))
  if (!members.size) return
  const cards = new Map()
  for (const card of root.querySelectorAll('.field-layer .field-node.field-note[data-id]')) {
    const id = card.dataset.id
    if (members.has(id)) cards.set(id, cards.has(id) ? null : card)
  }
  const quotes = new WeakMap(), hosts = new WeakMap()
  for (const [id, card] of cards) {
    const n = world.byId.get(id)
    if (!card || !n || card.dataset.owner !== n.owner) continue
    const line = publicQuote(world, row, n)
    if (!line) continue
    const copy = card.querySelector(':scope > .field-piece > .field-quote')
    if (printed(copy, line)) {
      quotes.set(n, new WeakRef(copy))
      hosts.set(n, new WeakRef(card))
    }
  }
  return { scope: new WeakSet([world, row]), quotes, hosts }
}

export function indexReading(world, row, point, approved) {
  if (!approved?.scope.has(world) || !approved.scope.has(row)) return point.label
  const n = world.byId.get(point.id)
  const copy = approved.quotes.get(n)?.deref()
  const card = approved.hosts?.get(n)?.deref()
  if (!card || card.dataset.id !== point.id || card.dataset.owner !== n.owner ||
      card.querySelector(':scope > .field-piece > .field-quote') !== copy) return point.label
  const line = copy && titleOf(n) === point.label && publicQuote(world, row, n)
  return printed(copy, line) ? line : point.label
}

// A manual overview can hold the camera on an older point while speech
// continues. Offer a local jump only for a later, explicitly identified
// note in this same public layout. A section may carry its own fallback
// last point, which is not evidence of new speech.
export function laterIndexPoint(world, layout) {
  if (!world?.narration || world.sessionSection != null || !layout?.rows ||
      !world.speakerId || world.speakerId === world.activeId) return
  const active = world.byId.get(world.activeId)
  const next = world.byId.get(world.speakerId)
  if (!available(world, active) || !available(world, next) || next.kind !== 'note' ||
      !titleOf(next) || active.performance?.id === next.id || next.performance?.id === active.id ||
      !Number.isFinite(active.cue) || !Number.isFinite(next.cue) || next.cue <= active.cue) return
  // A stale or ambiguous public path cannot be used to derive a new
  // shortcut. Check the visible section and owner as well as the point.
  for (const node of [active, next]) {
    const owner = world.byId.get(node.owner)
    const parent = node.inside ? world.byId.get(node.inside) : owner
    if ([node, parent, owner].some(n => !n || n.covered || n.unverified ||
        n.visibility === 'private' || n.repair?.falseStart)) return
    if (!layout.rows.some(item => item.members.includes(node.id))) return
  }
  const row = layout.rows.find(item => item.members.includes(next.id))
  if (!row || !branchPoints(world, row).some(item => item.id === next.id)) return
  return { row, id: next.id }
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
