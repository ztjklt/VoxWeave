// Local vetoes only. These checks never turn a transcript into an edit,
// publish an old reading or change the presenter's private recording.
import { reportPending } from '../reportPolicy.js'
import { explicitRemoval, privateWithdrawal } from '../withdrawal.js'
import { pointsToLast, sameValueColumn } from './valueReferences.js'
import { changedPeers, issuedPoint, replacedValue } from './valueWitness.js'
import { compact, correctionClaim, retiredClause, sameFact } from './spokenValues.js'
import { cancelsPreviousChange, earlyCorrection, literalCorrections, unassignedSpeaker } from './spokenCommands.js'
import { currentValueSource, expiredValueStep, lostValueOrigin } from './valueContinuity.js'
import { disownsExample } from './localValueRepair.js'
import { disputedReading } from './readingGuard.js'
export { disputedReading }

const retract = /^(?:我|我们|请)?(?:刚才的?|刚刚的?|这次的?|那次的?|上次的?)?(?:更正|改动|修改|修正|调整)(?:我|请)?(?:撤回|收回|撤销|取消|作废|先别用|先不用|不要用|先别上屏|不要上屏)了?[。！!]*$/u
// An explicit ban on sharing the last utterance also covers the public
// transcript used to build a report. Require both its object and its
// destination. Quoted, conditional or future requests are not controls.
const priorSpeech = '(?:上一?句话?|刚[才刚](?:说的|的)?(?:那一?句话?|这句|数字|金额|读数)|(?:这次|上次|刚才)的?更正)'
const omit = '(?:请)?(?:先|暂时)?(?:不要|别|勿)'
const destination = '(?:(?:(?:写|记|放|加)(?:到|进|入|在)|列入|收录到)(?:会议)?(?:报告|纪要|记录|文档|摘要)(?:里|中|上)?|' +
  '(?:发|发送|传|分享)给(?:别人|其他人|大家|观众)|对外公开|外传)'
const noExport = new RegExp('^(?:' + priorSpeech + '[，,]?' + omit + '|' + omit + '(?:把|将)' +
  priorSpeech + ')' + destination + '了?[。！!]*$', 'u')

// Some screen-privacy commands have an empty public journal row and
// therefore never enter the excerpt editor. Keep the observed veto until
// the private save can copy it, even if the command goes back to review.
const withdrawnSteps = new WeakSet()

// Keep the veto on the copy of the affected excerpt, including an
// earlier single-point archive with no correction log.
export function guardedValueOutline(live, rows) {
  let outline
  const changed = changedPeers(live, live.spokenEdits)
  for (const [i, b] of live.outline.entries()) {
    if (!b.from) continue
    // A relabelled branch may already have lost its source entry.
    // Its point indices are still sufficient to persist a veto.
    const group = live.sources?.[b.label]
    const refs = new Set(Array.isArray(group) ? group : [])
    if (Array.isArray(b.pointSources)) for (const at of b.pointSources) refs.add(at)
    const prior = Array.isArray(b.valueReviewRefs) ? b.valueReviewRefs : []
    const unverified = [...refs].filter(n => Number.isSafeInteger(n) && !prior.includes(n) &&
      /\d/u.test(live.records[n]?.text) && (changed.has(n) || lostValueOrigin(live, rows, n, b)))
    if (!unverified.length) continue
    outline ??= [...live.outline]
    outline[i] = { ...b, valueReviewRefs: [...prior, ...unverified] }
  }
  return outline || live.outline
}

// Loss of the original archive or record binding must not disappear when
// the next save computes a new, internally consistent checksum. Persist
// only a veto on the affected private log entry, never a new permission.
export function guardedValueEdits(live, rows) {
  const log = live.spokenEdits
  if (!literalCorrections(live) || !Array.isArray(log) || !rows?.[0]?.seq ||
      rows.length !== live.records.length || live.restoredFrom || live.corrected || live.showcase ||
      live.hideNames || live.desk?.hideNames) return log
  let held
  const branches = new Map(live.outline.map(b => [b.topicId, b]))
  for (const [i, e] of log.entries()) {
    if (e?.kind !== 'value' || e.manual || e.documentRefs || e.valueReview || e.editSession !== live.id) continue
    // The ordinary revision check already handles linked transcript edits
    // (including a verified replacement with non-numeric words).
    const replaced = rows[e.at]?.revision === 1 && expiredValueStep(live, e, branches.get(e.topicId))
    if (!replaced && !replacedValue(live, e, branches.get(e.topicId)) && !withdrawnStep(live, e) &&
        ![e.priorRef, e.at, e.leadRef].some(n => Number.isSafeInteger(n) &&
        rows[n]?.revision === 1 && (lostValueOrigin(live, rows, n, branches.get(e.topicId)) ||
          (live.guardSources && !currentValueSource(live, rows, n))))) continue
    held ??= [...log]
    held[i] = { ...e, valueReview: true }
  }
  return held || log
}

