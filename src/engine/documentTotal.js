import { disownsExample } from './localValueRepair.js'
import { readSnapshot } from './storage.js'
import { disputedReading, holdValueSources } from './valueHolds.js'
import { documentStart, numberedLine } from './documentWords.js'
import { reportPending } from '../reportPolicy.js'
import { candidate, describeAmount } from './spokenValues.js'
export {
  documentCaption, originalTotal, documentEdit, documentRequest, quotedLine, documentLineMatches,
  followsLineQuote,
} from './documentWords.js'

// Evidence links have a fixed address space: the rows strictly between
// the original point and the correction. The heading and the opening
// precede that point. Bind their actual source IDs locally instead of
// inventing earlier offsets or embedding any words in the edit log.
const prefixes = new WeakMap()
function matchesPrefix(live, refs, actual, saved) {
  const expected = prefixes.get(refs), current = prefixes.get(actual)
  if (!current) return !expected
  if (expected) return current.start === expected.start && current.ids.length === expected.ids.length &&
    current.ids.every((id, i) => id === expected.ids[i])
  // On reopen the only independent source of these addresses is the
  // checked session snapshot. A copied edit array alone proves nothing.
  const archive = saved || readSnapshot(live, live.engineV2)
  return !!archive && current.ids.every((id, i) => archive.sources[current.start + i]?.[0] === id &&
    archive.sources[current.start + i][1] === 1)
}

// Every intervening row must have the same owner, public status and
// original journal position. Never add up amounts or copy a detail into
// the total. The returned proof stores only local addresses and versions.
export function documentProof(records, rows, at, ref, before, amount, input, blocked, saved) {
  if (saved && (!Array.isArray(saved.sources) || saved.sources.length !== rows.length ||
      rows.some(r => !r || Object.hasOwn(r, 'seq')))) return
  if (input.convert || input.time || input.q.unit !== amount.unit || input.q.trail ||
      !Number.isSafeInteger(ref) || ref < 0 || !Number.isSafeInteger(at) || ref >= at ||
      at >= records.length || rows.length !== records.length) return
  const start = documentStart(records, at, ref, before, amount, input, blocked)
  if (start == null) return
  const speaker = records[at].speaker
  const ids = new Set(), proof = []
  for (let i = start; i <= at; i++) {
    const r = records[i], row = rows[i]
    if (!row || row.imported || row.replayed || reportPending(row) ||
        [row.kind, row.event].some(state => state === 'draft' || state === 'withdraw') ||
        row.text !== r.text || (row.speaker || '') !== (speaker || '') || row.revision !== 1 ||
        typeof row.sourceId !== 'string' || !row.sourceId || ids.has(row.sourceId)) return
    if (start < ref && (disputedReading(r, row) ||
        [row.kind, row.event].some(state => state === 'replace' || state === 'split') ||
        (r.sourceId !== undefined && r.sourceId !== row.sourceId))) return
    if (saved) {
      if (saved.sources[i]?.[0] !== row.sourceId || saved.sources[i][1] !== row.revision) return
    } else if (!Number.isSafeInteger(row.seq) || row.seq < 1 ||
        (i > start && row.seq !== rows[i - 1].seq + 1)) return
    ids.add(row.sourceId)
    if (i > ref && i < at) proof.push([row.sourceId, row.revision])
  }
  for (let i = 0; i < rows.length; i++)
    if ((i < start || i > at) && ids.has(rows[i]?.sourceId)) return
  if (start < ref) prefixes.set(proof, { start, ids: rows.slice(start, ref).map(row => row.sourceId) })
  return proof
}

// Only the rows issued by the snapshot reader can lack a live sequence.
// Recheck the archive on use. This association never survives a copy.
const readers = new WeakMap()
export function bindDocumentRows(rows, reader) {
  readers.set(rows, reader)
  return rows
}

