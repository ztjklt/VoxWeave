import {
  candidate, changeVerb, compact, correctionLead, describeAmount, fits, prohibited,
  propertyOf, propertyOnly, readAmount, sameFact, timeOf,
} from './spokenValues.js'
import { evidenceScope, introducedScope } from './evidence.js'
import { metricForPoint } from './metrics.js'
import { readSnapshot } from './storage.js'
import { sameInitialBatch } from './adapters.js'
import { reportPending } from '../reportPolicy.js'

// A valid old snapshot can still tell the filter which sources must
// stay hidden. It is not by itself consent to restore a replacement.
export function savedValueRows(live) {
  if (!live.engineV2 || !Array.isArray(live.spokenEdits) || !live.spokenEdits.some(e => e?.kind === 'value')) return
  const saved = readSnapshot(live, live.engineV2)
  if (saved) return live.records.map((r, i) => ({
    text: r.text, speaker: r.speaker, sourceId: saved.sources[i][0], revision: saved.sources[i][1],
  }))
}

// This association only lives as long as the actual edit and the live
// journal. Serializing, copying or replacing either object breaks it.
const liveValues = new WeakMap()
const openArchives = new WeakMap()
export function bindValue(edit, live, rows, restored, result) {
  if (edit.kind === 'value' && typeof WeakRef === 'function' && typeof live.id === 'string' && live.id &&
      rows[edit.at] && rows[edit.priorRef] && live.records[edit.at] && live.records[edit.priorRef]) {
    const picked = edit.manual && !restored && result?.outline.find(b => b.topicId === edit.topicId)
    const lastFinal = result && !edit.manual && !restored &&
      edit.at === rows.length - 1 && rows.length === live.records.length
    liveValues.set(edit, {
      session: live.id, journal: new WeakRef(rows),
      current: new WeakRef(live.records[edit.at]), prior: new WeakRef(live.records[edit.priorRef]),
      ...(picked && { choice: { ...edit }, label: picked.label, refs: [...result.sources[picked.label]],
        batch: new WeakRef(live.records), size: live.records.length }),
      ...((picked || lastFinal) && {
        from: new WeakRef(rows[edit.priorRef]), to: new WeakRef(rows[edit.at]) }),
      ...(picked && edit.leadRef != null && { cue: new WeakRef(live.records[edit.leadRef]),
        lead: new WeakRef(rows[edit.leadRef]) }),
      ...(restored && { saved: new WeakRef(restored), checksum: restored.checksum, count: restored.sources.length }),
    })
  }
  return edit
}

// An automatic edit received at the end of this live journal cannot
// have referred to a branch that had not arrived. This only dates the
// edit for the local picker. A saved or replaced row has no such proof.
export function predatesBranch(live, rows, edit, ref) {
  const proof = liveValues.get(edit)
  return !!proof?.from && !proof.choice && !proof.saved && edit.editSession === live.id &&
    proof.session === live.id && proof.journal.deref() === rows &&
    proof.from.deref() === rows[edit.priorRef] && proof.to.deref() === rows[edit.at] &&
    proof.prior.deref() === live.records[edit.priorRef] && proof.current.deref() === live.records[edit.at] &&
    edit.at < ref && rows[edit.at]?.seq < rows[ref]?.seq
}

