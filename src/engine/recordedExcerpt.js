import { appendExcerpt } from '../corrections.js'
import { identifyTopics, literalTurn } from '../topicFlow.js'
import { excerptRevision } from './spokenEdits.js'
import { earlyCorrection } from './spokenCommands.js'
import { isPrivate } from '../meetingGraph.js'
import { rememberSentences } from '../directorySegments.js'
import { rememberReading } from './readingContext.js'

// A private draft can already be blank in the public journal. Explain
// the hold locally without repeating its words or offering a model retry.
export function privateCorrectionNotice(record) {
  if (record?.recorded && !record.withdrawn && (record.private || isPrivate(record.text)) &&
      earlyCorrection(record.text))
    return { reason: '可能含有隐私提示，未用于更正。请在本机核对原话。', reviewOnly: true }
}

// The recorder and the budget fallback both keep the original final. A
// successful correction changes a verified point in place. An unresolved
// one stays in the private transcript instead of becoming a new point.
export function recordedExcerpt(session, record, index, rows) {
  const prior = { outline: session.outline, sources: session.sources, active: -1 }
  if (!record) return prior
  const records = session.records
  const current =
    index === records.length
      ? { ...session, records: [...records, record] }
      : records[index] === record
        ? session
        : null
  if (!current) return prior
  const held = privateCorrectionNotice(record)
  if (held) return { ...prior, ...held }
  if (rows && rows[index]?.text !== record.text) return prior
  const revision = excerptRevision(current, index, rows)
  if (revision) return { ...prior, ...revision }
  const direct = literalTurn(session, record, index, rows?.[index])
  const next = direct ||
    appendExcerpt(session.outline, session.sources, record, index, current.records)
  rememberSentences(session.sources, next.sources, record, index)
  // Decisions can be made before the outer view assigns identities.
  // Two separate speakers' first points must not share an undefined slot.
  const result = rows && next.outline.some(branch => !branch.topicId)
    ? { ...next, outline: identifyTopics(next.outline, session.outline) } : next
  if (!direct) rememberReading(session, record, rows?.[index], index, result.outline.at(-1))
  return result
}
