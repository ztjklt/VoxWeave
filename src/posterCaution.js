import { pendingPosterBan, posterCaptionPrefix, posterContext, posterStatusReport, withdrawLastPoster } from './posterVeto.js'
import { withholdScreen } from './withdrawal.js'

// Feedback only. Never pass a final to the draft recognizer, reconstruct an
// object or treat a caption hold alone as a prohibition.
function unfinished(text) {
  if (typeof text !== 'string' || text.length > 64) return false
  const line = text.trim().replace(/[。.!！]$/u, '')
  return posterCaptionPrefix(line) && withholdScreen(text) && !withdrawLastPoster(text)
}

export function posterCautionTurn(packet, previous) {
  if (!packet?.id || packet.private !== true || packet.posterVeto !== undefined ||
      packet.screenPending || packet.screenNext !== undefined || packet.warning ||
      packet.imported || packet.replayed || packet.checking || packet.review ||
      packet.speakerReview || packet.captionCheck || packet.gapReview || packet.gapRestored ||
      packet.provisional || packet.draft || packet.verifiedShort || packet.repair ||
      packet.heard || packet.withdrawn || previous?.speakerReview) return
  if (!('final' in packet)) {
    // Raw speaker numbers have not been mapped to session speakers yet.
    if (packet.speaker == null && pendingPosterBan(packet, previous?.text) &&
        !posterStatusReport(packet.partial)) return 'draft'
    return
  }
  if (!('partial' in packet) && previous?.recorded && !previous.private && !previous.withdrawn &&
      !posterContext(previous.text) && unfinished(packet.final)) return 'final'
}

// Keep no speech or packet in the reminder. The callback precedes the
// append. A final can advance exactly one private row on the original image.
export function posterCautionScope(turn, session, position, stream, doc, epoch, src) {
  if (!stream || !src || !session?.records?.length || position?.view ||
      (turn !== 'draft' && turn !== 'final')) return
  const cards = doc?.cards
  const card = cards?.find(c => c.src === src)
  const active = position?.graph?.activeId
  if (!card || card.excluded || card.region || !active || position.projection?.graph?.activeId !== active ||
      position.projection.sessionId !== session.id || typeof WeakRef !== 'function') return
  const { id, visibility, quickGranted } = card
  const count = session.records.length
  const speaker = session.records.at(-1).speaker || ''
  const prior = new WeakRef(turn === 'final' ? session.records.at(-1) : session.records)
  const original = new WeakRef(position.projection)
  const owner = session.id
  return {
    active,
    sameImage: image => image.currentSrc === src,
    matches(next, projection, capture, material, revision) {
      if (capture !== stream || !next?.records?.length || next.id !== owner || next.accountPause ||
          !projection || projection.sessionId !== owner ||
          projection.graph?.activeId !== active || next.records.at(-1)?.speakerReview ||
          (next.records.at(-1)?.speaker || '') !== speaker || epoch !== revision || material !== doc ||
          material.cards !== cards || !cards.includes(card) || card.excluded || card.region ||
          card.src !== src || card.id !== id ||
          card.visibility !== visibility || card.quickGranted !== quickGranted) return false
      if (turn === 'draft') return original.deref() === projection && prior.deref() === next.records
      const last = next.records.at(-1), previous = prior.deref()
      return previous && next.records.length === count + 1 && previous === next.records.at(-2) &&
        !previous.speakerReview && last?.recorded && last.private === true &&
        !last.imported && !last.withdrawn && (previous.speaker || '') === speaker && unfinished(last.text)
    },
  }
}
