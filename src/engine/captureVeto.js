import { reportPending } from '../reportPolicy.js'
import { presentationCue } from '../presentation.js'
import { spokenImageName } from '../presentationMatch.js'
import { askAboutPoster, posterCaptionPrefix, posterContext, posterStatusReport, withdrawLastPoster } from '../posterVeto.js'
import { heldPostersAfterEdit } from '../recordingSpan.js'
import { posterAdjacent, posterClock } from './adapters.js'
import { confirmPosterBan, finalPosterRemoval, requestedOriginal, stagedPosterSpeech } from './posterRemoval.js'
import { measuredPosterFinal, posterReading, soloPosterSession } from './posterTiming.js'

// Transient links to the exact projection and recording. None of these
// witnesses can be reconstructed from words or a flag in a saved row.
const presented = new WeakMap()
const consumed = new WeakSet()
const offered = new WeakSet()
export function rememberPresented(projection, records, rows, cards) {
  const row = rows.at(-1)
  if (typeof WeakRef !== 'function' || !cards?.length || !projection.posterSources?.length ||
      !row || (!row.text && !offered.has(records)) || rows.length !== records.length) return
  // A replacement can share pixels with the old page. A previously
  // visible card cannot stand in for a different card or a changed ID.
  const grants = new WeakMap()
  for (const card of cards)
    if (card?.visibility === 'auto' && !card.region && !card.excluded) grants.set(card, card.id)
  presented.set(projection, {
    records: new WeakRef(records), row: new WeakRef(row), cards: new WeakRef(cards), grants,
  })
}

function reliable(row) {
  return !reportPending(row) && !row.heard && !row.replayed && !row.imported &&
    !row.verifiedShort && !row.gapRestored && !row.warning && row.screenNext === undefined
}
function privateControl(row) {
  const { private: held, ...status } = row
  return held === true && reliable(status)
}

// A private final stays private. A live relay can only stop a visibly
// projected original belonging to the immediately preceding recording.
// Never resolve an alias from the control itself, or scan back for a page.
export function captureVeto(session, records, adapter, projection, cards, packet, startIndex) {
  if (packet?.posterVeto !== true) return
  const target = capturedPoster(session, records, adapter, projection, cards, packet, startIndex)
  if (!target) return
  if (!posterContext(target.row.text) && !target.overlap) return holdPoster(session, target)
  // The verified, consumed handle can only be offered for a local click
  // during this same dispatch. Never convert the quotation to a command.
  fragments.set(packet, { projection, quoted: target, records, cards, adapter, session, startIndex })
  queueMicrotask(() => fragments.delete(packet))
}

function showing(graph, active, src) {
  return graph?.activeId === active && graph.branches.some(branch => branch.groups.some(group =>
    group.items.some(p => p.id === active && p.poster && !p.posterPartial && p.image === src)))
}

