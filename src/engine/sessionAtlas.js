// Private source lookup and the small, explicitly previewed projection have
// different data types. Neither public IDs nor private addresses are durable.
import { evidenceIndex, pointEvidence, refFor, validRef } from './evidence.js'
import { readAmount } from './spokenValues.js'
import { sectionProofIndex } from './longSession.js'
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

function canRead(input) {
  if (!available(input)) return false
  const { session, projection, rows } = input
  if (projection.withdrawn && !(projection.withdrawn instanceof Set)) return false
  const published = projection.fallback
  if (published && ((published.id != null && published.id !== session.id) ||
    !Array.isArray(published.records) || published.records.length !== rows.length)) return false
  for (let i = 0; i < rows.length; i++) if (!rows[i] || !session.records[i]) return false
  return true
}

// Speaker assignments can change while the words and version stay the
// same. Use the same anonymous-speaker convention as screenSources.
function matchesRecord(record, row) {
  return !reportPending(record) && record.text === row.text && (record.speaker || '') === (row.speaker || '')
}

// Single-quote requests have no section index. Check every competing
// address, every node with that owner and all occurrences of every cited
// source, including dependencies at the opposite end of the journal.
function selectedProof(input, id) {
  const { projection, rows } = input
  let owner, selected
  for (const [source, key] of projection.publicIds) {
    if (key !== id) continue
    if (!source || owner !== undefined) return
    owner = source
  }
  if (!owner) return
  for (const node of projection.knowledge.nodes) {
    if (node.id !== owner) continue
    if (selected) return
    selected = node
  }
  if (!selected || selected.refs?.length !== 1) return
  const wanted = new Set()
  for (const ref of selected.refs || []) wanted.add(ref?.sourceId)
  for (const ref of selected.requires || []) wanted.add(ref?.sourceId)
  const ordinal = new Map(), matches = []
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    if (!wanted.has(row.sourceId)) continue
    matches.push(row) // Include duplicates so evidenceIndex can reject them.
    ordinal.set(row.sourceId, i)
  }
  return { ordinal, matches, byPublicId: new Map([[id, selected]]) }
}

