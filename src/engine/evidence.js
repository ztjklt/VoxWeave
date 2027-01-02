// Only the presenter follows edited evidence into the saved journal.
// Speech recognition and image naming use the shared transcript rules.
import { reportPending } from '../reportPolicy.js'
import { documentEdit, quotedLine, verifiedDocument } from './documentTotal.js'
import { evidenceIndex, validRef } from './transcript.js'
export { introducedScope } from './documentWords.js'
export {
  evidenceIndex,
  reportedVoice,
  evidenceScope,
  unprovenCause,
  aside,
  adjacentScope,
  quotedScope,
  disavowedTurn,
  adjacentPublicFinals,
  adjacentUnattributedFinals,
  denialNeighbor,
  unframedAdvice,
  refFor,
  validRef,
  versionKey,
  refKey,
  uniqueRefs,
  resolveRefs,
} from './transcript.js'

// Only this local projection can explain an omitted quotation. Neither
// serializing the gap nor copying an empty record can re-create its proof.
const lineQuotes = new WeakMap()
export function omitLineQuote(record, at, row) {
  const gap = { text: '' }
  if (row?.sourceId && row.revision === 1 && row.text === record?.text && quotedLine(record?.text))
    lineQuotes.set(gap, { at, record, id: row.sourceId })
  return gap
}

// Presenter only. Return handles, never transcript copies. A correction may
// supply only the new amount, with the prior subject and an intervening
// correction marker in different finals. Follow those exact revisions or
// refuse the entire explanation instead of jumping to a recycled row number.
export function pointEvidence(projection, rows = []) {
  const publicItems = new Set(
    (projection?.graph?.branches || []).flatMap((b) =>
      b.groups.flatMap((g) => g.items.map((item) => item.id)),
    ),
  )
  let fallback = projection?.fallback
  const edits = Array.isArray(fallback?.spokenEdits) ? fallback.spokenEdits : []
  const index = evidenceIndex(rows)
  const positions = new Map()
  for (const [i, row] of rows.entries()) {
    let record = fallback?.records?.[i]
    const quote = lineQuotes.get(record)
    if (quote?.at === i && !record.text && !projection.blocked?.has(i) && !reportPending(quote.record) &&
        row?.sourceId === quote.id && row.revision === 1 && row.text === quote.record.text) {
      if (fallback === projection.fallback) fallback = { ...fallback, records: [...fallback.records] }
      record = quote.record
      fallback.records[i] = record
    }
    if (
      !row ||
      projection?.blocked?.has(i) ||
      !record ||
      record.provisional ||
      record.text !== row.text ||
      record.private ||
      record.withdrawn ||
      record.draft ||
      record.partial ||
      record.final === false ||
      record.speakerReview
    )
      continue
    if (index.get(row.sourceId) === row) positions.set(row.sourceId, i)
  }
  const result = []
  for (const node of projection?.knowledge?.nodes || []) {
    if (!node.owner || !publicItems.has(projection.publicIds?.get(node.id))) continue
    const links = new Map()
    function link(i, sourceId, revision, role) {
      if (!Number.isSafeInteger(i) || positions.get(sourceId) !== i || rows[i].revision !== revision)
        return false
      if (role !== '引述' && quotedLine(rows[i].text)) return false
      if (!links.has(i) || links.get(i).role === '原话') links.set(i, { index: i, role })
      return true
    }
    const valid =
      Array.isArray(node.refs) &&
      node.refs.every((ref) => {
        if (!validRef(ref, index)) return false
        const i = positions.get(ref.sourceId)
        if (!Number.isSafeInteger(i)) return false
        const direction = edits.findLast(
          (e) => e?.kind === 'direction' && e.after === node.label && e.selectedRef === i,
        )
        if (direction) {
          if (!link(direction.at, direction.sourceId, direction.revision, '更正')) return false
          if (
            direction.priorRef !== i &&
            !link(direction.priorRef, direction.priorSourceId, direction.priorRevision, '此前的说法')
          )
            return false
          if (
            direction.otherRef !== i &&
            !link(direction.otherRef, direction.otherSourceId, direction.otherRevision, '此前的说法')
          )
            return false
        }
        const answer = edits.findLast((e) => e?.kind === 'answer' && e.quote === node.label && e.at === i)
        if (
          answer &&
          (!link(i, answer.sourceId, answer.revision, '回答') ||
            !link(answer.questionRef, answer.questionSourceId, answer.questionRevision, '提问') ||
            !link(answer.peerRef, answer.peerSourceId, answer.peerRevision, '原话'))
        )
          return false
        let text = node.label,
          source = ref.sourceId,
          revision = ref.revision
        let first = true
        for (let j = edits.length - 1; j >= 0; j--) {
          const edit = edits[j]
          if (edit?.kind !== 'value' || edit.after !== text || edit.sourceId !== source) continue
          if (
            revision !== edit.revision ||
            !link(edit.at, source, revision, edit.manual ? '人工确认' : first ? '更正' : '前次更正')
          )
            return false
          if (edit.leadRef != null && !link(edit.leadRef, edit.leadSourceId, edit.leadRevision, '更正说明'))
            return false
          if (documentEdit(edit)) {
            if (!verifiedDocument(fallback, rows, edit, projection.blocked)) return false
            const refs = edit.documentRefs
            if (!Array.isArray(refs) || refs.length !== edit.at - edit.priorRef - 1) return false
            for (const [offset, detail] of refs.entries()) {
              const at = edit.priorRef + 1 + offset
              const record = fallback.records[at]
              if (!Array.isArray(detail) || detail.length !== 2 || reportPending(record) ||
                  record.imported || record.replayed || (record.speaker || '') !== (rows[at]?.speaker || '') ||
                  (rows[at]?.speaker || '') !== (rows[i].speaker || '') ||
                  !link(at, detail[0], detail[1], quotedLine(record.text) ? '引述' : '单据明细')) return false
            }
          }
          if (!link(edit.priorRef, edit.priorSourceId, edit.priorRevision, '原话')) return false
          text = edit.before
          source = edit.priorSourceId
          revision = edit.priorRevision
          first = false
        }
        return link(i, ref.sourceId, ref.revision, '原话')
      })
    result.push({ id: node.id, label: node.label, links: valid ? [...links.values()] : [] })
  }
  return result
}
