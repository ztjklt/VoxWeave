import { pendingPosterBan, posterCaptionPrefix, posterStatusReport, withdrawLastPoster } from '../posterVeto.js'

// Live handoff only. No command, permission, account identifier or clock
// enters a record. Copying or later replaying a packet loses this witness.
const receipts = new WeakMap()
const boundLinks = new WeakMap()
export function reportLivePacket(packet, link, through, limited, report) {
  // A local privacy hold applied later in the callback is not a relay receipt.
  receipts.set(packet, { link, through, limited, held: packet.private === true })
  try { report(packet) }
  finally { receipts.delete(packet) }
}

export function soloPosterSession(session) {
  const meta = session?.sessionMeta
  return session?.speech === 'aliyun' && session.sceneMode === 'talk' &&
    !session.showcase && !session.accountPause && !session.needsReview && !session.summaryReview &&
    !session.speakerHighWater && (session.speakers == null ||
      (Array.isArray(session.speakers) && !session.speakers.length)) &&
    meta?.speakerMode === 'not-separated' && Array.isArray(meta.speakers) && !meta.speakers.length &&
    Array.isArray(session.records) && !session.records.some(row => row?.speaker || row?.speakerReview)
}

const ms = n => Number.isFinite(n) ? Math.round(n * 1000) : undefined

// Only the direct, single-final extension needs this extra witness. No
// opt-in or partial can be inferred from it. Studio adds a common offset
// when resuming; even the earlier picture must belong to this connection.
export function measuredPosterFinal(packet, prior, next, promptSource) {
  const mark = receipts.get(packet)
  if (!mark?.held || mark.limited || packet.speaker != null || packet.screenPending) return false
  const origin = mark.link?.originMs, begin = ms(packet.at), end = ms(packet.to)
  if (![origin, begin, end, mark.through].every(Number.isSafeInteger)) return false
  const offset = next.beginMs - begin
  // A long display prohibition may only suggest a click. Require both
  // original edges on this link and fresh progress since the last reading.
  if (promptSource && (promptSource.link !== mark.link || promptSource.first || promptSource.terminal ||
      promptSource.untimed != null ||
      prior.beginMs !== promptSource.from + offset || prior.endMs !== promptSource.to + offset ||
      (promptSource.begin != null && promptSource.begin !== begin) ||
      !(end > promptSource.last && mark.through > promptSource.through))) return false
  return origin >= 0 && offset >= 0 && prior.beginMs >= origin + offset &&
    prior.endMs > prior.beginMs && next.beginMs >= prior.endMs && next.endMs === end + offset &&
    begin < end && end <= mark.through && mark.through - end <= 3500
}

// Only an adjacent, advancing interval on one physical connection can
// inherit an explicit opt-in. A repeated timestamp, a later permission or
// delayed re-delivery of the same audio is at most a presenter suggestion.
export function posterReading(packet, permit, prior) {
  if (!permit || typeof permit !== 'object' || packet.speaker != null || packet.screenNext !== undefined) return
  const mark = receipts.get(packet)
  if (!mark?.link || !Number.isSafeInteger(mark.through) || mark.held !== !!packet.private) return
  const origin = mark.link.originMs
  if (!Number.isSafeInteger(origin) || origin < 0 || origin > mark.through) return
  // An option already used on another physical connection cannot migrate.
  if (boundLinks.has(permit) && boundLinks.get(permit) !== mark.link) return
  boundLinks.set(permit, mark.link)
  const partial = typeof packet.partial === 'string'
  if (partial || mark.held) {
    if (!prior || prior.permit !== permit || prior.link !== mark.link || mark.through < prior.through ||
        !packet.id || (prior.turn != null && prior.turn !== packet.id) || packet.screenPending ||
        (partial && (packet.replace !== true || mark.limited || (prior.first && !mark.held)))) return
  }
  const span = packet.audioSpan
  // Some replacements have no end yet. Bound the gap by the amount
  // of audio sent, never invent a span or count these as private receipts.
  // posterFragments still requires literal growth on the same projection.
  if (partial && span === undefined) {
    if (prior.terminal || mark.through - prior.last > 3500 || !posterCaptionPrefix(packet.partial) ||
        (mark.held && !pendingPosterBan(packet))) return
    return { ...prior, turn: packet.id, untimed: prior.untimed ?? mark.through, through: mark.through }
  }
  // Finals already have the session offset. Only drafts are task-relative.
  if (partial && (!Number.isSafeInteger(span?.startMs) || !Number.isSafeInteger(span?.endMs))) return
  const begin = partial ? origin + span.startMs : ms(packet.at)
  const end = partial ? origin + span.endMs : ms(packet.to)
  if (!Number.isSafeInteger(begin) || !Number.isSafeInteger(end) || begin < origin || begin >= end ||
      end > mark.through || mark.through - end > 3500) return
  if (!partial && !mark.held)
    return { permit, link: mark.link, text: packet.final, from: begin, to: end, last: end, through: mark.through }
  if (begin < prior.to || begin - prior.to > 3500 || end < prior.last ||
      (prior.begin != null && prior.begin !== begin)) return
  // The measured interval must cover the gap and include fresh audio
  // beyond it. A final alone can never supply the missing private draft.
  if (prior.untimed != null && (begin >= prior.untimed || (!partial && !prior.first) ||
      (mark.held && (end <= prior.through || (partial && !pendingPosterBan(packet)))))) return
  // A provider can punctuate the complete hypothesis before sentence_end.
  // Never join clauses or act on that draft. Require the very next reading
  // to confirm it verbatim, with new time on both sides of the connection.
  const closed = prior.terminal
  if (closed && (partial || packet.id !== closed.id || packet.final !== closed.text ||
      end <= prior.last || mark.through <= closed.through)) return
  if (partial) {
    if (/[，,。.!！?？;；\r\n]/u.test(packet.partial)) {
      if (!prior.first || !mark.held || end <= prior.last || mark.through <= prior.first.through ||
          !/^[^，,。.!！?？;；\r\n]+[。!！]$/u.test(packet.partial) ||
          !withdrawLastPoster(packet.partial) || posterStatusReport(packet.partial)) return
      return { ...prior, untimed: undefined, last: end, terminal: { id: packet.id, text: packet.partial, through: mark.through } }
    }
    const first = prior.first || (mark.held && { through: mark.through, end })
    return { ...prior, turn: packet.id, first, begin, last: end, through: mark.through,
      untimed: mark.held ? undefined : prior.untimed }
  }
  if (mark.limited && prior.first && end > prior.first.end && mark.through > prior.first.through &&
      withdrawLastPoster(packet.final) && !posterStatusReport(packet.final))
    return { permit, text: prior.text, from: prior.from, to: prior.to, begin, end }
}
