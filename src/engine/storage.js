import { validRef, evidenceIndex } from './transcript.js'
import { validateProposals, proposalRef } from './proposals.js'
import { packArrangement, readArrangement } from './arrangementStorage.js'
import { validBonds } from './connections.js'
import { collectionHints, orderKey, packCollections } from './collectionMemory.js'
import { posterAdjacent, posterClock, posterInterval, posterSecond } from './adapters.js'
import { reportPending } from '../reportPolicy.js'
import { presentationCue, refersToPoster, withdrawLastPoster } from '../presentation.js'
import { hiddenSpeech } from '../speechRelations.js'

// A corruption/staleness check for local IndexedDB. This is not authentication.
// A copy or a rename preserves the links. An edit, reordering or permission change does not.
function checksum(data, payload) {
  const body = JSON.stringify([
    data.records.map((r) => [
      r.text,
      r.speaker,
      r.at,
      r.to,
      r.partial,
      r.final,
      r.speakerReview,
      ...(r.private || r.withdrawn || r.draft ? [!!r.private, !!r.withdrawn, !!r.draft] : []),
    ]),
    data.outline.map((b) => [b.topicId, b.label, b.points, b.from, data.sources?.[b.label]]),
    !!data.desk?.hideNames,
    payload,
  ])
  return orderKey(body)
}
const handle = (v) => typeof v === 'string' && /^[a-zA-Z0-9_:@.%/|>~-]{1,180}$/.test(v)
const refOnly = ({ sourceId, revision, start, end }) => ({ sourceId, revision, start, end })
function actionOnly(a, index) {
  if (['pin', 'unpin'].includes(a?.op) && handle(a.target)) return { op: a.op, target: a.target }
  if (a?.op === 'merge' && handle(a.from) && handle(a.to) && a.from !== a.to)
    return { op: a.op, from: a.from, to: a.to }
  if (
    !['confirm', 'reject'].includes(a?.op) ||
    !handle(a.id) ||
    !Array.isArray(a.refs) ||
    !a.refs.length ||
    a.refs.length > 512
  )
    return null
  const refs = a.refs.filter((ref) => validRef(ref, index)).map(refOnly)
  return refs.length ? { op: a.op, id: a.id, refs } : null
}
function packProposals(proposals, rows, ids) {
  const index = evidenceIndex(rows)
  const saved = []
  for (const p of proposals.slice(-300)) {
    if (!validateProposals([p], { rows, ids }).accepted.length) continue
    const { start, end } = proposalRef(p, index.get(p.ref))
    saved.push([
      p.op,
      p.ref,
      p.rev,
      start,
      end,
      p.target || null,
      p.from || null,
      p.to || null,
      p.requires || [],
    ])
  }
  return saved
}
export function unpackProposals(snapshot, rows) {
  const index = evidenceIndex(rows)
  return (snapshot?.candidates || []).flatMap(([op, ref, rev, start, end, target, from, to, requires]) => {
    const text = index.get(ref)?.text
    if (!text) return []
    return [
      {
        op,
        ref,
        rev,
        start,
        end,
        quote: text.slice(start, end),
        ...(op === 'formula' ? {} : target ? { target } : { from, to }),
        requires,
      },
    ]
  })
}
const eligible = r => r?.recorded && !r.imported && !r.replayed && !r.verifiedShort && !reportPending(r)

// Only the adjacent, confirmed withdrawal and the explicit chain of
// same-speaker focus instructions leading back to that page may use
// sub-second timing. A shared middle record gets a single sparse entry.
function clockEdges(records, cards) {
  const needed = new Map()
  const include = (i, begin, finish) => {
    if (!begin && !finish) return
    const pair = needed.get(i) || [false, false]
    needed.set(i, [pair[0] || begin, pair[1] || finish])
  }
  for (let i = 1; i < records.length; i++) {
    if (!withdrawLastPoster(records[i]?.text)) continue
    const links = []
    for (let j = i; j > 0; j--) {
      const a = records[j - 1], b = records[j]
      if (!eligible(a) || !eligible(b) || (a.speaker || '') !== (b.speaker || '') ||
          hiddenSpeech(a.text) || withdrawLastPoster(a.text)) break
      const start = posterSecond(b.at)
      if (start == null) break
      const gap = start - posterSecond(a.to)
      const near = gap === 3000 || gap === 4000
      if (j === i) {
        const tied = start === posterSecond(a.at), short = start === posterSecond(b.to)
        include(j - 1, tied, near)
        include(j, tied || short || near, short)
      } else if (near) links.push(j)
      if (gap > 4000) break
      if (refersToPoster(a.text)) continue
      // A request may be finalized as two rows. The assembler can read
      // exactly one preceding fragment as a prefix. It must make the same
      // adjacency decision after a reload, including a rejected prefix.
      const prefix = records[j - 2]
      const startOfCue = posterSecond(a.at)
      const canJoin = startOfCue != null && eligible(prefix) &&
        (prefix.speaker || '') === (a.speaker || '') && !hiddenSpeech(prefix.text) &&
        !withdrawLastPoster(prefix.text) && posterSecond(prefix.to) != null
      const gapBefore = canJoin ? startOfCue - posterSecond(prefix.to) : null
      const boundary = gapBefore === 3000 || gapBefore === 4000
      if (cards) {
        const single = presentationCue(a.text, cards)
        const joined = canJoin && gapBefore <= 4000 && presentationCue(a.text, cards, prefix.text)
        if (!(single && !single.region || joined && !joined.region)) break
        if (boundary && single !== joined) links.push(j - 1)
      } else if (boundary) links.push(j - 1)
      for (const k of links) {
        include(k - 1, false, true)
        include(k, true, false)
      }
      break
    }
  }
  return needed
}