function capturedPoster(session, records, adapter, projection, cards, packet, startIndex, mode = 'private', promptSource) {
  const prompt = mode === 'prompt'
  const control = mode === 'public' ? item => item && !item.private && reliable(item) : privateControl
  if (!control(packet) || !adapter || !packet.id ||
      !Number.isSafeInteger(startIndex) || startIndex < 0 || startIndex >= session.records.length ||
      consumed.has(packet) || packet === records.at(-1) ||
      session.id !== projection?.sessionId || session.showcase || session.needsReview || session.summaryReview) return
  consumed.add(packet)
  const witness = presented.get(projection)
  if (!witness || witness.records.deref() !== session.records || witness.cards.deref() !== cards ||
      records.length !== session.records.length + 1 || adapter.rows.length !== records.length) return
  const cue = records.at(-1), prev = records.at(-2)
  const next = adapter.rows.at(-1), row = adapter.rows.at(-2)
  const plain = withdrawLastPoster(packet.final)
  const terminal = !plain && mode === 'private' && finalPosterRemoval(packet.final)
  if (promptSource && (!prompt || !confirmPosterBan(packet.final) || promptSource.text !== row?.text ||
      session.review || projection.failed)) return
  if (!cue?.recorded || !prev?.recorded || !control(cue) ||
      !(plain || terminal || promptSource || (prompt && askAboutPoster(cue.text))) ||
      packet.final !== cue.text || !next?.sourceId || next.text || !row || witness.row.deref() !== row ||
      prev !== session.records.at(-1) || !reliable(prev) || row.text !== prev.text || (prev.speaker || '') !== (cue.speaker || '') ||
      (!cue.speaker && session.speech === 'whisper-speakers')) return
  const a = posterClock(row), b = posterClock(next)
  if (!Number.isFinite(a.beginMs) || !Number.isFinite(b.beginMs) || b.beginMs < a.beginMs ||
      b.beginMs - (a.endMs ?? a.beginMs) > 3500 || a.endMs < a.beginMs || b.endMs < b.beginMs) return
  const { graph, publicIds, knowledge } = projection
  const active = graph.activeId
  const direct = publicIds.get('presentation:' + row.sourceId) === active ||
    knowledge.nodes.some(n => publicIds.get(n.id) === active && n.refs?.length === 1 &&
      n.refs[0].sourceId === row.sourceId && n.refs[0].revision === row.revision)
  if (!direct) return
  const card = presentationCue(row.text, cards)
  if (!card?.id || witness.grants.get(card) !== card.id || !card.src || card.visibility !== 'auto' || card.region ||
      cards.some(c => c !== card && (c.id === card.id || c.src === card.src || (name(card) && name(c) === name(card)))) ||
      !showing(graph, active, card.src)) return
  if (terminal && stagedPosterSpeech.test(packet.final.normalize('NFKC').replace(/[ \t]/gu, ''))) return
  if (promptSource && (typeof card.title !== 'string' ||
      requestedOriginal(row.text) !== card.title.normalize('NFKC').trim())) return
  if ((terminal || promptSource) && (!soloPosterSession(session) || !measuredPosterFinal(packet, a, b, promptSource) ||
      cue.speaker || posterContext(row.text) || row.revision !== 1 || next.revision !== 1 ||
      projection.posterSources.length !== 1 || projection.posterSources[0] !== card.src || card.excluded ||
      requestedOriginal(row.text) !== spokenImageName(row.text, card))) return
  const origin = adapter.posterOrigin?.(row.sourceId) ?? row.sourceId
  if ((terminal || promptSource) && origin !== row.sourceId) return
  if (!/^r[1-9]\d*$/u.test(origin)) return
  const serial = Number(origin.slice(1))
  if (!Number.isSafeInteger(serial) || serial > adapter.serial) return
  return { card, serial, active, row, next, overlap: b.beginMs < a.endMs }
}

function holdPoster(session, { card, serial }) {
  const holds = new Map(session.posterHolds)
  holds.set(card.id, Math.max(serial, holds.get(card.id) || 0))
  return [...holds]
}

// Explicitly asking for the card again starts a new public reference.
// Mentioning its name in a recap does not. The normal matcher still has
// to authorize this source; this check can only withhold a candidate.
function requestsAgain(text, card) {
  const line = text.normalize('NFKC').trim()
  const title = spokenImageName(line, card)
  if (!title) return false
  const lead = line.slice(0, line.indexOf(title)).replace(/[ \t]/gu, '')
  return /^(?:请|麻烦|现在|接下来|我们|大家|先|再|重新|回来|一起|来|给大家){0,6}(?:看看?|看一看|展示|打开|调出|出示|显示|放映|播放|放大|切回|回到)(?:一下|一眼|一次)?(?:这[张幅页])?$/u.test(lead)
}

function posterRequestAt(adapter, records, cards, i, startIndex) {
  const current = adapter.rows[i].text
  if (!current || reportPending(records[i])) return
  const direct = presentationCue(current, cards)
  const previous = records[i - 1]
  // “请看” can be a complete ASR result. Its object may also match an
  // original on its own. Never carry the verb across a capture boundary.
  if (i > startIndex && previous?.recorded && previous.speaker === records[i].speaker &&
      reliable(previous) && posterAdjacent(adapter, records, i)) {
    const prefix = adapter.rows[i - 1].text
    const card = prefix && presentationCue(current, cards, prefix)
    if (card && (!direct || (card === direct && requestsAgain(prefix + current, card))))
      return { card, text: prefix + current }
  }
  if (direct) return { card: direct, text: current }
}

