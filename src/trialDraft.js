import { reportPending, reportText } from './reportPolicy.js'
import { fieldTextLimits } from './outlineText.js'
import { spokenExcerpt } from './spokenExcerpt.js'
import { forecast } from './meetingGraph.js'
import { identifyTopics } from './topicFlow.js'
import { screenSources } from './engine/project.js'
import { modelSource } from './legacyPublication.js'
import { explicitRemoval } from './withdrawal.js'

// Decide once, from the source records. The speaker can change views while
// the model is working. Files and typed notes keep their explicit retry flow.
export function microphoneBatch(session, indices) {
  return session.writer === 'deepseek' && indices.length > 0 && indices.every(i => {
    const row = session.records[i]
    return row?.recorded === true && !row.imported
  })
}

// A final such as “上一句我收回，请不要公开” may itself be marked private,
// so normal projection will never interpret it as a withdrawal. Only a
// standalone removal followed by a privacy instruction affects the prior row.
export function privateWithdrawal(record) {
  const text = record.text.trim()
  const command = text.replace(/[，,。！!\s]*(?:请)?(?:不要|别|勿)(?:公开|上屏|展示|投屏|记录)[。！!\s]*$/u, '')
  return !record.speakerReview && (record.private || record.withdrawn || command !== text) &&
    explicitRemoval.test(command)
}

export function canResumeMicrophone(session, batches) {
  return !!session && !!batches?.length && batches.every(refs => microphoneBatch(session, refs))
}

// A temporary branch has one immutable source and cannot swallow the next
// paragraph. It goes through the same public projection as a regular excerpt.
// No tentative text is appended to the transcript, charged, or sent upstream.
export function trialExcerpt(live, refs, adapter, ticket) {
  if (!adapter?.valid(ticket) || live.needsReview || live.summaryReview ||
      live.accountPause?.writer || !microphoneBatch(live, refs)) return
  const { rows } = adapter
  const { blocked } = screenSources(live, rows)
  const publicInput = modelSource(live, rows)
  const outline = [...live.outline]
  const sources = { ...live.sources }
  const added = []
  for (const i of refs) {
    const row = live.records[i]
    if (blocked.has(i) || reportPending(row) || !reportText(row.text) || !publicInput.available(i) ||
        forecast(row) || row.text !== rows[i]?.text || (row.speaker || '') !== (rows[i].speaker || '') ||
        Object.values(sources).some(list => list.includes(i))) continue
    const point = spokenExcerpt(row, fieldTextLimits.point, live.records, i)?.point
    if (!point || !row.text.includes(point) || !reportText(point)) continue
    let serial = outline.length + 1
    while (outline.some(branch => branch.label === '片段 ' + serial)) serial++
    const label = '片段 ' + serial
    outline.push({ label, from: '记录', excerptClosed: true, points: [point], pointSources: [i] })
    sources[label] = [i]
    added.push(i)
  }
  if (!added.length) return
  return { outline: identifyTopics(outline, live.outline), sources, added, active: outline.length - 1 }
}

// A paid retry may return the literal excerpt under a better heading. Leave
// only our own unmodified card out of duplicate detection. This is a copy,
// so a rejected result cannot remove that card from the actual canvas.
export function trialReviewSession(live, index, cards) {
  const old = cards.get(live.records[index])
  if (!old || !live.outline.includes(old) || live.sources[old.label]?.length !== 1 ||
      live.sources[old.label][0] !== index) return live
  const sources = { ...live.sources }
  delete sources[old.label]
  return { ...live, sources, outline: live.outline.filter(item => item !== old) }
}
