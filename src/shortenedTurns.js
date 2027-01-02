import { localFrameReceipts } from './captionTiming.js'
import { earlyCorrection, correctionCue } from './engine/spokenCommands.js'
import { privateHint } from './terms.js'
import { noRecordInReadings, withholdScreen } from './withdrawal.js'

const size = (text) => Array.from(text.replace(/[^\p{L}\p{N}]/gu, '')).length
const frame = (seconds) =>
  Number.isFinite(seconds) && seconds >= 0 && Number.isSafeInteger(seconds * 10) ? seconds * 10 : -1

function retracted(text) {
  return (
    typeof text === 'string' &&
    text &&
    (correctionCue(text) ||
      earlyCorrection(text) ||
      /撤回|收回|改口|说错了|讲错了|说反了|作废|取消展示|删掉/u.test(text.replace(/[\s\p{Cf}]/gu, '')))
  )
}

function usable(item, text) {
  return (
    typeof text === 'string' &&
    text.trim() &&
    text.length <= 1024 &&
    !/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(text) &&
    !item.lowConfidence &&
    !item.hidden &&
    !item.withheld &&
    !item.held &&
    !item.uncertainText &&
    !item.screenPending &&
    !item.screenDrained &&
    item.screenNext == null &&
    !item.heard &&
    !item.repair &&
    !item.gapRestored &&
    !item.gapReview &&
    !item.reviewReason &&
    !item.warning &&
    !withholdScreen(text) &&
    !noRecordInReadings(text) &&
    !privateHint(text) &&
    (!/\s/u.test(text) || !privateHint(text.replace(/\s/gu, ''))) &&
    !retracted(text)
  )
}

// A last-minute shrink is a reason to compare two existing readings after
// stop. Nothing here can create, substitute, publish or suppress a final.
// Keep only frame numbers and lengths while each draft is still in flight.
export function shortenedTurns(id, speech, withheld) {
  const turns = new Map(),
    ordinary = new WeakSet(),
    checks = []
  let pending = new WeakMap(),
    confirmed = new WeakMap(),
    barrier = 0
  let epoch,
    disabled = false,
    closed = -1,
    recordCount,
    reviewCount

  function observe(item, current) {
    if (disabled) return
    epoch ??= current
    if (
      epoch !== current ||
      item.restart ||
      item.reconnecting ||
      item.error ||
      item.checkProjection ||
      item.vocabularyBoundary ||
      item.limit
    ) {
      disabled = true
      turns.clear()
      return
    }
    const final = Object.hasOwn(item, 'final')
    if (!final && !Object.hasOwn(item, 'partial')) return
    const seq =
      typeof item.id === 'string' && /^local-(?:0|[1-9]\d{0,8})$/u.test(item.id) ? Number(item.id.slice(6)) : -1
    if (seq <= closed) {
      if (final) disabled = true
      return
    }
    const point = frame(item.at)
    const turn = turns.get(seq)
    if (!final) {
      if (
        withheld(item) ||
        item.replace !== true ||
        point < 0 ||
        (turn && point <= turn.last) ||
        !usable(item, item.partial)
      ) {
        turns.delete(seq)
        return
      }
      turns.set(seq, {
        start: turn?.start ?? point,
        last: point,
        previous: Math.max(turn?.previous ?? 0, turn?.count ?? 0),
        count: size(item.partial),
      })
      if (turns.size > 32) turns.delete(turns.keys().next().value)
      return
    }
    closed = seq
    turns.delete(seq)
    const end = item.ack
    if (
      item.private ||
      item.withdrawn ||
      item.screenNext != null ||
      retracted(item.final) ||
      retracted(item.heard)
    ) {
      // A later withdrawal closes prior comparisons. Only a fresh, wholly
      // subsequent review can cover the next independently recorded line.
      turns.clear()
      pending = new WeakMap()
      confirmed = new WeakMap()
      if (!Number.isSafeInteger(end) || end < barrier || point < 0 || end <= point) disabled = true
      else barrier = end
      return
    }
    // A preview timestamp is a sample point, never an utterance start.
    // Single-voice input has no end label. Use its actual client receipt.
    if (
      !turn ||
      item.partial ||
      item.review ||
      withheld(item) ||
      point < barrier ||
      !Number.isSafeInteger(end) ||
      end - point < 60 ||
      turn.start < point ||
      turn.last > end ||
      (item.to != null && frame(item.to) !== end) ||
      (speech === 'whisper' ? localFrameReceipts.get(item) !== end * 100 : frame(item.to) !== end) ||
      !usable(item, item.final)
    )
      return
    const length = size(item.final)
    const both = Math.min(turn.previous, turn.count)
    if (length >= 12 && length + 14 <= both && length * 100 < both * 65)
      pending.set(item, { at: item.at, to: end / 10, shortened: true })
  }

  const allowed = (session, current) =>
    !disabled &&
    epoch === current &&
    id &&
    session?.id === id &&
    session.review &&
    session.speech === speech &&
    !session.accountPause &&
    Array.isArray(session.records) &&
    Array.isArray(session.reviews)
  const eligible = (row) =>
    row && !row.partial && row.final !== false && !withheld(row) && usable(row, row.text)
  return {
    observe,
    bindRecord(item, row, current) {
      const ticket = pending.get(item)
      pending.delete(item)
      if (ticket && epoch === current && row?.recorded && row.text === item.final && eligible(row))
        confirmed.set(row, ticket)
    },
    bindReview(item, row) {
      if (!item.gapReview && !item.warning && !item.reviewReason && !withheld(item)) ordinary.add(row)
    },
    finish(session, current, spans, notices) {
      turns.clear()
      if (!allowed(session, current)) return
      const { records, reviews } = session
      recordCount = records.length
      reviewCount = reviews.length
      records.forEach((row, recordIndex) => {
        const ticket = confirmed.get(row)
        if (!ticket || !eligible(row) || notices.some((n) => n.at < ticket.to && n.to > ticket.at)) return
        if (records.indexOf(row) !== records.lastIndexOf(row)) return
        const covered = []
        reviews.forEach((reading, index) => {
          const span = spans.get(reading)
          if (span && span.at <= ticket.at && span.to >= ticket.to) covered.push(index)
        })
        if (covered.length !== 1) return
        const index = covered[0],
          reading = reviews[index]
        const span = spans.get(reading)
        if (!ordinary.has(reading) || !eligible(reading) || frame(span.at) < barrier || frame(span.to) < 0) return
        const refs = new WeakSet([records, reviews, row, reading])
        checks.push({ ticket, recordIndex, index, refs })
      })
    },
    // Only a committed local view may retire a ticket. A speculative render
    // or an unrelated call from the empty-final editor has no such effect.
    checkRecords(session, current) {
      if (!checks.length) return
      const shown = this.visible(session, current, session?.reviews)
      for (let i = checks.length - 1; i >= 0; i--) if (!shown?.has(checks[i].ticket)) checks.splice(i, 1)
    },
    visible(session, current, rows) {
      if (
        !checks.length ||
        !allowed(session, current) ||
        session.reviews !== rows ||
        session.records.length !== recordCount ||
        rows.length !== reviewCount
      )
        return
      const hits = new Map()
      const { records } = session
      for (const { ticket, recordIndex, index, refs } of checks) {
        const row = records[recordIndex],
          reading = rows[index]
        if (
          refs.has(records) &&
          refs.has(rows) &&
          refs.has(row) &&
          refs.has(reading) &&
          confirmed.get(row) === ticket &&
          row.recorded &&
          eligible(row) &&
          eligible(reading)
        )
          hits.set(ticket, { recordIndex, index })
      }
      return hits
    },
  }
}
