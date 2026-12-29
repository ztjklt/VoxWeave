import { appendExcerpt } from '../corrections.js'
import { literalTurn } from '../topicFlow.js'
import { excerptRevision } from './spokenEdits.js'

// The recorder and the budget fallback both keep the original final. A
// successful correction changes a verified point in place. An unresolved
// one stays in the private transcript instead of becoming a new point.
export function recordedExcerpt(session, record, index, rows) {
  const prior = { outline: session.outline, sources: session.sources, active: -1 }
  if (!record || (rows && rows[index]?.text !== record.text)) return prior
  const records = session.records
  const current =
    index === records.length
      ? { ...session, records: [...records, record] }
      : records[index] === record
        ? session
        : null
  if (!current) return prior
  const revision = excerptRevision(current, index, rows)
  if (revision) return { ...prior, ...revision }
  return literalTurn(session, record, index) ||
    appendExcerpt(session.outline, session.sources, record, index, current.records)
}
