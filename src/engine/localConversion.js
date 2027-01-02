// Equal quantities in different units do not grant permission to show a
// long digit string. This proof may retain a previously public point and
// lead its presenter back to the original line. It never creates a claim.
import { isPrivate } from '../meetingGraph.js'
import { reportPending } from '../reportPolicy.js'
import { disavowedTurn, evidenceScope, introducedScope } from './evidence.js'
import { readCorrections, unsafe } from './spokenCommands.js'
import { compact, convertsExactly, describeAmount, readAmount } from './spokenValues.js'

const instruction = /^([^，,。！？；;\n]{2,40})(?:换算|折算)(?:为|成)(\d{5,9}(?:\.\d+)?\p{L}{1,4})[。！!]?$/u
const amount = text => text.trim().normalize('NFKC')

function finalRow(live, rows, i, speaker) {
  const r = live.records[i], row = rows[i]
  return !!(r?.recorded && row?.sourceId && row.revision === 1 &&
    !r.replayed && !r.imported && !reportPending(r) && r.text === row.text &&
    (r.speaker || '') === speaker && row.speaker === speaker &&
    !isPrivate(r.text) && !unsafe.test(r.text) && !evidenceScope(r.text) &&
    !introducedScope(live.records, i) && !disavowedTurn(live.records, i))
}

export function conversionReview(live, rows, at, view) {
  const record = live.records[at], speaker = record?.speaker || ''
  if (!rows || !view.blocked.has(at) || view.withdrawn.has(at) || !record?.text ||
      live.needsReview || live.summaryReview || live.corrected || live.showcase ||
      !['aliyun', 'whisper', 'whisper-speakers'].includes(live.speech) ||
      !finalRow(live, rows, at, speaker) || view.policy.safe(record.text)) return
  const parts = instruction.exec(amount(record.text))
  if (!parts || readCorrections(live.records, at).quoted) return
  const [, prefix, value] = parts
  const to = readAmount(value)
  if (!to?.unit || to.prefix) return
  const pending = {
    reviewOnly: true,
    reason: '长数字未上屏，未能核实等值关系。请核对原话里的对象、数值和单位。',
  }
  // Count possible owners *before* comparing numbers. The requested
  // value must never silently choose between two conflicting statements.
  let source
  for (let i = 0; i < at; i++) {
    const r = live.records[i]
    if (typeof r?.text !== 'string' || (r.speaker || '') !== speaker) continue
    const state = view.choices?.get(i)
    if (state === 'pending' || state === 'review' || state === 'recheck') {
      const { commands } = readCorrections(live.records, i)
      if (!commands.length || commands.some(({ input }) =>
        !input.name || prefix.includes(input.name) || input.name.includes(prefix))) return pending
    }
    const text = amount(r.text)
    if (!text.includes(prefix)) continue
    const prior = describeAmount(text)
    if (prior?.prefix !== prefix) {
      if (/[\d零一二两三四五六七八九十百千万亿]/u.test(text.slice(text.indexOf(prefix) + prefix.length))) return pending
      continue
    }
    if (source || view.blocked.has(i) || view.choices?.has(i) || view.retired(r.text) ||
        !view.policy.safe(r.text) || !finalRow(live, rows, i, speaker)) return pending
    source = { i, prior }
  }
  if (!source || source.prior.unit === to.unit || !convertsExactly(source.prior, to)) return pending
  const ref = source.i
  let active
  for (const [i, branch] of live.outline.entries()) {
    for (const [k, point] of branch.points.entries()) {
      if (describeAmount(point)?.prefix !== prefix) continue
      const refs = live.sources?.[branch.label]
      if (active != null || reportPending(branch) || !Array.isArray(refs) || !refs.includes(ref) ||
          (branch.pointSources?.[k] ?? (refs.length === 1 ? refs[0] : null)) !== ref ||
          compact(point) !== compact(rows[ref].text) || !view.policy.safe(point) ||
          !view.fallback.outline.some(b => b.label === branch.label && b.topicId === branch.topicId &&
            b.points.includes(point))) return pending
      active = i
    }
  }
  if (active == null) return pending
  return { revisit: true, active, ref, notice: '等值换算已核实，画布保留原单位。' }
}
