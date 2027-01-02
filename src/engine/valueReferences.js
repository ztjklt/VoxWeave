// Scope checks can veto a local numeric instruction, never nominate a
// target. The ordinary picker and the saved-step verifier still decide.
import { reportPending } from '../reportPolicy.js'
import { introducedScope } from './evidence.js'
import { directFinal } from '../spokenSubject.js'
import { change, literalCorrections, readCorrections } from './spokenCommands.js'
import { candidate, changeVerb, compact, correctionClaim, fits, readAmount, sameFact, unclearLabel } from './spokenValues.js'

const prior = '(?:[上前]一?(?:句话?|笔|条|项|个数|个数字|个金额)|刚[才刚](?:说的|的)?[这那]一?(?:句话?|笔|条|项|个数|个数字|个金额))'
const cue = '(?:我)?(?:[说讲报读念]错了?|(?:需要|要|请|再)?(?:(?:更正|纠正|修正|改正|修改|调整)(?:一下)?|改一下))'
const following = /^下(?:一)?(?:句话?|笔|条|项|个数|个金额)$/u
const adjacent = new RegExp('^(?:请|把|将|我|我们|是|指的是|说的|讲的|提到的|现在说|更正|纠正|修正|改正|修改|调整|一下|再)*' + prior + '(?:' + cue + ')?$', 'u')
const separate = new RegExp('^(?:(?:请|把|将|我|我们)*' + prior + cue + '|(?:请|我|我们)?(?:更正|修正|修改)(?:一下)?' + prior + ')[。！!]*$', 'u')
const precedingPeriod = /^(?:上|下|本|这|前)(?:个)?(?:月|季度|星期|周|年度|半年)$|^(?:去年|今年|明年|昨天|今天|明天)$/u
const quantity = /[0-9零〇一二两三四五六七八九十百千万亿]/u
const cash = /^(?:元|万元|亿元)$/u
const monetary = text => typeof text === 'string' &&
  /(?:[0-9０-９零〇一二两三四五六七八九十百千万亿]\s*(?:[万亿美欧港日]?元|[%％])|人民币|\p{Sc})/u.test(text)
export const showsOldAmount = ({ old, q }) => !!old && (cash.test(q.unit) || cash.test(old.unit) || q.unit === '%')
const direct = (r, speaker) => r?.recorded && typeof r.text === 'string' && !r.imported && !r.replayed && !reportPending(r) &&
  !r.nameEdited && !r.heard && !r.verifiedShort && r.speaker === speaker
const concise = s => s.trim().replace(/[。！!]$/u, '')

function spelledName(claim) {
  return claim.bare.replace(/(?:是|为|[：:])$/u, '').trim()
}

export function valueCue(live, at) {
  const r = live.records[at], prior = live.records[at - 1]
  return literalCorrections(live) && typeof r?.text === 'string' && direct(r, prior?.speaker) &&
    monetary(prior?.text) && separate.test(r.text.trim())
}

export function pointsToLast(live, at) {
  const lead = live.records[at - 1]
  const row = live.records[at]
  return literalCorrections(live) && !!row && typeof lead?.text === 'string' && lead.speaker === row.speaker &&
    separate.test(lead.text.trim()) && (monetary(row.text) || monetary(live.records[at - 2]?.text))
}

function inlineBody(text) {
  const m = /^([^，,；;。:：]+)[，,；;。:：](.+)$/u.exec(text.trim())
  return m && adjacent.test(m[1].trim()) ? m[2].trim() : ''
}

export function requiredValueRef(live, at) {
  if (!literalCorrections(live) || !monetary(live.records[at]?.text)) return
  if (pointsToLast(live, at)) return at - 2
  if (inlineBody(live.records[at].text)) return at - 1
}

// Only a single, adjacent pointer may precede the verbatim instruction.
// A quoted example, a second command or extra context still disqualifies it.
export function wholeValueInstruction(record, edit) {
  if (typeof record?.text !== 'string' || !edit.quote) return false
  return concise(record.text) === edit.quote || (edit.priorRef === edit.at - 1 &&
    concise(inlineBody(record.text)) === edit.quote && changeVerb.test(edit.quote))
}

// The cue, its immediate antecedent and the new reading are distinct
// recorded finals. Bind all three on issue and replay. Reuse the ordinary
// candidate parser only for a fully restated, literal monetary column.
export function addressedCorrections(live, rows, at, parsed) {
  if (at < 2 || parsed.review || parsed.quoted || !pointsToLast(live, at)) return parsed
  const records = live.records, row = records[at], leadRef = at - 1
  const ref = at - 2, lead = records[leadRef]
  // “上一句说错了” disavows the old reading, not the independent
  // explicit correction that follows it. Never infer a replacement
  // from just that disavowal or from an introduced quotation.
  const explicit = parsed.commands.length === 1 && changeVerb.test(row.text)
  if (![ref, leadRef, at].every(i => direct(records[i], row.speaker) &&
      (i === ref && explicit ? !introducedScope(records, ref) : directFinal(records[i], records, i)) &&
      rows[i]?.text === records[i].text &&
      !reportPending(rows[i]) && (!rows[i].sourceId || rows[i].revision === 1) &&
      (rows[i].speaker || '') === (row.speaker || ''))) return parsed
  if (parsed.commands.length === 1)
    return { ...parsed, commands: [{ ...parsed.commands[0], leadRef }] }
  if (parsed.commands.length || parsed.statements.length !== 1 || !/(?:更正|纠正|修正)/u.test(lead.text) ||
      change.test(row.text) || changeVerb.test(row.text)) return parsed
  const phrase = concise(row.text), old = concise(records[ref].text)
  const next = correctionClaim(phrase), before = correctionClaim(old)
  if (!before || !next || !cash.test(before.unit) || !sameFact(before, next) ||
      !/^[\p{Script=Han}A-Za-z]{2,18}[是为]$/u.test(before.bare) || unclearLabel(before.bare) ||
      before.prefix !== next.prefix || before.prefix + before.value + before.unit !== old ||
      next.prefix + next.value + next.unit !== phrase || next.value === before.value) return parsed
  const input = candidate(phrase, true, true)
  if (!input || input.name !== spelledName(before) || input.q.value !== next.value ||
      input.q.unit !== next.unit || input.convert || input.old) return parsed
  return { ...parsed, commands: [{ input, leadRef, anonymous: false }], statements: [] }
}

