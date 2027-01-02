import { bindDocumentRows, documentEdit, documentLineMatches, documentRequest, quotedLine, verifiedDocument } from './documentTotal.js'
import {
  changeVerb, compact, correctionClaim, correctionLead, describeAmount, fits, literalProperty,
  localRepairForm, missingMeasure, propertyOf, propertyOnly, protectedDigits, readAmount, retiredClause, sameFact, timeOf,
} from './spokenValues.js'
import { evidenceScope, introducedScope } from './evidence.js'
import { change, literalCorrections, readCorrections, unassignedSpeaker, unsafe } from './spokenCommands.js'
import { metricForPoint } from './metrics.js'
import { readSnapshot } from './storage.js'
import { sameInitialBatch } from './adapters.js'
import { reportPending } from '../reportPolicy.js'
import { checkedLocalBatch, disownsExample } from './localValueRepair.js'
import {
  addressedCorrections, competingValueName, conflictingOwners, pointsToLast, sameValueColumn,
  showsOldAmount, valueReferenceConflict,
} from './valueReferences.js'
import { disputedReading, holdValueSources } from './valueHolds.js'
import { rememberIssuedValue } from './valueWitness.js'
import {
  continuedValues, currentValueSource, expiredValueSource, misplacedValues, rememberValueArchive, rememberValueStep,
  revisedValueRecord,
} from './valueContinuity.js'
import { datedParts, exactDatedTarget, pairedColumn, screenDatedPoints } from './datedValuePoints.js'
export { pairCorrectionSources } from './pairProjection.js'

// Legacy windows can receive the fallback object itself. Redacting
// a record while leaving its original quote in a version chain would
// still reveal it. Never mutate the private journal or renumber edits.
export function visibleEdits(edits, blocked) {
  if (!blocked.size || !edits.length) return edits
  const hidden = new Set(), slots = new Set()
  for (const e of edits) {
    if (!e || ![e.at, e.priorRef, e.leadRef, e.otherRef, e.selectedRef, e.questionRef,
      e.peerRef, e.confirmedRef].some(i => blocked.has(i)) &&
      !(Array.isArray(e.documentRefs) && e.documentRefs.some((_, i) => blocked.has(e.priorRef + 1 + i)))) continue
    hidden.add(e)
    if (e.pointId) slots.add(e.pointId)
  }
  return edits.filter(e => !hidden.has(e) && !slots.has(e?.pointId))
}