export function keepWithdrawnPosters(session, records, adapter, projection, cards, packet, startIndex) {
  if (!cards?.length || !adapter || session.id !== projection?.sessionId ||
      records.length !== session.records.length + 1 || adapter.rows.length !== records.length ||
      records.at(-2) !== session.records.at(-1) || session.showcase || session.needsReview) return
  const previous = records.at(-2), final = records.at(-1)
  if (!final?.recorded || final.imported || final.replayed || !previous) return
  // A plain “撤下” is already enforced by the journal. Its next render can
  // be batched with a recap. Preserve the exact same live target now, only
  // if the previous frame and both source rows can be verified in full.
  if (!final.private && packet?.posterVeto === undefined && withdrawLastPoster(final.text) &&
      !posterStatusReport(final.text) && !posterContext(previous.text)) {
    const target = capturedPoster(session, records, adapter, projection, cards, packet, startIndex, 'public')
    if (target && !target.overlap) return holdPoster(session, target)
  }
  // Ordinary (non-private) removals have a witnessed stop in the journal.
  // Carry that exact boundary when the next utterance arrives. Never infer
  // removal from text or a missing image, including on an old archive.
  const stopped = !previous.private && withdrawLastPoster(previous.text) &&
    heldPostersAfterEdit(session, records.length - 2, false)
  const prior = stopped || session.posterHolds
  if (!prior?.length || reportPending(final)) return stopped || undefined
  const rows = adapter.rows
  const row = rows.at(-1)
  if (row.text !== final.text || row.sourceId !== 'r' + adapter.serial) return stopped || undefined
  const request = posterRequestAt(adapter, records, cards, records.length - 1, startIndex)
  const card = request?.card
  if (!card || card.region || card.visibility !== 'auto') return stopped || undefined
  const holds = new Map(prior)
  const bound = holds.get(card.id)
  if (!bound || bound >= adapter.serial || requestsAgain(request.text, card)) return stopped || undefined
  // A pre-veto projection can still contain the old image when several
  // finals arrive before the next render. Only trust a current witness.
  const witness = presented.get(projection)
  if (witness?.records.deref() === session.records && witness.cards.deref() === cards &&
      projection.posterSources.includes(card.src)) return stopped || undefined
  // A preceding fresh request must not be retired merely because its
  // frame is pending. Include requests split at a recording boundary.
  for (let i = rows.length - 2; i >= 0; i--) {
    const before = rows[i]
    if (before.sourceId === 'r' + bound) break
    if (!before.text || !/[看展打调出显放播切回]/u.test(before.text + (rows[i - 1]?.text || ''))) continue
    const earlier = posterRequestAt(adapter, records, cards, i, startIndex)
    if (earlier?.card === card && requestsAgain(earlier.text, card)) return stopped || undefined
  }
  holds.set(card.id, adapter.serial)
  return [...holds]
}

