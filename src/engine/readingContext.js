import { fieldTextLimits } from '../outlineText.js'
import { identifierFigures } from '../quantityPhrase.js'
import { reportPending } from '../reportPolicy.js'
import { disputed, isQuestion, unreliable } from '../statementChecks.js'
import { openFragment } from './clauseCoverage.js'
import { evidenceScope } from './evidence.js'
import { changeVerb, clockInterval, protectedDigits, readAmount, sameMeasureFamily, subjectOf } from './spokenValues.js'

// Only the automatic excerpt can ask for the other half of a short
// statement. A saved, retyped or independently selected fragment does
// not grant permission. No extra fields enter the journal or the outline.
const readings = new WeakMap()

// Compare a literal counter followed by a short noun. A recognized
// multi-character unit must stay whole. Never trim it to fit the other
// clause, and never use a bare number as the missing counter.
const numeral = /[\d零〇一二两三四五六七八九十百千万亿]/u
function countedTail(part, whole) {
  if (!numeral.test(part)) return
  for (let n = 0; n <= Math.min(6, part.length - 1); n++) {
    const end = part.length - n
    const noun = part.slice(end)
    if (n && (!/^\p{Script=Han}+$/u.test(noun) || numeral.test(noun))) return
    const value = n ? readAmount(part.slice(0, end), true) : whole
    if (!value?.unit) continue
    if (!/^\p{Script=Han}$/u.test(value.unit) || !/\p{Script=Han}{2}$/u.test(value.prefix)) return
    return { unit: value.unit, noun }
  }
}

// The two nouns must be identical or one must be absent. The whole
// original line is displayed, including any omission, without copying
// the missing words or assigning a new subject to either number.
function countedPair(text, parts, values) {
  if (unreliable.test(text) || /[不没未无]/u.test(text) || parts.some(openFragment)) return false
  const [a, b] = parts.map((part, i) => countedTail(part, values[i]))
  return !!a && a.unit === b?.unit && !!(a.noun || b.noun) && (!a.noun || !b.noun || a.noun === b.noun)
}

// A short public quotation can name two measurements in different
// units. Keep both as spoken, without evaluating or comparing them.
// Mandarin decimals remain ineligible for automatic repairs. Here the
// literal unit is sufficient to keep the rest of the same sentence.
function relatedMeasures(text, parts, values) {
  if (unreliable.test(text) || /[不没未无]/u.test(text) || parts.some(openFragment)) return false
  const [a, b] = parts.map((part, i) => {
    const q = values[i]
    if (q && /\p{Script=Han}$/u.test(q.prefix) && subjectOf(q.prefix).length >= 2) return q.unit
    const m = /^([\p{Script=Han}A-Za-z ]{2,18}?)[零〇一二两三四五六七八九十百千]+点[零〇一二三四五六七八九]+([\p{Script=Han}]{1,4})$/u.exec(part)
    if (m && subjectOf(m[1]).length >= 2) return m[2]
  })
  return sameMeasureFamily(a, b)
}

// A currency sign, a temperature scale or a complete clock interval may
// be written with punctuation that is deliberately unsafe to edit. Here
// we only recognise a matching pair of literal forms. No parsed value
// or endpoint becomes a target for an automatic or manual correction.
const symbol = /(?:零[上下]|[+＋−－负正-])?[ \u00a0]{0,2}(?:(\p{Sc})[ \u00a0]{0,2}\d{1,4}(?:[.．]\d{1,4})?|\d{1,4}(?:[.．]\d{1,4})?[ \u00a0]{0,2}(°[cCfF]|℃|℉))$/u
function pairedForms(text, parts) {
  if (unreliable.test(text) || holdReadings(text) || changeVerb.test(text) ||
      /[不没未无]|作废|私密|请勿|别投|编号|代号|型号|序号|版本|密码|口令|账号|验证码/u.test(text) ||
      protectedDigits(text) || parts.some(openFragment)) return false
  const [a, b] = parts.map(part => {
    const m = clockInterval.exec(part) || symbol.exec(part)
    if (!m || m.index + m[0].length !== part.length) return
    const prefix = part.slice(0, m.index).trim()
    if (!/^[\p{Script=Han}A-Za-z ]{1,17}\p{Script=Han}$/u.test(prefix) ||
        subjectOf(prefix).length < 2) return
    return { prefix, unit: m[1] || m[2] || 'clock' }
  })
  return !!a && a.unit === b?.unit && a.prefix !== b.prefix
}

export function rememberReading(session, record, source, index, branch) {
  if (session.writer !== 'excerpt' || session.corrected || session.needsReview || session.summaryReview ||
      index !== session.records.length || !source ||
      !branch?.from || branch.pointSources?.at(-1) !== index || !branch.topicId ||
      !record.recorded || record.imported || record.replayed || record.heard ||
      reportPending(record) || source.revision !== 1 || source.text !== record.text ||
      !['pass', 'resume'].includes(source.decision?.action)) return
  const text = record.text.trim().replace(/[。！!]$/u, '')
  if (Array.from(text).length > fieldTextLimits.point || /[。！!；;？?、\n「」“”‘’『』"'=＝]/u.test(text) ||
      isQuestion(text) || disputed.test(text) || evidenceScope(text) || identifierFigures(text)) return
  const parts = text.split(/[，,]/u).map(part => part.trim())
  const point = branch.points.at(-1)
  if (parts.length !== 2 || !parts.includes(point) || parts[0] === parts[1]) return
  const values = parts.map(part => readAmount(part, true))
  const [a, b] = values
  // A repeated literal ending permits quotation only. Do not guess a
  // combined total, assign a direction, or add a correction target.
  const pair = a?.unit && a.unit === b?.unit && values.every(q => /\p{Script=Han}$/u.test(q.prefix))
  // A colon still vetoes every other path, including quoted labels.
  const ordinary = !/[：:]/u.test(text) && (pair || countedPair(text, parts, values) || relatedMeasures(text, parts, values))
  if (!ordinary && !pairedForms(text, parts)) return
  readings.set(source, {
    id: session.id, record, index, point, topic: branch.topicId, slot: branch.points.length - 1, text,
  })
}

// An unresolved command can refer to the part that was not selected
// originally. Never keep displaying that extra value over a later denial.
export function holdReadings(text) {
  return !!text && (disputed.test(text) ||
    /更正|改口|说错|读错|口误|修正|纠正|改[为成到]|不是.{0,12}[，,].{0,4}是/u.test(text))
}

export function readingContext(live, source, index, topic, slot, point) {
  const proof = readings.get(source)
  if (!proof || proof.id !== live.id || proof.index !== index || proof.record !== live.records[index] ||
      proof.topic !== topic || proof.slot !== slot || proof.point !== point ||
      live.writer !== 'excerpt' || live.corrected || live.summaryReview || live.showcase ||
      live.hideNames || live.desk?.hideNames || proof.record.replayed || proof.record.imported ||
      reportPending(proof.record) || reportPending(source) || source.revision !== 1 ||
      !['pass', 'resume'].includes(source.decision?.action) ||
      proof.record.text !== source.text || source.speaker !== (proof.record.speaker || '')) return
  if (proof.text === source.text.trim().replace(/[。！!]$/u, '')) return proof.text
}
