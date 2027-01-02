import { directFinal } from './spokenSubject.js'
import { spokenExcerpt } from './spokenExcerpt.js'
import { fieldTextLimits } from './outlineText.js'
import { reportPending, reportText } from './reportPolicy.js'
import { denialLead, denialReply, disputed, isQuestion, unreliable } from './statementChecks.js'
import { aside, evidenceScope, quotedScope, unframedAdvice } from './engine/evidence.js'
import { openFragment } from './engine/clauseCoverage.js'
import { change } from './engine/spokenCommands.js'
import { describeAmount } from './engine/spokenValues.js'

// Only the current journal can certify a shorter range. Do not attach
// evidence tokens to the outline, the transcript or a transferable map.
const passages = new WeakMap()
const issued = new WeakMap()
const retained = Symbol('previous literal points')
const framing = /[“”「」『』‘’"？?\n=＝]|谣言|误传|假消息|假设|传言|传闻|否认|辟谣|错误|待定|仅供参考|口误|作废|更正|纠正|修改|撤回|收回|说反|说错|不要|不对|别记|别发|保密|举例|比如|例如|反例|原本|原以为|以为|有人|告诉|据称|据传|听闻|据悉/u

// A previous, open denial cannot introduce more claims just because the
// decoder supplied two sentences at once. Do not inspect a held row.
function openLead(records, index) {
  for (let i = index - 1; i >= Math.max(0, index - 3); i--) {
    const prior = records[i]
    if (reportPending(prior) || !reportText(prior.text)) return true
    if (!aside.test(prior.text.trim())) return denialLead(prior.text)
  }
  return false
}

// Accept only complete, separate sentences. No reconstructed punctuation,
// inferred speaker, concatenated records or word fragments. A pure initial
// hesitation may stay in the transcript without becoming a point itself.
export function finalSentences(session, record, records, index, source) {
  if (!source || (!source[retained] && (source.revision !== 1 || !source.sourceId ||
      source.text !== record.text || !['pass', 'resume'].includes(source.decision?.action) ||
      source.speaker !== (record.speaker || '') || reportPending(source)))) return
  if (!record.recorded || record.imported || record.replayed || record.verifiedShort ||
      record.nameEdited || record.heard || session.corrected || session.summaryReview ||
      session.needsReview || session.showcase || session.spokenEdits?.length || session.judgments?.length ||
      records[index] !== record || !directFinal(record, records, index)) return
  const text = record.text
  if (text.length > 160 || /[\p{N}%％￥¥]|[〇零一二两三四五六七八九十百千万亿]元/u.test(text) ||
      !/[。！!；;]./u.test(text.trim()) ||
      !/[。！!；;]$/u.test(text.trim()) || !reportText(text) || framing.test(text) ||
      change.test(text) || disputed.test(text) || unreliable.test(text) || openLead(records, index)) return
  const sentences = text.split(/[。！!；;]/u).map(s => s.trim()).filter(Boolean)
  if (/^[嗯呃哦啊]{1,3}$/u.test(sentences[0])) sentences.shift()
  if (sentences.length < 2 || sentences.length > 3) return
  for (const line of sentences) {
    const scope = evidenceScope(line)
    // A dated or attributed measure has its own correction history.
    const amount = describeAmount(line)
    if (amount?.attribute || amount?.time || line.length < 5 || line.length > fieldTextLimits.point || !reportText(line) ||
        isQuestion(line) || openFragment(line) || (scope && scope !== 'denial') ||
        denialLead(line) || denialReply(line, { attached: true }) ||
        quotedScope(text, line) || unframedAdvice(record, line, records, index) ||
        text.indexOf(line) !== text.lastIndexOf(line)) return
  }
  const original = spokenExcerpt(record, fieldTextLimits.point, records, index)
  if (!original || original.label || !sentences.some(line => line.includes(original.point))) return
  return sentences
}

// Each complete quote has a unique UTF-16 location, even when the final
// crosses a paragraph boundary. Do not certify ambiguous repeated words.
export function pinSentences(record, source, points) {
  const existing = source[retained]
  if (existing) return existing.size === points.length && points.every(p => existing.has(p))
  const spans = new Map()
  let offset = 0
  for (const point of points) {
    const start = record.text.indexOf(point)
    if (start < offset || start !== record.text.lastIndexOf(point)) return false
    const end = start + point.length
    spans.set(point, { sourceId: source.sourceId, revision: source.revision, start, end })
    offset = end
  }
  passages.set(record, { source, spans })
  return true
}

export function sentenceRef(record, source, point) {
  const proof = passages.get(record)
  if (!proof || proof.source !== source || source.text !== record.text ||
      source.speaker !== (record.speaker || '') || reportPending(record)) return
  const ref = proof.spans.get(point)
  if (ref && ref.sourceId === source.sourceId && ref.revision === source.revision &&
      source.text.slice(ref.start, ref.end) === point) return ref
}

// These version numbers belong to this exact source table, not to a
// heading or to a later row at the same index. Retire a changed row on an
// explicit edit and keep the unchanged receipts through an automatic rebuild.
export function savedSentenceSource(record) {
  return passages.get(record)?.source
}

// An archive has no live journal receipt. Rebuilding after a transcript edit
// may retain only the same unique quotes on the very same unchanged record.
// These tokens cannot certify a new range or authorise any additional words.
export function previousSentences(session) {
  const existing = new Map()
  if (session.writer !== 'excerpt' || session.corrected) return existing
  for (const b of session.outline) {
    if ((!b.from && !b.spokenTopic) || b.points.length !== b.pointSources?.length) continue
    for (const [k, point] of b.points.entries()) {
      const ref = b.pointSources[k], record = session.records[ref]
      if (!Number.isSafeInteger(ref) || !record?.recorded || !session.sources?.[b.label]?.includes(ref) || reportPending(record) ||
          !record.text.includes(point) || record.text.indexOf(point) !== record.text.lastIndexOf(point)) continue
      if (!existing.has(record)) existing.set(record, { [retained]: new Set() })
      existing.get(record)[retained].add(point)
    }
  }
  for (const [row, old] of existing) if (old[retained].size < 2) existing.delete(row)
  return existing
}

export function staleSentence(sources, index, record, row) {
  const bound = sentenceVersion(sources, index)
  if (!bound || (bound[0] === row.sourceId && bound[1] === row.revision)) return false
  // Undo can restore the exact original row at a new revision. Do not reuse
  // the old local offsets, even though the whole quotation is supported.
  const prior = savedSentenceSource(record)
  return !prior || prior.sourceId !== row.sourceId || prior.text !== row.text || prior.speaker !== row.speaker
}

export function rememberSentences(before, after, record, index) {
  if (!after || after === before) return
  const prior = issued.get(before)
  const source = savedSentenceSource(record)
  if (source) issued.set(after, new Map(prior).set(index, [source.sourceId, source.revision]))
  else if (prior) issued.set(after, prior)
}

export function sentenceVersion(sources, index) {
  return issued.get(sources)?.get(index)
}

export function revisedSentences(before, after, index) {
  const old = issued.get(before)
  if (!old?.has(index)) return after
  const keep = new Map(old)
  keep.delete(index)
  const next = { ...after }
  if (keep.size) issued.set(next, keep)
  return next
}
