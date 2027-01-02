import { reportPending } from '../reportPolicy.js'
import { aside, disavowedTurn, evidenceScope, introducedScope } from './evidence.js'
import { fastMetric, finalUnit, pairInstruction, possiblePairOwner } from './metrics.js'
import { readCorrections } from './spokenCommands.js'
import { compact, convertsExactly, measures } from './spokenValues.js'
import { readSnapshot } from './storage.js'

// A control is withheld until all of its evidence passes. In particular,
// an imported row or an abbreviated instruction may not be a known scalar
// edit. Do not let such a turn through as ordinary prose instead.
export function pairRequests(live, rows, metrics, choices) {
  let requests
  if (!metrics.size) return
  const pairs = []
  for (const [at, row] of rows.entries()) {
    const chart = metrics.get(at)
    if (chart?.mark.kind === 'pair') pairs.push({ chart, speaker: row.speaker || '' })
    if (!pairs.length || chart) continue
    const record = live.records[at]
    if (!pairInstruction(record?.text) || (choices.has(at) && choices.get(at) !== 'review')) continue
    if (record.recorded && !choices.has(at)) {
      const { commands } = readCorrections(live.records, at)
      if (!record.imported && !record.replayed && commands.length) {
        // An otherwise direct scalar instruction might refer to a chart
        // with the very same owner and unit. Never silently choose a slot.
        if (commands.length === 1 && !(Array.isArray(live.spokenEdits) && live.spokenEdits.some(e => e?.at === at)) &&
            pairs.some(({ chart, speaker }) => speaker === (record.speaker || '') &&
              compact(record.text).startsWith(chart.label) && finalUnit(chart) === commands[0].input.q.unit))
          choices.set(at, 'pending')
        continue
      }
    }
    choices.set(at, 'review')
    requests ??= new Set()
    requests.add(at)
  }
  return requests
}

const proofs = new WeakMap()
// This memory can only suppress an obsolete source after a privacy
// change. It cannot authorize a replacement or cross session boundaries.
const superseded = new WeakMap()
const privateSource = r => r?.private || r?.visibility === 'private' || r?.hidden || r?.withdrawn

// Retain literal public siblings, even when they share a number. A
// derived title or a historical cut without that support must not carry
// an omitted endpoint or its calculated difference to another exit.
function pairFilter(records, blocked, choices, amounts) {
  if (!amounts.size) return
  const publicRows = new Set()
  for (const [i, r] of records.entries())
    if (!blocked.has(i) && !choices.has(i) && !reportPending(r)) publicRows.add(compact(r.text))
  return text => typeof text === 'string' && !!text && !publicRows.has(compact(text)) &&
    measures(text).some(q => amounts.has(q))
}

function recordedSession(live, speaker) {
  return live.id && !live.needsReview && !live.summaryReview && !live.corrected && !live.showcase &&
    (live.speech === 'aliyun' || live.speech === 'whisper' || (live.speech === 'whisper-speakers' && speaker))
}

function validSource(live, rows, i, speaker, recorded, plain, safe) {
  const r = live.records[i], source = rows[i]
  if (!r || !source || !!r.recorded !== recorded || r.imported || r.replayed || reportPending(r) ||
      source.imported || source.replayed || reportPending(source) ||
      !r.text || source.text !== r.text || (r.speaker || '') !== speaker || (source.speaker || '') !== speaker ||
      !safe(r.text) || evidenceScope(r.text) || introducedScope(live.records, i) || disavowedTurn(live.records, i))
    return false
  if (plain) return source === r || source.revision === 1
  return typeof source.sourceId === 'string' && !!source.sourceId && source.revision === 1 &&
    Number.isSafeInteger(source.seq) && source.seq > 0
}

// The scalar editor can supply restored rows with versions but no live
// sequence numbers. Only a complete matching snapshot may stand in for
// the plain-record filter. It cannot stand in for a live journal.
function matchingSnapshot(live, rows) {
  if (!live.engineV2 || rows.some(r => r.seq != null)) return
  const saved = readSnapshot(live, live.engineV2)
  if (saved?.sources.length === rows.length && rows.every((r, i) =>
    r.sourceId === saved.sources[i][0] && r.revision === saved.sources[i][1] &&
    r.text === live.records[i].text && (r.speaker || '') === (live.records[i].speaker || ''))) return saved
}

// Only the exact same speaker's brief filler is transparent to an
// explicitly named repair. A filler never chooses an anonymous target.
function targetBefore(records, at) {
  let prior = at - 1
  while (prior >= 0 && aside.test(records[prior]?.text?.trim())) prior--
  return prior
}

