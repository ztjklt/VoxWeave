// Only for checking a local canvas. Never synthesize or return a journal
// for a model, report or other publication path.
import { reportPending } from '../reportPolicy.js'
import { recordingSpan } from '../recordingSpan.js'
import { literalCorrections, unassignedSpeaker } from './spokenCommands.js'
import { readSnapshot } from './storage.js'
import { markUnverified, unverifiedValueRecord } from './readingGuard.js'
export { unverifiedValueRecord }

const receipts = new WeakMap()
const opened = new WeakMap()
// File-only readers can receive the same record objects after the caller
// drops or replaces the whole envelope. This association can only veto.
const witnessedArchives = new WeakMap()
// A legacy canvas can predate both guardSources and the journal envelope.
// Mark only its pre-existing objects. New finals in the same room are
// independent. These weak marks are vetoes, never credentials.
const seenJournals = new WeakSet()
export function unverifiedValueArchive(live, rows, count = live.records.length) {
  if (!literalCorrections(live)) return
  seenJournals.add(rows)
  for (let i = 0; i < count; i++) {
    markUnverified(live.records[i], rows[i])
  }
}

// A transcript replacement can precede its next save. Readers without
// a journal still need to withhold a new, unbound correction at row zero.
export function revisedValueRecord(live, rows, i) {
  return rows[i]?.revision > 1 || live.engineV2?.sources?.[i]?.[1] > 1 ||
    opened.get(live.engineV2)?.deref()?.[i]?.revision > 1
}

// A clean-looking new snapshot cannot repair an observed loss of the
// original recording, even when no spoken edit had been logged yet.
export function lostValueOrigin(live, rows, i, branch) {
  if (unverifiedValueRecord(live.records[i], rows?.[i])) return true
  const journal = receipts.has(rows) ? rows : opened.get(live.engineV2)?.deref()
  const p = receipts.get(journal)
  if (!p) {
    const linked = witnessedArchives.get(live.records[i])
    return !!linked && (!live.guardSources || !live.engineV2 || linked.deref() !== live.engineV2)
  }
  if (!p.prefix[i] || journal[i]?.revision > 1) return false
  if (!live.guardSources || !live.engineV2) return true
  if (branch && i < p.count) {
    const name = p.names.get(branch.topicId)
    if (!name || name.label !== branch.label || name.from !== branch.from) return true
  }
  return eligible(live) && !currentValueSource(live, journal, i, true)
}

const eligible = live => live.guardSources === true && literalCorrections(live) &&
  !live.corrected && !live.showcase && !live.restoredFrom && !live.needsReview && !live.summaryReview &&
  !live.hideNames && !live.desk?.hideNames && live.id && live.engineV2 && Array.isArray(live.outline)

function aligned(live, rows, end, invalid = misplacedValues(live, live.spokenEdits)) {
  return !invalid.size && live.spokenEdits.every((e, i, edits) =>
    e?.kind === 'value' && !e.manual && !e.documentRefs && e.at < end &&
    (!i || edits[i - 1].at <= e.at) &&
    rows[e.at]?.sourceId === e.sourceId && rows[e.at].revision === 1 &&
    rows[e.priorRef]?.sourceId === e.priorSourceId && rows[e.priorRef].revision === 1)
}

const trustworthy = (live, r, row) => !!row && r?.recorded && !r.imported && !r.replayed && !reportPending(r) &&
  !reportPending(row) && !unassignedSpeaker(live.speech, r.speaker) &&
  row.text === r.text && row.speaker === (r.speaker || '')

const witness = (r, row) => ({
  record: new WeakRef(r), row: new WeakRef(row), id: row.sourceId, version: row.revision, seq: row.seq,
  at: r.at, to: r.to, speaker: r.speaker, span: new WeakRef(recordingSpan(r)),
})

