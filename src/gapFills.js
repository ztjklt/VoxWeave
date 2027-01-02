import { alternativeReadings, shortReading } from './captureReview.js'
import { correctionCue, earlyCorrection } from './engine/spokenCommands.js'
import { privateHint } from './terms.js'
import { explicitRemoval, noRecordInReadings, withholdScreen } from './withdrawal.js'

function revoked(text) {
  return (
    typeof text === 'string' &&
    text &&
    (explicitRemoval.test(text.trim()) ||
      noRecordInReadings(text) ||
      withholdScreen(text) ||
      correctionCue(text) ||
      earlyCorrection(text) ||
      /撤回|收回|改口|说错了|讲错了|说反了|作废|取消展示|删掉/u.test(text.replace(/[\s\p{Cf}]/gu, '')))
  )
}

export function fillText(text) {
  return (
    typeof text === 'string' &&
    !!text.trim() &&
    text.length <= 512 &&
    !/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(text) &&
    !privateHint(text) &&
    !privateHint(text.replace(/\s/gu, '')) &&
    !revoked(text)
  )
}

// An insertion belongs to one empty final, not to a rounded time label or
// any adjacent speaker. The official records and their indices never move.
// Nothing in this closure is stored in the session, journal or archive.
export function gapFills(input) {
  const positions = new Map(),
    notes = new Map()
  let scope,
    pending,
    closed = false,
    version = 0
  const key = (at, to) => at + '/' + to
  function clear() {
    scope = pending = undefined
    positions.clear()
    notes.clear()
    closed = true
  }
  function observe(item, position, epoch) {
    if (closed || scope) return
    // A reconnect shifts the receipt clock. Never reconstruct its offset.
    if (item.reconnecting || item.restart || item.error || item.checkProjection) return clear()
    if (!Object.hasOwn(item, 'final')) return
    if (
      item.private ||
      item.withdrawn ||
      item.replayed ||
      item.screenNext ||
      revoked(item.final) ||
      revoked(item.heard)
    ) {
      positions.clear()
      return
    }
    // A later undecided byline disqualifies that turn alone. An earlier
    // empty final must never acquire (or depend on) the next voice's ID.
    if (item.speakerReview || item.captionCheck || item.checking) return
    const { at, ack } = item
    if (
      !Number.isSafeInteger(position) ||
      position < 0 ||
      !Number.isSafeInteger(ack) ||
      !Number.isFinite(at) ||
      at < 0 ||
      at >= ack / 10 ||
      Math.round(at * 10) / 10 !== at ||
      (item.to != null && item.to !== ack / 10)
    )
      return
    const id = key(at, ack / 10)
    if (positions.has(id)) positions.set(id, null)
    else if (item.final === '') positions.set(id, { position, epoch })
  }
  function finish(session, epoch, error) {
    if (closed || scope) return
    if (
      error ||
      !input.ended ||
      !session?.review ||
      !['whisper', 'whisper-speakers'].includes(session.speech) ||
      session.accountPause ||
      !Array.isArray(session.reviews) ||
      !positions.size
    )
      return clear()
    const { id, speech, records, reviews, hints } = session
    scope = { id, speech, records, reviews, hints, epoch, rows: records.slice(), count: reviews.length }
  }
  function current(session, epoch) {
    return (
      !!scope &&
      scope.epoch === epoch &&
      scope.id === session?.id &&
      session.review &&
      scope.speech === session.speech &&
      !session.accountPause &&
      scope.hints === session.hints &&
      scope.records === session.records &&
      scope.rows.length === session.records.length &&
      scope.rows.every((row, i) => row === session.records[i]) &&
      scope.reviews === session.reviews &&
      scope.count === session.reviews.length &&
      [...notes.values()].every(
        ({ row, index, source, short }) =>
          row === session.reviews[index] &&
          row.text === source &&
          (short ? shortReading(row) : alternativeReadings(row)),
      )
    )
  }
  function resolve(session, epoch, visit, which) {
    if (!current(session, epoch) || !visit?.ticket || ![0, 1].includes(which)) return
    const hit = input.find(session.reviews, visit.ticket)
    if (!hit || hit.ticket !== visit.ticket || hit.status !== 'exact' || (!hit.short && !hit.conflict)) return
    const place = positions.get(key(hit.ticket.at, hit.ticket.to))
    if (!place || place.epoch !== epoch || place.position > session.records.length) return
    const row = session.reviews[hit.index]
    const options = hit.short ? [shortReading(row)] : alternativeReadings(row)
    if (!options?.[which] || !options.every(fillText)) return
    return {
      position: place.position,
      row,
      index: hit.index,
      short: hit.short,
      text: options[which],
      time: hit.time,
    }
  }
  return {
    observe,
    finish,
    clear,
    check(session, epoch) {
      if (scope && !current(session, epoch)) clear()
    },
    canEdit: (session, epoch, visit) => !!resolve(session, epoch, visit, 0),
    open(session, epoch, visit, which) {
      pending = undefined
      const found = resolve(session, epoch, visit, which)
      if (!found) return
      const edit = Object.freeze({ text: found.text, which })
      pending = { edit, visit, row: found.row, source: found.row.text }
      return edit
    },
    commit(session, epoch, visit, edit, value) {
      if (!edit || edit !== pending?.edit || visit !== pending.visit || !fillText(value)) return
      const found = resolve(session, epoch, visit, edit.which)
      const approved = pending
      pending = undefined
      if (!found || found.row !== approved.row || found.row.text !== approved.source) return
      const note = Object.freeze({
        version: ++version,
        position: found.position,
        time: found.time,
        text: value.trim(),
      })
      notes.set(visit.ticket, {
        note,
        row: found.row,
        index: found.index,
        short: found.short,
        source: found.row.text,
      })
      return note
    },
    undo(session, epoch, note) {
      if (!current(session, epoch)) return false
      for (const [ticket, latest] of notes)
        if (note === latest.note) {
          pending = undefined
          return notes.delete(ticket)
        }
      return false
    },
    read(session, epoch) {
      if (!current(session, epoch)) return []
      return [...notes].sort(([a], [b]) => a.at - b.at || a.to - b.to).map(([, entry]) => entry.note)
    },
  }
}