// A private prefix can explain why the relay declined to act. It can
// suggest an action to the presenter, but can never grant it. Forget the
// fragment at a turn boundary, an interleaved draft or a changed reading.
const fragments = new WeakMap()
export function posterFragments() {
  let previous, draft, source, quoteLead
  return (packet, projection, permit) => {
    if ('final' in packet) {
      const same = draft && packet.id === draft.id && projection === draft.projection &&
        typeof packet.final === 'string' && packet.final.startsWith(draft.text)
      const question = previous && packet.id !== previous && packet.screenNext === undefined &&
        (!draft || same) && askAboutPoster(packet.final)
      if (!packet.warning && packet.posterVeto === undefined && privateControl(packet)) {
        if (question || (same && draft.held && withdrawLastPoster(packet.final)))
          fragments.set(packet, { projection, quoteLead,
            reading: !quoteLead && !question && posterReading(packet, permit, draft.reading) })
        else {
          // A single track proves continuity, not who spoke. Bind the
          // opt-in to the original but never give this offer a speech permit.
          const prior = draft ? same && !draft.held && draft.reading : source
          if (previous && packet.id && packet.id !== previous && !quoteLead && prior &&
              prior.permit === permit && requestedOriginal(prior.text) && confirmPosterBan(packet.final)) {
            fragments.set(packet, { projection, promptSource: prior })
            queueMicrotask(() => fragments.delete(packet))
          }
        }
      }
      previous = packet.final && !reportPending(packet) && packet.id
      const live = previous && !packet.warning && reliable(packet)
      quoteLead = live && posterContext(packet.final) === 'quote' && packet.final
      source = live && posterReading(packet, permit)
      draft = null
      return
    }
    // A provider may have streamed the first syllables before there
    // was enough information to withhold the turn. Never accept a reset.
    const { partial, private: held, ...status } = packet
    // A quotation can embargo even the first syllable. Preserve only its
    // literal continuity for a presenter click. Pending text cannot supply
    // a private receipt or a permit, even when the final is a command.
    const pendingQuote = quoteLead && held === true && packet.screenPending === true && !draft?.held
    if (previous && projection && packet.id && packet.id !== previous && reliable(status) &&
        (held === true || (!held && !draft?.held)) && !packet.warning &&
        packet.replace === true && (!packet.screenPending || pendingQuote) && typeof partial === 'string' &&
        partial.trim() && partial.length <= 64 && (!draft || (draft.id === packet.id &&
          draft.projection === projection && partial.startsWith(draft.text)))) {
      const reading = !quoteLead && posterReading(packet, permit, draft ? draft.reading : source)
      draft = { id: packet.id, text: partial, projection, held: held && !pendingQuote, reading }
    } else previous = draft = source = quoteLead = null
    // Studio hands this same packet to drafts() next. Mask a possible
    // local control only AFTER checking the original wire evidence. A
    // local caption hold must never count as the first private receipt.
    if (projection?.posterSources?.length && !held && !packet.screenPending &&
        packet.replace === true && posterCaptionPrefix(partial)) {
      packet.private = true
      packet.screenPending = true
    }
  }
}

function permissionFor(reading, target, projection) {
  if (!reading || target.overlap || posterContext(target.row.text) || projection.posterSources.length !== 1 ||
      reading.text !== target.row.text ||
      target.row.sourceId !== 'r' + target.serial) return
  // A natural reference is enough to show a picture. The optional
  // continuation is narrower: if the prior sentence also introduced a
  // quotation, a question or a different subject, keep manual confirmation.
  const line = reading.text.normalize('NFKC').trim().replace(/[。.!]$/u, '')
  const title = spokenImageName(line, target.card)
  if (!title || !line.endsWith(title)) return
  const lead = line.slice(0, -title.length).trim()
  if (lead && !/^(?:请|麻烦|现在|接下来|我们|大家|先|再|来|一起){0,4}(?:看看?|看一看|展示|打开|调出|出示|显示)(?:一下)?(?:这[张幅页])?$/u.test(lead)) return
  // Studio offsets both turns when resuming a canvas. Require the same
  // translation for every edge, without guessing from whole-second labels.
  const prior = posterClock(target.row), next = posterClock(target.next)
  const offset = prior.beginMs - reading.from
  if (offset >= 0 && prior.endMs - reading.to === offset &&
      next.beginMs - reading.begin === offset && next.endMs - reading.end === offset) return reading.permit
}

// Only a local, one-use handle leaves this module. A copied transcript,
// reopening the document or reconstructing the public graph loses it.
const offers = new WeakMap()
const name = c => typeof c?.title === 'string' && c.title.normalize('NFKC').trim().toLowerCase()
export function posterStopOffer(session, records, adapter, projection, cards, packet, startIndex, position) {
  const fragment = fragments.get(packet)
  if (!projection || fragment?.projection !== projection || !fragments.delete(packet) ||
      position?.projection !== projection || position.view) return
  if (fragment.quoted) {
    if (packet.posterVeto !== true || fragment.records !== records || fragment.startIndex !== startIndex ||
        fragment.session !== session || fragment.cards !== cards || fragment.adapter !== adapter) return
  } else if (packet.posterVeto !== undefined) return
  const target = fragment.quoted || capturedPoster(session, records, adapter, projection, cards, packet, startIndex,
    'prompt', fragment.promptSource)
  if (fragment.quoteLead && fragment.quoteLead !== target?.row.text) return
  const card = target?.card
  if (!card || !name(card) || !showing(position.graph, target.active, card.src) ||
      projection.posterSources.filter(src => src === card.src).length !== 1) return
  const ticket = Object.freeze({})
  offered.add(records)
  offers.set(ticket, { ...target, records, sessionId: session.id, cards, adapter, holds: session.posterHolds,
    confirmation: !!fragment.promptSource, permit: permissionFor(fragment.reading, target, projection),
    prev: records.at(-2), cue: records.at(-1), command: packet.final, origin: target.row.text,
    speaker: records.at(-1).speaker, id: card.id, src: card.src, title: name(card) })
  return ticket
}