// A presenter chose this exact slot, in this journal. An old flag in a
// file, an otherwise identical outline or an edited row is not that act.
// This check never authorizes copying a correction into a model request.
export function localChoice(live, rows, edit) {
  const proof = liveValues.get(edit)
  const journal = proof?.journal.deref()
  if (!proof?.choice || proof.invalid || !journal) return false
  const batch = proof.batch.deref()
  const intact = (ref, original, source) => {
    const row = original.deref(), item = source.deref()
    return row && item && (!batch || batch[ref] === row) && journal[ref] === item &&
      !row.imported && !reportPending(row) && row.text === item.text && (row.speaker || '') === item.speaker
  }
  // Read only the actual objects at the time of the choice. A masked
  // copy for another exit must not invalidate the presenter's selection.
  // Once a real change has been seen, restoring the words is not consent.
  if (!intact(proof.choice.at, proof.current, proof.to) ||
      !intact(proof.choice.priorRef, proof.prior, proof.from) ||
      (proof.cue && !intact(proof.choice.leadRef, proof.cue, proof.lead))) {
    proof.invalid = true
    return false
  }
  if (proof.session !== live.id || (live.records.length <= proof.size && batch !== live.records) ||
      (journal !== rows && !sameInitialBatch(live, journal, rows)) ||
      live.spokenEdits?.[edit.version - 1] !== edit) return false
  const topics = live.outline.filter(b => b.topicId === edit.topicId || b.label === proof.label)
  const target = topics[0], refs = live.sources?.[proof.label]
  const last = live.spokenEdits.findLast(e => e?.pointId === edit.pointId)
  if (topics.length !== 1 || target.label !== proof.label || target.topicId !== edit.topicId ||
      !Array.isArray(refs) || proof.refs.some((n,i) => n !== refs[i]) ||
      refs.slice(proof.refs.length).some(n => !Number.isSafeInteger(n) || n <= edit.at) ||
      !liveValues.has(last) || target.points[edit.slot] !== last.after ||
      target.pointSources?.[edit.slot] !== last.at) return false
  const { at, priorRef } = edit
  return Object.keys(proof.choice).length === Object.keys(edit).length &&
    Object.keys(proof.choice).every(key => edit[key] === proof.choice[key]) &&
    (!proof.cue || (proof.cue.deref() === live.records[edit.leadRef] && proof.lead.deref() === journal[edit.leadRef])) &&
    proof.current.deref() === live.records[at] && proof.prior.deref() === live.records[priorRef] &&
    proof.to.deref() === journal[at] && proof.from.deref() === journal[priorRef] &&
    rows[at]?.text === live.records[at]?.text && rows[priorRef]?.text === live.records[priorRef]?.text &&
    rows[at]?.speaker === live.records[at]?.speaker && rows[priorRef]?.speaker === live.records[priorRef]?.speaker
}

// A first-person self-correction can ask for a choice. The rest of the
// sentence must still be checked for an example, denial or quotation.
const ownLead = /^(?:(?:刚才|我|我们|现在|这里|再|请|要)*说错了)[，,：:。！!\s]*$/u
export function directRepair(text) {
  const [lead, ...rest] = text.trim().split(/[，,：:。！!]/u)
  return ownLead.test(lead) && !evidenceScope(rest.join('，'))
}

