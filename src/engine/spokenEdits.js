import { documentProof, documentRequest, originalTotal } from './documentTotal.js'
// A spoken edit is evidence about an earlier claim, not a second, competing
// claim. Keep the exact original transcript and a local versioned edit log.
import { mergeTopics } from '../topicFlow.js'
import { screenSources } from './project.js'
import { conversionReview } from './localConversion.js'
import { localRepairs } from './localValueRepair.js'
import { disputedReading, guardedValueEdits, guardedValueOutline, withdrawValueEdit } from './valueHolds.js'
import { addressedCorrections, pointsToLast, requiredValueRef, valueCue, valueReferenceConflict } from './valueReferences.js'
import { currentValueSource, lostValueOrigin, rememberValueArchive, rememberValueTurn } from './valueContinuity.js'
import { archivedDatedTarget, datedParts, datedValuePoints, exactDatedTarget, pairedColumn } from './datedValuePoints.js'
import { bindValue, pairCorrectionSources } from './valueProjection.js'
import { change, correctionCue, earlyCorrection, literalCorrections, readCorrections, unassignedSpeaker, unsafe } from './spokenCommands.js'
import { isPrivate } from '../meetingGraph.js'
import { explicitRemoval } from '../withdrawal.js'
import { reportPending } from '../reportPolicy.js'
import { opposite } from './claimChecks.js'
import { aside, evidenceScope, introducedScope } from './evidence.js'
import { unfinishedName } from './clauseCoverage.js'
import {
  changeVerb,
  fits,
  compact as strip,
  correctionClaim,
  describeAmount,
  literalProperty,
  missingMeasure,
  measures,
  own,
  propertyOf,
  propertyOnly,
  readAmount,
  retiredClause,
  sameFact,
  subjectOf,
  timeOf,
} from './spokenValues.js'
export { opposite }

const unfinished =
  /(?:(?:计划|预计|准备|打算|拟|需要|将|将要)(?:招收|录取|邀请|新增|投入|增加|减少|完成|发布|采用|安排|采购|提供|投资|达到|建成|建设|交付|推出)|共有|共计|目标是|调整为|改为|更正为|修改为|定为|总共|人数为|预算为|总数为|数量为|金额为)[。.!！…\s]*$/u
// Quoted examples can repeat an earlier claim under an unrelated heading.
// The original precise assertion must occur in the quoted source. Do not
// drop other metrics with the same figure or facts from a different period.
function obsoleteQuote(point, row, edit) {
  if (!row?.text || !edit?.before || !edit.subject || !edit.unit || !edit.oldValue) return false
  const amount = edit.oldValue + edit.unit
  const clean = strip(point)
  const pos = clean.indexOf(amount)
  if (
    pos < 0 ||
    /\d/u.test(clean[pos - 1] || '') ||
    !clean.slice(0, pos).includes(edit.subject) ||
    timeOf(point) !== edit.time ||
    !/(?:说过|说完|提到|提及|说到|复述|举例|原话|例子|引用|曾经|刚才|开头|之前|先前)/u.test(point)
  )
    return false
  const same = row.text
    .split(/[，。！？；\n]/u)
    .filter((part) => strip(part).includes(strip(edit.before)) && timeOf(part) === edit.time)
  return same.length === 1 && (point.match(/\d+(?:\.\d+)?/gu) || []).length === 1
}
function ready(r) {
  return (
    r?.recorded &&
    typeof r.text === 'string' &&
    !r.partial &&
    !r.draft &&
    r.final !== false &&
    !r.review &&
    !r.captionCheck &&
    !r.checking &&
    !r.provisional &&
    !r.repair?.falseStart &&
    !r.imported &&
    !r.speakerReview &&
    !r.private &&
    !r.withdrawn &&
    !isPrivate(r.text)
  )
}