// Verify the archive before its outline changes. When the recorder wins
// the race, exactly one new journal row can already follow that archive.
export function rememberValueArchive(live, rows, count) {
  if (!eligible(live) || typeof WeakRef !== 'function' || !Array.isArray(rows) || receipts.has(rows) ||
      live.records.length !== rows.length || !rows[0]?.seq || count !== live.engineV2.sources?.length ||
      (rows.length !== count && (rows.length !== count + 1 ||
        rows[count]?.sourceId !== 'r' + (live.engineV2.serial + 1) ||
        rows[count]?.revision !== 1 || rows[count]?.seq !== count + 1))) return
  const records = live.records.slice(0, count), archive = live.engineV2
  const saved = readSnapshot({ ...live, records }, archive)
  if (!saved) return
  const prefix = []
  for (let i = 0; i < count; i++) {
    const r = records[i], row = rows[i], [id, version] = saved.sources[i]
    if (!row || row.sourceId !== id || row.revision !== version || row.seq !== i + 1) return
    if (trustworthy(live, r, row)) prefix[i] = witness(r, row)
  }
  const edits = Array.isArray(live.spokenEdits) && live.spokenEdits.length && aligned(live, rows, count)
    ? live.spokenEdits.map(e => new WeakRef(e)) : []
  const handle = new WeakRef(archive)
  for (const [i, r] of records.entries()) if (prefix[i]) witnessedArchives.set(r, handle)
  receipts.set(rows, {
    archive: handle, session: live.id, speech: live.speech,
    checksum: archive.checksum, serial: archive.serial, count, prefix, edits, steps: [...edits],
    names: new Map(live.outline.map(b => [b.topicId, { label: b.label, from: b.from }])),
  })
  if (!opened.has(archive)) opened.set(archive, new WeakRef(rows))
}

function receipt(live, rows) {
  const p = receipts.get(rows)
  if (p && eligible(live) && p.session === live.id && p.speech === live.speech &&
      p.archive.deref() === live.engineV2 && p.checksum === live.engineV2.checksum &&
      p.serial === live.engineV2.serial && p.count === live.engineV2.sources?.length &&
      rows.length === live.records.length) return p
}

// The first append and every later final have to keep their own record
// and journal objects too. A larger serial alone cannot prove either.
export function rememberValueTurn(live, rows, i) {
  // Older callers can append without a restore notification. A previous
  // batch in a saved room with no envelope then has no witnessed origin.
  // Enabling save during an already observed recording must not veto it.
  if (!live.engineV2 && literalCorrections(live) && !seenJournals.has(rows) &&
      i === rows.length - 1 && rows.length === live.records.length) {
    if (live.saving && i > 0) unverifiedValueArchive(live, rows, i)
    else seenJournals.add(rows)
  }
  const p = receipt(live, rows)
  if (!p || i < p.count || i !== rows.length - 1 || p.prefix[i]) return
  const r = live.records[i], row = rows[i]
  if (row?.revision === 1 && row.seq > p.count && row.sourceId === 'r' + (p.serial + i - p.count + 1) &&
      trustworthy(live, r, row)) {
    p.prefix[i] = witness(r, row)
    witnessedArchives.set(r, p.archive)
  }
}

export function rememberValueStep(live, rows, e, result) {
  const p = receipt(live, rows)
  if (!p || e.at < p.count || !Number.isSafeInteger(e.version) || e.version <= p.edits.length) return
  p.steps[e.version - 1] = new WeakRef(e)
  if (!p.names.has(e.topicId)) {
    const b = result.outline.find(b => b.topicId === e.topicId)
    if (b) p.names.set(b.topicId, { label: b.label, from: b.from })
  }
}

export function expiredValueStep(live, e, branch) {
  const p = receipts.get(opened.get(live.engineV2)?.deref())
  if (!p) return false
  const step = p.steps[e.version - 1], name = p.names.get(e.topicId)
  return (step && step.deref() !== e) || (name && branch &&
    (name.label !== branch.label || name.from !== branch.from))
}