// A neighbouring cue only points one turn back. An intervening topic,
// another speaker, a compound utterance or a later row cannot repair it.
export function valueReferenceConflict(live, at, parsed) {
  const rows = live.records, row = rows[at], text = row?.text
  if (!literalCorrections(live) || !row?.recorded || row.imported || typeof text !== 'string' ||
      !quantity.test(text)) return false
  const split = pointsToLast(live, at)
  if (!split && !monetary(text)) return false
  const lead = rows[at - 1], explicit = changeVerb.test(text) || change.test(text)
  const first = text.trim().split(/[，,；;。:：]/u, 1)[0].trim()
  const inline = inlineBody(text)
  if (!split && !inline && !explicit && !/改回/u.test(text)) return false
  const { commands, review, quoted } = parsed || readCorrections(rows, at, true, true)
  if (quoted) return false
  if (!commands.length) {
    // Unsupported requests cannot become another asserted amount. An
    // ordinary new fact following a cue keeps its own, unrelated name.
    if (at && /(?:改回(?:人民币)?|(?:改为|改成|更正为)人民币)[+负正-]?\d+(?:\.\d+)?(?:万|亿)?元[。！!]*$/u.test(text) &&
        !/(?:已经|现已|刚刚|刚)(?:改回|改为|改成)/u.test(text)) {
      const owner = text.split(/(?:改回|改为|改成|更正为)/u, 1)[0]
      for (let i = 0; i < at; i++) {
        const old = correctionClaim(rows[i].text, true)
        if (rows[i].speaker === row.speaker && old && cash.test(old.unit) &&
            (!owner || /^(?:刚才|请|我|再)$/u.test(owner) || owner.includes(spelledName(old)))) return true
      }
    }
    if (!split && (!inline || !explicit)) return false
    const phrase = inline || text
    // A fragment following a pointed correction is not a new public
    // fact. Reading its prefix here can only veto, never fill a unit.
    const next = correctionClaim(phrase, true)
    const part = next || (split && readAmount(phrase, true))
    if (!part) return explicit && !review && /(?:万元|元|%|％)/u.test(phrase)
    if (split && !part.time && /^(?:就|应该|应当)?(?:金额|数值|数字|这笔)?$/u.test(spelledName(part))) return true
    for (let i = 0; i < at; i++) {
      const r = rows[i]
      if (r.speaker !== row.speaker) continue
      const old = correctionClaim(r.text, true)
      if (old && ((next && sameFact(old, next)) || spelledName(old) === spelledName(part))) return true
    }
    return false
  }
  if (commands.some(({ input }) => input.old && !input.old.unit && !input.old.literal && cash.test(input.q.unit)))
    return true
  if (explicit && following.test(first)) return true
  if (explicit && precedingPeriod.test(first) && commands.some(c => c.input.time !== first)) return true
  if (!inline && !split) return false
  if (review || commands.length !== 1 || (split && (!direct(lead, row.speaker) ||
      commands[0].leadRef !== at - 1 || inline))) return true
  const ref = at - (split ? 2 : 1), record = rows[ref]
  if (!direct(record, row.speaker)) return true
  const { input, anonymous } = commands[0]
  const log = Array.isArray(live.spokenEdits) ? live.spokenEdits : []
  const previous = log.filter(e => e?.kind === 'value' && e.at === ref)
  if (anonymous || previous.length > 1 || previous.some(e => e.manual || e.documentRefs ||
      e.valueReview || e.editSession !== live.id || !wholeValueInstruction(record, e))) return true
  const before = previous[0]?.after ?? concise(record.text)
  const claim = correctionClaim(before, true)
  if (!claim || /[，,。;；]/u.test(before) || input.name !== spelledName(claim) ||
      input.time !== claim.time || input.q.unit !== claim.unit ||
      (input.old && (input.old.value !== claim.value || input.old.unit !== claim.unit))) return true
  return log.some(e => e?.kind === 'value' && e.at === at && e.priorRef !== ref)
}

// If the normalizer recognized one attribute but left another in the
// owner, a short owner alone must not silently select the first attribute.
export function competingValueName(known, input) {
  if (!input.name || input.named || !cash.test(input.q.unit)) return false
  let short = false, peer = false
  for (const c of known.values()) {
    if (c.time !== input.time || c.unit !== input.q.unit) continue
    const full = spelledName(c)
    if (!full.startsWith(input.name) || full === input.name) continue
    if (fits(c, input)) short = true
    else peer = true
    if (short && peer) return true
  }
  return false
}

export function sameValueColumn(a, b) {
  return a && b && sameFact(a, b) && compact(a.bare) === compact(b.bare)
}

// The text-only retirement filter cannot distinguish two already
// present speakers' verbatim copies. Do not retire both with one edit.
export function conflictingOwners(claims, known, input) {
  for (const c of known.values()) {
    if (!cash.test(c.unit) || !fits(c, input)) continue
    if (c.repeated) return true
    if (claims.size < 2) continue
    for (const group of claims.values()) {
      if (group === known) continue
      for (const peer of group.values())
        if (c.value === peer.value && sameFact(c, peer)) return true
    }
  }
  return false
}