function oldClaims(s, rows, at, allowed, retired) {
  const log = Array.isArray(s.spokenEdits) ? s.spokenEdits : []
  const describe = literalCorrections(s) ? correctionClaim : describeAmount
  return s.outline.flatMap((b, i) =>
    b.points.flatMap((before, j) => {
      const amount = describe(before, true)
      if (!amount || unsafe.test(before) || evidenceScope(before)) return []
      if (literalCorrections(s) && amount.time && retired(before)) return []
      const owners = s.sources?.[b.label]
      if (!Array.isArray(owners)) return []
      const explicit = b.pointSources?.[j]
      const sources = (explicit == null ? owners : [explicit]).filter((ref) => {
        if (!Number.isSafeInteger(ref) || ref >= at || !owners.includes(ref) || !allowed(ref)) return false
        if (literalCorrections(s) && (disputedReading(s.records[ref]) || lostValueOrigin(s, rows, ref, b) ||
            (Array.isArray(b.valueReviewRefs) && b.valueReviewRefs.includes(ref)) ||
            (s.guardSources && !currentValueSource(s, rows, ref)))) return false
        // A correction can supply only the new value. Its verified log, not
        // a neighbouring sentence with the same number, carries the subject.
        if (
          log.some(
            (e) =>
              e?.kind === 'value' &&
              e.after === before &&
              e.topicId === b.topicId &&
              e.slot === j &&
              e.at === ref &&
              rows[ref].revision === e.revision &&
              rows[ref].sourceId === e.sourceId &&
              s.records[ref].text.includes(e.quote),
          )
        )
          return true
        if (introducedScope(s.records, ref)) return false
        if (literalCorrections(s)) {
          const pair = datedParts(s.records[ref].text)
          if (pair) return pair.includes(before)
          if (amount.period && /^[1-9]\d{3}年/u.test(amount.period)) return false
        }
        if ((amount.literal || amount.period) &&
            (s.records[ref].replayed || s.records[ref].text.trim().replace(/[。！!]$/u, '') !== before)) return false
        if (originalTotal(before, amount, s.records[ref])) return true
        return s.records[ref].text.split(/(?<=[。！？!?；;])|\n/u).some(
          (sentence) =>
            !unsafe.test(sentence) &&
            !evidenceScope(sentence) &&
            sentence.split(/[，,]/u).some((clause) => {
              const old = describe(clause, true)
              return old && old.value === amount.value && sameFact(old, amount)
            }),
        )
      })
      if (sources.length !== 1) return []
      const column = literalCorrections(s) && /[：:]$/u.test(amount.bare) &&
        pairedColumn(s, b.topicId + '/' + j, sources[0])
      return [{ ...amount, ...(column && { pairedColumn: true }), i, j, ref: sources[0], oldValue: amount.value, before }]
    }),
  )
}

function direction(s, at, allowed) {
  const clauses = []
  for (let i = Math.max(0, at - 3); i <= at; i++) {
    if (!allowed(i)) {
      clauses.length = 0
      continue
    }
    for (const part of s.records[i].text.split(/[，。！？；,!?;…\n]/u)) {
      if (part.trim() && !aside.test(part.trim())) clauses.push({ text: part.trim(), ref: i })
    }
  }
  for (let i = clauses.length - 2; i >= 0; i--) {
    const a = clauses[i],
      b = clauses[i + 1]
    if (!opposite(a.text, b.text)) continue
    if (
      [a, b].some(
        (c) =>
          introducedScope(s.records, c.ref) ||
          /[?？]|有人说|引述|听说|转述|据说|错误示范|并非|没有|[“「]/u.test(s.records[c.ref].text),
      )
    )
      continue
    const after = clauses
      .slice(i + 2)
      .filter((r) => r.ref === at)
      .map((r) => r.text)
      .join('，')
    const first =
      /(?:前|上|第[一1])(?:面|边|半|那|一|个|条|部|段){0,5}(?:句|部分|话|说法|个)?(?:话|的|我|才|是){0,3}(?:说|讲|念|读|写|弄|搞)?(?:反|错)了/u
    const last =
      /(?:后|下|第[二2])(?:面|边|半|那|一|个|条|部|段){0,5}(?:句|部分|话|说法|个)?(?:话|的|我|才|是){0,3}(?:说|讲|念|读|写|弄|搞)?(?:反|错)了/u
    const marker = after.split(/[，。！？]/u).find((v) => first.test(v) || last.test(v))
    if (
      b.ref < at &&
      (!marker ||
        (Array.isArray(s.spokenEdits) &&
          s.spokenEdits.some((e) => e?.kind === 'direction' && e.priorRef === a.ref && e.otherRef === b.ref)))
    )
      continue
    if (
      !marker ||
      unsafe.test(marker) ||
      introducedScope(s.records, at) ||
      /据说|转述|听说|引用|引述|有人说|错误示范|[“「]/u.test(after) ||
      first.test(after) === last.test(after) ||
      /[?？]|是否|如果|假如|也许|可能|不是|没有|并未|并非|并不/u.test(s.records[at].text.slice(0, 100))
    ) {
      if (b.ref === at) return { a, b }
      continue
    }
    return { a, b, selected: first.test(marker) ? b : a }
  }
}

const repeat = /(?:仍然|依旧|仍旧|依然|还是|仍为|仍是)(?:是|为)?$/u

