import { shortenedTurns } from './shortenedTurns.js'
import { clockLabel } from './listen.js'
import { hiddenSpeech } from './speechRelations.js'
import { explicitRemoval, noRecordInReadings, withholdScreen } from './withdrawal.js'

export const noTextNotice = '这段没有形成定稿。'

export const conflictNotice = '两次听写不一致，这段没有上屏。'

export function gapNotice(gap) {
  if (gap.shortened) return '定稿比多次临时听写短，请核对是否完整。'
  if (gap.conflict) return conflictNotice
  return gap.hadDraft ? '这段有临时听写，未能定稿。' : noTextNotice
}

// Only a server-confirmed disagreement can become a separate ticket.
// Ordinary re-listens may cover neighbouring remarks or have no final.
// Never derive an explanation from the wording of a translated notice.
const contested = item => item.reviewReason === 'conflict' && item.gapReview === true &&
  retainReview(item) && !hiddenSpeech(item.review) && !explicitRemoval.test(item.review.trim())

// An utterance and its long re-listen use the same input clock. Never
// reconstruct sub-second boundaries from the rounded labels in the archive.
function interval({ at, to }) {
  if (!Number.isFinite(at) || !Number.isFinite(to) || at < 0 || to <= at ||
      !Number.isSafeInteger(Math.round(to * 1000))) return
  return { at, to }
}
const withheld = item => item.private || item.withdrawn || item.replayed || item.speakerReview ||
  item.cancelled || item.canceled || item.omittedReview || item.imported ||
  item.captionCheck || item.provisional || item.draft || item.checking

export function retainReview(item) {
  return !!(typeof item.review === 'string' && item.review.trim() && !item.omittedReview &&
    !item.cancelled && !item.canceled && !item.withdrawn && !item.private && !noRecordInReadings(item.review))
}

// The local decoder can offer two readings of the same interval.
// No splitting a paragraph, joining alternatives or picking a winner.
// Only the exact jump target can enable actions on an individual reading.
export function shortReading(row) {
  if (row?.gapReview !== true || withheld(row) || typeof row.text !== 'string' ||
      !row.text.trim() || /[\r\n]/u.test(row.text) || row.final === false || row.partial ||
      withholdScreen(row.text) || hiddenSpeech(row.text) || noRecordInReadings(row.text) ||
      explicitRemoval.test(row.text.trim()) || /撤回|收回|删掉|取消展示/u.test(row.text)) return
  return row.text
}

export function alternativeReadings(row) {
  if (row?.gapReview !== true || withheld(row) || typeof row.text !== 'string') return
  const lines = row.text.split(/\r?\n/u)
  if (lines.length !== 2 || lines[0].trim() === lines[1].trim() || lines.some(line =>
    !line.trim() || withholdScreen(line) || hiddenSpeech(line) || noRecordInReadings(line) || explicitRemoval.test(line.trim()))) return
  return lines
}