export function posterStopStatus(ticket, session, adapter, projection, cards, graph) {
  const t = offers.get(ticket)
  if (!t || session?.id !== t.sessionId || projection?.sessionId !== t.sessionId ||
      session.records !== t.records || adapter !== t.adapter || cards !== t.cards ||
      session.needsReview || session.summaryReview || session.showcase || !graph) return
  if (t.applied) return session.posterHolds === t.applied &&
    projection.posterSources?.includes(t.src) === false ? 'removed' : undefined
  const witness = presented.get(projection)
  const { card, active, src } = t
  if (t.confirmation && (!soloPosterSession(session) || session.review || projection.failed ||
      projection.posterSources?.length !== 1 || projection.posterSources[0] !== src ||
      t.row.revision !== 1 || t.next.revision !== 1)) return
  if (witness?.records.deref() === t.records && witness.cards.deref() === cards &&
      witness.row.deref() === t.next && witness.grants.get(card) === t.id &&
      t.holds === session.posterHolds && adapter.rows.at(-1) === t.next && adapter.rows.at(-2) === t.row &&
      t.records.at(-1) === t.cue && t.records.at(-2) === t.prev &&
      t.cue.recorded && t.prev.recorded && privateControl(t.cue) && t.command === t.cue.text &&
      reliable(t.prev) && t.prev.text === t.origin && t.row.text === t.origin &&
      t.speaker === t.cue.speaker && t.prev.speaker === t.cue.speaker && (t.prev.speaker || session.speech !== 'whisper-speakers') &&
      card.id === t.id && card.src === src && name(card) === t.title &&
      card.visibility === 'auto' && !card.region && !card.excluded &&
      !cards.some(c => c !== card && (c.id === t.id || c.src === src || name(c) === t.title)) &&
      showing(projection.graph, active, src) && showing(graph, active, src)) return 'ready'
}

const accepted = new WeakMap()
export function stopSpokenPoster(permit, ticket, session, adapter, projection, cards, graph) {
  const t = offers.get(ticket)
  if (!permit || typeof permit !== 'object' || t?.permit !== permit || !soloPosterSession(session) ||
      t.prev.speaker || t.cue.speaker || !withdrawLastPoster(t.cue.text) ||
      projection?.posterSources?.length !== 1 ||
      posterStopStatus(ticket, session, adapter, projection, cards, graph) !== 'ready') return
  return applyStop(t, session)
}

export function stopPresentedPoster(ticket, session, ...current) {
  if (posterStopStatus(ticket, session, ...current) !== 'ready') return
  return applyStop(offers.get(ticket), session)
}

function applyStop(t, session) {
  t.applied = holdPoster(session, t)
  accepted.set(t.applied, {
    session: t.sessionId, line: t.records.length - 2, serial: t.serial, id: t.id, src: t.src, title: t.title,
    prior: new WeakRef(t.prev), cue: new WeakRef(t.cue), card: new WeakRef(t.card),
  })
  return t.applied
}

// The private turn may have autosaved before the action. Link only that
// in-memory edit to its first save, never a copied or restored hold array.
export function confirmedPosterHold(entry, before) {
  const action = accepted.get(entry?.posterHolds)
  if (!action) return
  const { line, id, serial } = action
  const card = action.card.deref()
  if (entry.id === action.session && entry.records[line]?.recorded && entry.records[line] === action.prior.deref() &&
      entry.records[line + 1]?.private && entry.records[line + 1] === action.cue.deref() &&
      entry.engineV2?.sources?.[line]?.[0] === 'r' + serial &&
      card?.id === id && card.src === action.src && name(card) === action.title &&
      entry.desk?.presentation?.cards?.includes(card) &&
      !before.posterHolds?.some(([key, end]) => key === id && end >= serial))
    return { line, id, serial }
}