// A valid old snapshot can still tell the filter which sources must
// stay hidden. It is not by itself consent to restore a replacement.
export function savedValueRows(live) {
  if (!live.engineV2 || !Array.isArray(live.spokenEdits) || !live.spokenEdits.some(e => e?.kind === 'value')) return
  const saved = readSnapshot(live, live.engineV2)
  if (!saved) return
  const archive = live.engineV2
  const rows = live.records.map((r, i) => ({
    text: r.text, speaker: r.speaker, sourceId: saved.sources[i][0], revision: saved.sources[i][1],
  }))
  return bindDocumentRows(rows, current => {
    if (current.engineV2 !== archive) return
    const checked = readSnapshot(current, archive)
    if (!checked) return
    const latest = openArchives.get(archive)
    const opened = latest?.deref()
    if (latest && !opened) return
    return { checked, opened: opened !== rows ? opened : undefined }
  })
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
    if (lastFinal) rememberValueStep(live, rows, edit, result)
    liveValues.set(edit, {
      session: live.id, journal: new WeakRef(rows),
      current: new WeakRef(live.records[edit.at]), prior: new WeakRef(live.records[edit.priorRef]),
      ...(picked && { choice: { ...edit }, label: picked.label, refs: [...result.sources[picked.label]],
        batch: new WeakRef(live.records), size: live.records.length }),
      ...((picked || lastFinal) && {
        from: new WeakRef(rows[edit.priorRef]), to: new WeakRef(rows[edit.at]) }),
      ...((picked || lastFinal) && edit.leadRef != null && { cue: new WeakRef(live.records[edit.leadRef]),
        lead: new WeakRef(rows[edit.leadRef]) }),
      ...(restored && { saved: new WeakRef(restored), checksum: restored.checksum, count: restored.sources.length }),
    })
    if (lastFinal) rememberIssuedValue(live, edit, liveValues.get(edit), result)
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

// A complete, unambiguous instruction may already be public before the
// resulting outline arrives. Verify the literal point, its single source
// and speaker, just as a local correction would. A count of candidate
// subjects alone is not evidence that any public claim can be changed.
function directInstruction(live, rows, blocked, at, command, known) {
  const { input, anonymous, leadRef } = command
  const current = live.records[at]
  if (anonymous || input.named || leadRef != null || !input.q.unit || input.convert || documentRequest(live.records, at, input) ||
      current.replayed || blocked.has(at) || reportPending(current) || rows[at]?.text !== current.text ||
      compact(current.text) !== compact(input.quote)) return false
  let ref
  for (const prior of known.values()) {
    if (!fits(prior, input)) continue
    if (ref != null) return false
    ref = prior.source
  }
  if (!Number.isSafeInteger(ref) || ref >= at || blocked.has(ref)) return false
  const prior = live.records[ref]
  // This exception is only for the brief interval before the editor
  // has committed a final. A saved command with no step never got one.
  if (literalCorrections(live) && (showsOldAmount(input) || disputedReading(prior, rows[ref]) || disputedReading(current, rows[at]) ||
      (live.guardSources && (!live.engineV2 || at < live.engineV2.sources?.length ||
        expiredValueSource(live, ref))))) return false
  if (!prior?.recorded || prior.imported || prior.replayed || reportPending(prior) ||
      prior.speaker !== current.speaker || rows[ref]?.text !== prior.text ||
      unsafe.test(prior.text) || evidenceScope(prior.text) || introducedScope(live.records, ref)) return false
  let matched = false
  for (const b of live.outline || []) {
    const refs = live.sources?.[b.label]
    if (!Array.isArray(refs) || !refs.includes(ref)) continue
    if (Array.isArray(b.valueReviewRefs) && b.valueReviewRefs.includes(ref)) return false
    for (const [k, point] of b.points.entries()) {
      if ((b.pointSources?.[k] ?? (refs.length === 1 ? refs[0] : null)) !== ref ||
          compact(point) !== compact(prior.text)) continue
      if (matched) return false
      matched = true
    }
  }
  return matched
}

// A stored index or quote may outlive its original instruction. Before
// accepting it as a resolved control, recheck the meaning of that quote
// against the old value and reconstruct the exact resulting point.
function appliedInstruction(live, rows, at, { input, leadRef }, edit, blocked) {
  if (edit.manual || edit.quote !== input.quote || edit.value !== input.q.value ||
      edit.leadRef !== leadRef || !Number.isSafeInteger(edit.priorRef) || edit.priorRef >= at ||
      !version(rows, at, edit.sourceId, edit.revision) ||
      !version(rows, edit.priorRef, edit.priorSourceId, edit.priorRevision) ||
      live.records[edit.priorRef]?.speaker !== live.records[at].speaker) return false
  const before = input.named ? correctionClaim(edit.before) : describeAmount(edit.before)
  if (!before || before.value !== edit.oldValue || before.subject !== edit.subject || before.unit !== edit.unit)
    return false
  if (literalCorrections(live) && (missingMeasure(before, input.q) || (live.guardSources &&
      (before.attribute !== edit.attribute || before.time !== edit.time)) ||
      !exactDatedTarget(live, before, edit.pointId, edit.priorRef, input))) return false
  const unit = input.q.unit || before.unit
  // A confirmation keeps the exact first reading, including Mandarin
  // numerals or a typographic minus. Verify equality before preserving it.
  const expected = before.value === input.q.value && unit === before.unit
    ? edit.before : before.prefix + input.q.value + unit + before.trail
  if (edit.after !== expected) return false
  const prior = { ...before, oldValue: edit.oldValue }
  if (literalCorrections(live) && /[：:]$/u.test(before.bare) && pairedColumn(live, edit.pointId, edit.priorRef))
    prior.pairedColumn = true
  if (documentEdit(edit) || documentRequest(live.records, at, input))
    return edit.at === at && verifiedDocument(live, rows, edit, blocked, input)
  return fits(prior, input) || (propertyOnly(input.name) && propertyOf(before.attribute) === input.name &&
    edit.priorRef === at - 1 && fits(prior, { ...input, name: prior.subject + input.name }))
}

// A matching clause cannot authenticate the surrounding words. For an
// excerpt of a longer row require the original live binding or the entire
// checked archive, even when a fresh journal has the same serial numbers.
function fullSource(live, edit, saved) {
  const { at, priorRef: ref } = edit
  const binding = liveValues.get(edit)
  if (binding && !binding.saved) {
    const book = binding.journal.deref()
    return book && binding.session === live.id &&
      binding.prior.deref() === live.records[ref] && binding.current.deref() === live.records[at] &&
      binding.from?.deref() === book[ref] && binding.to?.deref() === book[at] &&
      book[ref]?.text === live.records[ref].text && book[at]?.text === live.records[at].text &&
      version(book, ref, edit.priorSourceId, edit.priorRevision) &&
      version(book, at, edit.sourceId, edit.revision)
  }
  // Continuing a verified file can legitimately outgrow its on-disk
  // snapshot. Reuse only the checked journal and its original row versions.
  const book = binding?.saved ? valueJournal({ ...live, spokenEdits: [edit] }) : saved()
  return book && version(book, ref, edit.priorSourceId, edit.priorRevision) &&
    version(book, at, edit.sourceId, edit.revision)
}

// A recreated journal can begin again at r1, revision 1. A local automatic
// edit needs its actual earlier statement, or a previously checked step on
// the same point, as well as the matching row number and speaker.
function originalStatement(live, rows, blocked, history, verified, edit, source) {
  const ref = edit.priorRef, prior = live.records[ref], current = live.records[edit.at]
  const trusted = (i, record) => record?.recorded && !record.imported && !record.replayed &&
    !reportPending(record) && !blocked.has(i) && record.text === rows[i]?.text &&
    record.speaker === current.speaker
  if (!edit.editSession || edit.editSession !== live.id || !trusted(ref, prior) || !trusted(edit.at, current)) return false
  if (edit.leadRef != null && (!trusted(edit.leadRef, live.records[edit.leadRef]) ||
      !version(rows, edit.leadRef, edit.leadSourceId, edit.leadRevision))) return false
  const earlier = history.get(ref)
  const bare = text => text.trim().replace(/[。！!]$/u, '')
  if (bare(current.text) !== edit.quote || (!earlier && bare(prior.text) !== edit.before)) {
    if (!source(edit) ||
        current.text.indexOf(edit.quote) !== current.text.lastIndexOf(edit.quote) ||
        (!earlier && prior.text.indexOf(edit.before) !== prior.text.lastIndexOf(edit.before))) return false
  }
  if (earlier) {
    const step = earlier.filter(e => e.pointId === edit.pointId && e.after === edit.before &&
      e.sourceId === edit.priorSourceId && e.revision === edit.priorRevision)
    return step.length === 1 && verified.has(step[0])
  }
  if (introducedScope(live.records, ref)) return false
  if (literalCorrections(live) && datedParts(prior.text)?.includes(edit.before)) return true
  return prior.text.split(/(?<=[。！？!?；;])|\n/u).some(sentence =>
    !unsafe.test(sentence) && !evidenceScope(sentence) &&
    sentence.split(/[，,]/u).some(clause => bare(clause) === edit.before))
}

// A corrected transcript can replace a local command with ordinary words.
// The new point needs its own exact recording edge. Never carry a number,
// picture, old correction, or permission to publish through this exception.
function replacementTurn(live, rows, blocked, edit) {
  const i = edit.at, r = live.records[i], row = rows[i]
  if (blocked.has(i) || !r?.recorded || !row || edit.manual || edit.editSession !== live.id || row.sourceId !== edit.sourceId ||
      edit.revision !== 1 || !(row.revision > 1) || !currentValueSource(live, rows, i, true) ||
      !['pass', 'resume'].includes(row.decision?.action) || !r.speaker || r.nameEdited || r.heard ||
      /[\p{N}零〇一二两三四五六七八九十百千万亿]/u.test(r.text) || change.test(r.text) ||
      unsafe.test(r.text) || evidenceScope(r.text) || introducedScope(live.records, i)) return false
  const text = r.text.trim().replace(/[。！!]$/u, '')
  const owners = live.outline.filter(b => b.pointSources?.includes(i))
  if (owners.length !== 1 || !text) return false
  const b = owners[0]
  return b.from === r.speaker && !b.spokenTopic && !live.photos?.[b.label] &&
    Array.isArray(b.pointSources) && b.pointSources.length === b.points.length && live.sources?.[b.label]?.includes(i) &&
    b.points.every((p, k) => b.pointSources[k] === i ? p === text :
      live.spokenEdits.some(e => e?.localRepair && e.at === i &&
        e.priorRef === b.pointSources[k] && e.before === p))
}

// Rebuild possible targets in speech order, including after reopening or
// undo. Ambiguity can withhold a command, never create a new assertion.
// A later amount must not retroactively turn a settled edit into a choice.
export function choiceControls(live, rows, blocked) {
  const controls = new Map(), history = new Map(), displaced = new Set()
  const verified = new Set()
  const literal = literalCorrections(live)
  let archive
  const saved = () => (archive ??= savedValueRows(live) || false)
  const records = live.records || []
  // A declined chart can still be displayed as an ordinary excerpt.
  // Screen the source as well, before interpreting any local choices.
  for (const [i, record] of records.entries()) {
    if (!blocked.has(i) && protectedDigits(record?.text)) blocked.add(i)
  }
  const edits = Array.isArray(live.spokenEdits) ? live.spokenEdits : []
  if (live.engineV2?.sources?.length === records.length) rememberValueArchive(live, rows, records.length)
  const finish = () => {
    holdValueSources(live, edits, blocked, controls, rows)
    return controls
  }
  const misplaced = misplacedValues(live, edits)
  const continued = continuedValues(live, rows, misplaced)
  const local = new Set()
  const expired = i => expiredValueSource(live, i, false, saved)
  const source = edit => {
    if (fullSource(live, edit, saved)) return true
    if (!continued?.has(edit)) return false
    local.add(edit.at)
    return true
  }
  // A canvas can be reopened before any legacy consumer asks for its
  // journal. Bind the complete, checked snapshot while it still matches,
  // so a subsequent append need not reconstruct the original from rows.
  if (literal && live.engineV2?.sources?.length === records.length && rows[0]?.seq &&
      edits.some(e => e?.localRepair && !liveValues.has(e))) valueJournal(live, rows)
  for (const e of edits) {
    if (e?.kind !== 'value') continue
    if (e.valueReview || (literal && live.saving && !live.engineV2 && !liveValues.has(e) && !e.manual && !documentEdit(e)))
      controls.set(e.at, 'recheck')
    else if (e.localRepair) controls.set(e.at, replacementTurn(live, rows, blocked, e) ? 'local' : 'recheck')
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
  const end = records.findLastIndex((r, i) => r?.recorded && typeof r.text === 'string' &&
    (changeVerb.test(r.text) || change.test(r.text) || (literal && (/改回/u.test(r.text) || pointsToLast(live, i + 1)))))
  if (end < 0) return finish()
  // Two points can share a correction row. Keep their original sources
  // separate even when a later final edits them in the opposite order.
  const origins = new Map()
  for (const e of edits) if (e?.kind === 'value') {
    if (!origins.has(e.at)) origins.set(e.at, new Map())
    origins.get(e.at).set(e.pointId, origins.get(e.priorRef)?.get(e.pointId) ?? e.priorRef)
  }
  const referenced = new Set()
  for (const b of live.outline || []) {
    const refs = b.pointSources || live.sources?.[b.label]
    if (Array.isArray(refs)) for (const [slot, ref] of refs.entries()) {
      if (!Number.isSafeInteger(ref)) continue
      const batch = origins.get(ref)
      if (batch && !b.pointSources) for (const source of batch.values()) referenced.add(source)
      else referenced.add(batch?.get(b.topicId + '/' + slot) ?? ref)
    }
  }
  const claims = new Map(), superseded = new Map()
  for (const [at, row] of records.entries()) {
    if (at > end + 1) break
    // A complete quote is local context, never a numeric candidate. Keep
    // the ordinary veto for private, displaced, imported or uncertain rows.
    const quote = row?.recorded && !controls.has(at) && quotedLine(row.text)
    if (quote) {
      const source = rows[at]
      const clean = !history.has(at) && !reportPending(source) && !source.imported && !source.replayed &&
        source.text === row.text && documentLineMatches(records, at, quote.index, quote.unit, blocked)
      controls.set(at, clean ? 'citation' : 'review')
      continue
    }
    if (!row?.recorded || row.imported || typeof row.text !== 'string' ||
        !/[\d零一二两三四五六七八九十百千]/u.test(row.text)) continue
    if (!claims.has(row.speaker)) claims.set(row.speaker, new Map())
    const known = claims.get(row.speaker)
    // An exact echo of an already verified, superseded clause can be
    // absent from the canvas yet resemble a new owner to the suffix
    // matcher. Retain ambiguous, referenced or unverified occurrences.
    const retired = superseded.get(row.speaker)
    if (retired && !history.has(at) && !referenced.has(at) && !blocked.has(at) &&
        !reportPending(row) && !/[，,。；;！？!?]./u.test(row.text.trim()) &&
        retiredClause(row.text, retired)) continue
    const remember = (text, source = at) => {
      const c = literal ? correctionClaim(text, true) : describeAmount(text, true)
      if (!c) return
      const key = JSON.stringify([c.subject, c.attribute, c.unit, c.time])
      const prior = known.get(key)
      if (prior && prior.source !== source && referenced.has(source) && referenced.has(prior.source))
        known.set(key + ':' + prior.source, prior)
      known.delete(key + ':' + source)
      const repeated = literal && prior && prior.source !== source &&
        (!referenced.has(source) || !referenced.has(prior.source)) && sameValueColumn(c, prior) &&
        (c.value === prior.value || blocked.has(source) || blocked.has(prior.source) ||
          reportPending(records[source]) || reportPending(records[prior.source]))
      known.set(key, { ...c, source, oldValue: c.value, repeated })
    }
    const parsed = addressedCorrections(live, rows, at, readCorrections(records, at, true, literal))
    const { commands, statements, review } = parsed
    const batch = history.get(at)
    // In “更正上一句”, 一 is part of the pointer, not a quantity.
    // Keep the standalone cue local only when a checked adjacent
    // instruction actually cites it. All source vetoes still apply.
    if (literal && review && !batch && !controls.has(at) && !blocked.has(at) &&
        pointsToLast(live, at + 1) && records[at + 1]?.recorded) {
      const next = addressedCorrections(live, rows, at + 1, readCorrections(records, at + 1, true, true))
      if (!next.review && !next.quoted && next.commands.length === 1 && next.commands[0].leadRef === at)
        controls.set(at, 'local')
    }
    if (literal && !controls.has(at) && (valueReferenceConflict(live, at, parsed) ||
        commands.some(({ input }) => competingValueName(known, input) ||
          (conflictingOwners(claims, known, input) &&
            !documentLineMatches(records, at, input.name, input.q.unit, blocked))))) {
      controls.set(at, 'recheck')
      continue
    }
    if (literal && batch && (misplaced.has(at) || disownsExample(records, at) ||
        batch.some(e => !e.manual && !documentEdit(e) && (expired(e.at) ||
          expired(e.priorRef) || (e.leadRef != null && expired(e.leadRef)))))) {
      controls.set(at, 'recheck')
      continue
    }
    if (batch?.some(e => e.localRepair)) {
      // This proof is for the local canvas only. Keep the instruction
      // unavailable to report, context and model readers even on success.
      if (checkedLocalBatch(live, rows, blocked, at, parsed, batch) &&
          batch.every(e => source(e) &&
            originalStatement(live, rows, blocked, history, verified, e, source))) {
        controls.set(at, 'local')
        for (const e of batch) {
          verified.add(e)
          remember(e.after, origins.get(at).get(e.pointId))
        }
      } else controls.set(at, 'recheck')
      continue
    }
    // Apply the same identity check before publishing a command and
    // when replaying its saved proof. Two blank speakers never match.
    if (commands.length && (unassignedSpeaker(live.speech, row.speaker) ||
        (literal && disputedReading(row)))) {
      if (!controls.has(at)) controls.set(at, 'recheck')
      continue
    }
    for (const command of commands) {
      const { input, anonymous } = command
      if (controls.has(at)) break
      const bare = propertyOnly(input.name)
      let count = 0, owners = 0
      for (const prior of known.values()) {
        // Even a now-ineligible source can make the speaker's choice
        // ambiguous. Never use it to offer or apply the replacement.
        const shared = bare && propertyOf(prior.attribute) === input.name
        if (literal && !input.q.literalUnit && localRepairForm(prior, command)) {
          // Even if another point matches the shorter name exactly,
          // a completed action with that wording is a competing reading.
          controls.set(at, 'pending')
          break
        }
        const matches = fits(prior, input)
        if (literal && matches && missingMeasure(prior, input.q)) {
          controls.set(at, 'review')
          break
        }
        if ((shared && ++owners > 1) || (!shared && literalProperty(prior, input.name)) ||
            (matches && (anonymous || ++count > 1))) {
          controls.set(at, 'pending')
          break
        }
      }
    }
    // This final has not yet established a public replacement. Keep it
    // local even if there is no known owner, or if all candidates expired.
    const committed = !review && commands.length && commands.every(command =>
      history.get(at)?.some(e => appliedInstruction(live, rows, at, command, e, blocked)))
    if (commands.length && batch && literal) {
      if (controls.get(at) === 'local') {
        for (const edit of batch) if (edit.manual) verified.add(edit)
      } else if (!controls.has(at) && batch.every(e => !e.manual && !documentEdit(e))) {
        if (!committed || commands.length !== batch.length ||
            !batch.every(e => originalStatement(live, rows, blocked, history, verified, e, source))) {
          controls.set(at, 'recheck')
          continue
        }
        for (const edit of batch) verified.add(edit)
        if (local.has(at) || commands.some(c => showsOldAmount(c.input)) ||
            batch.some(e => e.before === e.after || controls.get(e.priorRef) === 'local' ||
              datedParts(records[e.priorRef]?.text)?.includes(e.before)))
          controls.set(at, 'local')
      }
    }
    const resolved = committed || edits.some(e => e?.kind === 'answer' && e.at === at &&
      e.quote && row.text.includes(e.quote) && e.confirmed && row.text.includes(e.confirmed) &&
      version(rows, at, e.sourceId, e.revision))
    const directed = at > 0 || review || correctionLead.test(row.text.trim()) ||
      (literal && !referenced.has(at) && revisedValueRecord(live, rows, at)) ||
      commands.some(c => c.anonymous || propertyOnly(c.input.name))
    if (!resolved && directed && (review || commands.length) && !controls.has(at) &&
        (review || commands.length !== 1 || !directInstruction(live, rows, blocked, at, commands[0], known)))
      controls.set(at, 'review')
    if (!controls.has(at)) for (const text of statements) remember(text)
    for (const e of history.get(at) || []) {
      remember(e.after, origins.get(at).get(e.pointId))
      if (literal && verified.has(e) && !e.manual && !e.documentRefs && /^(?:[万亿]?元|%)$/u.test(e.unit)) {
        if (!superseded.has(row.speaker)) superseded.set(row.speaker, new Set())
        const past = superseded.get(row.speaker)
        past.add(compact(e.before))
        past.delete(compact(e.after))
      }
    }
  }
  return finish()
}

export function valueJournal(live, journal) {
  const edits = live.spokenEdits
  if (!Array.isArray(live.records) || !Array.isArray(edits) || !edits.length || !live.id || live.needsReview || live.summaryReview ||
      live.corrected || live.showcase || live.hideNames || live.desk?.hideNames || live.writer === 'local') return
  if (edits.some(e => e?.kind !== 'value' || e.manual || e.valueReview || e.editSession !== live.id)) return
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
  if (edits.some(e => documentEdit(e) && !currentDocument(live, journal, e))) return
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
function waitingForEdit(live, rows, blocked, metrics, reviewing) {
  const i = rows.length - 1
  const row = live.records[i]
  if (
    !['aliyun', 'whisper', 'whisper-speakers'].includes(live.speech) ||
    !row?.recorded ||
    !metrics.size ||
    (blocked.has(i) && i !== reviewing) ||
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

// A change to any detail in the document can invalidate the connection
// even when both the spoken total and the correction are unchanged.
function currentDocument(live, rows, edit, blocked) {
  if (typeof live.records[edit.at]?.text !== 'string') return false
  const { commands, review, quoted } = readCorrections(live.records, edit.at)
  return !review && !quoted && commands.length === 1 && appliedInstruction(live, rows, edit.at, commands[0], edit, blocked)
}

export function valueProjection(live, rows, blocked, metrics, reviewing) {
  const retired = new Map()
  const priorCommands = new Set()
  const describe = literalCorrections(live) ? correctionClaim : describeAmount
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
    const document = documentEdit(e)
    const valid =
      complete &&
      (!current || bound) &&
      (!document || currentDocument(live, rows, e, blocked)) &&
      !blocked.has(e.at) &&
      !blocked.has(e.priorRef) &&
      version(rows, e.at, e.sourceId, e.revision) &&
      version(rows, e.priorRef, e.priorSourceId, e.priorRevision) &&
      (e.leadRef == null ||
        (!blocked.has(e.leadRef) && version(rows, e.leadRef, e.leadSourceId, e.leadRevision))) &&
      !!e.quote &&
      rows[e.at].text.includes(e.quote)
    // Some exclusions arrive after choiceControls. Retire the actual
    // command too, without masking an unrelated row at a recycled index.
    if (document && !valid && Number.isSafeInteger(e.at) && e.quote &&
        typeof live.records[e.at]?.text === 'string' && compact(live.records[e.at].text) === compact(e.quote))
      blocked.add(e.at)
    history.set(e.pointId, { valid, edit: e })
    // A shared instruction is indivisible at transcript exits. Once one
    // point advances, hide that whole line, not its source id: its other
    // point may still need this version as live evidence on the canvas.
    if (!current && e.quote && rows[e.at]?.text?.includes(e.quote)) {
      priorCommands.add(compact(rows[e.at].text))
      priorCommands.add(compact(e.quote))
    }
    retired.set(compact(e.before), describe(e.before, true))
    if (valid) retired.delete(compact(e.after))
    else if (bound) retired.set(compact(e.after), describe(e.after, true))
    // A standalone second half of a correction can look like a complete
    // chart, but its literal caption may omit the owner the speaker chose.
    // Rebuild it from the authorized slot, never the bare second half.
    if (!valid || e.leadRef != null) metrics.delete(e.at)
    reviseMetric(e, metrics, valid && count.get(e.at) === 1)
  }
  const pending = waitingForEdit(live, rows, blocked, metrics, reviewing)
  if (literalCorrections(live)) {
    screenDatedPoints(live, rows, edits, retired, blocked)
    // A later literal repeat generates a new chart independently from
    // the excerpt. Drop that chart only for the same speaker and fact.
    for (const [i, metric] of metrics) {
      if (blocked.has(i)) {
        metrics.delete(i)
        continue
      }
      if (metric.mark?.kind !== 'percent' || metric.corrected || !retired.size) continue
      const claim = describe(metric.text, true)
      if (claim && edits.some(e => {
        if (e.at >= i || live.records[e.at]?.speaker !== live.records[i]?.speaker) return false
        return [e.before, e.after].some(p => {
          const old = retired.get(compact(p))
          return old && sameFact(old, claim) && old.value === claim.value
        })
      })) metrics.delete(i)
    }
  }
  if (pending) {
    metrics.delete(pending.ref)
    retired.set(compact(pending.metric.text), describeAmount(pending.metric.text))
  }
  if (!retired.size && !priorCommands.size) return protectedDigits
  return (text) => {
    if (typeof text !== 'string' || !text) return false
    if (protectedDigits(text)) return true
    const value = compact(text)
    if (retired.has(value) || priorCommands.has(value) ||
        retiredClause(text, retired) || retiredClause(text, priorCommands)) return true
    const claim = describe(text, true)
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