// Rebuild possible targets in speech order, including after reopening or
// undo. Ambiguity can withhold a command, never create a new assertion.
// A later amount must not retroactively turn a settled edit into a choice.
export function choiceControls(live, rows, blocked) {
  const controls = new Map(), history = new Map(), displaced = new Set()
  const records = live.records || []
  const edits = Array.isArray(live.spokenEdits) ? live.spokenEdits : []
  for (const e of edits) {
    if (e?.kind !== 'value') continue
    const binding = liveValues.get(e)
    if (e.manual || binding?.choice) {
      const current = localChoice(live, rows, e) &&
        binding.refs.every(i => !blocked.has(i) && controls.get(i) !== 'recheck')
      controls.set(e.at, current ? 'local' : 'recheck')
      // Splitting or reordering a transcript must not turn the old
      // instruction into an ordinary line at its new position.
      const quote = binding?.choice?.quote || e.quote
      if (!current && typeof quote === 'string' && quote && !records[e.at]?.text?.includes(quote))
        displaced.add(quote)
    }
    if (!history.has(e.at)) history.set(e.at, [])
    history.get(e.at).push(e)
  }
  if (displaced.size) for (const [i, r] of records.entries()) {
    if (typeof r?.text === 'string' && r.text.split(/[，,。！？!?；;：:\n]/u).some(part => displaced.has(part.trim())))
      controls.set(i, 'recheck')
  }
  const end = records.findLastIndex(r => r?.recorded && typeof r.text === 'string' &&
    (changeVerb.test(r.text) || /更正|调整|修正|纠正|改口|说错了/u.test(r.text)))
  if (end < 0) return controls
  // Distinct live slots can have an identical owner, measure and unit.
  // A later revision of one slot, on the other hand, is not a new one.
  const origins = new Map()
  for (const e of edits) if (e?.kind === 'value')
    origins.set(e.at, origins.get(e.priorRef) ?? e.priorRef)
  const referenced = new Set()
  for (const b of live.outline || []) {
    const refs = b.pointSources || live.sources?.[b.label]
    if (Array.isArray(refs)) for (const ref of refs)
      if (Number.isSafeInteger(ref)) referenced.add(origins.get(ref) ?? ref)
  }
  const claims = new Map()
  for (const [at, row] of records.entries()) {
    if (at > end + 1) break
    if (!row?.recorded || row.imported || typeof row.text !== 'string' ||
        !/[\d零一二两三四五六七八九十百千]/u.test(row.text)) continue
    if (!claims.has(row.speaker)) claims.set(row.speaker, new Map())
    const known = claims.get(row.speaker)
    const remember = (text, ref = at) => {
      const c = describeAmount(text)
      if (!c) return
      const source = origins.get(ref) ?? ref
      const key = JSON.stringify([c.subject, c.attribute, c.unit, c.time])
      const prior = known.get(key)
      if (prior && prior.source !== source && referenced.has(source) && referenced.has(prior.source))
        known.set(key + ':' + prior.source, prior)
      known.delete(key + ':' + source)
      known.set(key, { ...c, source, oldValue: c.value })
    }
    const previous = records[at - 1]
    let lead = previous?.speaker === row.speaker && correctionLead.test(previous?.text?.trim() || '')
    let askOnLead = lead && directRepair(previous.text)
    for (const sentence of row.text.split(/(?<=[。！？!?；;])|\n/u)) {
      const frame = evidenceScope(sentence)
      const self = frame === 'example' && directRepair(sentence)
      if (prohibited.test(sentence) || (frame && !self) || introducedScope(records, at)) continue
      for (const part of sentence.split(/[，,。！？；!?;：:]/u)) {
        const clause = part.trim()
        if (!clause) continue
        const value = candidate(clause, lead), priorRepair = askOnLead
        lead = correctionLead.test(clause) || /(?:更正|纠正|修正|改口)(?:一下)?$/u.test(clause)
        askOnLead = lead && self
        if (!value) {
          if (!changeVerb.test(clause)) remember(clause)
          continue
        }
        if (controls.has(at)) continue
        const bare = propertyOnly(value.name)
        let count = 0, owners = 0
        for (const prior of known.values()) {
          // A shared measure without an owner needs a choice, even if
          // one earlier source is no longer eligible for selection.
          if (bare && propertyOf(prior.attribute) === value.name && ++owners > 1) {
            controls.set(at, 'pending')
            break
          }
          if (!fits(prior, value)) continue
          if (!value.name || (self && !/^我?说错了[，,]/u.test(sentence)) ||
              (priorRepair && !changeVerb.test(clause)) || ++count > 1) {
            controls.set(at, 'pending')
            break
          }
        }
      }
    }
    for (const e of history.get(at) || []) remember(e.after, e.priorRef)
  }
  return controls
}

