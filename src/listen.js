import { privacyRemoval, withholdScreen } from './withdrawal.js'
import { screenTurns } from './nextScreen.js'
import { hiddenSpeech } from './speechRelations.js'
import { localFrameReceipts } from './captionTiming.js'
import { projectionPolicy } from './stageRelations.js'
import { correctionCue, earlyCorrection } from './engine/spokenCommands.js'

// The live worklet already has the PCM16 RMS. Use the same scale for
// samples from rehearsals, so the animation responds identically.
export function levelFromRms(rms) {
  return Math.min(1, Math.sqrt(rms / 6800))
}

export function microphoneLevel(data) {
  const normalized = data instanceof Float32Array
  const frame = normalized || data instanceof Int16Array ? data : new Int16Array(data)
  if (!frame.length) return 0
  let power = 0
  for (let i = 0; i < frame.length; i++) power += frame[i] * frame[i]
  const rms = Math.sqrt(power / frame.length) * (normalized ? 32767 : 1)
  return levelFromRms(rms)
}

// Vendors can send either deltas or new hypotheses. The sidebar sees all open
// turns. Only the newest turn may update the stage, even when a slower review
// of an earlier sentence finishes in the middle of the new one.
export function drafts(captions, getSession) {
  const open = new Map()
  let latest, policy, previous, session
  let screen = screenTurns()
  return (item, speakerReview, protect) => {
    const live = getSession?.()
    if (session !== live?.id) {
      session = live?.id
      screen = screenTurns()
      open.clear()
      latest = null
    }
    if (item.stopping || item.reconnecting || item.restart) {
      captions?.clear(item.stopping ? 'stop' : 'reconnect')
      if (item.stopping) captions = null // still drain finals into the transcript
      if (item.restart) {
        screen.reconnect()
        open.clear()
        latest = null
      }
      return ''
    }
    const id = item.id ?? 'current'
    const final = 'final' in item
    const starting = !final && !open.has(id) && typeof item.partial === 'string'
    const turn = open.get(id) || { text: '', token: {} }
    if (final) {
      if (!open.has(id) && !latest) latest = turn // providers without drafts
      open.delete(id)
    } else if (typeof item.partial === 'string') {
      if (!open.has(id)) latest = turn
      turn.text = item.replace ? item.partial : turn.text + item.partial
      open.set(id, turn)
    }
    const text = final ? item.final : turn.text
    const unfinished = !final && !item.replayed &&
      screen.draft(item.id, text, item.replace && item.screenPending && !item.checking)
    const blocked = final && screen.finish(speakerReview ? { ...item, speakerReview } : item)
    if (blocked) protect?.()
    if (captions && turn === latest) {
      // An independent preview can precede the earlier command's final.
      // Wait for a public final on this ID; replacements alone can't reopen it.
      if (!final && item.private && item.screenPending) turn.awaitScreen = true
      const pending = !final && (turn.awaitScreen || screen.holds(item.id))
      if (starting) captions.follows?.(turn.token, live?.records?.at(-1))
      if (live && previous !== live) {
        policy = projectionPolicy(live)
        previous = live
      }
      // Once a turn is withheld, a replacement hypothesis must not make
      // its tail public. The opaque token contains no text or provider ID.
      turn.blocked ||=
        !live ||
        item.replayed ||
        blocked ||
        (item.private && !(pending && item.screenPending)) ||
        item.withdrawn ||
        item.imported ||
        item.draft ||
        item.review ||
        item.captionCheck ||
        item.speakerReview ||
        speakerReview ||
        (!unfinished && hiddenSpeech(text)) ||
        withholdScreen(item.heard) ||
        (!unfinished && privacyRemoval.test(text.trim())) ||
        earlyCorrection(text, correctionCue(live.records?.at(-1)?.text)) ||
        earlyCorrection(item.heard) ||
        /(?:https?|javascript|data|file):|[<>]/iu.test(text) ||
        (!unfinished && !!text.trim() && !policy.safe(text))
      // Providers open the following turn with an empty hypothesis, often
      // on the very same tick as the final. That is not a retraction.
      if (turn.blocked || pending || !text.trim()) {
        if (turn.blocked || pending) captions.clear('withheld')
        else if (final && turn.sent !== undefined) captions.clear('emptyFinal')
        else if (turn.sent && item.replace) {
          // The provider withdrew its draft, not the turn. Forget the old
          // text so a fresh identical packet is no longer a duplicate.
          captions.clear('emptyDraft', turn.token)
          turn.sent = ''
        }
      } else if (!item.checking && (final || text !== turn.sent)) {
        // A provider may repeat the same hypothesis during silence. Don't
        // keep restarting the pause timer or sending it to the projector.
        // Timing stays in the presenter process. Do not forward speaker
        // labels, provider IDs or recognition results to the observer.
        captions.text(text, final, turn.token, turn.sent, {
          startMs: Number.isFinite(item.at) ? item.at * 1000 : item.audioSpan?.startMs,
          endMs: Number.isFinite(item.to) ? item.to * 1000 : item.audioSpan?.endMs,
          ackBoundaryMs: final ? localFrameReceipts.get(item) : undefined,
          speakerAssigned: !!item.speaker,
        })
        turn.sent = text
      }
    }
    if (final && turn === latest) latest = null
    return [...open.values()]
      .map((turn) => turn.text)
      .filter(Boolean)
      .join(' ')
  }
}

