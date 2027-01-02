// Two dated readings or fully labelled monetary columns may share
// one final. Keep their literal order, disjoint ranges and recording edge.
import { appendExcerpt } from '../corrections.js'
import { pinSentences, rememberSentences, sentenceRef } from '../directorySegments.js'
import { fieldTextLimits } from '../outlineText.js'
import { reportPending, reportText } from '../reportPolicy.js'
import { directFinal } from '../spokenSubject.js'
import { disputed, unreliable } from '../statementChecks.js'
import { identifyTopics, literalTurn } from '../topicFlow.js'
import { evidenceScope, unframedAdvice } from './evidence.js'
import { change, literalCorrections, readCorrections, unassignedSpeaker, unsafe } from './spokenCommands.js'
import { compact, correctionClaim, protectedDigits, sameFact, unclearLabel } from './spokenValues.js'
import { disownsExample } from './localValueRepair.js'
import { currentValueSource, expiredValueSource, lostValueOrigin } from './valueContinuity.js'

const start = /^[1-9]\d{3}年/u
const moneyLabel = /^[\p{Script=Han}A-Za-z ]{2,16}(?:预算|决算|收入|支出|成本|费用|金额|单价|总价|余额)(?:列|这一列)?[是为：:]/u
// Other monetary nouns may name the same column on two different
// objects. Require both complete owners and the exact same noun.
const moneyColumn = /^[\p{Script=Han}A-Za-z]{2,16}([\p{Script=Han}][费款价])(?:列|这一列)?[是为：:]/u
const pairedTitle = text => start.test(text) || moneyLabel.test(text) || moneyColumn.test(text)
const date = /^(?:([1-9]\d{3})年)?(?:(\d{1,2})月)?(?:(\d{1,2})[日号])?$/u

function calendarTime(time) {
  if (/^[1-9]\d{3}年、(?:[上下]半年|第?[一二三四1-4]季度)$/u.test(time)) return true
  const endpoints = time.split(/(?:至|到|—)/u)
  if (endpoints.length > 2) return false
  let prior, year, month
  for (const endpoint of endpoints) {
    const m = date.exec(endpoint)
    if (!endpoint || !m || (!m[1] && !m[2] && !m[3])) return false
    // An omitted year or month is checked only against the preceding
    // endpoint, and only when both ends have the same precision.
    if (prior != null && (/[日号]$/u.test(endpoints[0]) !== !!m[3] ||
        (!m[3] && /月$/u.test(endpoints[0]) !== !!m[2]))) return false
    year = Number(m[1] ?? year)
    month = Number(m[2] ?? (m[1] ? 1 : month))
    const day = Number(m[3] || 1)
    const stamp = Date.UTC(year, month - 1, day)
    const d = new Date(stamp)
    if (d.getUTCFullYear() !== year || d.getUTCMonth() + 1 !== month || d.getUTCDate() !== day ||
        (prior != null && stamp <= prior)) return false
    prior = stamp
  }
  return true
}

export function datedParts(text) {
  if (typeof text !== 'string' || text.length > 90 || !/[，,；;。]./u.test(text) ||
      !pairedTitle(text) || protectedDigits(text) || !reportText(text) || change.test(text) ||
      unsafe.test(text) || unreliable.test(text) || disputed.test(text) || evidenceScope(text)) return
  const body = text.trimEnd().replace(/[。！!]$/u, '')
  const points = body.split(/[，,；;。]/u).map(p => p.trim())
  const dated = start.test(text)
  const column = !dated && moneyColumn.exec(points[0])?.[1]
  const parallel = column && points.length === 2 && moneyColumn.exec(points[1])?.[1] === column
  if (points.length !== 2 || points.some(p => (!parallel && !(dated ? start : moneyLabel).test(p)) ||
      p.length > fieldTextLimits.point || !reportText(p) || text.indexOf(p) !== text.lastIndexOf(p))) return
  const claims = points.map(p => correctionClaim(p))
  for (const [i, c] of claims.entries()) {
    if (!c?.unit || c.literal || !c.prefix.startsWith(c.time.replace('、', '')) ||
        (dated ? !calendarTime(c.time) : c.time || !/^(?:元|万元|亿元)$/u.test(c.unit)) ||
        !/^[\p{Script=Han}A-Za-z ]{2,22}[是为：:]$/u.test(c.bare) || unclearLabel(c.bare) ||
        !/^[+-]?\d{1,4}(?:\.\d{1,4})?$/u.test(c.value) || c.prefix + c.value + c.unit !== points[i]) return
  }
  if (claims[0].unit !== claims[1].unit || sameFact(...claims)) return
  // Two readings for the same column are ambiguous even if the
  // separator (such as 为 versus a colon) changes.
  if (claims[0].time === claims[1].time &&
      claims[0].bare.slice(0, -1) === claims[1].bare.slice(0, -1)) return
  return points
}

