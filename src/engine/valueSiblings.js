// Only the stage copy may detach a revoked reading from its neighbours.
// Keep every original point slot, edit and private source for verification.
import { fieldTextLimits } from '../outlineText.js'
import { reportPending, reportText } from '../reportPolicy.js'
import { spokenExcerpt } from '../spokenExcerpt.js'
import { isQuestion, unreliable } from '../statementChecks.js'
import { explicitRemoval, privateWithdrawal } from '../withdrawal.js'
import { directFinal } from '../spokenSubject.js'
import { expiredValueSource, unverifiedValueRecord } from './valueContinuity.js'
import { withdrawnStep } from './valueHolds.js'
import { valueJournal } from './valueProjection.js'
import { change, literalCorrections, unassignedSpeaker, unsafe } from './spokenCommands.js'
import { openFragment } from './clauseCoverage.js'
import { pointsToLast, wholeValueInstruction } from './valueReferences.js'
import { correctionClaim } from './spokenValues.js'

const literal = r => r.text.trim().replace(/[。！!]$/u, '')

// After an edit, the ordinary selector may have kept just one sentence
// of a longer final. Recheck that selection only to remove the entire
// final. A selected sentence cannot prove any retained point.
function ordinaryTail(live, ref, point) {
  const { records } = live, r = records[ref], next = records[ref + 1]
  if (reportPending(next) || privateWithdrawal(next) || next.heard || next.verifiedShort || next.nameEdited ||
      !/句/u.test(next.text) || /数字|数据|全部/u.test(next.text) ||
      unverifiedValueRecord(next) || expiredValueSource(live, ref + 1)) return false
  // A restored source was checked by verified() below. On the recorder,
  // require the actual still-current journal of the original edits.
  if (!live.guardSources) {
    const rows = !live.engineV2 && valueJournal(live)
    if (!rows?.[ref]?.seq || !rows[ref + 1]?.seq || reportPending(rows[ref]) ||
        reportPending(rows[ref + 1]) || !['pass', 'resume'].includes(rows[ref].decision?.action)) return false
  }
  const text = r.text.trim()
  if (text.length > 160 || !/[。！!；;]$/u.test(text) || !reportText(text) ||
      /[\p{N}\p{Sc}%％\n“”「」『』‘’"']|百分之|[零〇一二两三四五六七八九十百千万亿]\s*(?:元|块|角|分[钱錢])/u.test(text) ||
      change.test(text) || unsafe.test(text) || unreliable.test(text) || !directFinal(r, records, ref)) return false
  const parts = text.slice(0, -1).split(/[。！!；;]/u).map(s => s.trim())
  if (parts.length > 3 || !parts.includes(point) ||
      parts.some(s => !reportText(s) || isQuestion(s) || openFragment(s) ||
        text.indexOf(s) !== text.lastIndexOf(s))) return false
  const selected = spokenExcerpt(r, fieldTextLimits.point, records, ref)
  return selected?.point === point && !selected.label && !selected.boundary
}

function detach(live, b, edits) {
  const records = live.records, refs = live.sources?.[b.label]
  if (!b.from || !b.topicId || !Array.isArray(b.points) || b.points.length < 2 || b.spokenTopic ||
      b.pointSources?.length !== b.points.length || !Array.isArray(refs) ||
      live.photos?.[b.label] || reportPending(b) || b.valueReviewRefs?.length ||
      unassignedSpeaker(live.speech, b.from) || !edits.some(e => /^(?:[万亿]?元|%)$/u.test(e.unit))) return
  const used = new Set(), removed = new Set(), steps = new Map()
  for (const e of edits) {
    if (e.kind !== 'value' || e.manual || e.documentRefs ||
        e.editSession !== live.id || e.pointId !== b.topicId + '/' + e.slot ||
        e.revision !== 1 || e.priorRevision !== 1 || !Number.isSafeInteger(e.at) ||
        !Number.isSafeInteger(e.priorRef) || e.priorRef < 0 || e.priorRef >= e.at ||
        steps.has(e.at) || !wholeValueInstruction(records[e.at], e)) return
    steps.set(e.at, e)
  }
  const last = b.pointSources.at(-1)
  const next = records[last + 1]
  const finalSource = last === refs.at(-1)
  // Correcting an earlier slot appends evidence to the same point.
  // Only a closed paragraph with a strictly ordered log can use that
  // distinction. The walk below still has to consume every edit once.
  const ordered = b.excerptClosed === true && refs.includes(last) && refs.every((i, k) =>
    (!k || refs[k - 1] < i) && (i <= last || (i > last + 1 && steps.has(i) && !steps.get(i).valueReview)))
  const trim = !steps.has(last) && (finalSource || ordered) && next?.recorded &&
    typeof next.text === 'string' && next.speaker === b.from &&
    !next.imported && !next.replayed && (privateWithdrawal(next) ||
      (!reportPending(next) && explicitRemoval.test(next.text.trim())))
  if (!trim && !edits.some(e => withdrawnStep(live, e))) return
  const verified = ref => {
    const r = records[ref]
    return Number.isSafeInteger(ref) && refs.includes(ref) && !used.has(ref) &&
      r?.recorded && typeof r.text === 'string' && !r.imported && !r.replayed && !r.heard && !r.nameEdited && !r.verifiedShort &&
      r.speaker === b.from && !reportPending(r) && !unverifiedValueRecord(r) && !expiredValueSource(live, ref)
  }
  // Each retained point must have a complete, disjoint chain ending
  // in its own verbatim final. A shared row is indivisible.
  for (const [slot, p] of b.points.entries()) {
    let ref = b.pointSources[slot], text = p
    const withdrawn = (steps.has(ref) && withdrawnStep(live, steps.get(ref))) || (trim && ref === last)
    for (;;) {
      const r = records[ref]
      if (!verified(ref)) return
      used.add(ref)
      if (withdrawn) removed.add(ref)
      const step = steps.get(ref)
      if (!step) {
        const tail = trim && ref === last && slot === b.points.length - 1
        if (tail && (!finalSource || literal(r) !== text)) {
          if (!ordered || !ordinaryTail(live, ref, text)) return
        } else if (literal(r) !== text || (!withdrawn && !directFinal(r, records, ref))) return
        break
      }
      if (step.slot !== slot || step.after !== text || (!withdrawn && step.valueReview) ||
          !correctionClaim(step.before, true) || !correctionClaim(step.after, true)) return
      if (step.leadRef != null) {
        const lead = step.leadRef
        if (lead !== step.at - 1 || step.priorRef !== lead - 1 || step.leadRevision !== 1 ||
            !step.leadSourceId || !verified(lead) || !pointsToLast(live, step.at)) return
        used.add(lead)
        if (withdrawn) removed.add(lead)
      }
      ref = step.priorRef
      text = step.before
    }
  }
  if (!removed.size || removed.size === used.size || refs.length !== used.size ||
      refs.some(i => !used.has(i)) || [...steps.keys()].some(i => !used.has(i))) return
  // A withdrawn edit must retain its old slot until the regular veto
  // removes it. Only a final, unedited last point can be trimmed now.
  const branch = trim ? { ...b, points: b.points.slice(0, -1),
    pointSources: b.pointSources.slice(0, -1), excerptClosed: true } : b
  return { branch, remaining: refs.filter(i => !removed.has(i)) }
}

export function independentValueSiblings(stage) {
  if (!stage || !literalCorrections(stage) || !stage.id || stage.needsReview || stage.summaryReview ||
      stage.corrected || stage.showcase || stage.restoredFrom || stage.hideNames || stage.desk?.hideNames ||
      !Array.isArray(stage.spokenEdits) || !stage.spokenEdits.length) return stage
  const byTopic = new Map()
  for (const e of stage.spokenEdits) {
    if (!e?.topicId) return stage
    if (!byTopic.has(e.topicId)) byTopic.set(e.topicId, [])
    byTopic.get(e.topicId).push(e)
  }
  let sources, outline
  for (const [i, b] of stage.outline.entries()) {
    const log = byTopic.get(b.topicId)
    if (!log) continue
    const change = detach(stage, b, log)
    if (!change || stage.outline.some(other => other !== b &&
        (other.label === b.label || other.topicId === b.topicId))) continue
    sources ??= { ...stage.sources }
    sources[b.label] = change.remaining
    if (change.branch !== b) {
      outline ??= [...stage.outline]
      outline[i] = change.branch
    }
  }
  return sources ? { ...stage, sources, outline: outline || stage.outline } : stage
}