export function valueJournal(live, journal) {
  const edits = live.spokenEdits
  if (!Array.isArray(live.records) || !Array.isArray(edits) || !edits.length || !live.id || live.needsReview || live.summaryReview ||
      live.corrected || live.showcase || live.hideNames || live.desk?.hideNames || live.writer === 'local') return
  if (edits.some(e => e?.kind !== 'value' || e.manual || e.editSession !== live.id)) return
  // The presenter can reopen an older copy while a live journal is
  // already newer. Subsequent report reads may have no journal argument;
  // they must not recover a stale revision by falling back to the file.
  const archive = live.engineV2
  if (archive && typeof archive === 'object' && typeof WeakRef === 'function') {
    if (Array.isArray(journal)) openArchives.set(archive, new WeakRef(journal))
    else journal = openArchives.get(archive)?.deref()
  }
  const supplied = journal
  let savedCount
  const matches = edits.every(e => {
    const item = liveValues.get(e)
    if (!item || item.session !== live.id ||
        item.prior.deref() !== live.records[e.priorRef] || item.current.deref() !== live.records[e.at]) return false
    if (item.saved && (!live.engineV2 || item.saved.deref() !== live.engineV2 ||
        item.checksum !== live.engineV2.checksum)) return false
    if (item.saved) savedCount = item.count
    journal ??= item.journal.deref()
    return journal && journal === item.journal.deref()
  })
  // Only a matching local snapshot may bridge a close and reopen. The
  // canvas id alone cannot certify the text, revisions or permissions.
  if (!matches) {
    if (edits.some(e => liveValues.has(e))) return
    const saved = savedValueRows(live)
    if (!saved) return
    journal = supplied || saved
    savedCount = saved.length
  }
  if (!Array.isArray(journal) || journal.length !== live.records.length) return
  if (savedCount !== undefined) {
    const sources = archive?.sources
    if (!Array.isArray(sources) || sources.length !== savedCount ||
        (matches && savedCount === journal.length && !readSnapshot(live, archive))) return
    for (let i = 0; i < savedCount; i++) {
      const source = sources[i], row = journal[i]
      if (!Array.isArray(source) || !row || source[0] !== row.sourceId || source[1] !== row.revision) return
    }
  }
  if (!journal.every((r, i) => r?.revision === 1 && r.text === live.records[i]?.text &&
      r.speaker === live.records[i].speaker && r.sourceId)) return
  if (!matches && supplied)
    for (const edit of edits) bindValue(edit, live, journal, live.engineV2)
  return journal
}

// A validated percentage can have two representations. The ordinary
// outline references the slot; the chart is independently parsed from
// speech. Move that chart to the verified replacement or retire it.
function reviseMetric(edit, metrics, canPublish) {
  const metric = metrics.get(edit.priorRef)
  if (metric?.mark?.kind !== 'percent' || compact(metric.text) !== compact(edit.before)) return
  metrics.delete(edit.priorRef)
  if (!canPublish || metrics.has(edit.at)) return
  const next = metricForPoint(metric.label, edit.after)
  if (next?.mark?.kind === 'percent')
    metrics.set(edit.at, { ...next, origin: metric.origin, corrected: true })
}

function version(rows, ref, id, revision) {
  const row = rows[ref]
  // Presenter-local privacy checks can use plain records before a journal
  // has been attached. A journal row must match the exact source version.
  return row && (!row.sourceId || (row.sourceId === id && row.revision === revision))
}

// A directional correction needs the two alternatives as well as the
// later disambiguation. Older saved sessions may predate the two extra
// revision fields. Only trust a missing field for the original literal.
export function validDirection(edit, rows, blocked) {
  const validSide = (ref, id, revision) => {
    const text = edit.selectedRef === ref ? edit.after : edit.before
    if (blocked.has(ref) || !rows[ref]) return false
    return id ? version(rows, ref, id, revision) : rows[ref].text.includes(text)
  }
  return (
    !blocked.has(edit.at) &&
    version(rows, edit.at, edit.sourceId, edit.revision) &&
    validSide(edit.priorRef, edit.priorSourceId, edit.priorRevision) &&
    validSide(edit.otherRef, edit.otherSourceId, edit.otherRevision)
  )
}

