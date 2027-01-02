// A spoken scalar assignment has no physical unit, so the ordinary point
// editor cannot prove its owner. Only the formula engine can certify an
// existing variable. Keep the raw correction out of all external inputs.
import { readCorrections } from './spokenCommands.js'
import { deriveFormulas } from './formulas.js'
import { disavowedTurn, evidenceIndex, evidenceScope, introducedScope } from './evidence.js'
import { reportPending } from '../reportPolicy.js'

const assignment =
  /^([\p{Script=Han}a-zA-Z][\p{Script=Han}a-zA-Z0-9_]{0,19}?)(?:取值为|等于|是|为|=)\s*([+-]?\d{1,4}(?:\.\d{1,4})?)[。！!\s]*$/u
const cue = /^(?:更正|修正|纠正)(?:一下)?[，,：:]\s*/u
export function scalarCorrection(text) {
  if (typeof text !== 'string') return
  const line = text.trim()
  return cue.test(line) && assignment.exec(line.replace(cue, ''))
}

function available(records, rows, i) {
  const r = records[i], row = rows[i]
  return row && typeof r?.text === 'string' && r.recorded && !r.imported && !r.replayed && !reportPending(r) && r.text === row?.text &&
    (!row.sourceId || row.revision === 1) && (r.speaker || '') === (row.speaker || '') &&
    !evidenceScope(r.text) && !introducedScope(records, i) && !disavowedTurn(records, i)
}

// Re-evaluate with the original evidence and again without the old input.
// Neither a nearby equal number nor the most recently seen formula wins a
// tie. Plain rows can redact old exports but cannot authorize a new graph.
export function scalarProof(live, rows, at, name, blocked, choices, safe, retiredInputs, redactOnly) {
  const records = live.records
  if (live.needsReview || live.summaryReview || live.restoredFrom || live.corrected ||
      (!redactOnly && !available(records, rows, at)) || !safe(records[at].text) ||
      readCorrections(records, at).quoted) return
  const speaker = records[at].speaker || ''
  const sources = []
  let prior
  for (let i = 0; i < at; i++) {
    if (retiredInputs.has(i)) continue
    const row = rows[i], status = choices.get(i)
    // An unresolved instruction, even one omitting the variable entirely,
    // may refer to this amount. It must first be dealt with by the speaker.
    if ((records[i]?.speaker || '') === speaker && status && status !== 'formula' && status !== 'local') return
    const visible = (status === 'formula' || (!blocked.has(i) && !status)) && available(records, rows, i)
    const text = typeof records[i]?.text === 'string' ? records[i].text : ''
    if (text.includes(name)) {
      if (!visible || (row.speaker || '') !== speaker) return
      if (/[\d零一二两三四五六七八九十百千]/u.test(text.replaceAll(name, ''))) {
        const old = status === 'formula' ? scalarCorrection(text) : assignment.exec(text.trim())
        if (old?.[1] !== name || prior != null) return
        prior = i
      }
    }
    if (visible) sources.push({ sourceId: 'r' + (i + 1), revision: 1, ...row, order: i, speaker: row.speaker || '' })
  }
  if (prior == null) return
  const resolve = (entries, ref) => {
    const index = evidenceIndex(entries)
    const { list, pending } = deriveFormulas(index, [], safe)
    if (pending.length) return
    const owners = list.filter(f => f.parsed.variables.includes(name))
    if (owners.length !== 1 || owners[0].speaker !== speaker) return
    const owner = owners[0], input = owner.bindings.get(name)
    if (!input?.valueRef || index.get(input.valueRef.sourceId)?.order !== ref ||
        typeof input.value !== 'string' || owner.answer?.result == null) return
    return { id: owner.id, heading: owner.parsed.lhs, result: owner.answer.result, value: input.value }
  }
  const before = resolve(sources, prior)
  if (!before) return
  const corrected = sources.filter(row => row.order !== prior)
  // For a revoked row, replay only to identify copied results to hide.
  // This branch never supplies evidence for a graph or a model request.
  const current = redactOnly ? { text: records[at].text } : rows[at]
  corrected.push({ sourceId: 'r' + (at + 1), revision: 1, ...current, order: at, speaker })
  const after = resolve(corrected, at)
  if (!redactOnly && (!after || after.id !== before.id || after.value === before.value)) return
  const retired = [[name, before.value], [before.heading, before.result]]
  if (after && after.id === before.id) retired.push([name, after.value], [after.heading, after.result])
  return { prior, retired }
}

// A copied heading or unrelated source link must not redisclose old or
// locally computed values. Match whole decimals, ignoring trailing zeros.
function decimal(text) {
  const [head, fraction = ''] = String(text).replace(/^\+/u, '').split('.')
  const tail = fraction.replace(/0+$/u, '')
  return tail ? head + '.' + tail : head
}
export function obsoleteScalar(text, retired) {
  if (typeof text !== 'string' || !retired.length) return false
  const normal = text.normalize('NFKC').replace(/[−－]/gu, '-')
  const values = (normal.match(/[+-]?\d+(?:\.\d+)?/gu) || []).map(decimal)
  return retired.some(([key, value]) => normal.includes(key) && values.includes(decimal(value)))
}