// Once the speaker withdrew a verified correction, a later edit or
// pending recheck of the veto itself cannot restore the superseded figures.
export function withdrawValueEdit(live, rows, at) {
  const log = live.spokenEdits, last = at - 1
  if (!literalCorrections(live) || !Array.isArray(log) || at !== live.records.length - 1 ||
      log.at(-1)?.at !== last || !cancelled(live.records, last, live.speech) ||
      rows[last]?.text !== live.records[last]?.text) return
  let held
  for (let i = log.length - 1; i >= 0 && log[i]?.at === last; i--) {
    const e = log[i]
    if (e.kind !== 'value' || e.manual || e.documentRefs || e.editSession !== live.id ||
        e.sourceId !== rows[last].sourceId || e.revision !== rows[last].revision ||
        !e.quote || !rows[last].text.includes(e.quote)) continue
    held ??= [...log]
    held[i] = { ...e, valueReview: true }
  }
  if (held) {
    // Do not append a new unrelated final to a paragraph now withheld
    // by the withdrawal. Leave every old slot and source in place.
    const branch = live.outline.at(-1)
    const outline = branch?.from && !branch.excerptClosed && branch.topicId === log.at(-1).topicId
      ? [...live.outline.slice(0, -1), { ...branch, excerptClosed: true }] : live.outline
    return { outline, sources: live.sources, spokenEdits: held, active: -1 }
  }
}

function cancelled(records, at, speech) {
  const prior = records[at], row = records[at + 1]
  return prior?.recorded && !prior.imported && !prior.replayed && row?.recorded && !row.imported &&
    !row.replayed && !unassignedSpeaker(speech, row.speaker) && row.speaker === prior.speaker &&
    typeof row.text === 'string' && (privateWithdrawal(row) || (!reportPending(row) &&
      (retract.test(row.text.trim()) || noExport.test(row.text.trim()) || explicitRemoval.test(row.text.trim()) ||
        cancelsPreviousChange(records, at + 1) || disownsExample(records, at))))
}

export function withdrawnStep(live, e) {
  if (withdrawnSteps.has(e)) return true
  if (!cancelled(live.records, e.at, live.speech) ||
      !earlyCorrection(live.records[e.at]?.text, e.leadRef != null)) return false
  withdrawnSteps.add(e)
  return true
}

// Deleting the first or an intermediate step can leave the latest
// point and its checksum intact. An unaccounted correction cannot serve
// as the initial statement. Trace the hole backwards only to veto,
// never to reconstruct the edit or authorize another source.
function missingPrior(live, e, previous, branch, blocked) {
  const ref = e.priorRef, records = live.records, r = records[ref]
  if (previous?.at === ref || !r?.recorded) return
  const split = pointsToLast(live, ref)
  if (!previous && !issuedPoint(r, e.pointId) && !split && !earlyCorrection(r.text)) return
  const prior = correctionClaim(e.before, true)
  if (!prior || !/^(?:[万亿]?元|%)$/u.test(prior.unit)) return
  const refs = live.sources?.[branch?.label]
  if (previous) {
    blocked.add(previous.at)
    blocked.add(ref)
  }
  if (!Array.isArray(refs)) return
  for (const i of refs) {
    const old = records[i]
    if (!Number.isSafeInteger(i) || i < 0 || i >= ref || !old?.recorded ||
        old.speaker !== r.speaker || typeof old.text !== 'string') continue
    if (old.text.split(/[，,。；;！!]/u).some(part => {
      const c = correctionClaim(part, true)
      return c && sameFact(c, prior)
    })) {
      blocked.add(i)
      blocked.add(ref)
      if (split) blocked.add(ref - 1)
    }
  }
}