function editCandidates(claims, input, at, records, pending, rows, blocked) {
  if (documentRequest(records, at, input)) {
    if (pending) return []
    // Once a document is in scope a failed proof must not fall through
    // to an unrelated amount field on the most recent slide.
    const owners = claims.flatMap(c => {
      const documentRefs = documentProof(records, rows, at, c.ref, c.before, c, input, blocked)
      return documentRefs ? [{ ...c, documentRefs }] : []
    })
    return owners.length === 1 ? owners : []
  }
  const direct = claims.filter((c) => fits(c, input))
  if (pending && input.name && input.q.unit && !input.convert) {
    return claims.filter(c => direct.includes(c) || (
      ((propertyOnly(input.name) && propertyOf(c.attribute) === input.name) ||
        (literalProperty(c, input.name) && strip(records[c.ref].text) === strip(c.before))) &&
      fits(c, { ...input, name: '' })
    ))
  }
  if (direct.length || !propertyOnly(input.name)) return direct
  // A named measure can be repeated immediately without its subject.
  // Require a single literal prior statement and a unique property among
  // this speaker's live claims. A common amount is never an owner.
  const property = input.name
  const matches = claims.filter((c) => propertyOf(c.attribute) === property)
  const eligible = claim => fits(claim, { ...input, name: claim.subject + property })
  if (pending) return matches.filter(eligible)
  if (matches.length !== 1) return []
  const [claim] = matches
  if (claim.ref !== at - 1 || strip(records[claim.ref].text) !== strip(claim.before)) return []
  return eligible(claim) ? [claim] : []
}

const selection = new WeakMap()
function choicesFor(live, rows, at, options) {
  const candidates = options.map(({ i, j, ref, before, after, leadRef }) => ({
    original: live.records[ref], prior: rows[ref], topic: live.outline[i].topicId,
    label: live.outline[i].label, j, before, after,
    ...(leadRef != null && { leadRef, lead: rows[leadRef], cue: live.records[leadRef] }),
  }))
  return options.map((m, index) => {
    const token = {}
    selection.set(token, { session: live.id, record: live.records[at], current: rows[at], candidates, index })
    return { label: m.before + ' → ' + m.value + m.newUnit, token }
  })
}

function sameChoice(live, rows, m, prior) {
  return live.records[m.ref] === prior.original && rows[m.ref] === prior.prior &&
    m.leadRef === prior.leadRef && (m.leadRef == null ||
      (rows[m.leadRef] === prior.lead && live.records[m.leadRef] === prior.cue)) &&
    m.before === prior.before && m.after === prior.after && m.j === prior.j &&
    live.outline[m.i].topicId === prior.topic && live.outline[m.i].label === prior.label
}

// Only in-memory choices from the presenter are actionable. Re-parse on
// click, requiring all journal row identities and the same candidate text.
// Do not let a delayed click reapply a superseded correction or a split row.
export function resolveSpokenChoice(live, ref, rows, token) {
  const proof = selection.get(token)
  if (!proof || proof.session !== live.id || live.records[ref] !== proof.record || rows[ref] !== proof.current) return
  const result = revisionFor(live, [ref], rows, proof)
  if (result?.outline && result.spokenEdits?.at(-1)?.manual === true) return result
}

// A serial excerpt may contain two independent literal readings. If the
// last one was explicitly withdrawn, its source cannot also be a dependency
// of the surviving hand pick. Only trim that last point on a local choice.
// Keep the unmodified transcript, and never reindex an existing edit.
function withdrawnTail(live, rows, branch, match, withdrawn, allowed) {
  if (!match.manual || !withdrawn?.size || !branch.from || !branch.topicId ||
      live.corrected || live.showcase || live.photos?.[branch.label] ||
      live.spokenEdits?.some(e => e.topicId === branch.topicId)) return false
  const refs = live.sources[branch.label], tail = refs?.at(-1)
  if (!Array.isArray(refs) || !withdrawn.has(tail) || refs.length !== branch.points.length ||
      match.j >= refs.length - 1 || !explicitRemoval.test(live.records[tail + 1]?.text?.trim() || '')) return false
  return refs.every((ref, n) => {
    const r = live.records[ref]
    return Number.isSafeInteger(ref) && ref === refs[0] + n && branch.pointSources?.[n] === ref &&
      (ref === tail || allowed(ref)) && ready(r) && !reportPending(r) && !r.replayed &&
      r.speaker === live.records[match.ref].speaker && rows[ref]?.text === r.text &&
      r.text.replace(/[。！!]$/u, '') === branch.points[n] &&
      !!describeAmount(branch.points[n], true) && !evidenceScope(r.text) && !introducedScope(live.records, ref)
  })
}

