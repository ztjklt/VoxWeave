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
  // A clipped local label or sentence may end halfway through an identifier,
  // or lose the denial that follows it. Omit it within the existing budget.
  const local = session.speech === 'whisper' || session.speech === 'whisper-speakers'
  const fit = (s, limit) => local && s.length > limit ? '' : s.slice(0, limit)
  const revised = new Set((Array.isArray(session.spokenEdits) ? session.spokenEdits : [])
    .flatMap((e) => e?.kind === 'direction' ? [e.priorRef, e.otherRef, e.at] : [e?.priorRef]))
  payload.recent = records
    .filter((_, i) => available(i) && !revised.has(i))
    .slice(-3)
    .map(({ text }) => ({ text: fit(text, 120) }))
    .filter(r => r.text)
  payload.outline = outline
    .slice(0, 12)
    .map((b) => ({ label: fit(b.label, 14), points: b.points.slice(0, 2).map(p => fit(p, 40)).filter(Boolean) }))
    .filter(b => b.label)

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
