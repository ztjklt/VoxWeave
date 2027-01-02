// Small entry points for the local excerpt desk. No change to the store,
// the shared adapter, the ordinary transcript editor or their permissions.
import { correctionPatch } from '../corrections.js'
import { recordingSpan } from '../recordingSpan.js'
import { reportPending } from '../reportPolicy.js'
import { directFinal } from '../spokenSubject.js'
import { datedParts } from './datedValuePoints.js'
import { screenSources } from './project.js'
import { literalCorrections } from './spokenCommands.js'
import { correctionClaim, missingMeasure } from './spokenValues.js'
import { readSnapshot } from './storage.js'
import { currentValueSource, rememberValueArchive, unverifiedValueArchive } from './valueContinuity.js'
import { disputedReading, guardedValueEdits, guardedValueOutline, withdrawnStep } from './valueHolds.js'
import { independentValueSiblings } from './valueSiblings.js'

// Call in place of the initial shadow.sync. No frame, report or first
// utterance is required to witness which records the journal actually saw.
export function restoreValueSources(live, shadow) {
  const topics = live.outline.map(({ topicId: id, label }) => ({ id, label }))
  const snapshot = readSnapshot(live, live.engineV2)
  shadow.sync(live.records, topics, { restoring: true, snapshot })
  if (snapshot) rememberValueArchive(live, shadow.rows, live.records.length)
  else unverifiedValueArchive(live, shadow.rows)
}

// Return a patch for the private copy only. A newly computed envelope
// cannot authenticate the earlier records of a file with no journal. Keep
// those source indices ineligible even if it had no edit log at all.
export function valueArchiveFields(live, rows) {
  if (!literalCorrections(live)) return {}
  const fields = {}, spokenEdits = guardedValueEdits(live, rows)
  if (spokenEdits !== live.spokenEdits) fields.spokenEdits = spokenEdits
  const outline = guardedValueOutline(live, rows)
  if (outline !== live.outline) fields.outline = outline
  return fields
}

// The ordinary editor may collapse two transposed readings to the first
// excerpt. Recover only the same two fully spelled columns, in the new
// literal order. Do not move an image, a slot edit or a speaker approval.
export function valueCorrectionPatch(live, draft, rows) {
  const patch = correctionPatch(live, draft)
  const i = draft.index, before = live.records[i], after = patch.records[i]
  if (!rows || !literalCorrections(live) || draft.all || draft.second != null ||
      live.spokenEdits?.length || live.judgments?.length || patch.needsReview ||
      !currentValueSource(live, rows, i, true) || disputedReading(before) ||
      reportPending(after) || disputedReading(after) || before.speaker !== after.speaker ||
      !directFinal(after, patch.records, i) || recordingSpan(before) !== recordingSpan(after)) return patch
  const old = datedParts(before.text), points = datedParts(after.text)
  if (!old || !points || !points.every((p, k) => {
    const a = correctionClaim(old[1 - k]), b = correctionClaim(p)
    return a.prefix === b.prefix && a.unit === b.unit && !missingMeasure(a, b)
  })) return patch
  const originals = live.outline.filter(b => b.pointSources?.includes(i))
  const targets = patch.outline.filter(b => b.pointSources?.includes(i))
  const original = originals[0], target = targets[0]
  if (originals.length !== 1 || targets.length !== 1 || !original.topicId || original.spokenTopic ||
      !original.from || original.from !== target.from || original.label !== target.label ||
      (Array.isArray(original.valueReviewRefs) && original.valueReviewRefs.includes(i)) ||
      live.photos?.[original.label] || reportPending(original) || reportPending(target) ||
      original.points.length !== 2 || !old.every((p, k) => original.points[k] === p && original.pointSources[k] === i) ||
      target.points.length !== 1 || target.points[0] !== points[0] || target.pointSources[0] !== i ||
      live.sources?.[original.label]?.length !== 1 || live.sources[original.label][0] !== i ||
      patch.sources?.[target.label]?.length !== 1 || patch.sources[target.label][0] !== i ||
      patch.outline.some(b => b !== target && (b.label === target.label || b.topicId === original.topicId ||
        b.points.some(p => points.includes(p))))) return patch
  const view = screenSources(live, rows)
  if (view.blocked.has(i) || !view.fallback.outline.includes(original) || points.some(view.retired)) return patch
  return { ...patch, outline: patch.outline.map(b => b !== target ? b : {
    ...target, topicId: original.topicId, points, pointSources: [i, i], excerptClosed: true,
  }) }
}

// Run on the display copy. publicPhoto would otherwise discard a stale
// anchor, turning the old illustration into a free-standing topic picture.
export function screenValuePhotos(stage) {
  if (!stage || !literalCorrections(stage) || !Array.isArray(stage.spokenEdits)) return stage
  if (!stage.photos) return independentValueSiblings(stage)
  const changed = new Set(), superseded = new Set()
  for (const e of stage.spokenEdits) if (e?.kind === 'value' && e.before !== e.after) {
    changed.add(e.topicId)
    superseded.add(e.priorRef)
    if (e.valueReview || (!e.manual && !e.documentRefs && withdrawnStep(stage, e))) superseded.add(e.at)
  }
  let photos
  for (const b of stage.outline) {
    const photo = stage.photos[b.label]
    if (!photo || !changed.has(b.topicId)) continue
    const source = b.pointSources?.[b.points.indexOf(photo.anchor)]
    if (Number.isSafeInteger(source) && !superseded.has(source)) continue
    photos ??= { ...stage.photos }
    delete photos[b.label]
  }
  return independentValueSiblings(photos ? { ...stage, photos } : stage)
}