function posterTimes(data, rows) {
  if (!data.desk?.presentation?.cards?.some(c => c.visibility === 'auto' && !c.region)) return
  const times = []
  const fraction = (label, value) => {
    const offset = value - posterSecond(label)
    // The capture adapter rounds to a millisecond, the text clock floors.
    return Number.isSafeInteger(offset) && offset > 0 && offset <= 1000 ? offset : null
  }
  const edges = clockEdges(data.records, data.desk.presentation.cards)
  for (const j of [...edges.keys()].sort((a,b) => a-b)) {
    const r = data.records[j], time = posterClock(rows[j])
    const [begin, finish] = edges.get(j)
    const start = begin ? fraction(r.at, time.beginMs) : null
    const end = finish ? fraction(r.to, time.endMs) : null
    if (start != null || end != null) times.push([j, start, end])
  }
  if (times.length) return times
}

function checkedTimes(records, times) {
  if (!Array.isArray(times) || !times.length || times.length > records.length) return
  const needed = clockEdges(records)
  let prior = -1
  const valid = (offset, label) => offset === null ||
    (Number.isSafeInteger(offset) && offset > 0 && offset <= 1000 && posterSecond(label) != null)
  for (const entry of times) {
    if (!Array.isArray(entry) || entry.length !== 3) return
    const [i, start, end] = entry
    if (!Number.isSafeInteger(i) || i <= prior || i >= records.length) return
    const edges = needed.get(i)
    if (!edges || (start != null && !edges[0]) || (end != null && !edges[1]) ||
        (start == null && end == null) || !valid(start, records[i].at) || !valid(end, records[i].to)) return
    prior = i
  }
  return times.map(entry => [...entry])
}

// For a title or focus split across two public finals, a whole second can
// flip adjacency even before a withdrawal. Preserve only a disagreement
// with the stored clocks, never an extra timestamp or a grant to use a card.
function possibleLink(a, b) {
  if (!eligible(a) || !eligible(b) || (a.speaker || '') !== (b.speaker || '')) return false
  const start = posterSecond(b.at)
  const gap = start - posterSecond(a.to)
  return start != null && (gap === 3000 || gap === 4000 || start === posterSecond(a.at)) &&
    !hiddenSpeech(a.text) && !hiddenSpeech(b.text) &&
    !withdrawLastPoster(a.text) && !withdrawLastPoster(b.text)
}

function posterLinks(data, adapter, times) {
  const { records } = data
  const cards = data.desk?.presentation?.cards
  if (!cards?.some(c => c.visibility === 'auto')) return
  const saved = new Map(times?.map(([i, from, to]) => [i, {
    beginMs: from == null ? undefined : posterSecond(records[i].at) + from,
    endMs: to == null ? undefined : posterSecond(records[i].to) + to,
  }]))
  const links = []
  for (let i = 1; i < records.length; i++) {
    const a = records[i - 1], b = records[i]
    if (!possibleLink(a, b)) continue
    const linked = posterAdjacent(adapter, records, i)
    if (linked === posterInterval(a, b, saved.get(i - 1), saved.get(i))) continue
    if (presentationCue(b.text, cards, a.text) || presentationCue(a.text, cards) ||
        presentationCue(b.text, cards) || refersToPoster(b.text)) links.push(linked ? i : -i)
  }
  if (links.length) return links
}

function posterSplits(data, adapter) {
  if (!data.posterHolds?.length || !adapter.posterOrigin) return
  const splits = []
  for (const [i, row] of adapter.rows.entries()) {
    const origin = adapter.posterOrigin(row.sourceId)
    if (!origin) continue
    const parent = Number(origin.slice(1)), child = Number(row.sourceId.slice(1))
    if (data.posterHolds.some(([, bound]) => parent <= bound && child > bound)) splits.push([i, parent])
  }
  if (splits.length) return splits
}

