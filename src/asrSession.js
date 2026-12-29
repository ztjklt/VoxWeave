import { modelSource } from './legacyPublication.js'
import { reportPending } from './reportPolicy.js'
import { publicHints } from './terms.js'
import { isPrivate } from './meetingGraph.js'
import { explicitRemoval } from './withdrawal.js'

// Share the projection's privacy and withdrawal decisions. A desk's notes,
// files, raw hypotheses, bylines and unverified attributions never belong
// in the decoding hints. The public topics alone may supplement them.
export function contextPayload(session, hints = '', theme = '') {
  const payload = { hints: publicHints(hints).slice(0, 600), recent: [], outline: [], theme }
  if (!session || session.needsReview || session.summaryReview) return payload
  const { records, outline, available } = modelSource(session)
  const revised = new Set((Array.isArray(session.spokenEdits) ? session.spokenEdits : [])
    .flatMap((e) => e?.kind === 'direction' ? [e.priorRef, e.otherRef, e.at] : [e?.priorRef]))
  payload.recent = records
    .filter((_, i) => available(i) && !revised.has(i))
    .slice(-3)
    .map(({ text }) => ({ text: text.slice(0, 120) }))
  payload.outline = outline
    .slice(0, 12)
    .map((b) => ({ label: b.label.slice(0, 14), points: b.points.slice(0, 2).map((p) => p.slice(0, 40)) }))

  // Preserve curated terms and the most recent turns even with long outlines.
  for (const list of [payload.outline, payload.recent]) {
    while (list.length && JSON.stringify(payload).length > 1900) list.shift()
  }
  return payload
}

export function allowedBeat(item, session, index) {
  if (!session?.animation || session.needsReview || session.summaryReview) return false
  if (item.private || item.withdrawn || item.speakerReview || item.replayed || item.repair) return false
  if (item.animation?.phase === 'waiting') return true
  if (!item.text || isPrivate(item.text) || explicitRemoval.test(item.text.trim())) return false
  const row = session.records[index]
  if (reportPending(row) || row.text.trim() !== item.text.trim()) return false
  return modelSource(session).available(index)
}
