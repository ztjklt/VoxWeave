// A hold can remove a literal point from the audience view. It never
// approves a proposed value, selects a slot for editing or creates a receipt.
import { pendingProjection, reportPending } from '../reportPolicy.js'
import { disputed, isQuestion, unreliable } from '../statementChecks.js'
import { adjacentPublicFinals, disavowedTurn, evidenceScope } from './evidence.js'
import { disownsExample } from './localValueRepair.js'
import { disputedReading } from './readingGuard.js'
import { expiredValueSource, revisedValueRecord } from './valueContinuity.js'
import { correctionCue, literalCorrections, readCorrections, unassignedSpeaker, unsafe } from './spokenCommands.js'
import { candidate, changeVerb, compact, correctionClaim, fits, prohibited, readAmount } from './spokenValues.js'

const money = q => /^[万亿]?元$/u.test(q?.unit) && /^\d+(?:\.\d+)?$/u.test(q.value)
const bare = text => text.trim().replace(/[。！!]$/u, '')

export function pendingPrice(live, rows, ref, point, status, blocked) {
  const at = ref + 1, records = live.records, prior = records[ref], row = records[at]
  if ((status !== 'review' && status !== 'pending') || !literalCorrections(live) ||
      live.needsReview || live.summaryReview || live.restoredFrom || blocked.has(at) ||
      reportPending(row) || pendingProjection(prior, live.cleanTurns) ||
      !adjacentPublicFinals(row, prior) || unassignedSpeaker(live.speech, row.speaker)) return false
  // A report may use the records themselves. Keep the same veto on a
  // changed or expired instruction, even when no journal was supplied.
  if (expiredValueSource(live, at)) return false
  const reliable = i => {
    const r = records[i], source = rows[i]
    return r?.recorded && !blocked.has(i) && !r.imported && !disputedReading(r, source) &&
      (i === ref || !reportPending(r)) && !revisedValueRecord(live, rows, i) &&
      typeof r.text === 'string' && source?.text === r.text && (source.speaker || '') === (r.speaker || '') &&
      (rows === records || (!reportPending(source) && !disputedReading(source) && !source.imported &&
        source.sourceId && source.revision === 1))
  }
  if (!reliable(ref) || !reliable(at) || [prior, row].some(r =>
    disputed.test(r.text) || unsafe.test(r.text) || isQuestion(r.text))) return false
  if ((rows !== records && rows[ref].sourceId === rows[at].sourceId) ||
      (rows[ref].seq != null && rows[at].seq != null && !(rows[ref].seq < rows[at].seq)) ||
      (Array.isArray(live.spokenEdits) && live.spokenEdits.some(e => e?.at === at || e?.at === ref || e?.priorRef === ref)))
    return false
  // A quoted example or a disowned instruction is not an assertion.
  // Never let a private or provisional aside release a hold.
  const before = records[ref - 1], after = records[at + 1]
  if (reliable(ref - 1) && before.speaker === prior.speaker &&
      (evidenceScope(before.text) || readCorrections([before, prior], 1, true, true).quoted)) return false
  if (reliable(at + 1) && (disavowedTurn([row, after], 0) || disownsExample([row, after], 0))) return false
  if (bare(prior.text) !== point || unreliable.test(point) || evidenceScope(point)) return false
  const claim = correctionClaim(point)
  if (!money(claim) || claim.time) return false
  const name = claim.bare.replace(/[是为]$/u, '').trim()
  if (!/^[\p{L} ]*(?:价[格钱]?|费用?|租金|[门通套年月]票)$/u.test(name)) return false

  const parts = bare(row.text).split(/[，,：:]/u).map(s => s.trim())
  const cue = parts.length === 2 && correctionCue(parts[0])
  const body = parts.at(-1)
  if ((parts.length !== 1 && !cue) || (status === 'pending' && !cue) ||
      !body || evidenceScope(body) || prohibited.test(row.text)) return false
  const parsed = readCorrections(records, at, true, true)
  if (parsed.quoted || parsed.statements.length || parsed.commands.length > 1) return false
  const verb = changeVerb.exec(body)
  if (verb ? verb[0].startsWith('应') : !cue) return false
  const differs = q => money(q) && q.unit === claim.unit && Number(q.value) !== Number(claim.value)
  let input
  if (parsed.review) {
    // Two complete alternative readings can dispute one price. Neither
    // endpoint is a replacement and neither may inherit a missing unit.
    const pair = body.split(/或者?/u).map(s => s.trim())
    if (!verb || parsed.commands.length || pair.length !== 2) return false
    const other = readAmount(pair[1])
    if (!differs(other) || other.prefix) return false
    input = candidate(pair[0], false, true)
  } else {
    const command = parsed.commands[0]
    if (command?.input.quote !== body || command.leadRef != null) return false
    input = command.input
  }
  if (!input || input.name !== name || input.convert || !differs(input.q) ||
      (input.old && input.old.unit !== claim.unit) || !fits({ ...claim, oldValue: claim.value }, input)) return false
  // A pending choice or a pair of readings need not have a unique
  // addressee. Do not resolve a repeated name by proximity.
  for (let i = 0; i < ref; i++)
    if (!blocked.has(i) && compact(records[i]?.text).includes(compact(name))) return false
  return true
}