// Owned by one capture in the presenter. Only numerical boundaries and
// object identities survive. No text copy, audio, drafts or new archive data.
export function captureReview({ speech, review, elapsed = 0, id }, live = true) {
  const local = live && (speech === 'whisper' || speech === 'whisper-speakers')
  const shorter = local && review && id ? shortenedTurns(id, speech, withheld) : null
  function gapRange(item) {
    if (!local || withheld(item)) return
    const range = interval(item)
    if (!range) return
    if (review && contested(item)) return { ...range, conflict: true }
    if (item.emptyFinal === true) return item.hadDraft === true ? { ...range, hadDraft: true } : range
  }
  const stamp = seconds => {
    const tenths = Math.round((elapsed + seconds) * 10)
    return clockLabel(tenths / 10) + '.' + tenths % 10
  }
  let spans = new WeakMap(), notices = [], ended = false, failed = false, spoken = false
  return {
    get spoken() { return spoken },
    get ended() { return ended },
    gapRange,
    observe(item, epoch) {
      if (ended || !live) return false
      shorter?.observe(item, epoch)
      if (item.reconnecting || item.restart) {
        const changed = notices.length > 0
        spans = new WeakMap()
        notices = []
        return changed
      }
      const before = spoken
      spoken ||= !!(item.emptyFinal || item.partial?.trim?.() || item.final?.trim?.())
      const range = gapRange(item)
      const old = range && notices.find(s => s.at === range.at && s.to === range.to)
      if (range?.conflict && old && !old.conflict) {
        // A private, independently checked candidate supersedes the
        // generic silence notice without adding a second navigation stop.
        notices[notices.indexOf(old)] = range
        return true
      }
      if (range && !old) {
        notices.push(range)
        notices.sort((a, b) => a.to - b.to || a.at - b.at)
        return true
      }
      return before !== spoken
    },
    bind(item, row) {
      if (!local || !review || ended || !retainReview(item) || withheld(item) ||
          !row || row.text !== item.review || hiddenSpeech(row.text) || explicitRemoval.test(row.text.trim()) || /撤回|收回|删掉|取消展示/u.test(row.text)) return
      const range = interval(item)
      if (!range) return
      // A short re-listen has no dispute warning. A restriction, a long
      // paragraph or an arbitrary matching time cannot authorize a shortcut.
      if (contested(item)) range.conflict = true
      else if (item.gapReview === true && !item.warning && !item.reviewReason &&
          range.to - range.at < 6 && shortReading(row)) range.short = true
      shorter?.bindReview(item, row)
      spans.set(row, range)
    },
    bindRecord(item, row, epoch) {
      if (!ended) shorter?.bindRecord(item, row, epoch)
    },
    finish(error, session, epoch) {
      if (ended) return
      ended = true
      failed = !!error
      if (failed) spans = new WeakMap()
      else shorter?.finish(session, epoch, spans, notices)
    },
    checkRecords(session, epoch) {
      if (ended && !failed) shorter?.checkRecords(session, epoch)
    },
    find(rows = [], selected, session, epoch) {
      const matches = ended && !failed && shorter?.visible(session, epoch, rows)
      const gaps = matches?.size
        ? [...notices, ...matches.keys()].sort((a, b) => a.to - b.to || a.at - b.at)
        : notices
      if (!gaps.length) return null
      // An unresolved spoken passage is more useful than the most recent
      // silence warning. A speaker's explicit selection always wins.
      const preferred = gaps.includes(selected) ? selected : gaps.findLast(s => s.conflict)
      let ticket = preferred
      if (!ticket && review && ended && !failed && Array.isArray(rows)) {
        // Tail silence should never hide an earlier recoverable sentence.
        // Keep exact input times here. An archive's rounded labels are not IDs.
        const bounds = new Set()
        for (const row of rows) {
          const span = spans.get(row)
          if (span?.short && shortReading(row)) bounds.add(span.at + '/' + span.to)
        }
        ticket = gaps.findLast(s => bounds.has(s.at + '/' + s.to))
      }
      // Keep an unresolved spoken passage reachable even if its exact
      // re-listen was unavailable and the session ended on a quiet gap.
      ticket ??= gaps.findLast(s => s.hadDraft) ?? gaps.findLast(s => s.shortened) ?? gaps.at(-1)
      const which = gaps.indexOf(ticket)
      const result = {
        ticket, previous: gaps[which - 1], next: gaps[which + 1], count: gaps.length, number: which + 1,
        time: stamp(ticket.at) + '–' + stamp(ticket.to),
        ...(ticket.conflict ? {conflict:true} : {}),
        ...(ticket.hadDraft && { hadDraft: true }),
      }
      if (ticket.shortened) {
        const hit = matches.get(ticket)
        const { at, to } = spans.get(rows[hit.index])
        return { ...result, ...hit, shortened: true, reviewTime: stamp(at) + '–' + stamp(to),
          status: at === ticket.at && to === ticket.to ? 'exact' : 'group' }
      }
      if (!review) return { ...result, status: 'disabled' }
      if (!ended) return { ...result, status: 'waiting' }
      if (failed) return { ...result, status: 'interrupted' }
      if (!Array.isArray(rows)) return { ...result, status: 'missing' }
      const exact = [], groups = []
      rows.forEach((row, index) => {
        const span = spans.get(row)
        if (!span || span.at > ticket.at || span.to < ticket.to || withheld(row) ||
            typeof row.text !== 'string' || !row.text.trim() || hiddenSpeech(row.text) ||
            explicitRemoval.test(row.text.trim()) || (span.short && !shortReading(row))) return
        // Never point a disputed sentence at the group review or at a
        // different decoding which happens to share its timestamps.
        if (ticket.conflict && (!span.conflict || span.at!==ticket.at || span.to!==ticket.to)) return
        if (span.at === ticket.at && span.to === ticket.to) exact.push(index)
        else groups.push(index)
      })
      const candidates = exact.length ? exact : groups
      if (candidates.length !== 1)
        return { ...result, status: candidates.length ? 'ambiguous' : 'missing' }
      const index = candidates[0]
      const { at, to, short } = spans.get(rows[index])
      return {
        ...result, index, reviewTime: stamp(at) + '–' + stamp(to),
        status: exact.length ? 'exact' : 'group',
        ...(short && exact.length && !ticket.conflict ? { short: true } : {}),
      }
    },
  }
}