export function clockLabel(seconds) {
  const value = Math.max(0, Math.floor(seconds || 0))
  return [...(value >= 3600 ? [Math.floor(value / 3600)] : []), Math.floor(value / 60) % 60, value % 60]
    .map((v) => String(v).padStart(2, '0'))
    .join(':')
}

// Only the presenter sees this hint. It never confirms a person or grants
// a transcript line to the projector, audio service or writer.
function reviewable(row) {
  return !!row?.recorded && !!row.speakerReview && !row.private && !row.withdrawn &&
    !row.partial && !row.draft && !row.provisional && row.final !== false &&
    !row.captionCheck && !row.checking && !hiddenSpeech(row.text) && !!row.text.trim()
}

export function speakerHold(records, recording) {
  if (!records?.length) return null
  let first = -1, count = 0, short = true
  // While speaking, only surface consecutive completed rows at the end.
  // Once stopped, the first unresolved item in the session is actionable.
  for (let i = records.length - 1; i >= 0; i--) {
    if (!reviewable(records[i])) {
      if (recording) break
      continue
    }
    first = i
    count++
    if (records[i].speakerReview !== 'short') short = false
  }
  return count >= (recording ? 2 : 1) ? { first, count, short } : null
}

// Moving to the next line is navigation, never an approval. Keep the original
// object and its text so a later edit cannot redirect a queued click.
export function speakerCheckFrom(session, start) {
  if (!session?.id || session.accountPause || session.speech !== 'whisper-speakers' ||
      !Number.isSafeInteger(start) || start < 0) return null
  for (let first = start; first < (session.records?.length || 0); first++) {
    const row = session.records[first]
    if (!reviewable(row)) continue
    return { first, row, session: session.id, text: row.text, reason: row.speakerReview, speaker: row.speaker }
  }
  return null
}

export function sameSpeakerCheck(session, target) {
  if (!target || session?.accountPause) return false
  const row = session?.records?.[target.first]
  return !!session && session.id === target.session && row === target.row && reviewable(row) &&
    row.text === target.text && row.speakerReview === target.reason && row.speaker === target.speaker
}

export const speakerNotes = Object.freeze({
  short: '语音太短，未编号',
  uncertain: '音色匹配不确定',
  change: '前后音色不同，可能需要拆段',
  restart: '续录后重新编号，请确认发言人',
})

export function speakerReviewLabel(reason, labels = speakerNotes) {
  if (!reason) return ''
  return typeof reason === 'string' && Object.hasOwn(labels, reason)
    ? labels[reason]
    : '请核对这段话的发言人'
}

// A proposed identity stays available in the correction editor. It is not
// a reliable byline for the transcript, clipboard or plain text file.
export function transcriptSpeaker(row) {
  return row.speakerReview ? '发言人待核对' : row.speaker || ''
}

export function transcriptText(records) {
  return records
    .map((r) => [r.to ? r.at + ' – ' + r.to : r.at, transcriptSpeaker(r), r.text].filter(Boolean).join('　'))
    .join('\n\n')
}

// Local embeddings have one worker's lifetime. Avoid silently assigning a new
// voice to an old number after a reconnect, a pause or another file import.
export function speakerSession(records, highWater = 0) {
  for (const row of records) {
    const number = /^发言人(\d+)$/.exec(row.speaker)?.[1]
    if (number && Number.isSafeInteger(+number)) highWater = Math.max(highWater, +number)
  }
  let offset = highWater
  const seen = new Set()
  return {
    restart() {
      offset = highWater
      seen.clear()
    },
    identify(number, review) {
      if (review && (typeof review !== 'string' || !Object.hasOwn(speakerNotes, review))) {
        review = 'uncertain'
      }
      if (number != null && (!Number.isInteger(number) || number < 1 || number > 6)) {
        return { speaker: '', review: 'uncertain', highWater }
      }
      if (!number) return { speaker: '', review, highWater }
      const id = offset + number
      if (!Number.isSafeInteger(id)) return { speaker: '', review: 'uncertain', highWater }
      highWater = Math.max(highWater, id)
      if (offset && !seen.has(id)) review ||= 'restart'
      seen.add(id)
      return { speaker: '发言人' + id, review, highWater }
    },
  }
}