function applyValues(live, matches, rows, at, allowed, save, withdrawn) {
  // All targets were checked against the original outline. Apply all or
  // none. A second target must not depend on a first, uncommitted mutation.
  const outline = [...live.outline],
    sources = { ...live.sources }
  const edits = []
  if (matches.every(m => m.before === m.after)) return { revisit: true, active: matches.at(-1).i }
  for (const m of matches) {
    const { i, j, ref, before, after, subject, attribute, time, unit, oldValue, value, quote, leadRef } = m
    // The local excerpt lane verifies every clause on replay. Keep an
    // unchanged confirmation there if another clause really changed.
    if (after === before && !literalCorrections(live)) continue
    const branch = outline[i]
    const trim = withdrawnTail(live, rows, branch, m, withdrawn, allowed)
    const points = trim ? branch.points.slice(0, -1) : [...branch.points]
    const pointSources = points.map((_, k) => branch.pointSources?.[k] ?? null)
    if (trim) sources[branch.label] = sources[branch.label].slice(0, -1)
    points[j] = after
    pointSources[j] = at
    outline[i] = { ...branch, points, pointSources, ...(trim && { excerptClosed: true }) }
    sources[branch.label] = [
      ...new Set([...(sources[branch.label] || []), ...(leadRef != null ? [leadRef] : []), at]),
    ]
    edits.push({
      kind: 'value',
      topicId: branch.topicId,
      slot: j,
      pointId: branch.topicId + '/' + j,
      subject,
      attribute,
      time,
      unit,
      before,
      after,
      oldValue,
      value,
      quote,
      priorRef: ref,
      priorSourceId: rows[ref].sourceId,
      priorRevision: rows[ref].revision,
      ...(m.newUnit !== unit && { newUnit: m.newUnit }),
      ...(m.manual && { manual: true }),
      ...(m.localRepair && { localRepair: true }),
      ...(m.documentRefs && { documentRefs: m.documentRefs }),
      ...(leadRef != null && {
        leadRef,
        leadSourceId: rows[leadRef].sourceId,
        leadRevision: rows[leadRef].revision,
      }),
    })
  }
  const active = outline[matches.at(-1).i]
  const clean = outline.flatMap((topic, i) => {
    const keep = topic.points.map((point, k) => {
      const origin = topic.pointSources?.[k]
      if (!Number.isSafeInteger(origin) || origin >= at || !allowed(origin)) return true
      const edit = edits.find((e) => obsoleteQuote(point, live.records[origin], e))
      if (!edit) return true
      ;(edit.retired ??= []).push({
        topicId: topic.topicId,
        slot: k,
        ref: origin,
        revision: rows[origin].revision,
      })
      return false
    })
    if (keep.every(Boolean)) return [topic]
    if (!keep.some(Boolean)) {
      delete sources[topic.label]
      return []
    }
    return [
      {
        ...topic,
        points: topic.points.filter((_, k) => keep[k]),
        pointSources: topic.pointSources.filter((_, k) => keep[k]),
      },
    ]
  })
  return save(
    { outline: clean, sources, active: clean.findIndex((b) => b.topicId === active.topicId) },
    ...edits,
  )
}

const localSpeech = speech => speech === 'whisper' || speech === 'whisper-speakers'

export function spokenRevision(live, refs, rows) {
  if (live.speech === 'aliyun') return revisionFor(live, refs, rows)
  // A single final from an on-device recognizer can use the same local
  // correction as the excerpt lane. Leave ordinary dictation untouched.
  if (localSpeech(live.speech) && refs.length === 1)
    return excerptRevision(live, refs[0], rows)
}

// A neutral final may have occupied the free last slot of a paragraph
// containing corrected figures. Withdrawing only that final must not
// remove both earlier points along with it. Keep the raw record intact.
function withdrawContinuation(live, rows, at) {
  const b = live.outline.at(-1), last = at - 1, r = live.records[last]
  const refs = live.sources?.[b?.label]
  if (!b?.from || b.spokenTopic || b.excerptClosed || live.photos?.[b.label] ||
      !Array.isArray(refs) || refs.at(-1) !== last || refs.indexOf(last) !== refs.length - 1 ||
      b.points.length < 2 || b.pointSources?.length !== b.points.length || b.pointSources.at(-1) !== last ||
      !currentValueSource(live, rows, last) || !currentValueSource(live, rows, at) ||
      r.speaker !== live.records[at].speaker || r.text.trim().replace(/[。！!]$/u, '') !== b.points.at(-1) ||
      !Array.isArray(live.spokenEdits) ||
      live.spokenEdits.some(e => e?.kind !== 'value' || e.at >= last || e.manual || e.documentRefs) ||
      !live.spokenEdits.some(e => e.topicId === b.topicId && b.pointSources[e.slot] === e.at &&
        b.points[e.slot] === e.after)) return
  const view = screenSources(live, rows)
  if (!view.withdrawn.has(last) || refs.slice(0, -1).some(i => view.blocked.has(i) ||
      !currentValueSource(live, rows, i)) || b.pointSources.slice(0, -1).some(i => i >= last || !refs.includes(i)))
    return
  const prior = { ...b, points: b.points.slice(0, -1), pointSources: b.pointSources.slice(0, -1),
    excerptClosed: true }
  return { outline: [...live.outline.slice(0, -1), prior],
    sources: { ...live.sources, [b.label]: refs.slice(0, -1) }, active: -1 }
}