// The date is not a substitute for a missing property. Preserve the
// same requirement on subsequent edits whose previous row is a command.
export function pairedColumn(live, pointId, ref) {
  const first = Array.isArray(live.spokenEdits) && live.spokenEdits.find(e => e?.pointId === pointId)
  const original = live.records[first ? first.priorRef : ref]
  return !!datedParts(original?.text)
}

export function exactDatedTarget(live, claim, pointId, ref, input) {
  if (!pairedTitle(claim.prefix) || !pairedColumn(live, pointId, ref)) return true
  return input.time === claim.time && input.name === claim.bare.slice(0, -1) &&
    input.q.unit === claim.unit && !input.convert && (!input.old || input.old.unit === claim.unit)
}

// The selector can keep both readings in a single short excerpt. Only
// split it at a literal boundary, never on a clipped or generated point.
function firstExcerpt(point, text, parts) {
  return point === parts[0] || point === text.trimEnd().replace(/[。！!]$/u, '')
}

export function datedValuePoints(live, rows, at) {
  const r = live.records[at], row = rows[at]
  if (!literalCorrections(live) || at !== live.records.length - 1 || !r?.recorded ||
      !pairedTitle(r.text) || r.imported || r.replayed || r.verifiedShort || r.nameEdited || r.heard ||
      live.corrected || live.showcase || live.needsReview || live.summaryReview || live.restoredFrom ||
      live.judgments?.length || !live.id || unassignedSpeaker(live.speech, r.speaker) ||
      !directFinal(r, live.records, at) || row?.text !== r.text || row.speaker !== (r.speaker || '') ||
      row.revision !== 1 || !row.sourceId || !row.seq || reportPending(row) ||
      !['pass','resume'].includes(row.decision?.action)) return
  const parts = datedParts(r.text)
  if (!parts || unframedAdvice(r, r.text, live.records, at) ||
      parts.some(p => unframedAdvice(r, p, live.records, at)) || literalTurn(live, r, at, row)) return
  // Only extend a real, already selected verbatim excerpt. An ordinary
  // hold, a heading choice or a missing first point cannot authorize two.
  const prior = live.outline.at(-1)
  const outline = prior && !prior.excerptClosed
    ? [...live.outline.slice(0, -1), { ...prior, excerptClosed: true }] : live.outline
  const next = appendExcerpt(outline, live.sources, r, at, live.records)
  const b = next.outline.at(-1)
  if (!b?.from || b === outline.at(-1) || b.points.length !== 1 ||
      !firstExcerpt(b.points[0], r.text, parts) || b.pointSources?.[0] !== at ||
      parts.some(p => live.outline.some(other => other.points.includes(p))) ||
      !pinSentences(r, row, parts)) return
  next.outline[next.outline.length - 1] = {
    ...b, excerptClosed: true, points: parts, pointSources: [at, at],
  }
  if (outline !== live.outline) next.outline[outline.length - 1] = prior
  next.outline = identifyTopics(next.outline, live.outline)
  rememberSentences(live.sources, next.sources, r, at)
  return next
}

