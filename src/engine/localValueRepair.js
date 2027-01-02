// Narrow repairs of literal, on-device excerpts. The same checks run at
// issuance and on replay; a stored flag alone can only withhold a line.
import { reportPending } from '../reportPolicy.js'
import { disputed, unreliable } from '../statementChecks.js'
import { disavowedTurn, evidenceScope, introducedScope } from './evidence.js'
import { literalCorrections, unassignedSpeaker, unsafe } from './spokenCommands.js'
import { compact, correctionClaim, localRepairForm, protectedDigits } from './spokenValues.js'

const bare = text => text.trim().replace(/[。！!]$/u, '')
const exampleAfter = /^(?:(?:刚才|之前)?[这那](?:次|句|条)?|上(?:一句|次))(?:更正|修正|纠正)?只?是(?:一?个)?(?:例子|举例|假设|转述|反例|错误示范|口误)[。！!\s]*$/u

export function disownsExample(records, at) {
  const r = records[at], next = records[at + 1]
  return !!(r?.recorded && next?.recorded && next.speaker === r.speaker &&
    !reportPending(next) && exampleAfter.test(next.text))
}

function uniqueOrigin(live, at, name, pointId, ref, before) {
  const chain = new Set()
  const log = Array.isArray(live.spokenEdits) ? live.spokenEdits : []
  for (let i = log.length - 1; i >= 0; i--) {
    const e = log[i]
    if (e?.pointId !== pointId || e.at >= at) continue
    if (e.kind !== 'value' || e.manual || e.editSession !== live.id || e.documentRefs || e.newUnit ||
        e.at !== ref || e.after !== before || !Number.isSafeInteger(e.priorRef) || e.priorRef >= ref) return false
    chain.add(ref)
    ref = e.priorRef
    before = e.before
  }
  const original = live.records[ref]?.text
  if (typeof original !== 'string' || bare(original) !== before || unreliable.test(original) || unsafe.test(original))
    return false
  // A hidden, withdrawn, similarly spelled or otherwise ineligible mention
  // can veto a match. It cannot provide any of the text used on screen.
  const key = compact(name).toLowerCase()
  for (let i = 0; i < at; i++) {
    if (i === ref || chain.has(i)) continue
    if (compact(live.records[i]?.text).toLowerCase().includes(key)) return false
  }
  return true
}

export function localRepairs(live, rows, blocked, at, parsed, claims) {
  const { commands, review, quoted } = parsed
  if (!commands.length || review || quoted || !literalCorrections(live) ||
      typeof live.id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/u.test(live.id) || live.corrected || live.showcase ||
      live.needsReview || live.summaryReview || live.restoredFrom || !Array.isArray(live.outline)) return
  const records = live.records, current = records[at]
  const validFinal = i => {
    const r = records[i], row = rows[i]
    return r?.recorded && !blocked.has(i) && !reportPending(r) && !reportPending(row) &&
      !r.imported && !r.replayed && !row.imported && !row.replayed &&
      r.speaker === current.speaker && (row.speaker || '') === (r.speaker || '') &&
      typeof row.sourceId === 'string' && row.sourceId && row.revision === 1 &&
      typeof r.text === 'string' && row.text === r.text && !protectedDigits(r.text) &&
      !disownsExample(records, i) &&
      !evidenceScope(r.text) && !introducedScope(records, i) && !disavowedTurn(records, i) && !disputed.test(r.text)
  }
  if (!validFinal(at) || unassignedSpeaker(live.speech, current.speaker)) return
  const parts = bare(current.text).split(/[，,]/u)
  if (parts.length !== commands.length || commands.some(({ input }, i) => input.quote !== parts[i].trim())) return
  const matches = [], points = new Set()
  for (const command of commands) {
    const { input, leadRef } = command
    const options = claims.filter(c => localRepairForm(c, command))
    if (options.length !== 1) return
    const c = options[0], b = live.outline[c.i], ref = c.ref
    if (!b?.topicId || reportPending(b) || !Number.isSafeInteger(c.j) || c.j < 0 ||
        !Number.isSafeInteger(ref) || ref >= at || !validFinal(ref) ||
        rowMismatch(rows[ref], rows[at]) || c.before !== c.prefix + c.value + c.unit ||
        (leadRef != null && (leadRef !== at - 1 || !validFinal(leadRef) || ref >= leadRef ||
          rowMismatch(rows[ref], rows[leadRef]) || rowMismatch(rows[leadRef], rows[at])))) return
    const pointId = b.topicId + '/' + c.j
    if (points.has(pointId) || !uniqueOrigin(live, at, input.name, pointId, ref, c.before)) return
    points.add(pointId)
    const value = input.q.value
    matches.push({ ...c, value, newUnit: c.unit, after: c.prefix + value + c.unit,
      quote: input.quote, localRepair: true, ...(leadRef != null && { leadRef }) })
  }
  return matches
}

function rowMismatch(a, b) {
  return a.sourceId === b.sourceId || (a.seq != null && b.seq != null && !(a.seq < b.seq))
}

export function checkedLocalBatch(live, rows, blocked, at, parsed, batch) {
  if (!Array.isArray(live.outline) || batch.length !== parsed.commands.length ||
      batch.some(e => e.localRepair !== true || e.manual || e.documentRefs)) return false
  const claims = batch.map(e => ({
    ...correctionClaim(e.before, true), before: e.before, ref: e.priorRef, j: e.slot,
    i: live.outline.findIndex(b => b.topicId === e.topicId),
  }))
  const matches = localRepairs(live, rows, blocked, at, parsed, claims)
  return !!matches && matches.every((m, i) => {
    const e = batch[i], b = live.outline[m.i], refs = live.sources?.[b.label]
    // A record can contain two corrections. Matching its text somewhere
    // in the topic cannot prove which of the two slots was changed.
    const last = live.spokenEdits.findLast(step => step?.kind === 'value' && step.pointId === e.pointId)
    return last && b.points?.[m.j] === last.after && b.pointSources?.[m.j] === last.at &&
      live.outline.every(other => other === b || (other.topicId !== b.topicId && other.label !== b.label)) &&
      rows[at].sourceId === e.sourceId && rows[at].revision === e.revision &&
      rows[m.ref].sourceId === e.priorSourceId && rows[m.ref].revision === e.priorRevision &&
      e.pointId === b.topicId + '/' + m.j && e.slot === m.j && e.topicId === b.topicId &&
      e.priorRef === m.ref && e.leadRef === m.leadRef && e.quote === m.quote && e.after === m.after &&
      e.before === m.before && e.oldValue === claims[i].value && e.value === m.value &&
      e.subject === m.subject && e.attribute === m.attribute && e.unit === m.unit && e.time === m.time &&
      !e.newUnit && live.spokenEdits[e.version - 1] === e && Array.isArray(refs) &&
      refs.includes(e.priorRef) && refs.includes(e.at) && (e.leadRef == null || refs.includes(e.leadRef))
  })
}