// The raw-excerpt lane has no writer response to intercept. It still
// needs the same versioned change of an existing assertion. Only parse a
// potential edit here, not every ordinary sentence on a local microphone.
export function excerptRevision(live, ref, rows) {
  const text = live.records[ref]?.text
  if (!text || !rows?.[ref]?.sourceId || rows[ref].text !== text) return
  // The first ordinary final may change the outline before the first
  // projection. This is the last moment the original archive can be checked.
  if (ref === live.engineV2?.sources?.length && ref + 1 === live.records.length)
    rememberValueArchive(live, rows, ref)
  rememberValueTurn(live, rows, ref)
  const withdrawal = withdrawValueEdit(live, rows, ref)
  if (withdrawal) return withdrawal
  // A stand-alone request about the previous amount is not a new
  // excerpt. Keep it in the journal for the following final to cite.
  if (valueCue(live, ref)) return { revisit: true }
  const pointed = pointsToLast(live, ref)
  const instructions = pointed && addressedCorrections(live, rows, ref, readCorrections(live.records, ref, true, true))
  if (valueReferenceConflict(live, ref, instructions))
    return { reason: '请核对上一句的对象、原数和单位，再更正。', reviewOnly: true }
  if (literalCorrections(live) && live.guardSources && ref > 0 &&
      ref === live.records.length - 1 && explicitRemoval.test(text.trim()))
    return withdrawContinuation(live, rows, ref)
  if (
    !change.test(text) &&
    !changeVerb.test(text) &&
    !/说反了|说错了/u.test(text) &&
    !correctionCue(live.records[ref - 1]?.text) && !instructions?.commands?.length
  ) {
    // The ordinary excerpt selector could otherwise republish the first
    // half of a delayed pair whose second reading is already obsolete.
    if (literalCorrections(live) && /(?:[1-9]\d{3}年|元)/u.test(text) && Array.isArray(live.spokenEdits) &&
        live.spokenEdits.some(e => e?.kind === 'value') &&
        screenSources(live, rows).retired(text)) return { revisit: true }
    return datedValuePoints(live, rows, ref)
  }
  if (literalCorrections(live) && earlyCorrection(text) && ref === live.records.length - 1) {
    const spokenEdits = guardedValueEdits(live, rows)
    const outline = live.saving && !live.engineV2 ? guardedValueOutline(live, rows) : live.outline
    // A new, independently recorded point can still have its own
    // correction. Resolve it with the older sources already ineligible.
    const newlyHeld = spokenEdits !== live.spokenEdits &&
      spokenEdits.filter((e, i) => e !== live.spokenEdits[i])
    if ((outline !== live.outline || newlyHeld) && !disputedReading(live.records[ref])) {
      const result = revisionFor({ ...live, outline, spokenEdits }, [ref], rows)
      const fresh = result?.spokenEdits?.filter(e => e.at === ref)
      if (fresh?.length && fresh.every(e => e.kind === 'value' &&
          (!newlyHeld || newlyHeld.every(old => old.at < e.priorRef && old.pointId !== e.pointId)))) return result
    }
    if (spokenEdits !== live.spokenEdits || outline !== live.outline) return {
      outline, sources: live.sources, spokenEdits, active: -1,
      notice: '原来的金额和更正记录暂时无法核对，已暂停展示。请核对原话。',
    }
    if (disputedReading(live.records[ref]))
      return { reason: '请先核实这句话的原文和署名。', reviewOnly: true }
  }
  const expanded = archivedDatedTarget(live, rows, ref)
  if (expanded) {
    const result = revisionFor(expanded, [ref], rows)
    if (result?.spokenEdits?.some(e => e.at === ref && e.kind === 'value')) return result
    return { reason: '这两笔记录的更正尚未核实，请对照日期、对象和单位。', reviewOnly: true }
  }
  return revisionFor(live, [ref], rows)
}
function revisionFor(live, refs, rows, proof) {
  if (
    !['aliyun', 'whisper', 'whisper-speakers'].includes(live.speech) ||
    live.needsReview ||
    live.summaryReview ||
    refs.length !== 1
  )
    return
  const at = refs[0],
    current = live.records[at]
  if (!ready(current)) return
  const text = current.text.trim()
  const log = Array.isArray(live.spokenEdits) ? live.spokenEdits : []
  if (log.some((e) => e?.priorRef === at || e?.at === at)) return { revisit: true }
  const view = screenSources(live, rows, at)
  const { blocked, choices, withdrawn } = view
  const held = reason => ({ reason, reviewOnly: true })
  if (unassignedSpeaker(live.speech, current.speaker) &&
      (earlyCorrection(text, correctionCue(live.records[at - 1]?.text)) || /说反了|说错了/u.test(text)))
    return held('不能确认是同一位发言人，请核对原话后再更正。')
  if (literalCorrections(live) && choices?.get(at) === 'recheck' && earlyCorrection(text))
    return held('更正所指的来源无法唯一核实，请核对原话。')
  if (choices?.get(at) === 'citation') return { revisit: true }
  if (choices?.get(at) === 'formula') return { revisit: true, notice: '已在本机更新公式' }
  if (pairCorrectionSources(live, rows, view, at))
    return { revisit: true, notice: '已在原图更新数值和差额。' }
  const unresolved = choices?.get(at) === 'pending'
  const allowed = (i) =>
    !blocked.has(i) &&
    ready(live.records[i]) &&
    !(localSpeech(live.speech) && live.records[i].replayed) &&
    live.records[i].speaker === current.speaker &&
    rows[i]?.text === live.records[i].text
  if (!allowed(at)) return conversionReview(live, rows, at, view)
  const revision = rows[at].revision
  const save = (result, ...edits) => ({
    ...result,
    spokenEdits: [
      ...log,
      ...edits.map((edit, index) => bindValue({
        ...edit,
        ...(edit.kind === 'value' && !edit.manual && typeof live.id === 'string' &&
          /^[a-zA-Z0-9_-]{1,128}$/u.test(live.id) && { editSession: live.id }),
        at,
        revision,
        sourceId: rows[at].sourceId,
        version: (log.at(-1)?.version || 0) + index + 1,
      }, live, rows, undefined, result)),
    ],
  })
  if (unfinished.test(text) && !/[。！？;；!?\n].+/u.test(text)) return held('语句未说完，保留字幕等待下文')
  const reversed = direction(live, at, allowed)
  if (reversed) {
    const { a, b, selected } = reversed
    const remove = [a.text, b.text]
    const outline = live.outline.flatMap((topic) => {
      const keep = topic.points.map(
        (p, k) => !remove.includes(strip(p)) || ![a.ref, b.ref].includes(topic.pointSources?.[k]),
      )
      if (keep.every(Boolean)) return [topic]
      const points = topic.points.filter((_, k) => keep[k])
      return points.length
        ? [{ ...topic, points, pointSources: topic.pointSources.filter((_, k) => keep[k]) }]
        : []
    })
    const base = { ...live, outline }
    if (!selected) {
      const note = held('方向相反，请确认是对举还是口误')
      if (outline.length === live.outline.length && outline.every((t, i) => live.outline[i] === t))
        return note
      return save(
        { outline, sources: live.sources, active: -1, ...note },
        { kind: 'pending', priorRef: a.ref },
      )
    }
    const next = mergeTopics(
      base,
      [{ label: '口头更正', points: [selected.text], pointSources: [selected.ref] }],
      [...new Set([selected.ref, at])],
    )
    return save(next, {
      kind: 'direction',
      selectedRef: selected.ref,
      priorRef: a.ref,
      priorSourceId: rows[a.ref].sourceId,
      priorRevision: rows[a.ref].revision,
      otherRef: b.ref,
      otherSourceId: rows[b.ref].sourceId,
      otherRevision: rows[b.ref].revision,
      before: selected === b ? a.text : b.text,
      after: selected.text,
      quote: text,
    })
  }
  if (!/[\d零一二两三四五六七八九十百千]/u.test(text)) return
  const claims = oldClaims(live, rows, at, allowed, view.retired)
  const waiting = unresolved || choices?.get(at) === 'review'
  if (!claims.length) return waiting ? held('更正对象无法核实，请对照原话确认') : undefined
  const previous = allowed(at - 1) ? live.records[at - 1].text.trim() : ''
  const clauses = text
    .split(/[，。！？；,!?;\n]/u)
    .map((s) => s.trim())
    .filter(Boolean)
  if (
    !/[?？]/u.test(text) &&
    clauses.slice(0, -1).every((s) => /^(?:另外|同时|与此同时|而且|然后|至于|还有|此外)$/u.test(s))
  ) {
    const q = readAmount(clauses.at(-1))
    if (q && repeat.test(q.bare)) {
      const name = q.bare.replace(repeat, '')
      const repeated = claims.filter(
        (c) =>
          c.oldValue === q.value &&
          c.unit === q.unit &&
          c.subject === subjectOf(name) &&
          c.time === q.time &&
          c.bare.startsWith(name),
      )
      if (repeated.length === 1) return { revisit: true, active: repeated[0].i }
    }
  }

  const literal = literalCorrections(live)
  const parsed = addressedCorrections(live, rows, at, readCorrections(live.records, at, !!previous, literal))
  const { commands, review } = parsed
  if (!proof && literal && (waiting || commands.some(({ input }) => input.q.literalUnit))) {
    const repairs = localRepairs(live, rows, blocked, at, parsed, claims)
    if (repairs) return applyValues(live, repairs, rows, at, allowed, save)
  }
  const pointedRef = requiredValueRef(live, at)
  const requests = commands.map(({ input, anonymous, leadRef }) => {
    let options = editCandidates(claims, input, at, live.records, unresolved, rows, blocked)
    if (literal && options.some(c => (pointedRef != null && c.ref !== pointedRef) ||
        missingMeasure(c, input.q) ||
        !exactDatedTarget(live, c, live.outline[c.i].topicId + '/' + c.j, c.ref, input)))
      return { anonymous, options: [] }
    // Without the independent proof above, do not drop a final 了.
    // Offer intact originals alongside competing exact matches.
    if ((!options.length || unresolved) && literal && commands.length === 1 && !review &&
        !input.old && !input.convert && input.q.unit && !input.q.literalUnit &&
        /^[\p{L} ]{3,32}$/u.test(input.name) && !propertyOnly(input.name) &&
        !documentRequest(live.records, at, input)) {
      const actions = claims.filter(c => c.bare === input.name + '了' &&
        c.time === input.time && c.unit === input.q.unit && c.literal === input.q.literal &&
        !c.literalUnit && !missingMeasure(c, input.q) && live.records[c.ref].text.trim().replace(/[。！!]$/u, '') === c.before)
      if (actions.length) {
        options = [...new Set([...options, ...actions])]
        anonymous = true
      }
    }
    return { anonymous, options: options.map(c => {
      const newUnit = input.q.unit || c.unit
      const value = input.q.value
      const after = c.oldValue === value && c.unit === newUnit ? c.before : c.prefix + value + newUnit + c.trail
      return { ...c, value, newUnit, quote: input.quote, after, ...(leadRef != null && { leadRef }) }
    }) }
  })
  if (!requests.length) {
    if (unresolved && !previous && correctionCue(live.records[at - 1]?.text))
      return held('还不能确认这句是否在更正前文。请校对本段，或重说对象、数值和单位。')
    if (unresolved) return held('更正对象无法核实，请对照原话确认')
    const candidates = claims.filter((c) =>
      measures(text).some((m) => m === c.oldValue || m === c.oldValue + c.unit),
    )
    if (candidates.length > 1 && /(?:改一下|要改|哪个|更正|改为|改到|说错)/u.test(text) && text.length < 45)
      return held('待核对 · ' + [...new Set(candidates.map((c) => c.subject))].join(' / '))
    if (waiting || review) return held('更正信息不完整或有保留，请核对原话、对象和单位')
    return
  }
  if (review || requests.some(r => !r.options.length))
    return held('更正信息不完整或有保留，请核对原话、对象和单位')
  // Withdrawing one of two potential sources is not a choice of the
  // survivor. Offer only eligible targets and still ask the presenter.
  if (unresolved || requests.some((r) => r.options.length !== 1 || r.anonymous)) {
    if (requests.length > 1) return held('多个修改中有未指明的对象，请分别确认')
    const options = requests[0].options.filter((e) => e.before !== e.after)
    if (proof) {
      if (options.length !== proof.candidates.length ||
          !options.every((m, i) => sameChoice(live, rows, m, proof.candidates[i]))) return
      const prior = proof.candidates[proof.index]
      if (options.filter(m => sameChoice(live, rows, m, prior)).length !== 1) return
      return applyValues(live, [{ ...options[proof.index], manual: true }], rows, at, allowed, save, withdrawn)
    }
    return { reason: '请选择要更正的项目', choices: choicesFor(live, rows, at, options) }
  }
  if (proof) return
  const matches = requests.map((r) => r.options[0])
  if (new Set(matches.map((m) => m.i + '/' + m.j)).size !== matches.length)
    return held('同一项出现多个修改，请确认最终数值')
  if (matches.length > 1) return applyValues(live, matches, rows, at, allowed, save)
  const { i, ref, subject, oldValue, value, quote, newUnit, unit } = matches[0]
  if (oldValue === value && newUnit === unit) {
    // A confirmation can follow a short answer about a *different* owner.
    // Suppress only the repeated value. Keep that answer as literal evidence,
    // never by copying a number out of a neighbouring question.
    if (clauses.length === 1) return { revisit: true, active: i }
    if (
      clauses.at(-1) !== quote ||
      !/(?:哪[个一款项组种些类位家辆座间]|谁)[^。！？!?]{0,36}[?？。.]?$/u.test(previous)
    )
      return
    const reply = clauses.slice(0, -1).filter((s) => !/^(?:对|是的|没错|正确|对的|好)$/u.test(s))
    if (reply.length !== 1 || reply[0].length > 20 || unsafe.test(reply[0])) return
    const named = own(reply[0])
    const peers = claims.filter(
      (c) =>
        c.subject !== subject &&
        c.subject === subjectOf(named) &&
        c.prefix.startsWith(named) &&
        previous.includes(c.oldValue + c.unit),
    )
    if (peers.length !== 1) return
    const peer = peers[0]
    const label = live.outline[peer.i].label
    const linked = mergeTopics(live, [{ label, points: [reply[0]], pointSources: [at] }], [at])
    return save(
      { ...linked, revisit: true },
      {
        kind: 'answer',
        questionRef: at - 1,
        questionSourceId: rows[at - 1].sourceId,
        questionRevision: rows[at - 1].revision,
        peerRef: peer.ref,
        peerSourceId: rows[peer.ref].sourceId,
        peerRevision: rows[peer.ref].revision,
        topicId: live.outline[peer.i].topicId,
        subject: peer.subject,
        quote: reply[0],
        confirmedRef: ref,
        confirmed: quote,
      },
    )
  }
  return applyValues(live, matches, rows, at, allowed, save)
}