function validSpan(live, rows, from, at, recorded, plain, safe, blocked, withdrawn, duplicates) {
  const speaker = live.records[at].speaker || ''
  if (recorded && !recordedSession(live, speaker)) return false
  for (let i = from; i <= at; i++) {
    if ((blocked.has(i) && !(i === at && withdrawn.has(i))) ||
        !validSource(live, rows, i, speaker, recorded, plain, safe) ||
        (!plain && (duplicates.has(rows[i].sourceId) || (i > from && rows[i].seq !== rows[i - 1].seq + 1))))
      return false
  }
  return true
}

// Each original chart occupies exactly one slot, even after many repairs.
// Count competitors in speech order, never by parsing only the preceding
// two sentences, and never let a future chart invalidate a past choice.
export function projectPairs(live, rows, requests, metrics, choices, blocked, withdrawn, safe) {
  if (!requests) return
  const records = live.records
  let snapshot = rows !== records ? matchingSnapshot(live, rows) : undefined
  const plain = rows === records || !!snapshot
  const edits = new Set(Array.isArray(live.spokenEdits) ? live.spokenEdits.map(e => e?.at) : [])
  const seen = new Set(), duplicates = new Set(), groups = new Map(), bound = new Map()
  if (!plain) for (const { sourceId } of rows) {
    if (seen.has(sourceId)) duplicates.add(sourceId)
    seen.add(sourceId)
  }
  const group = (speaker, unit) => {
    const key = JSON.stringify([speaker || '', unit])
    if (!groups.has(key)) groups.set(key, { size: 0, names: new Set(), repeated: new Set() })
    return groups.get(key)
  }
  const original = new Map(metrics), omitted = new Set(), redactOnly = new Map()
  metrics.clear()
  const omit = text => { for (const q of measures(text)) omitted.add(q) }
  const retire = (i, metric) => {
    blocked.add(i)
    withdrawn.add(i)
    metrics.delete(i)
    omit(metric.text)
    omit(metric.deltaLabel)
  }
  for (const [at, row] of rows.entries()) {
    // Insert in speaking order, including repairs of earlier charts.
    const metric = original.get(at), record = records[at]
    if (metric) metrics.set(at, metric)
    const owner = metric?.mark.kind === 'pair' ? { label: metric.label, unit: finalUnit(metric) }
      : blocked.has(at) && possiblePairOwner(record?.text)
    if (owner?.unit) {
      const peers = group(record.speaker, owner.unit)
      peers.size++
      if (peers.names.has(owner.label)) peers.repeated.add(owner.label)
      peers.names.add(owner.label)
    }
    if (!requests.has(at)) continue
    omit(record.text)
    const prior = targetBefore(records, at)
    const old = metrics.get(prior) || redactOnly.get(prior)
    const recorded = !!record.recorded
    if (old?.mark.kind !== 'pair' || edits.has(prior) || edits.has(at) ||
        (choices.has(prior) && !old.corrected)) continue
    const peers = group(record.speaker, finalUnit(old))
    // A private first utterance has no authority to remove a chart.
    // After a confirmed edit turns private, keep its predecessor retired.
    // A matching archive can veto a revival, never supply publishable text.
    const past = superseded.get(records[prior])
    let sealed
    for (let i = prior + 1; i <= at; i++) if (privateSource(records[i])) sealed = i
    const hidden = sealed !== undefined
    if (hidden && past?.session === live.id && past?.at === at && past.prior === prior) {
      retire(prior, old)
      continue
    }
    if (!hidden && !validSpan(live, rows, prior, at, recorded, plain, safe, blocked, withdrawn, duplicates))
      continue
    const { commands, quoted, review } = readCorrections(records, at)
    if (quoted || review || commands.length !== 1) continue
    const { input, anonymous, leadRef } = commands[0]
    if (leadRef != null || input.convert || !input.q.unit) continue
    if (anonymous ? peers.size !== 1 || prior !== at - 1 : peers.repeated.has(old.label)) continue
    if ((!anonymous && !compact(record.text).startsWith(old.label)) || (prior !== at - 1 && !recorded)) continue
    if (hidden) {
      if (live.engineV2) snapshot ??= readSnapshot(live, live.engineV2) || false
      const revision = plain ? snapshot?.sources?.[sealed]?.[1] : rows[sealed].revision
      if (revision > 1 && !record.imported && !record.replayed &&
          records[prior].speaker === record.speaker && input.q.unit === finalUnit(old)) retire(prior, old)
      continue
    }
    const next = fastMetric(row, rows[prior], old)
    if (!next?.corrected || !safe(next.label) || !safe(next.text)) continue
    const { b, unit } = next.mark
    if (unit === input.q.unit ? b !== Number(input.q.value) :
        !convertsExactly({ unit, value: String(b) }, input.q)) continue

    // The dual transition happens only now. A subsequent withdrawal
    // cancels the confirmed chart, never resurrects its superseded value.
    // A text-only exit can redact that value but cannot publish a repair.
    retire(prior, old)
    omit(next.text)
    omit(next.deltaLabel)
    if (withdrawn.has(at)) continue
    if (plain) {
      // Continue only to suppress copies of later, derived differences.
      // Never add these reconstructed values to the public metric map.
      redactOnly.set(at, { ...next, origin: old.origin })
      continue
    }
    metrics.set(at, { ...next, origin: old.origin })
    choices.set(at, 'local')
    if (!recorded) continue
    superseded.set(records[prior], { session: live.id, prior, at })
    bound.set(at, {
      session: live.id, count: rows.length, speaker: record.speaker || '', origin: old.origin, prior,
      label: next.label, text: next.text, mark: { ...next.mark }, delta: next.deltaLabel,
      span: rows.slice(prior, at + 1).map((source, k) => ({
        record: records[prior + k], source, id: source.sourceId, seq: source.seq, text: source.text,
      })),
    })
  }
  if (bound.size) proofs.set(blocked, bound)
  return pairFilter(records, blocked, choices, omitted)
}

