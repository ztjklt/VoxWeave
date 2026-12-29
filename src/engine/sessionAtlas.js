// Private source lookup and the small, explicitly previewed projection have
// different data types. Neither public IDs nor private addresses are durable.
import { evidenceIndex, validRef } from './evidence.js'
import { sectionIndex } from './longSession.js'
import { reportPending, reportText } from '../reportPolicy.js'
import { projectionPolicy } from '../stageRelations.js'

const { concept } = projectionPolicy({ outline: [] })
const shortName = value => typeof value === 'string' && /^[\p{L}\p{M}\p{N} ·-]{2,10}$/u.test(value)
  && !/^(?:原文片段|片段|记录|发言人|说话人|未知|未命名|主题|议题|第\s*\d+\s*段)\s*\d*$/u.test(value)
  && !/\d{4}|(?:http|javascript|\btoken\b)|^(?:t|v|r)\d+$/iu.test(value)
  && value.trim() === value && reportText(value) && concept(value.replace(/[ ·-]/gu,''))
const unsigned = (n, max) => Number.isSafeInteger(n) && n >= 0 && n <= max
const fields = (value, names) => !!value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === names.length && names.every(k => Object.hasOwn(value, k))
const label = v => v === '' || shortName(v)
const position = (p, total) => fields(p, ['page', 'topic', 'title']) &&
  unsigned(p.page, total) && p.page > 0 && unsigned(p.topic, 48) && p.topic > 0 && label(p.title)

// This is the only extra projection object. Reconstruct it from primitives
// at both ends. Unknown fields, page gaps and out-of-range locators invalidate
// the whole card. The viewer cannot use the card to reconstruct a transcript.
export function readAtlas(data) {
  if (!fields(data, ['v','total','live','here','prior','groups']) || data.v !== 1 ||
    !unsigned(data.total, 9999) || data.total < 2 || !unsigned(data.live, data.total) || !data.live ||
    !position(data.here, data.total) || (data.prior !== null && !position(data.prior, data.total)) ||
    !Array.isArray(data.groups) || data.groups.length !== Math.min(6, data.total) ||
    (data.prior && data.prior.page === data.here.page && data.prior.topic === data.here.topic)) return null
  let next = 1
  const groups = []
  for (const g of data.groups) {
    if (!fields(g, ['from','to','topics','notes','title']) ||
      g.from !== next || !unsigned(g.to, data.total) || g.to < next ||
      !unsigned(g.topics, (g.to - g.from + 1) * 48) || g.topics < g.to - g.from + 1 ||
      !unsigned(g.notes, (g.to - g.from + 1) * 120) || !label(g.title)) return null
    for (const p of [data.here, data.prior]) {
      // Every other page owns at least one topic.
      if (p && p.page >= g.from && p.page <= g.to && p.topic > g.topics - (g.to - g.from)) return null
    }
    groups.push({ from:g.from, to:g.to, topics:g.topics, notes:g.notes, title:g.title })
    next = g.to + 1
  }
  if (next !== data.total + 1) return null
  const point = p => p && { page:p.page, topic:p.topic, title:p.title }
  return { v:1, total:data.total, live:data.live, here:point(data.here), prior:point(data.prior), groups }
}

function available(input) {
  const { session, projection, rows, section, graph, visible } = input
  return !!session?.id && session.id === projection?.sessionId && !projection.failed &&
    Array.isArray(rows) && Array.isArray(session.records) && rows.length === session.records.length &&
    Array.isArray(session.outline) && projection.publicIds instanceof Map && projection.blocked instanceof Set &&
    Array.isArray(projection.knowledge?.nodes) && section?.total > 1 && !graph?.closing &&
    graph?.engineVersion === 2 && visible?.engineVersion === 2 && visible.sessionSection === section.index &&
    !visible.closing
}

function reading(input) {
  const { session, projection, rows } = input
  const evidence = evidenceIndex(rows), source = new Map(rows.map((r,i) => [r.sourceId,i]))
  const policy = projectionPolicy(session)
  const valid = ref => {
    if (!validRef(ref,evidence)) return
    const i = source.get(ref.sourceId), row = rows[i], original = session.records[i]
    if (projection.blocked.has(i) || projection.withdrawn?.has(i) || row !== evidence.get(ref.sourceId) ||
      reportPending(row) || reportPending(original) || original.text !== row.text ||
      !reportText(row.text) || !policy.safe(row.text)) return
    return { i, row, fragment:row.text.slice(ref.start,ref.end) }
  }
  const byPublicId = new Map()
  const owners = new Map()
  for (const [source,id] of projection.publicIds)
    owners.set(id,owners.has(id) ? null : source)
  for (const node of projection.knowledge.nodes) {
    const id = projection.publicIds.get(node.id)
    if (id && owners.get(id) === node.id) byPublicId.set(id,byPublicId.has(id) ? null : node)
  }
  return { valid, byPublicId, policy, owners }
}

function location(graph, wanted) {
  for (const b of graph?.branches || []) {
    if (b.id === wanted) return { branch:b, item:b }
    for (const g of b.groups) {
      if (g.label && g.id === wanted) return { branch:b, item:g }
      const point = g.items.find(item => item.id === wanted)
      if (point) return { branch:b, item:point }
    }
  }
}