// A delayed gap repair or a quoted error must not bring the old assertion
// back under a fresh heading. Scope this filter to the same subject and time.
export function currentPoints(live, incoming) {
  const aliyun = live.speech === 'aliyun'
  const log = Array.isArray(live.spokenEdits) ? live.spokenEdits : []
  const corrected = aliyun || (localSpeech(live.speech) && log.length > 0)
  if (!corrected && !incoming.some(b => b.points.some(unfinishedName))) return incoming
  const priorDirections = new Set()
  const priorValues = new Set()
  const latest = new Map()
  for (const edit of log) {
    if (edit?.kind === 'value' && edit.before) {
      // A delayed outline may contain a previous command instead of the
      // resulting fact. Retire the superseded clause, not its live peer.
      const prior = latest.get(edit.pointId)
      if (prior?.quote && prior.at === edit.priorRef && prior.after === edit.before)
        priorValues.add(strip(prior.quote))
      latest.set(edit.pointId, edit)
      priorValues.add(strip(edit.before))
      priorValues.delete(strip(edit.after))
    }
    if (edit?.kind !== 'direction' || !edit.before) continue
    priorDirections.add(strip(edit.before))
    priorDirections.delete(strip(edit.after))
  }
  const obsoleteDirection = (value) =>
    typeof value === 'string' && [...priorDirections].some((old) => strip(value).includes(old))
  return incoming.flatMap((b) => {
    if (corrected && (obsoleteDirection(b.label) || retiredClause(b.label, priorValues))) return []
    const keep = b.points.map((point, i) => {
      if (unfinishedName(point)) return false
      if (!corrected) return true
      if (aliyun && unfinished.test(point)) return false
      if (obsoleteDirection(point) || retiredClause(point, priorValues)) return false
      const row = live.records[b.pointSources?.[i]]
      if (log.some((e) => e?.kind === 'value' && obsoleteQuote(point, row, e))) return false
      const m = (literalCorrections(live) && correctionClaim(point, true)) || readAmount(point, true)
      if (!m) return true
      const subject = m.subject ?? subjectOf(m.prefix)
      const attribute = propertyOf(m.attribute ?? own(m.bare).slice(subject.length))
      // An unattributed quantitative echo of a correction cannot acquire
      // a fresh owner from the previous outline.
      if (
        log.some(
          (e) =>
            e?.kind === 'value' &&
            e.value === m.value &&
            e.unit === m.unit &&
            row?.text.includes(e.subject) &&
            /(?:都|一起|全部).{0,6}(?:变|改|更新)/u.test(point) &&
            !point.includes(e.subject),
        )
      )
        return false
      return !log.some(
        (e) =>
          e?.kind === 'value' &&
          subject === e.subject &&
          m.time === e.time &&
          (!attribute || attribute === propertyOf(e.attribute || '')) &&
          (((!m.unit || m.unit === e.unit) && e.oldValue === m.value) ||
            ((!m.unit || m.unit === (e.newUnit || e.unit)) && e.value === m.value)),
      )
    })
    const points = b.points.filter((_, i) => keep[i])
    if (!points.length) return []
    return points.length === b.points.length
      ? [b]
      : [{ ...b, points, ...(b.pointSources && { pointSources: b.pointSources.filter((_, i) => keep[i]) }) }]
  })
}
