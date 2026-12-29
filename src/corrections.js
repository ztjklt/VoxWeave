import { collect } from './live.js'
import { pastedExcerpts, sourceRows } from './launch.js'
import { interviewRows } from './interview.js'
import { literalTurn } from './topicFlow.js'
import { explicitRemoval } from './withdrawal.js'
import { outlineCorrection, correctedOutline } from './outlineCorrection.js'
import { unframedAdvice } from './engine/evidence.js'

// Convert explicit pasted speaker prefixes once. Don't reinterpret a hand-written
// heading as a person's name, or strip whitespace from a previous split.
export function transcriptRows(records) {
  return records.map((r) => {
    if (r.at || r.speaker) return r
    const [{ at, speaker, text }] = interviewRows([r])
    return speaker ? { ...r, at, speaker, text } : r
  })
}

// Replaying a sample appends rows, so unchanged objects can retain their
// evidence. The same words can have a new review, scope or end time.
export function rehearsalRows(previous, records) {
  return transcriptRows(records).map((row, index) => {
    const old = previous[index]
    if (!old || old === row) return row
    const keys = Object.keys(row)
    return keys.length === Object.keys(old).length &&
      keys.every((key) => Object.hasOwn(old, key) && Object.is(old[key], row[key])) ? old : row
  })
}

export function splitAt(text, offset) {
  if (!Number.isInteger(offset) || offset <= 0 || offset >= text.length) return null
  // The DOM caret counts UTF-16 units. Never cut a surrogate pair.
  if (/[\uD800-\uDBFF]/.test(text[offset - 1])) return null
  const first = text.slice(0, offset),
    second = text.slice(offset)
  return first.trim() && second.trim() ? { text: first, second } : null
}

// A manual rearrangement must not erase the links of untouched points,
// or pass a moved/deleted point's evidence to a newly written one.
export function retainPointSources(list, outline) {
  const unique = new Map()
  for (const item of outline) unique.set(item.label, unique.has(item.label) ? null : item)
  return list.map((b) => {
    const old = unique.get(b.label)
    if (!Array.isArray(old?.pointSources)) return b
    if (b.points.length === old.points.length && b.points.every((p, i) => p === old.points[i])) return old
    const pointSources = b.points.map((point) => {
      const i = old.points.indexOf(point)
      return i >= 0 && old.points.lastIndexOf(point) === i ? (old.pointSources[i] ?? null) : null
    })
    return { ...b, pointSources, ...(old.from && { from: old.from }) }
  })
}

function shift(ids, index, split) {
  if (!split) return ids
  return ids.flatMap((i) => (i === index ? [i, i + 1] : [i > index ? i + 1 : i]))
}

// Rebuild a recording with the same grouping as live capture. Keep the source
// row for each excerpt even if the same phrase occurs in another turn.
export function appendExcerpt(outline, sources, record, index, records) {
  if (
    record.recorded &&
    !record.partial &&
    record.final !== false &&
    !record.draft &&
    !record.speakerReview &&
    !record.private &&
    !record.withdrawn &&
    explicitRemoval.test(record.text.trim())
  ) {
    // screenSources still owns redaction. Close the old group so its blocked
    // source cannot also suppress the next, unrelated public sentence.
    const previous = outline.at(-1)
    const closed =
      previous && !previous.excerptClosed
        ? [...outline.slice(0, -1), { ...previous, excerptClosed: true }]
        : outline
    return { outline: closed, sources, active: -1 }
  }
  const next = collect(outline, record, records, index)
  const last = next.at(-1)
  if (!last || (next.length === outline.length && last.points.length === outline.at(-1).points.length))
    return { outline, sources, active: -1 }
  // Pin each recorded excerpt to its own final even when a later turn repeats
  // an earlier phrase. Never infer ownership for legacy points during append.
  if (record.recorded && Number.isSafeInteger(index)) {
    last.pointSources = last.points.map((_, i) =>
      i === last.points.length - 1 ? index : (last.pointSources?.[i] ?? null),
    )
  }
  const ids = sources?.[last.label] || []
  return { outline: next, sources: { ...sources, [last.label]: [...ids, index] } }
}

function excerpts(session, records, changedText) {
  if (session.speech === 'local') {
    // Adding names to a structured paste must not turn its headings into dialogue.
    if (!changedText)
      return { outline: session.outline, sources: session.sources ?? sourceRows(session.outline, records) }
    const structured = session.outline.length && session.outline.every((b) => !b.from)
    return pastedExcerpts(structured ? records.map(({ text }) => ({ text })) : records)
  }
  let result = { outline: [], sources: {} }
  records.forEach((record, i) => {
    const next = literalTurn({ ...result, records, writer: 'excerpt' }, record, i)
    result = next
      ? { outline: next.outline, sources: next.sources }
      : appendExcerpt(result.outline, result.sources, record, i, records)
  })
  return result
}

// A change in who is speaking or quoting can also change the decision for
// a following final. Only rebuild automatic excerpts, never a checked edit.
function framingChanged(session, records, draft) {
  if (session.writer !== 'excerpt' || session.speech === 'local' || session.corrected ||
      draft.checked || Object.keys(draft.overrides || {}).length) return false
  for (let i = draft.index; i <= draft.index + 3 && i < records.length; i++) {
    const old = session.records[i], next = records[i]
    if (!old?.recorded || !next?.recorded) continue
    if (unframedAdvice(old, old.text, session.records, i) !==
        unframedAdvice(next, next.text, records, i)) return true
  }
  return false
}