// A correction can share its original or its instruction with a second
// point. Redact the connected recordings together in transferable fallbacks.
// A separate topic or a new unrelated final has no edge to this component.
export function holdValueSources(live, edits, blocked, controls, rows) {
  if (!literalCorrections(live)) return
  const records = live.records, edges = new Map(), latest = new Map(), edited = new Set()
  const branches = new Map()
  if (edits.length) for (const b of live.outline || []) branches.set(b.topicId, b)
  for (const i of changedPeers(live, edits)) blocked.add(i)
  const join = (a, b) => {
    if (!edges.has(a)) edges.set(a, [])
    edges.get(a).push(b)
  }
  for (const e of edits) {
    if (e?.kind !== 'value') continue
    const previous = latest.get(e.pointId)
    latest.set(e.pointId, e)
    if (!e.manual && !e.documentRefs && e.editSession === live.id) edited.add(e.topicId)
    if (e.manual || e.documentRefs || e.editSession !== live.id ||
        !Number.isSafeInteger(e.at) || !Number.isSafeInteger(e.priorRef) || e.priorRef < 0 ||
        e.at <= e.priorRef || e.at >= records.length) continue
    missingPrior(live, e, previous, branches.get(e.topicId), blocked)
    const current = records[e.at]
    const split = e.leadRef != null || pointsToLast(live, e.at)
    if (e.valueReview || replacedValue(live, e, branches.get(e.topicId)) ||
        disputedReading(current) || disputedReading(records[e.priorRef]) ||
        (e.leadRef != null && lostValueOrigin(live, rows, e.leadRef, branches.get(e.topicId))) ||
        (controls.get(e.at) === 'recheck' && (split || earlyCorrection(current?.text)))) blocked.add(e.at)
    if (withdrawnStep(live, e)) {
      blocked.add(e.at)
      if (cancelled(records, e.at, live.speech)) blocked.add(e.at + 1)
    }
    for (const n of [e.priorRef, e.leadRef]) {
      if (!Number.isSafeInteger(n) || n < 0 || n >= e.at) continue
      join(e.at, n)
      join(n, e.at)
    }
  }
  // The envelope does not cover the edit log. An excerpt sourced from
  // an instruction without its exact step must not fall back to the old
  // transcript, its associated illustration or a synthesized new quote.
  for (const b of live.outline || []) {
    if (!b.from || !Array.isArray(b.pointSources)) continue
    for (const [slot, at] of b.pointSources.entries()) {
      const r = records[at], p = b.points[slot]
      if (!Number.isSafeInteger(at) || !r?.recorded || typeof p !== 'string' || !/\d/u.test(p)) continue
      // A still-visible sibling is its own source. A prior edit on the
      // same paragraph cannot vouch for a replaced sibling after resave.
      if (live.guardSources && edited.has(b.topicId) && !latest.has(b.topicId + '/' + slot) &&
          (lostValueOrigin(live, rows, at, b) || (Array.isArray(b.valueReviewRefs) && b.valueReviewRefs.includes(at))))
        blocked.add(at)
      const key = b.topicId + '/' + slot, e = latest.get(key)
      if (e?.at === at && e.after === p) continue
      const issued = issuedPoint(r, key)
      if (!issued && !live.guardSources && !live.saving) continue
      const refs = live.sources?.[b.label]
      // A split correction can literally equal the new point. If its
      // edit was lost, the original, the cue and the restatement still
      // cannot be published as three independent recorded facts.
      if (at >= 2 && pointsToLast(live, at) && records[at - 2]?.speaker === r.speaker &&
          sameValueColumn(correctionClaim(records[at - 2].text, true), correctionClaim(r.text, true))) {
        blocked.add(at - 2)
        blocked.add(at - 1)
        blocked.add(at)
        continue
      }
      if (!issued && (!earlyCorrection(r.text) || r.text.includes(p))) continue
      blocked.add(at)
      if (Array.isArray(refs)) for (const i of refs)
        if (Number.isSafeInteger(i) && i >= 0 && i < at && /\d/u.test(records[i]?.text)) blocked.add(i)
    }
  }
  // Set iteration also visits newly added neighbours, including earlier
  // commands linked through a shared original. Never use numeric equality.
  for (const i of blocked) for (const n of edges.get(i) || []) blocked.add(n)
  if (!blocked.size || !edges.size) return
  const withdrawn = new Set()
  let first = records.length
  for (const e of edits) if (e?.kind === 'value' && !e.manual && !e.documentRefs &&
      blocked.has(e.at) && edges.has(e.at)) {
    first = Math.min(first, e.at)
    for (const text of [e.before, e.after, e.quote]) if (typeof text === 'string' && text)
      withdrawn.add(compact(text))
  }
  // A delayed repeat can be absent from the graph but still present in
  // the transferable transcript. Match only a complete retired clause.
  for (let i = first + 1; i < records.length; i++)
    if (!blocked.has(i) && retiredClause(records[i]?.text, withdrawn)) blocked.add(i)
}
