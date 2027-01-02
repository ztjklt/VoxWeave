import { withholdNextScreen } from './withdrawal.js'
import { correctRecording } from './recordingSpan.js'

const order = (row, text) => withholdNextScreen(text) || withholdNextScreen(row.heard)
const known = speaker => typeof speaker === 'string' ? !!speaker.trim() :
  Number.isInteger(speaker) && speaker >= 1 && speaker <= 6
const different = (a, b) => !a.speakerReview && !b.speakerReview &&
  known(a.speaker) && known(b.speaker) && typeof a.speaker === typeof b.speaker && a.speaker !== b.speaker
const provisional = row => row.checking || row.partial || row.draft || row.final === false ||
  row.provisional || row.review || row.gapReview || row.captionCheck || row.repair || row.replayed

// Legacy captures have no decision on the second row. Never search past
// another row or carry this edge to a different recording or known speaker.
export function followsScreenOrder(records, i) {
  const prior = records[i - 1], row = records[i]
  return !!(prior?.recorded && row?.recorded && !prior.imported && !row.imported &&
    !(prior.private && prior.screenEnded === true) && !provisional(prior) && !row.replayed && !different(prior, row) &&
    order(prior, prior.text))
}

// Make a previous decision sticky before edits can move or replace its
// evidence. Preserve recording identities and don't mutate an undo snapshot.
export function protectScreenRows(records) {
  let next = records
  for (let i = 1; i < records.length; i++) {
    if (records[i]?.private || !followsScreenOrder(records, i)) continue
    if (next === records) next = records.slice()
    const row = records[i]
    next[i] = correctRecording(row, row.speaker)
    next[i].private = true
  }
  return next
}

// A fresh capture must not inherit an unused request when appended to a
// saved transcript. Record only this closed edge on the private command.
export function closeScreenOrder(records) {
  const prior = records.at(-1)
  if (!prior?.recorded || prior.screenEnded || !order(prior, prior.text)) return records
  const closed = correctRecording(prior, prior.speaker)
  closed.private = true
  closed.screenEnded = true
  return [...records.slice(0, -1), closed]
}

// Local feedback about the one-turn boundary, never the text or the
// identity of the speaker. Confirmation never comes from a partial or a
// reconnect. A screen request does not turn off the microphone or ASR.
export function screenNotice(packet) {
  if (!packet || packet.replayed || packet.imported || typeof packet.final !== 'string' ||
      packet.draft || packet.review || packet.checking || packet.provisional || packet.captionCheck ||
      packet.speakerReview || packet.repair || packet.screenDrained) return
  if (packet.screenNext === false) {
    if (packet.private && packet.final) return '已跳过这一条，仍在收音'
    return '单次禁投已结束，仍在收音'
  }
  if (packet.screenNext === true || order(packet, packet.final))
    return '下一句不上屏 · 仅限同一人下一条听写，仍在收音'
}

export function appendCaptured(records, row, fresh) {
  return [...(fresh && !row.private ? closeScreenOrder(records) : records), row]
}

// A streaming hypothesis ending exactly at 投 can still be a truncated
// compound word. Only remember an index into the closed command grammar.
// No arbitrary tail, rephrasing or punctuation after 投 can reopen a turn.
const fragments = ['上句','上一句','这句','这一句','下句','下一句']
  .flatMap(part => ['别投','不要投','不投'].map(verb => part + verb))
function completedWord(shape, text) {
  const stem = fragments[shape]
  return text.startsWith(stem) && /^[票篮标稿入资][。.!！]*$/u.test(text.slice(stem.length))
}

// One instance per active capture. No transcript, audio or account data.
// A provisional command can pause neighbouring drafts but cannot impose a
// lasting decision. Ordered authoritative finals alone consume the request.
export function screenTurns() {
  const finished = new Set()
  const truncated = new Map()
  let pending, possible
  return {
    get pending() { return !!pending },
    reconnect() {
      possible = undefined
      finished.clear()
      truncated.clear()
      if (pending) pending = { reconnected: true }
    },
    resume() { pending ??= {} },
    draft(id, text, unfinished = false) {
      if (finished.has(id)) return false
      if (withholdNextScreen(text)) possible = { id }
      if (!unfinished || id == null) return false
      const shape = fragments.indexOf(text)
      if (shape < 0) return false
      if (!truncated.has(id)) truncated.set(id, shape)
      return truncated.get(id) === shape
    },
    holds(id) {
      return !!pending || !!possible || truncated.has(id) || finished.has(id)
    },
    finish(item, originalOrder = false, omitted = false) {
      // Only a drained, privately acknowledged turn on the resumed socket
      // can retire the carried order. A stale replay cannot spend a new one.
      if (pending?.reconnected && item.replayed && item.private && item.screenDrained) pending = undefined
      if (typeof item.final !== 'string' || item.imported) return false
      if (provisional(item)) return !!pending || truncated.has(item.id)
      const { id, speaker, speakerReview, at } = item
      if (id != null && finished.has(id)) return true
      if (possible?.id === id) possible = undefined
      const shape = truncated.get(id)
      truncated.delete(id)
      if (id != null) finished.add(id)
      // An intentionally omitted recording is a real turn. A silence, an
      // uncertain candidate or an empty draft cannot spend this restriction.
      if (!item.final.trim() && !originalOrder && !omitted && !(item.private && item.screenNext === false)) return false
      // An older delayed result cannot stand in for the next utterance.
      if (pending && Number.isFinite(at) && Number.isFinite(pending.at) && at < pending.at) return true
      // A provider may abandon a preview ID. Do not let a speculative cue
      // keep muting drafts after the next authoritative turn has settled.
      possible = undefined
      const hidden = !!pending && !different(pending, item)
      pending = originalOrder || order(item, item.final) ? { speaker, speakerReview, at } : undefined
      return hidden || (shape !== undefined && !completedWord(shape, item.final))
    },
  }
}