// Some transcript modes do not run literal value holds. A direct denial
// by the same speaker about this very correction is still a veto. Never
// treat another speaker's comment or somebody quoting an order as one.
const update = '(?:上一?句话?|(?:这次|刚才|上次)的?(?:更正|修改|金额|数字)|更正|修改)'
const stop = '(?:别|不要|勿)'
const cancelLine = new RegExp('^请?(?:' + update + '请?(?:撤销|取消|撤回|作废|(?:先)?' + stop +
  '(?:再)?(?:用|上屏|展示|公开|外传|分享给?|发给|发送|写进|写入|记入|放进))|' + stop + '(?:把|将)' +
  update + '(?:写进|写入|记入|放进|发给|分享给|上屏|展示|公开|外传))' +
  '(?:了|会议报告|报告|记录|纪要|别人|其他人|大家)?[。！!]*$', 'u')

function deniedLine(records, at) {
  const r = records[at + 1]
  return r?.recorded && !r.imported && !r.replayed && !reportPending(r) && r.speaker === records[at].speaker &&
    typeof r.text === 'string' && (disownsExample(records, at) || cancelLine.test(r.text.replace(/\s/gu, '')))
}

// This is both a document-bound edit and a spoken value. The ordinary
// value veto skips documentRefs (normally totals), so also check the line
// in its value role. The temporary view can only veto, never publish or
// supply a source. Do not modify the journal or the actual edit.
const cancelledLines = new WeakSet()
function heldLine(live, edit) {
  if (cancelledLines.has(edit)) return true
  if (!live.records[edit.at + 1]) return false
  const { documentRefs, ...line } = edit
  const history = Array.isArray(live.spokenEdits) && live.spokenEdits.includes(edit)
    ? live.spokenEdits.map(e => e === edit ? line : e) : [line]
  const withheld = new Set()
  holdValueSources(live, history, withheld, new Map())
  if (!withheld.has(edit.at) && !deniedLine(live.records, edit.at)) return false
  cancelledLines.add(edit)
  return true
}

// The edit filter and the presenter's evidence links must reject the
// same missing, mixed, foreign or superseded interval.
export function verifiedDocument(live, rows, edit, blocked, command) {
  const { at, priorRef: ref, documentRefs: refs } = edit
  if (!live?.id || live.needsReview || live.summaryReview || edit.editSession !== live.id ||
      edit.manual || edit.leadRef != null || !Array.isArray(refs) || typeof edit.before !== 'string' ||
      typeof edit.quote !== 'string' || !Number.isSafeInteger(at) || !Number.isSafeInteger(ref) ||
      rows[at]?.sourceId !== edit.sourceId || rows[at]?.revision !== edit.revision ||
      rows[ref]?.sourceId !== edit.priorSourceId || rows[ref]?.revision !== edit.priorRevision) return false
  const input = command || candidate(edit.quote, false)
  const amount = describeAmount(edit.before, true)
  if (!input || !amount || input.quote !== edit.quote || input.q.value !== edit.value ||
      amount.subject !== edit.subject || amount.unit !== edit.unit || amount.value !== edit.oldValue ||
      edit.after !== amount.prefix + edit.value + amount.unit + amount.trail) return false
  if (numberedLine(edit.subject) && heldLine(live, edit)) return false
  const archive = rows[at]?.seq == null ? readers.get(rows)?.(live) : undefined
  if (rows[at]?.seq == null && !archive?.checked) return false
  const matches = (journal, saved) => {
    if (journal[at]?.sourceId !== edit.sourceId || journal[ref]?.sourceId !== edit.priorSourceId) return false
    const actual = documentProof(live.records, journal, at, ref, edit.before, amount, input, blocked, saved)
    return !!actual && actual.length === refs.length && matchesPrefix(live, refs, actual, saved) &&
      actual.every(([id, version], i) =>
        Array.isArray(refs[i]) && refs[i].length === 2 && refs[i][0] === id && refs[i][1] === version)
  }
  return matches(rows, archive?.checked) && (!archive?.opened || matches(archive.opened))
}