export function correctionPatch(session, draft) {
  const { index, text, second, all } = draft
  const records = transcriptRows(session.records)
  const original = records[index]
  if (!original) throw Error('原文已变化，请重新选择这段发言')
  const speaker = draft.speaker.trim()
  const split = typeof second === 'string'
  const nextSpeaker = draft.nextSpeaker?.trim()
  if (!text.trim() || (split && !second.trim())) throw Error('发言内容不能为空')
  if (split && (!speaker || !nextSpeaker || speaker === nextSpeaker)) throw Error('请填写两位不同的发言人')
  if (all && (!original.speaker || !speaker)) throw Error('整场改名需要原名和新名字')
  if (all) {
    records.forEach((r, i) => {
      if (r.speaker === original.speaker) records[i] = { ...r, speaker }
    })
  }
  // The two turns share the recording's original time span. Never invent a
  // second timestamp from character counts or change unrelated record fields.
  records[index] = { ...original, speaker, text }
  if (split) records.splice(index + 1, 0, { ...original, speaker: nextSpeaker, text: second })
  const patch = {
    records,
    aiReport: undefined,
    ...(split || original.text !== text
      ? { semanticEvents: undefined, acceptedEvents: undefined, dismissedEvents: undefined }
      : {}),
    pendingBatches: (session.pendingBatches || []).map((batch) => shift(batch, index, split)),
  }
  const plan = outlineCorrection(session, draft)
  const linked = correctedOutline(session, draft, plan)
  if (linked && !framingChanged(session, records, draft)) {
    // Record, summary and provenance advance in one version. An earlier,
    // unrelated review must not be approved by this edit.
    return { ...patch, ...linked, needsReview: !!session.needsReview }
  }
  if (session.writer === 'excerpt' && !session.corrected) {
    const next = excerpts(session, records, split || original.text !== text)
    // A serial number can move after splitting a recording. Follow the source
    // row for explicitly placed pictures, including an explicit removal.
    if (session.speech !== 'local' && session.photos) {
      const photos = {}
      for (const [label, photo] of Object.entries(session.photos)) {
        const row = session.sources?.[label]?.[0]
        const target =
          row == null
            ? null
            : Object.keys(next.sources).find((key) =>
                next.sources[key].includes(split && row > index ? row + 1 : row),
              )
        photos[target || label] = photo
      }
      patch.photos = photos
    }
    return { ...patch, ...next }
  }
  // These links describe the input batch, not a verbatim quote. stageView
  // checks the current text again before showing a speaker beside a quote.
  const sources = Object.fromEntries(
    Object.entries(session.sources || {}).map(([key, ids]) => [key, shift(ids, index, split)]),
  )
  const remap =
    (split || original.text !== text) && session.outline.some((b) => Array.isArray(b.pointSources))
  const outline = !remap
    ? session.outline
    : session.outline.map((b) => {
        if (!Array.isArray(b.pointSources)) return b
        // The original wording no longer identifies a half after a split.
        return {
          ...b,
          pointSources: b.pointSources.map((i) => (i === index ? null : split && i > index ? i + 1 : i)),
        }
      })
  return { ...patch, outline, sources, needsReview: !!session.outline.length }
}

export function correctionUndo(session) {
  const {
    records,
    sources,
    outline,
    page,
    needsReview,
    aiReport,
    photos,
    pendingBatches,
    semanticEvents,
    acceptedEvents,
    dismissedEvents,
  } = session
  return {
    records,
    sources,
    outline,
    page,
    needsReview,
    aiReport,
    photos,
    pendingBatches,
    semanticEvents,
    acceptedEvents,
    dismissedEvents,
  }
}

// Literal, case-insensitive search. Map normalized text back to DOM offsets so
// full-width letters and emoji are highlighted without rewriting the original.
export function matchRanges(text, query) {
  const needle = query.trim().normalize('NFKC').toLowerCase()
  if (!needle) return []
  const offsets = []
  let value = '',
    pos = 0
  for (const char of text) {
    const folded = char.normalize('NFKC').toLowerCase()
    for (let i = 0; i < folded.length; i++) offsets.push(pos)
    pos += char.length
    value += folded
  }
  const ranges = []
  for (let at = value.indexOf(needle); at !== -1; at = value.indexOf(needle, at + needle.length)) {
    const last = offsets[at + needle.length - 1]
    const end = last + (text.codePointAt(last) > 0xffff ? 2 : 1)
    if (offsets[at] >= (ranges.at(-1)?.[1] ?? 0)) ranges.push([offsets[at], end])
  }
  return ranges
}

// Never pass a filtered array index to an edit, source link or undo operation.
export function reviewMatches(rows, { query = '', speaker = null, pending = false } = {}) {
  return rows.flatMap((row, index) => {
    if (speaker !== null && (row.speaker || '') !== speaker) return []
    if (pending && !row.speakerReview) return []
    const ranges = matchRanges(row.text, query)
    if (query.trim() && !ranges.length) return []
    return [{ index, ranges }]
  })
}