// A two-chart group may lose one citation without losing its independent
// sibling. Never keep a mixed heading, inferred slot or shared picture.
// Rebuild only from the surviving, literal, single-source comparison.
export function retainPairSibling(live, rows, metrics, blocked, withdrawn, safe) {
  if (!blocked.size || !metrics.size || live.needsReview || live.summaryReview || live.corrected ||
      live.showcase || live.hideNames || live.desk?.hideNames) return live
  const literal = text => text.trim().replace(/[。！!]+$/u, '')
  let sources
  const outline = live.outline.map(b => {
    const refs = live.sources?.[b.label], slots = b.pointSources
    if (reportPending(b) || !Array.isArray(refs) || !Array.isArray(slots) || refs.length !== 2 || slots.length !== 2 ||
        b.points.length !== 2 || slots[0] === slots[1] || !slots.every(i => Number.isSafeInteger(i) && refs.includes(i)) ||
        !slots.some(i => blocked.has(i))) return b
    const k = slots.findIndex(i => blocked.has(i))
    const lost = slots[k], i = slots[1 - k], metric = metrics.get(i), record = live.records[i]
    if (blocked.has(i) || !record?.recorded || reportPending(record) || record.imported || record.replayed ||
        metric?.mark.kind !== 'pair' || metric.usesPrevious || rows[i]?.text !== record.text || rows[i].revision > 1 ||
        literal(b.points[1 - k]) !== literal(record.text) || !safe(b.points[1 - k]) ||
        live.outline.some(other => other !== b && other.label === b.label) ||
        (!withdrawn.has(lost) && !privateSource(live.records[lost])) ||
        !possiblePairOwner(live.records[lost]?.text)) return b
    const label = b.from ? b.label : metric.label
    if (b.from ? b.from !== record.speaker || !b.label.startsWith(b.from) ||
          !/^·[1-9]\d{0,8}$/u.test(b.label.slice(b.from.length)) :
        !metric.label.endsWith(b.label) || (label !== b.label && Object.hasOwn(live.sources, label))) return b
    if (!safe(label) || (sources && label !== b.label && Object.hasOwn(sources, label))) return b
    sources ??= { ...live.sources }
    delete sources[b.label]
    sources[label] = [i]
    return { label, topicId: b.topicId, ...(b.from && { from: b.from }), points: [b.points[1 - k]], pointSources: [i] }
  })
  return sources ? { ...live, outline, sources } : live
}

// A saved status or copied graph is never evidence. Keep exact references
// private to this projection and expose only the actual utterance indices,
// excluding intervening fillers even though they too must revalidate.
export function pairCorrectionSources(live, rows, view, at) {
  const bound = proofs.get(view.blocked), metric = view.metrics?.get(at), last = bound?.get(at)
  if (!last || !metric?.corrected || view.choices?.get(at) !== 'local' || view.blocked.has(at) ||
      last.count !== rows.length || last.count !== live.records.length || last.delta !== metric.deltaLabel ||
      last.session !== live.id || last.origin !== metric.origin || last.label !== metric.label ||
      last.text !== metric.text || last.mark.a !== metric.mark.a || last.mark.b !== metric.mark.b ||
      last.mark.unit !== metric.mark.unit) return
  const speaker = live.records[at]?.speaker || ''
  if (speaker !== last.speaker || !recordedSession(live, speaker)) return
  const links = []
  for (let i = at; i > last.origin;) {
    const proof = bound.get(i)
    if (!proof || !view.withdrawn.has(proof.prior)) return
    for (const [k, ref] of proof.span.entries()) {
      const n = proof.prior + k
      if (ref.record !== live.records[n] || ref.source !== rows[n] ||
          ref.id !== rows[n].sourceId || ref.seq !== rows[n].seq || ref.text !== rows[n].text ||
          !validSource(live, rows, n, speaker, true, false, view.policy.safe)) return
    }
    links.push({ index: i, role: i === at ? '更正' : '前次更正' })
    i = proof.prior
  }
  return [...links, { index: last.origin, role: '原话' }]
}
