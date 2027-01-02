import { documentLineMatches } from './documentTotal.js'
import { introducedScope } from './documentWords.js'
import { disavowedTurn, evidenceScope, quotedScope } from './transcript.js'
import { disputed, isQuestion, unreliable } from '../statementChecks.js'
import { candidate, describeAmount, sameFact } from './spokenValues.js'

// The local writer may display just one complete sentence of a long final.
// Only prove a literal, unique statement on its own. Never pass the omitted
// words to the painter, or let the cut remove another amount or its context.
export function receiptSentence(live, row, text, ref) {
  const source = row.text
  if (live.writer !== 'excerpt' || !live.records[row.order]?.recorded || live.corrected ||
      !text || typeof row.speaker !== 'string' || !row.speaker.trim() ||
      !/第[一二两三四五六七八九十\d]+笔/u.test(text)) return false
  const start = source.indexOf(text)
  const end = start + text.length
  if (start < ref.start || end > ref.end || start !== source.lastIndexOf(text)) return false
  const before = source.slice(0, start).trimEnd()
  const after = source.slice(end).trimStart()
  const stop = /[。！!；;]$/u
  if ((before && !stop.test(before)) || (after && !stop.test(text) && !/^[。！!；;]/u.test(after))) return false
  const outside = before + ' ' + after
  const competing = /[元块笔¥￥$]|账单|收据|发票|小票|订单|退[单款]|另[外一]|换[一了]|别人|他人/u
  const quoted = /举例|例子|示范|比方|例如|听(?:人|朋友|别人|同事)?说|照着念|念一段|模仿|假想|假定|比如/u
  if (competing.test(outside) || quoted.test(source)) return false
  return !/[“”「」『』"？?]|作废|收回|有待|不对|纠正|改为|改成|待定|不算数/u.test(source) &&
    !unreliable.test(source) && !disputed.test(source) && !isQuestion(source) &&
    !evidenceScope(source) && !quotedScope(source, text) &&
    !introducedScope(live.records, row.order) && !disavowedTurn(live.records, row.order)
}

// A price may have been given again in a complete list of product names.
// Project that list without the superseded prices. Never rewrite the
// recorded speech, infer this mapping from a new price, or persist it.
export function receiptChanges(live, rows, blocked) {
  const edits = new Map(), captions = new Map()
  if (!Array.isArray(live.spokenEdits) || !live.spokenEdits.length ||
      live.needsReview || live.summaryReview || live.writer !== 'excerpt') return { edits, captions }
  const exact = (ref, id, version) => !blocked.has(ref) && rows[ref]?.sourceId === id &&
    rows[ref]?.revision === version && rows[ref]?.text === live.records[ref]?.text &&
    (rows[ref]?.speaker || '') === (live.records[ref]?.speaker || '')
  const published = (ref, text) => live.outline.some(b =>
    b.points.some((p, i) => b.pointSources?.[i] === ref && p === text))
  for (const e of live.spokenEdits) {
    if (e?.kind !== 'value' || e.editSession !== live.id || e.manual || e.leadRef != null ||
        e.unit !== '元' || typeof e.subject !== 'string' || !/^第[一二两三四五六七八九十百\d]+笔$/u.test(e.subject) ||
        typeof e.before !== 'string' || typeof e.after !== 'string' || typeof e.quote !== 'string' ||
        !Number.isSafeInteger(e.at) || !Number.isSafeInteger(e.priorRef) || e.at <= e.priorRef ||
        !exact(e.at, e.sourceId, e.revision) || !exact(e.priorRef, e.priorSourceId, e.priorRevision) ||
        !published(e.at, e.after) || e.before !== rows[e.priorRef].text.trim().replace(/[。.]$/u, '') ||
        e.quote !== rows[e.at].text.trim().replace(/[。.]$/u, '')) continue
    const input = candidate(e.quote, false)
    const old = describeAmount(e.before, true), updated = describeAmount(e.after, true)
    const detail = {}
    if (!input || input.name !== e.subject || input.q.unit !== e.unit || input.q.value !== e.value ||
        !old || !updated || !sameFact(old, updated) || old.subject !== e.subject || old.unit !== e.unit ||
        old.value !== e.oldValue || updated.value !== e.value ||
        documentLineMatches(live.records, e.at, e.subject, e.unit, blocked, detail) !== true) continue
    edits.set(e.at, { origin:e.priorRef, text:e.after })
    const ref = detail.labelRef
    if (!detail.names || !Number.isSafeInteger(ref) || blocked.has(ref) ||
        live.records[ref].text !== rows[ref]?.text || !published(ref, rows[ref].text.trim().replace(/[。.]$/u, ''))) continue
    const text = [...detail.names.values()].join('、')
    captions.set(ref, { text, names:detail.names })
  }
  return { edits, captions }
}

export function receiptCaptions(fallback, captions) {
  if (!captions.size) return fallback
  return { ...fallback, outline:fallback.outline.map(b => {
    if (!b.pointSources?.some(i => captions.has(i))) return b
    return { ...b, points:b.points.map((p,i) => captions.get(b.pointSources[i])?.text ?? p) }
  }) }
}