export function snapshotFor(data, adapter, actions = [], proposals = [], projection) {
  const ids = data.outline.map((b) => b.topicId)
  const known = new Set(ids)
  const rows = adapter.rows
  const index = evidenceIndex(rows)
  const payload = {
    schema: 2,
    serial: adapter.serial,
    sources: rows.map((r) => [
      r.sourceId,
      r.revision,
      r.topics.map((t) => t.id).filter((id) => known.has(id)),
    ]),
    actions: actions.map((a) => actionOnly(a, index)).filter(Boolean),
    candidates: packProposals(proposals, rows, ids),
  }
  const arrangement = packArrangement(data, projection)
  if (arrangement && readArrangement(data, payload.sources, arrangement)) payload.arrangement = arrangement
  if (projection?.bonds?.length && validBonds(projection.bonds)) payload.bonds = projection.bonds
  // readSnapshot reconstructs the envelope from plain records. Only a
  // live journal has an independent clock to contribute on a new save.
  const times = typeof adapter.current === 'function' && posterTimes(data, rows)
  if (times) payload.posterTimes = times
  const links = typeof adapter.current === 'function' && posterLinks(data, adapter, times)
  if (links) payload.posterLinks = links
  const splits = posterSplits(data, adapter)
  if (splits) payload.posterSplits = splits
  const snapshot = { ...payload, checksum: checksum(data, payload) }
  // Optional, separately bound order hints leave a v2 snapshot readable
  // by an older application and an older checksum valid here.
  const collections = packCollections(data, snapshot, projection)
  if (collections) snapshot.collections = collections
  return snapshot
}
export function readSnapshot(data, snapshot) {
  try {
    if (
      snapshot?.schema !== 2 ||
      !Array.isArray(snapshot.sources) ||
      snapshot.sources.length !== data.records.length ||
      !Number.isSafeInteger(snapshot.serial) ||
      snapshot.serial < 0 ||
      snapshot.serial > 1e9 ||
      !Array.isArray(snapshot.candidates) ||
      snapshot.candidates.length > 300 ||
      !Array.isArray(snapshot.actions) ||
      snapshot.actions.length > 10000
    )
      return null
    const ids = data.outline.map((b) => b.topicId)
    const topics = new Map(ids.map((id) => [id, { id }]))
    const seen = new Set()
    const rows = snapshot.sources.map(([sourceId, revision, context], i) => {
      if (
        typeof sourceId !== 'string' ||
        !/^r[1-9]\d{0,9}$/.test(sourceId) ||
        seen.has(sourceId) ||
        Number(sourceId.slice(1)) > snapshot.serial ||
        !Number.isSafeInteger(revision) ||
        revision < 1 ||
        revision > 1e9 ||
        !Array.isArray(context) ||
        context.length > ids.length ||
        !context.every((id) => topics.has(id))
      )
        throw Error('invalid source')
      seen.add(sourceId)
      return { ...data.records[i], sourceId, revision, topics: context.map((id) => topics.get(id)) }
    })
    const clean = snapshotFor(
      data,
      { rows, serial: snapshot.serial },
      snapshot.actions,
      unpackProposals(snapshot, rows),
    )
    if (snapshot.arrangement !== undefined) {
      if (!readArrangement(data, clean.sources, snapshot.arrangement)) return null
      const { checksum: prior, ...payload } = clean
      clean.arrangement = snapshot.arrangement
      clean.checksum = checksum(data, { ...payload, arrangement: clean.arrangement })
    }
    if (snapshot.bonds !== undefined) {
      if (!validBonds(snapshot.bonds)) return null
      const { checksum: prior, ...payload } = clean
      clean.bonds = snapshot.bonds
      clean.checksum = checksum(data, { ...payload, bonds: clean.bonds })
    }
    if (snapshot.posterTimes !== undefined) {
      const times = checkedTimes(data.records, snapshot.posterTimes)
      if (!times) return null
      const { checksum: prior, ...payload } = clean
      clean.posterTimes = times
      clean.checksum = checksum(data, { ...payload, posterTimes: times })
    }
    if (snapshot.posterLinks !== undefined) {
      const links = snapshot.posterLinks
      if (!Array.isArray(links) || !links.length || links.length >= rows.length) return null
      let prior = 0
      for (const link of links) {
        const i = Math.abs(link)
        if (!Number.isSafeInteger(link) || i <= prior || i >= rows.length ||
            !possibleLink(rows[i - 1], rows[i])) return null
        prior = i
      }
      const { checksum: priorSum, ...payload } = clean
      clean.posterLinks = [...links]
      clean.checksum = checksum(data, { ...payload, posterLinks: clean.posterLinks })
    }
    if (snapshot.posterSplits !== undefined) {
      const splits = snapshot.posterSplits
      if (!Array.isArray(splits) || !splits.length || splits.length > rows.length) return null
      let prior = -1
      for (const pair of splits) {
        if (!Array.isArray(pair) || pair.length !== 2) return null
        const [i, parent] = pair
        if (!Number.isSafeInteger(i) || i <= prior || !rows[i]?.recorded ||
            !Number.isSafeInteger(parent) || parent < 1 || parent >= Number(rows[i].sourceId.slice(1))) return null
        prior = i
      }
      const { checksum: priorSum, ...payload } = clean
      clean.posterSplits = splits.map(pair => [...pair])
      clean.checksum = checksum(data, { ...payload, posterSplits: clean.posterSplits })
    }
    if (
      clean.checksum !== snapshot.checksum ||
      clean.actions.length !== snapshot.actions.length ||
      clean.candidates.length !== snapshot.candidates.length
    )
      return null
    if (collectionHints(data, snapshot)) {
      const { groups, digest } = snapshot.collections
      clean.collections = { groups: groups.map(g => [...g]), digest }
    }
    return clean
  } catch {
    return null
  }
}