// Earlier archives may have retained only the first verbatim point and
// put the second in its detail. Offer both to the *same* ordinary editor
// on a fully named correction. A failed edit never installs this outline.
export function archivedDatedTarget(live, rows, at) {
  const current = live.records[at]
  if (!live.guardSources || !literalCorrections(live) || !/(?:年|元)/u.test(current.text) ||
      !currentValueSource(live, rows, at) || at !== live.records.length - 1) return
  const parsed = readCorrections(live.records, at, true, true)
  if (parsed.review || parsed.quoted || !parsed.commands.length ||
      parsed.commands.some(c => c.anonymous || c.leadRef != null ||
        !c.input.name || !c.input.q.unit || c.input.convert)) return
  let found
  for (const [i, b] of live.outline.entries()) {
    const ref = b.pointSources?.[0]
    if (!b.from || !b.topicId || b.spokenTopic || !Number.isSafeInteger(ref) || ref >= at ||
        b.points.length > 2 || b.pointSources.length !== b.points.length ||
        !pairedTitle(b.points[0]) || live.photos?.[b.label] || reportPending(b) ||
        (Array.isArray(b.valueReviewRefs) && b.valueReviewRefs.includes(ref)) ||
        !live.sources?.[b.label]?.includes(ref) || ref >= live.engineV2.sources.length ||
        b.pointSources.slice(1).some(n => !Number.isSafeInteger(n) || n < live.engineV2.sources.length) ||
        (Array.isArray(live.spokenEdits) && live.spokenEdits.some(e => e?.topicId === b.topicId))) continue
    const r = live.records[ref], row = rows[ref], parts = datedParts(r?.text)
    if (!parts || !firstExcerpt(b.points[0], r.text, parts) || !currentValueSource(live, rows, ref) ||
        r.speaker !== current.speaker || r.nameEdited || r.verifiedShort || r.heard ||
        !['pass', 'resume'].includes(row.decision?.action) || !directFinal(r, live.records, ref) ||
        disownsExample(live.records, ref) || unframedAdvice(r, r.text, live.records, ref) ||
        live.outline.some(other => other.points.includes(parts[1]))) continue
    if (!parsed.commands.every(({ input }) => parts.some(point => {
      const c = correctionClaim(point)
      return c.time === input.time && c.bare.slice(0, -1) === input.name && c.unit === input.q.unit
    }))) continue
    if (found) return
    const outline = [...live.outline]
    outline[i] = { ...b, excerptClosed: true, points: [...parts, ...b.points.slice(1)],
      pointSources: [ref, ref, ...b.pointSources.slice(1)] }
    found = { ...live, outline }
  }
  return found
}

// Reconstruct each original slot from its first edit, not the last row
// shared by both changes. Rebuild live ranges only against a checked
// source. A replacement at a recycled index must not inherit either title.
export function screenDatedPoints(live, rows, edits, retired, blocked) {
  if (!Array.isArray(live.outline)) return
  let originals
  for (const b of live.outline) {
    if (!b.from || !Array.isArray(b.pointSources) || b.points.length < 2 ||
        (!b.excerptClosed && !b.points.some(pairedTitle))) continue
    if (!originals) {
      originals = new Map()
      for (const e of edits) if (!originals.has(e.pointId)) originals.set(e.pointId, e)
    }
    const slots = b.points.map((point, i) => {
      const first = originals.get(b.topicId + '/' + i)
      return { point, ref: first?.priorRef ?? b.pointSources[i], original: first?.before ?? point }
    })
    for (let k = 1; k < slots.length; k++) {
      const a = slots[k - 1], c = slots[k], i = a.ref
      const r = live.records[i], source = rows[i], parts = datedParts(r?.text)
      // A changed sibling may no longer look like a dated title at all.
      // Check the shared original before trusting its current appearance.
      if ((!pairedTitle(a.original) || !pairedTitle(c.original)) && !(i === c.ref && parts)) continue
      if (i !== c.ref) {
        if (!parts && !datedParts(live.records[c.ref]?.text)) continue
      } else if (!parts && !datedParts(a.original + '，' + c.original)) continue
      const journal = source?.seq != null
      const exact = parts && i === c.ref && parts[0] === a.original && parts[1] === c.original &&
        live.sources?.[b.label]?.includes(i) && r.recorded && !r.imported && !r.replayed &&
        directFinal(r, live.records, i) && !disownsExample(live.records, i) &&
        source?.text === r.text && (source.speaker || '') === (r.speaker || '')
      const literalOnly = !originals.has(b.topicId + '/' + (k - 1)) && !originals.has(b.topicId + '/' + k)
      const held = lostValueOrigin(live, rows, i, b) ||
        (Array.isArray(b.valueReviewRefs) && b.valueReviewRefs.includes(i))
      const current = exact && !held && (journal
        ? live.guardSources ? currentValueSource(live, rows, i, literalOnly) : sentenceRef(r, source, a.original)
        : !expiredValueSource(live, i, literalOnly))
      if (!current) {
        // A resave must not turn an unverified double excerpt into two
        // approved readings. Withhold that whole recording in fallback.
        if (parts && i === c.ref && literalOnly && (held || live.guardSources)) blocked.add(i)
        for (const s of [a,c]) {
          retired.set(compact(s.point), undefined)
          retired.set(compact(s.original), undefined)
        }
      } else if (journal && !sentenceRef(r, source, a.original)) {
        pinSentences(r, source, parts)
      }
    }
  }
}
