// Keep the link to a recording through an explicit single-turn correction.
// The token holds no source words, times, speaker or public identifier. It
// cannot survive an import, clipboard copy, split or unlinked replacement.
const recordingIds = new WeakMap()
export function recordingSpan(record) {
  if (!recordingIds.has(record)) recordingIds.set(record, {})
  return recordingIds.get(record)
}

// A split has no known midpoint. Keep the same recording bounds as the
// transcript (an instruction before the recording cannot refer to either
// half). Only the outermost child can inherit a link at that exact edge.
export function splitRecording(record, first, last) {
  if (!record.recorded || record.imported || record.replayed) return
  const prior = recordingSpan(record)
  const bounds = prior.bounds ?? prior
  recordingIds.set(first, { bounds, start: prior.start ?? prior })
  recordingIds.set(last, { bounds, finish: prior.finish ?? prior })
}

export function correctRecording(record, speaker, text = record.text) {
  const revised = { ...record, speaker, text }
  if (record.recorded && !record.imported && !record.replayed)
    recordingIds.set(revised, recordingSpan(record))
  return revised
}

// The live projection alone knows which authorized original was actually
// retired. Keep its local cutoff for edits of that exact recording pair.
// Nothing is reconstructed from corrected words, labels or image pixels.
const posterStops = new WeakMap()
export function rememberPosterStops(session, rows, adapter, stops) {
  const records = session.records
  const entries = []
  for (const [id, index] of stops) {
    const prior = rows[index - 1]?.sourceId
    const source = adapter.posterOrigin?.(prior) ?? prior
    if (!records[index] || !records[index - 1] || !/^r[1-9]\d*$/u.test(source)) continue
    const serial = Number(source.slice(1))
    if (!Number.isSafeInteger(serial) || serial > adapter.serial) continue
    entries.push({ id, index, serial, prior: recordingSpan(records[index - 1]), veto: recordingSpan(records[index]) })
  }
  if (entries.length) posterStops.set(records, { session: session.id, entries })
  else posterStops.delete(records)
}

export function heldPostersAfterEdit(session, index, all) {
  const records = session.records
  const saved = posterStops.get(records)
  if (!saved || saved.session !== session.id) return
  let holds
  for (const { id, index: i, serial, prior, veto } of saved.entries) {
    if (i !== index && i - 1 !== index && !(all && records[i]?.speaker === records[index]?.speaker)) continue
    if (!records[i] || !records[i - 1] || recordingSpan(records[i]) !== veto || recordingSpan(records[i - 1]) !== prior) continue
    holds ??= new Map(session.posterHolds)
    holds.set(id, Math.max(serial, holds.get(id) || 0))
  }
  if (holds) return [...holds]
}