function reading(input, { ordinal, matches, byPublicId, owners }) {
  const { session, projection, rows } = input
  const evidence = evidenceIndex(matches || rows)
  const policy = projectionPolicy(session)
  const published = projection.fallback?.records
  const valid = ref => {
    if (!validRef(ref,evidence)) return
    const i = ordinal.get(ref.sourceId), row = rows[i], original = session.records[i]
    if (projection.blocked.has(i) || projection.withdrawn?.has(i) || row !== evidence.get(ref.sourceId) ||
      reportPending(row) || !matchesRecord(original, row) ||
      (published && published[i] !== original && !matchesRecord(published[i], row)) ||
      !reportText(row.text) || !policy.safe(row.text)) return
    return { i, row, fragment:row.text.slice(ref.start,ref.end) }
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
  return locateBranch(input)
}

function locateBranch(input, owners) {
  const { visible, graph, projection } = input
  const id = target(input) || visible.activeId
  const loc = location(visible, id)
  if (!loc || !location(graph, id)) return null
  if (owners) {
    const branch = owners.get(loc.branch.id), source = owners.get(id)
    return branch && source ? { id, source, branch, publicId:loc.branch.id } : null
  }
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
  if (!canRead(input)) return null
  const id = target(input)
  if (!id || input.view?.tour || !input.view && input.visible.shortFocus) return null
  const shown = location(input.visible,id)?.item
  const known = location(input.graph,id)?.item
  if (!shown?.text || shown.text !== known?.text) return null
  const proof = selectedProof(input, id)
  return proof ? literalQuote(quotedSource(shown, known, reading(input, proof))) : null
}

function quotedSource(shown, known, { valid, byPublicId, policy }) {
  if (!shown?.text || shown.text !== known?.text || shown.poster || shown.formula || shown.variable ||
    shown.mark || shown.text.length > 360 || !reportText(shown.text)) return null
  const { id } = shown
  const node = byPublicId.get(id)
  if (!node || node.refs?.length !== 1 || node.names || node.generated ||
    node.label !== shown.text || !policy.safe(shown.text) || node.requires?.some(r => !valid(r))) return null
  const ref = node.refs[0]
  const fit = valid(ref)
  return fit && { id, fit, ref, text: shown.text }
}

function literalQuote(source, include = true) {
  if (!source) return null
  const { id, fit, ref, text } = source
  const start = fit.fragment.indexOf(text)
  if (start < 0 || fit.fragment.lastIndexOf(text) !== start) return null
  // Off-window entries contribute to the exact total after all checks.
  // Only the requested window needs display offsets and a return object.
  if (!include) return true
  return { id, number:fit.i+1, text, start:ref.start+start, revision:ref.revision,
    whole:fit.row.text.replace(/[。！？.!?]$/u,'') === text.replace(/[。！？.!?]$/u,'') }
}

// Ask the presenter's full, current graph for a small window of literal
// citations. Do not change the active branch, invent a focus, inspect the
// transcript for new matches or use the copies carried across page edges.
const quoteLimit = 6
const normalized = text => text.normalize('NFKC').trim().toLowerCase()

function originalItems(graph) {
  const items = new Map()
  for (const branch of graph.branches)
    for (const group of branch.groups)
      for (const item of group.items)
        if (item.id) items.set(item.id, items.has(item.id) ? null : item)
  return items
}

// A spoken amount can be the only words shared by the corrected public
// claim and the later correction. Keep the two separate. Never turn a
// reconstructed sentence, old amount or a manual edit into a quotation.
function amountQuote(input, trust, source, links) {
  const { session, projection, rows } = input
  if (!source || !Array.isArray(session.spokenEdits)) return null
  const { fit, ref, text } = source
  const node = trust.byPublicId.get(source.id)
  const match = e => e?.kind === 'value' && e.topicId === node.owner && e.after === text &&
    e.sourceId === ref.sourceId && e.revision === ref.revision && e.at === fit.i
  const edit = session.spokenEdits.findLast(match)
  const approvedEdits = projection.fallback?.spokenEdits
  if (!Array.isArray(approvedEdits)) return null
  const accepted = approvedEdits.findLast(match)
  if (!edit || !accepted || edit.manual || accepted.manual || edit.editSession !== session.id ||
    !edit.pointId || accepted.pointId !== edit.pointId || accepted.editSession !== session.id ||
    session.spokenEdits.findLast(e => e?.pointId === edit.pointId) !== edit ||
    approvedEdits.findLast(e => e?.pointId === edit.pointId) !== accepted ||
    accepted.quote !== edit.quote || accepted.value !== edit.value || accepted.unit !== edit.unit ||
    fit.fragment.replace(/[。！!.]$/u, '') !== edit.quote) return null
  const said = readAmount(edit.quote), shown = readAmount(text)
  if (!said?.unit || said.unit !== edit.unit || shown?.unit !== edit.unit ||
    said.value !== edit.value || shown.value !== edit.value) return null
  const fragment = edit.value + edit.unit
  if (!text.endsWith(fragment) || !edit.quote.endsWith(fragment) ||
    !links?.some(link => link.index === fit.i && link.role === '更正') ||
    !links.every(link => rows[link.index] && trust.valid(refFor(rows[link.index])))) return null
  return { number: fit.i + 1, text: fragment, whole: false, correction: text }
}

export function directoryQuotes(input, { page, query = '', offset = 0 } = {}) {
  if (!canRead(input) || typeof query !== 'string' || query.length > 96 ||
    !Number.isSafeInteger(offset) || offset < 0 || offset % quoteLimit ||
    (page !== undefined && !unsigned(page, input.section.total - 1))) return null
  const { section, projection, graph, rows } = input
  const approved = projection.graph
  if (!approved?.branches || approved.closing || input.session.needsReview || input.session.summaryReview ||
    projection.fallback?.needsReview || projection.fallback?.summaryReview) return null
  const index = sectionProofIndex(graph, projection, rows)
  if (!index || index.pages.length !== section.total || index.latest !== section.latest ||
    !index.pages[section.index]) return null
  if (section.pages && (section.pages.length !== section.total || index.overview.some((part, i) =>
    part.anchor !== section.pages[i]?.anchor || part.text !== section.pages[i]?.text))) return null

  const trust = reading(input, index)
  const known = originalItems(approved)
  const shown = approved === graph ? known : originalItems(graph)
  const value = normalized(query)
  const entries = []
  let total = 0
  let revisions
  const prior = new Map(), corrected = new Set()
  const edits = input.session.spokenEdits
  if (Array.isArray(edits)) for (const edit of edits) {
    if (!edit?.priorSourceId || !edit.before) continue
    if (!prior.has(edit.priorSourceId)) prior.set(edit.priorSourceId, new Set())
    prior.get(edit.priorSourceId).add(edit.before)
    if (edit.kind === 'value') corrected.add(edit.after)
  }
  function check(item, owner, include) {
    const source = known.get(item.id)
    const node = trust.byPublicId.get(item.id)
    if (!source || source.poster || source.formula || source.mark || source.variable ||
      !node?.owner || node.status !== 'confirmed' || trust.owners.get(owner) !== node.owner ||
      prior.get(node.refs?.[0]?.sourceId)?.has(item.text)) return
    const proof = quotedSource(item, source, trust)
    if (!proof) return
    let quote = literalQuote(proof, include)
    if (!quote && corrected.has(item.text)) {
      revisions ??= new Map(pointEvidence(projection, rows).map(r => [r.id, r.links]))
      quote = amountQuote(input, trust, proof, revisions.get(node.id))
    }
    return quote
  }
  const pages = page == null ? index.pages : [index.pages[page]]
  for (const part of pages) {
    for (const { branch } of part.entries) {
      for (const group of branch.groups) {
        for (const item of group.items) {
          if (shown.get(item.id) !== item || index.byId.get(item.id) !== part.index ||
              typeof item.text !== 'string' || (value && !normalized(item.text).includes(value))) continue
          const include = total >= offset && entries.length < quoteLimit
          const quote = check(item, group.label ? group.id : branch.id, include)
          if (!quote) continue
          total++
          if (!include) continue
          const { number, text, whole, correction } = quote
          entries.push({ page: part.index + 1, number, text, whole, ...(correction && { correction }) })
        }
      }
    }
  }
  if (offset && offset >= total) return null
  return { entries, total, previous: offset ? offset - quoteLimit : null,
    next: total > offset + quoteLimit ? offset + quoteLimit : null }
}

export function composeAtlas(input, current, prior) {
  if (!canRead(input) || !current) return null
  const { section, projection, graph, rows } = input
  const index = sectionProofIndex(graph, projection, rows)
  if (!index || index.pages.length !== section.total || section.index >= index.pages.length ||
    index.latest !== section.latest) return null
  const {valid, byPublicId, policy, owners} = reading(input, index)
  const active = locateBranch(input, owners)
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