// Only an explicit selection or a settled active object. A free rectangle,
// overview, tour or pending preview has no unambiguous current statement.
function target(input) {
  const { view, visible } = input
  return view ? view.focusId || view.anchor?.primaryId : visible?.activeId
}
export function branchAt(input) {
  if (!available(input)) return null
  const { visible, graph, projection } = input
  const id = target(input) || visible.activeId
  const loc = location(visible, id)
  if (!loc || !location(graph, id)) return null
  let branch, source
  for (const [address,key] of projection.publicIds) {
    if (key === loc.branch.id) {
      if (branch) return null
      branch = address
    }
    if (key === id) {
      if (source) return null
      source = address
    }
  }
  return branch && source ? { id, source, branch, publicId:loc.branch.id } : null
}

// A presenter action may expose just the literal, already visible words.
// Never include an unseen prefix/suffix, editor text, name, old version,
// unverified summary or private neighboring statement.
export function currentQuote(input) {
  if (!available(input)) return null
  const id = target(input)
  if (!id || input.view?.tour || !input.view && input.visible.shortFocus) return null
  const shown = location(input.visible,id)?.item
  const known = location(input.graph,id)?.item
  if (!shown?.text || shown.text !== known?.text || shown.poster || shown.formula || shown.variable ||
    shown.mark || shown.text.length > 360 || !reportText(shown.text)) return null
  const {valid, byPublicId, policy} = reading(input)
  const node = byPublicId.get(id)
  if (!node || node.refs?.length !== 1 || node.names || node.generated ||
    node.label !== shown.text || !policy.safe(shown.text) || node.requires?.some(r => !valid(r))) return null
  const ref = node.refs[0]
  const fit = valid(ref)
  if (!fit) return null
  const text = shown.text
  const start = fit.fragment.indexOf(text)
  if (start < 0 || fit.fragment.lastIndexOf(text) !== start) return null
  return { id, number:fit.i+1, text, start:ref.start+start, revision:ref.revision,
    whole:fit.row.text.replace(/[。！？.!?]$/u,'') === text.replace(/[。！？.!?]$/u,'') }
}

export function composeAtlas(input, current, prior) {
  if (!available(input) || !current) return null
  const { section, projection, graph, rows } = input
  const index = sectionIndex(graph, projection, rows)
  if (!index || index.pages.length !== section.total || section.index >= index.pages.length ||
    index.latest !== section.latest) return null
  const {valid, byPublicId, policy, owners} = reading(input)
  const active = branchAt(input)
  if (!active || active.id !== current.id || active.source !== current.source) return null
  // Section titles may be verbatim excerpts. Use only actual public topic
  // headings that can be checked against their own source records.
  function heading(b) {
    if (!b || b.role !== 'topic' || !shortName(b.label) || !policy.safe(b.label)) return ''
    const node = byPublicId.get(b.id)
    if (!node || node.label !== b.label || node.generated || node.names || !node.refs?.length ||
      node.requires?.some(r => !valid(r))) return ''
    const evidence = node.refs.map(valid)
    if (!evidence.every(Boolean) || !evidence.some(e => e.fragment.includes(b.label)) ||
      evidence.some(e => e.row.text.replace(/[。！？.!?]$/u,'') === b.label)) return ''
    return b.label
  }
  function resolve(place) {
    if (!place || !place.source || !place.branch || owners.get(place.publicId) !== place.branch ||
      owners.get(place.id) !== place.source) return null
    // Never reuse a vacated numerical ID as a previous location. Only a
    // current, fully public owner can confer a position, even without a title.
    const node = byPublicId.get(place.id)
    if (!node?.refs?.length || !node.refs.every(valid) || node.requires?.some(r => !valid(r))) return null
    const page = index.pages[index.byId.get(place.id)]
    if (!page) return null
    const topic = page.entries.findIndex(e => e.ids.includes(place.id) && e.branch.id === place.publicId)
    if (topic < 0) return null
    return { page:page.index+1, topic:topic+1, title:heading(page.entries[topic].branch) }
  }
  const here=resolve(current), before=resolve(prior)
  if (!here) return null
  const previous = before && (before.page !== here.page || before.topic !== here.topic) ? before : null
  const groups = []
  const n = Math.min(6,index.pages.length)
  for (let i=0;i<n;i++) {
    const from=Math.floor(i*index.pages.length/n), end=Math.floor((i+1)*index.pages.length/n)
    let topics=0, notes=0, title=''
    for (const page of index.pages.slice(from,end)) {
      topics+=page.entries.length
      notes+=index.overview[page.index].count
      for (const entry of page.entries) if (!title) title=heading(entry.branch)
    }
    // A highlighted block carries the same topic as its matching locator.
    // A numbered, unlabelled entry never borrows a neighbouring heading.
    if (here.page > from && here.page <= end) title = here.title
    else if (previous && previous.page > from && previous.page <= end) title = previous.title
    groups.push({from:from+1,to:end,topics,notes,title})
  }
  return readAtlas({ v:1, total:index.pages.length, live:index.latest+1, here, prior:previous, groups })
}