// During an in-flight update, a new final may already be visible before
// its outline mutation. Briefly withhold a matching stale single measure.
// This check only hides, never publishes a replacement or changes history.
function waitingForEdit(live, rows, blocked, metrics) {
  const i = rows.length - 1
  const row = live.records[i]
  if (
    !['aliyun', 'whisper', 'whisper-speakers'].includes(live.speech) ||
    !row?.recorded ||
    !metrics.size ||
    blocked.has(i) ||
    row.provisional ||
    row.imported ||
    (live.speech !== 'aliyun' && row.replayed) ||
    row.text !== rows[i].text ||
    evidenceScope(row.text) ||
    introducedScope(live.records, i) ||
    /[？?，,；;]|(?:吗|吧|呢)[。!！]*$/u.test(row.text)
  )
    return
  const marker = /(?:修改|更正|改|调整)(?:为|成|到|至)/u.exec(row.text)
  if (!marker?.index) return
  const owner = row.text.slice(0, marker.index)
  const replacement = readAmount(row.text.slice(marker.index + marker[0].length))
  if (!replacement?.unit || replacement.prefix) return
  const matches = []
  for (const [ref, metric] of metrics) {
    if (ref >= i || metric.mark?.kind !== 'percent' || live.records[ref]?.speaker !== row.speaker) continue
    const claim = describeAmount(metric.text)
    if (
      !claim ||
      owner !== claim.prefix ||
      claim.unit !== replacement.unit ||
      claim.value === replacement.value
    )
      continue
    matches.push({ ref, metric })
  }
  if (matches.length === 1) return matches[0]
}

export function valueProjection(live, rows, blocked, metrics) {
  const retired = new Map()
  const edits = (Array.isArray(live.spokenEdits) ? live.spokenEdits : []).filter(
    (e) => e?.kind === 'value' && typeof e.before === 'string' && typeof e.after === 'string',
  )
  const latest = new Map(),
    count = new Map()
  for (const e of edits) {
    latest.set(e.pointId, e)
    count.set(e.at, (count.get(e.at) || 0) + 1)
  }
  const history = new Map()
  for (const e of edits) {
    const current = latest.get(e.pointId) === e
    const point = current && live.outline.find((b) => b.topicId === e.topicId)
    const bound = point && point.points.some((p, i) => p === e.after && point.pointSources?.[i] === e.at)
    // If an original or intervening final has been edited, all of its
    // successors lose their support, including an otherwise valid latest
    // source. Check the same point, not just the shared numeric value.
    const prior = history.get(e.pointId)
    const complete =
      !prior ||
      (prior.valid &&
        prior.edit.after === e.before &&
        prior.edit.at === e.priorRef &&
        prior.edit.sourceId === e.priorSourceId &&
        prior.edit.revision === e.priorRevision)
    const valid =
      complete &&
      (!current || bound) &&
      !blocked.has(e.at) &&
      !blocked.has(e.priorRef) &&
      version(rows, e.at, e.sourceId, e.revision) &&
      version(rows, e.priorRef, e.priorSourceId, e.priorRevision) &&
      (e.leadRef == null ||
        (!blocked.has(e.leadRef) && version(rows, e.leadRef, e.leadSourceId, e.leadRevision))) &&
      !!e.quote &&
      rows[e.at].text.includes(e.quote)
    history.set(e.pointId, { valid, edit: e })
    retired.set(compact(e.before), describeAmount(e.before))
    if (valid) retired.delete(compact(e.after))
    else if (bound) retired.set(compact(e.after), describeAmount(e.after))
    if (!valid) metrics.delete(e.at)
    reviseMetric(e, metrics, valid && count.get(e.at) === 1)
  }
  const pending = waitingForEdit(live, rows, blocked, metrics)
  if (pending) {
    metrics.delete(pending.ref)
    retired.set(compact(pending.metric.text), describeAmount(pending.metric.text))
  }
  if (!retired.size) return () => false
  return (text) => {
    if (typeof text !== 'string' || !text) return false
    const value = compact(text)
    if (retired.has(value)) return true
    const claim = describeAmount(text)
    for (const [old, q] of retired) {
      if (!q) continue
      if (claim && sameFact(q, claim) && claim.value === q.value) return true
      if (
        value.includes(old) &&
        timeOf(text) === q.time &&
        /刚才|说过|曾经|出现|提到|转述|引述|引用|示例|写错|说错|口误|截图/u.test(text)
      )
        return true
    }
    return false
  }
}