export function currentValueSource(live, rows, i, literalOnly = false) {
  const proof = receipt(live, rows)
  if (!proof) return false
  const r = live.records[i], row = rows[i]
  if (!trustworthy(live, r, row) || (!literalOnly && row.revision !== 1)) return false
  const prior = proof.prefix[i], source = live.engineV2.sources[i]
  if (!prior || r.at !== prior.at || r.to !== prior.to || r.speaker !== prior.speaker ||
      row.sourceId !== prior.id || (i < proof.count &&
        (source?.[0] !== prior.id || source[1] !== prior.version))) return false
  // A presenter may have corrected the transcript itself. Only its exact
  // new literal ranges survive. Neither the old edit nor its rights do.
  if (literalOnly && row.revision > prior.version && row.seq > proof.count)
    return recordingSpan(r) === prior.span.deref()
  return r === prior.record.deref() && row === prior.row.deref() && row.seq === prior.seq &&
    row.revision === prior.version
}

// A report may receive no journal. An already observed supersession can
// veto the stale file, but this lookup can never grant missing approval.
export function expiredValueSource(live, i, literalOnly = false, saved) {
  if (!live.guardSources || !literalCorrections(live)) return false
  if (!live.engineV2) return true
  const known = opened.get(live.engineV2)
  if (!known) return !(saved ? saved() : readSnapshot(live, live.engineV2))
  const rows = known.deref()
  return !rows || !currentValueSource(live, rows, i, literalOnly)
}

// The archive checksum covers records and displayed points, not the
// correction log or pointSources. Check those links independently even
// for a one-line correction and even for readers without a live journal.
export function misplacedValues(live, edits) {
  const invalid = new Set()
  if (!live.guardSources || !literalCorrections(live) || !edits.length || !Array.isArray(live.outline))
    return invalid
  const latest = new Map(), topics = new Map(), labels = new Map(), sources = live.engineV2?.sources
  for (const b of live.outline) {
    topics.set(b.topicId, topics.has(b.topicId) ? null : b)
    labels.set(b.label, labels.has(b.label) ? null : b)
  }
  const version = (i, id, rev) => Number.isSafeInteger(i) && i >= 0 && i < live.records.length &&
    typeof id === 'string' && !!id && rev === 1 && Array.isArray(sources) &&
    (i >= sources.length || (sources[i]?.[0] === id && sources[i]?.[1] === rev))
  for (const [index, e] of edits.entries()) {
    if (e?.kind !== 'value' || e.manual || e.documentRefs) continue
    const b = topics.get(e.topicId), refs = live.sources?.[b?.label], prior = latest.get(e.pointId)
    if (e.valueReview || expiredValueStep(live, e, b) || !e.topicId || !b ||
        labels.get(b.label) !== b || reportPending(b) ||
        !Array.isArray(refs) || !refs.includes(e.at) || !refs.includes(e.priorRef) ||
        e.version !== index + 1 || e.editSession !== live.id || !Number.isSafeInteger(e.slot) || e.slot < 0 ||
        e.pointId !== e.topicId + '/' + e.slot || e.priorRef >= e.at ||
        !version(e.at, e.sourceId, e.revision) || !version(e.priorRef, e.priorSourceId, e.priorRevision) ||
        (e.leadRef != null && (!refs.includes(e.leadRef) || !version(e.leadRef, e.leadSourceId, e.leadRevision))) ||
        (prior && (prior.at !== e.priorRef || prior.after !== e.before))) invalid.add(e.at)
    latest.set(e.pointId, e)
  }
  for (const e of latest.values()) {
    const b = topics.get(e.topicId)
    if (b?.points?.[e.slot] !== e.after || b?.pointSources?.[e.slot] !== e.at) invalid.add(e.at)
  }
  return invalid
}

// A changed earlier final, even if rewritten back to the same words, ends
// the proof. A later independent sentence can be corrected separately.
export function continuedValues(live, rows, invalid) {
  const proof = receipt(live, rows)
  if (!proof?.edits.length || !Array.isArray(live.spokenEdits) ||
      proof.edits.some((ref, i) => !live.spokenEdits[i] || ref.deref() !== live.spokenEdits[i]) ||
      !aligned(live, rows, rows.length, invalid)) return
  const through = live.spokenEdits[proof.edits.length - 1].at
  for (let i = 0; i <= through; i++) if (!currentValueSource(live, rows, i)) return
  return new Set(live.spokenEdits.slice(0, proof.edits.length))
}
