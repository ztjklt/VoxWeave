import { posterAdjacent, posterClock } from './adapters.js'
import { dictatedLabel } from '../namingOrigin.js'
import { buildKnowledge } from './graph.js'
import { alteredAttribution, chapterTitle, savedReply } from './contentRoles.js'
import { attachNamedExplanations } from './namedExplanations.js'
import { keepSourcePoints } from './pointIdentity.js'
import { fastMetric } from './metrics.js'
import { pendingPrice } from './priceReview.js'
import { pairRequests, projectPairs, retainPairSibling } from './pairProjection.js'
import { choiceControls, localChoice, predatesBranch, validDirection, valueProjection, visibleEdits } from './valueProjection.js'
import { receiptChanges, receiptCaptions, receiptSentence } from './receiptProjection.js'
import { excerptHeading, excerptOffset, publicMap } from '../publicMap.js'
import { contentGraph } from '../stageGraph.js'
import { projectionPolicy } from '../stageRelations.js'
import { relationLabels, validateProposals } from './proposals.js'
import { hiddenSpeech } from '../speechRelations.js'
import { scalarCorrection, scalarProof, obsoleteScalar } from './formulaCorrections.js'
import { sentenceRef, staleSentence } from '../directorySegments.js'
import { holdReadings, readingContext } from './readingContext.js'
import { cancelsPreviousChange, correctionCue, earlyCorrection } from './spokenCommands.js'
import { explicitRemoval, privacyRemoval, privateWithdrawal } from '../withdrawal.js'
import { followsScreenOrder } from '../nextScreen.js'
import { pendingProjection, reportPending } from '../reportPolicy.js'
import { adjacentPublicFinals, adjacentUnattributedFinals, denialNeighbor, disavowedTurn, validRef, evidenceIndex, evidenceScope, introducedScope, omitLineQuote, quotedScope, unframedAdvice } from './evidence.js'
import { firstHandPosition, headingRisk, literalSubject, priorRoleSubject, subjectName, supportsSavedCharge } from './claimChecks.js'
import { describeAmount, propertyOf, readAmount, sameFact } from './spokenValues.js'
import { commonReferences } from './references.js'
import { concept, nameIndex, statements } from './relations.js'
import { collectSubjects, returnTarget } from './collections.js'
import { organizeThreads } from './threads.js'
import { regionLinks } from './connections.js'
import { sceneBranches, stageMode } from '../stageScenes.js'
import { isGesture } from '../visuals.js'
import { disputed, isQuestion, unreliable } from '../statementChecks.js'
import { openFragment } from './clauseCoverage.js'
import { recapAnswer } from './recapAnswer.js'
import { receiptStill, stagePerformances } from '../motion/score.js'
import { conflicts as penConflict, subjectCandidate } from '../pen/naturalSubject.js'
import { sharedMoment } from '../pen/momentInSpeech.js'
import { isLiveGesture } from '../pen/liveGesture.js'
import { placePosters, withdrawLastPoster } from '../presentation.js'
import { rememberPosterStops } from '../recordingSpan.js'
import { rememberPresented } from './captureVeto.js'
import { imageCredit, isImageProvider } from '../artProvider.js'
import { collectionHints } from './collectionMemory.js'

export function engineMode(search) {
  const q = new URLSearchParams(search).get('engine')
  return ['on', 'shadow', 'preview'].includes(q) ? q : 'legacy'
}
const clock = (s) =>
  typeof s === 'string' && /^\d{1,3}:\d\d(?::\d\d)?$/.test(s)
    ? s.split(':').reduce((n, v) => n * 60 + Number(v), 0)
    : undefined
const nums = (s) => s.match(/\d+(?:\.\d+)?/g) || []
const validText = (s, safe) =>
  typeof s === 'string' &&
  !!s.trim() &&
  safe(s) &&
  !hiddenSpeech(s) &&
  !/(?:https?|javascript|data|file):|[<>]/iu.test(s)
const sourceIds = (live, label) => (Array.isArray(live.sources?.[label]) ? live.sources[label] : [])
// A later quote can explain an earlier mistake. Preserve that recording
// for review and for independent picture requests, but never re-promote
// its retired direction as an unqualified heading, point or auto-caption.
function retiredDirections(live, rows, blocked) {
  const retired = new Set()
  const compact = text => String(text || '').replace(/[\p{P}\s]/gu, '')
  for (const edit of Array.isArray(live.spokenEdits) ? live.spokenEdits : []) {
    if (edit?.kind !== 'direction') continue
    const before = compact(edit.before)
    if (before) retired.add(before)
    if (validDirection(edit, rows, blocked)) retired.delete(compact(edit.after))
    else if (edit.after) retired.add(compact(edit.after))
  }
  if (!retired.size) return () => false
  return text => {
    const value = compact(text)
    for (const old of retired) if (value.includes(old)) return true
    return false
  }
}
// Only oral fillers and punctuation are optional. Never match a suffix
// after a negation or remove a question mark.
const spokenSentence = (text) =>
  text
    .replace(/^(?:而且|所以|最后总结|总结一下|综上所述|(?:我(?:们)?的)?(?:结论|答案)是)[，,：:\s]*/u, '')
    .replace(/[，,]其实(?:我们)?/gu, '')
    .replace(/一起来/gu, '一起')
    .replace(/[，,。！!\s]/gu, '')

// In a saved outline a speaker may return to an established subject as
// the means of doing something. An earlier quotation in this same final
// must not own the later sentence. Require both a separate, still-public
// literal origin and a unique means phrase. Check the whole new statement
// independently of its topic; the old subject proves no new outcome.
function repeatedTopic(b, point, i, source, ids, live, rows, blocked, refs) {
  const name = b.label
  if (live.records[i].imported || !Array.isArray(b.pointSources) || b.points.length < 2 || !ids.includes(i) ||
      b.pointSources.length !== b.points.length || b.points.some(p => /\p{N}/u.test(p)) ||
      !/^[\p{L}]{2,12}$/u.test(name) || /将|会|能|可|要|同意/u.test(name))
    return
  const at = source.indexOf(name)
  if (at < 2 || at !== source.lastIndexOf(name) || !/[,，]/u.test(source[at + name.length]) ||
      !/(?:通过|借助|依靠|利用|依托|采用)$/u.test(source.slice(0, at))) return
  const established = b.points.some((p, k) => {
    const j = b.pointSources[k]
    if (!Number.isInteger(j) || j >= i || !ids.includes(j) || blocked.has(j) || refs.has(j)) return false
    const r = live.records[j]
    return r?.recorded && !r.imported && rows[j]?.text === r.text && r.speaker === live.records[i]?.speaker &&
      p === r.text.replace(/[。！!]$/u, '') && literalSubject(name, p) &&
      !evidenceScope(r.text) && !unreliable.test(r.text) && !disputed.test(r.text) && !isQuestion(r.text) &&
      !headingRisk(name, p, r.text, true)
  })
  if (!established) return
  const sentence = source.match(/[^。！？!?；;\n]+[。！？!?；;]?/gu)?.find(s => s.includes(name))?.trim()
  if (!sentence) return 'unverified'
  // Do not assume the next full stop switched the voice back from quoted
  // speech. Only an explicit return to the speaker's own view qualifies.
  const previous = source.slice(0, source.indexOf(sentence)).split(/[。！？!?；;\n]/u).filter(Boolean).at(-1)
  if ((previous && !/^(?:(?:但(?:是)?|可是|然而|不过|其实)[，,\s]*)?我(?:们)?(?:认为|相信|主张|不同意|不相信|不赞成|反对|的(?:观点|看法|结论))/u.test(previous.trim())) ||
      !/^(?:通过|借助|依靠|利用|依托|采用)/u.test(spokenSentence(sentence)) ||
      /[\p{N}％%]/u.test(sentence) ||
      quotedScope(source, sentence) || introducedScope(live.records, i) ||
      evidenceScope(sentence) || isQuestion(sentence) || unreliable.test(sentence) ||
      disputed.test(sentence) || openFragment(sentence) || /[“”「」『』"]/u.test(source) ||
      spokenSentence(sentence) !== spokenSentence(point)) return 'unverified'
  return 'supported'
}

function cited(row, i, live, rows, blocked) {
  return !!(row?.recorded && row.text && !row.private && !row.withdrawn && !row.imported &&
    !row.partial && !row.draft && !row.provisional && row.final !== false && !row.speakerReview &&
    !row.review && !row.checking && !row.captionCheck && !row.repair?.falseStart &&
    !blocked.has(i) && rows[i]?.text === row.text && !introducedScope(live.records, i) &&
    !disavowedTurn(live.records, i))
}

// Recheck both sides from their individual final records. The subject
// does not supply the speaker's position or attach it to the other voice.
function opposingPositions(b, k, live, rows, blocked) {
  const ids = sourceIds(live, b.label)
  const read = index => {
    const i = b.pointSources?.[index], row = live.records[i]
    if (!Number.isSafeInteger(i) || !ids.includes(i) || !row?.speaker ||
        !cited(row, i, live, rows, blocked)) return
    return firstHandPosition(b.label, b.points[index], row.text)
  }
  const stance = read(k)
  if (!stance) return false
  const speaker = live.records[b.pointSources[k]].speaker
  return b.points.some((_, j) => {
    if (j === k || live.records[b.pointSources?.[j]]?.speaker === speaker) return false
    const other = read(j)
    return other?.target === stance.target && stance.supports !== other.supports
  })
}

// A correction which leaves another subject unchanged requires two
// verifiable facts as they stood at the time of the correction. Replay
// only literal, same-speaker, same-unit edits on their original slots.
// This proof does not replace the final revocation checks in valueProjection.
const updateVerb = /(?:修改|调整|更新|更正|纠正|修正|改)(?:一下)?(?:成|为|到|至)$/u
const unchangedOwner = /^(\p{L}{2,16}?)(?:不变|不动|不做调整)$/u
function namedMeasure(b, value) {
  return !b.from && b.points.length === 1 && b.pointSources?.length === 1 &&
    !!value?.attribute && value.prefix === value.subject + value.attribute && b.label === value.prefix
}
function linkedMeasure(history, refs, origin, live, rows, blocked) {
  if (refs[0] !== origin) return false
  let i = 0
  for (const e of history) {
    if (e.priorRef !== refs[i] || e.at <= e.priorRef) return false
    if (e.manual) {
      if (e.manual !== true || e.editSession != null || (!blocked.has(e.at) && !localChoice(live, rows, e))) return false
    } else if (e.editSession !== live.id) return false
    if (e.leadRef != null && (!e.manual || e.leadRef !== e.at - 1 || refs[++i] !== e.leadRef)) return false
    if (refs[++i] !== e.at) return false
  }
  return refs.length === i + 1
}
function heldCorrections(live, rows, edits) {
  const held = new Set(), slots = new Set()
  const mentionsPeer = s => typeof s === 'string' && /[，,]/u.test(s) &&
    /不(?:变|动|做调整)(?=[\s\p{P}吗呢吧]|$)/u.test(s)
  for (const e of edits) {
    if (e?.kind !== 'value') continue
    if (mentionsPeer(rows[e.at]?.text) || mentionsPeer(live.records[e.at]?.text)) {
      slots.add(e.pointId)
      held.add(e.at)
    }
  }
  for (const e of edits)
    if (e?.kind === 'value' && (slots.has(e.pointId) || held.has(e.priorRef))) held.add(e.at)
  return held
}
export function correctionProofs(live, rows, blocked, edits, desk, siblings) {
  const chains = new Map(), counts = new Map(), byTopic = new Map(), byName = new Map()
  const disputedSlots = new Set()
  for (const b of live.outline) {
    byTopic.set(b.topicId, byTopic.has(b.topicId) ? null : b)
    byName.set(b.label, byName.has(b.label) ? null : b)
  }
  for (const e of edits) {
    if (e?.kind !== 'value') continue
    const key = e.topicId + '/' + e.slot
    if (e.pointId !== key || (e.editSession != null && e.editSession !== live.id)) {
      disputedSlots.add(key)
      disputedSlots.add(e.pointId)
    }
    if (!chains.has(key)) chains.set(key, [])
    chains.get(key).push(e)
    counts.set(e.at, (counts.get(e.at) || 0) + 1)
  }
  // A later edit cannot stand in for its predecessor. First establish
  // the complete path from the retained final back to the first source.
  const tracks = [], steps = new Map()
  for (const b of live.outline) {
    const refs = sourceIds(live, b.label)
    const at = n => Number.isSafeInteger(n) && refs.includes(n) && cited(live.records[n], n, live, rows, blocked)
    // The legacy filter also runs on plain records to redact stale
    // sentences. It cannot certify a corrected branch for export.
    const version = (i, id, revision) =>
      typeof id === 'string' && !!id && Number.isSafeInteger(revision) && revision > 0 &&
      (rows[i]?.sourceId ? rows[i].sourceId === id && rows[i].revision === revision :
        rows[i] === live.records[i] && !live.engineV2 && revision === 1 && id === 'r' + (i + 1))
    for (const [slot, point] of b.points.entries()) {
      const key = b.topicId + '/' + slot
      const history = chains.get(key) || []
      const origin = history.length ? history[0].priorRef : b.pointSources?.[slot]
      const start = history.length ? history[0].before : point
      const value = describeAmount(start)
      if (!value) continue
      const speaker = live.records[origin]?.speaker
      const track = { b, slot, value, speaker, ref: origin, valid: false }
      tracks.push(track)
      if (disputedSlots.has(key)) continue
      // A standalone attribute without its owner is never such proof.
      // Require a separate, literal whole claim from its own final.
      // On reopening, a withheld hand pick must neither certify the new
      // amount nor invalidate a separate claim made before this branch.
      const withheld = history.some(e => e.manual && blocked.has(e.at)) &&
        history.at(-1).at === b.pointSources?.[slot] && version(origin, history[0].priorSourceId, history[0].priorRevision)
      const named = namedMeasure(b, value) && live.id && linkedMeasure(history, refs, origin, live, rows, blocked) &&
        !pendingProjection(b) && !live.records[origin]?.replayed && rows[origin]?.revision === 1 &&
        !evidenceScope(start) && !unreliable.test(start) && !disputed.test(start) && !isQuestion(start)
      if (!b.topicId || !speaker || byTopic.get(b.topicId) !== b || byName.get(b.label) !== b || !subjectName(b.label) ||
          !at(origin) || (!named && value.subject !== b.label) || live.records[origin].text.replace(/[。！!]$/u, '') !== start ||
          headingRisk(b.label, start, live.records[origin].text, true)) continue
      track.named = named
      track.originalOnly = named && withheld
      let ref = origin, claim = start
      for (const e of history) {
        const old = describeAmount(e.before), next = describeAmount(e.after)
        const chosen = e.manual && localChoice(live, rows, e)
        if (!Number.isSafeInteger(e.version) || edits[e.version - 1] !== e ||
            e.topicId !== b.topicId || e.slot !== slot || e.pointId !== key || (e.manual && !chosen) ||
            (e.leadRef != null && (!chosen || e.leadRef !== e.at - 1 || !at(e.leadRef) ||
              live.records[e.leadRef].speaker !== speaker || !version(e.leadRef, e.leadSourceId, e.leadRevision))) ||
            e.subject !== value.subject || e.before !== claim || e.priorRef !== ref || e.at <= ref ||
            counts.get(e.at) !== 1 || !at(e.at) || live.records[e.at].speaker !== speaker ||
            !version(ref, e.priorSourceId, e.priorRevision) || !version(e.at, e.sourceId, e.revision) ||
            !old || !next || old.attribute !== e.attribute || old.unit !== e.unit || old.time !== e.time ||
            !sameFact(old, next) || old.prefix !== next.prefix ||
            old.value !== e.oldValue || next.value !== e.value || old.value === next.value) break
        // The local choice parser has already checked this exact utterance,
        // including an optional old amount, omitted unit or separate lead.
        // Do not require it to also be an unambiguous automatic command.
        if (chosen) {
          if (!e.quote || !live.records[e.at].text.includes(e.quote)) break
          steps.set(e, { track, name: old.prefix, chosen: true })
          ref = e.at
          claim = e.after
          continue
        }
        const parts = live.records[e.at].text.replace(/[。！!]$/u, '').split(/[，,]/u).map(s => s.trim())
        const target = readAmount(e.quote)
        if (parts.length > 2 || !parts.includes(e.quote) || !target || target.value !== next.value ||
            target.unit !== next.unit || !updateVerb.test(target.prefix)) break
        const name = target.prefix.replace(updateVerb, '')
        // A property alone can refer back only to the immediately
        // preceding complete literal. Recheck uniqueness below.
        const propertyOnly = named && name === old.attribute && !old.time &&
          ref === e.at - 1 && live.records[ref].text.replace(/[。！!]$/u, '') === e.before
        if (name !== old.prefix && !propertyOnly && (named || name !== old.subject || old.time)) break
        const hold = parts.find(s => s !== e.quote)?.match(unchangedOwner)?.[1]
        if (parts.length === 2 && (!hold || !subjectName(hold) || hold === b.label || hold === value.subject)) break
        steps.set(e, { track, name, hold, propertyOnly })
        ref = e.at
        claim = e.after
      }
      track.valid = ref === b.pointSources?.[slot] && claim === point &&
        (!history.length || steps.has(history.at(-1)))
      if (desk) track.review = desk.at ??
        (history.at(-1)?.manual && desk.choices.get(ref) === 'local' ? ref : undefined)
    }
  }
  const proofs = new Map()
  if (siblings && steps.size === edits.length) collectSiblings(live, tracks, steps, siblings)
  for (const e of edits) {
    const step = steps.get(e)
    if (!step?.track.valid) continue
    const { track, hold, name, propertyOnly, chosen } = step
    const { b, value, speaker } = track
    // The local picker can still offer an earlier, fully verified
    // claim. Never use a withdrawn line to certify a fact, to choose a
    // target automatically, or as permission for any export.
    const laterHidden = t => {
      const record = live.records[t.ref]
      if (!(t.ref < track.review) || t.b === b || !t.b.topicId || !blocked.has(t.ref) ||
          !record?.recorded || record.imported || !pendingProjection(record, live.cleanTurns) ||
          !propertyOf(value.attribute) || !propertyOf(t.value.attribute) || sameFact(t.value, value) ||
          !namedMeasure(t.b, t.value) || t.b.pointSources[0] !== t.ref ||
          byName.get(t.b.label) !== t.b || byTopic.get(t.b.topicId) !== t.b) return false
      const refs = sourceIds(live, t.b.label)
      return refs.length === 1 && refs[0] === t.ref && predatesBranch(live, rows, e, t.ref)
    }
    // Do not let a future attribute of this verified topic undo an
    // earlier edit. An unrelated heading is not proof of its ownership.
    const ambiguous = !chosen && tracks.some(t => t !== track && t.value.subject === value.subject &&
      t.value.time === value.time && t.value.unit === value.unit &&
      (name === value.subject || sameFact(t.value, value)) &&
      !((t.valid || t.originalOnly) && (t.b === b || (t.named && t.speaker === speaker && e.editSession === live.id)) &&
        t.ref > e.at && !sameFact(t.value, value)) && !laterHidden(t))
    const clash = propertyOnly && tracks.some(t => t !== track && t.ref < e.at &&
      propertyOf(t.value.attribute) === propertyOf(value.attribute))
    const peers = hold && tracks.filter(t => t.valid && t.b.label === hold && t.ref < e.at &&
      t.speaker === speaker && t.value.time === value.time &&
      t.value.unit === value.unit && t.value.attribute === value.attribute)
    if (track.ref !== e.priorRef || ambiguous || clash || (hold && peers.length !== 1)) {
      track.valid = false
      continue
    }
    track.ref = e.at
    if (b.pointSources[track.slot] === e.at) proofs.set(e.at, track)
  }
  return proofs
}

// For an older outline the heading may be part of a retired sentence.
// A different, whole utterance can independently establish that heading
// for one other measure. Never reuse the disputed slot or its links.
function collectSiblings(live, tracks, steps, out) {
  const changed = new Map(), slots = new Set()
  for (const [edit, { track, name }] of steps) {
    const { b, speaker, value } = track
    if (edit.manual || edit.editSession !== live.id || name !== value.prefix || !propertyOf(value.attribute) ||
        [edit.priorRef, edit.at].some(i => reportPending(live.records[i]) || live.records[i].replayed)) return
    if (!changed.has(b)) changed.set(b, { speaker, properties: new Set() })
    const owner = changed.get(b)
    if (owner.speaker !== speaker) return
    owner.properties.add(propertyOf(value.attribute))
    slots.add(edit.pointId)
  }
  const key = v => v && v.subject + '/' + propertyOf(v.attribute)
  const unique = new Map()
  for (const row of live.records) {
    if (typeof row?.text !== 'string') return
    const id = key(describeAmount(row.text))
    if (id) unique.set(id, unique.has(id) ? null : row)
  }
  for (const { b, slot, ref, value, speaker, valid } of tracks) {
    const owner = changed.get(b), row = live.records[ref], point = b.points[slot]
    if (!valid || !owner || owner.speaker !== speaker || b.from || b.points.length < 2 || reportPending(b) ||
        slots.has(b.topicId + '/' + slot) || row.replayed || reportPending(row) ||
        !propertyOf(value.attribute) || owner.properties.has(propertyOf(value.attribute)) ||
        value.prefix !== b.label + value.attribute || unique.get(key(value)) !== row ||
        evidenceScope(point) || isQuestion(point) || unreliable.test(point) || disputed.test(point)) continue
    out.set(ref, { label: b.label, topicId: b.topicId, point })
  }
}

// The old recording and the explicit command can survive a damaged
// correction log. Never infer a new value from them here. Only withhold
// obsolete literals on the very same subject, measure, time and speaker.
function correctedLiterals(b, ids, live, rows, edits) {
  if (b.from || b.points.length !== 1 || b.pointSources?.length !== 1 || ids.length < 2) return
  const at = b.pointSources[0], row = live.records[at]
  if (!Number.isSafeInteger(at) || !ids.includes(at) || !row?.recorded || !row.speaker ||
      row.imported || typeof row.text !== 'string' || rows[at]?.text !== row.text) return
  const claim = describeAmount(b.points[0])
  if (!claim || (claim.subject !== b.label && !namedMeasure(b, claim)) || !subjectName(b.label) ||
      edits.some(e => e?.topicId === b.topicId && (e.manual || e.leadRef != null))) return
  const target = text => {
    const parts = text.trim().replace(/[。！!]$/u, '').split(/[，,]/u).map(s => s.trim())
    if (parts.length > 2) return
    if (parts.length === 2 && !parts.some(s => unchangedOwner.test(s))) return
    const parsed = readAmount(parts.find(s => !unchangedOwner.test(s)))
    if (!parsed || !updateVerb.test(parsed.prefix) || parsed.unit !== claim.unit) return
    const name = parsed.prefix.replace(updateVerb, '')
    if (name === claim.prefix || (!claim.time && name === b.label) ||
        (namedMeasure(b, claim) && name === claim.attribute && !claim.time)) return parsed.value
  }
  if (target(row.text) !== claim.value) return
  const past = []
  let origin
  for (const ref of ids) {
    const r = live.records[ref]
    if (!Number.isSafeInteger(ref) || ref >= at || !r?.recorded || r.imported || r.speaker !== row.speaker ||
        typeof r.text !== 'string' || r.text !== rows[ref]?.text) continue
    const literal = describeAmount(r.text.replace(/[。！!]$/u, ''))
    if (literal && sameFact(literal, claim) && literal.prefix === claim.prefix) {
      if (origin != null) return
      origin = ref
      if (literal.value !== claim.value) past.push(ref)
    } else if (origin != null && target(r.text) != null) past.push(ref)
  }
  if (origin != null && past.length) return past
}

// A disputed update may name another subject merely to say that it is
// unchanged. The update can never be evidence for that subject's actual
// value. Its whole claim must still be independently public.
export function unchangedPeer(live, rows, view, edit) {
  const { at, priorRef, subject, quote } = edit
  const slots = live.outline.filter(b => b.topicId === edit.topicId || b.label === subject)
  const owner = slots[0]
  if (slots.length !== 1 || owner.label !== subject || owner.topicId !== edit.topicId ||
      owner.pointSources?.[0] !== at || edit.pointId !== edit.topicId + '/0' || edit.slot !== 0 ||
      rows[at]?.sourceId !== edit.sourceId || rows[at]?.revision !== edit.revision ||
      rows[priorRef]?.sourceId !== edit.priorSourceId || rows[priorRef]?.revision !== edit.priorRevision) return
  const origins = sourceIds(live, subject)
  if (origins.length !== 2 || origins[0] !== priorRef || origins[1] !== at) return
  const old = correctedLiterals(owner, origins, live, rows, live.spokenEdits)
  if (old?.length !== 1 || old[0] !== priorRef) return
  const parts = rows[at].text.trim().replace(/[。！!]$/u, '').split(/[，,]/u).map(s => s.trim())
  const label = parts.find(s => s !== quote)?.match(unchangedOwner)?.[1]
  if (parts.length !== 2 || !parts.includes(quote) || !label || !subjectName(label) ||
      label.includes(subject) || subject.includes(label)) return
  const peer = view.fallback.outline.find(b => b.label === label)
  const ids = sourceIds(live, label), ref = ids[0]
  if (!peer || peer.from || ids.length !== 1 || !Number.isSafeInteger(ref) || ref === priorRef || ref >= at ||
      peer.points.length !== 1 || peer.pointSources?.length !== 1 || peer.pointSources[0] !== ref ||
      !cited(live.records[ref], ref, live, rows, view.blocked) || rows[ref].speaker !== rows[at].speaker ||
      rows[ref].text.replace(/[。！!]$/u, '') !== peer.points[0] ||
      headingRisk(label, peer.points[0], rows[ref].text, true)) return
  if ([ref, priorRef, at].some(i => evidenceScope(rows[i].text) || introducedScope(live.records, i) ||
    disavowedTurn(live.records, i))) return
  const first = describeAmount(owner.points[0]), other = describeAmount(peer.points[0])
  if (other?.subject !== label || first.unit !== other.unit || first.time !== other.time ||
      first.attribute !== other.attribute) return
  // A later number or disavowal can refer back without naming its
  // owner. Never rely on the absence of a repeated name in that case.
  for (let i = ref + 1; i < rows.length; i++) {
    if (i === at || i === priorRef) continue
    const line = rows[i].text
    if (/\p{N}/u.test(line) || readAmount(line) || disputed.test(line) || unreliable.test(line) ||
        isQuestion(line) || evidenceScope(line) || introducedScope(live.records, i)) return
  }
  return peer
}

// A saved automatic outline may predate today's source checks. Reassess
// its cited finals without ever editing the speaker's saved transcript.
// The explicit outline editor signs off on its text, but cannot waive any
// of the ordinary privacy, revocation or revision checks below.
function pendingClaims(live, rows, blocked, desk) {
  if (live.corrected || live.showcase || live.writer === 'local') return
  const refs = new Map(), titles = new Set(), words = new Set(), omitted = new Map()
  const edits = Array.isArray(live.spokenEdits) ? live.spokenEdits : []
  const latest = new Map()
  for (const e of edits) if (e?.kind === 'value') latest.set(e.pointId, e)
  const omit = (b, k, ref) => {
    if (!omitted.has(b)) omitted.set(b, new Map())
    omitted.get(b).set(k, ref)
    words.add(b.points[k])
  }
  const held = edits.length && heldCorrections(live, rows, edits)
  const prove = () => correctionProofs(live, rows, blocked, edits, desk)
  let verified = held?.size ? prove() : undefined
  for (const b of live.outline) {
    const ids = sourceIds(live, b.label)
    const prior = correctedLiterals(b, ids, live, rows, edits)
    if (prior) {
      verified ??= prove()
      const at = b.pointSources[0]
      if (verified.get(at)?.b !== b) {
        for (const i of prior) refs.set(i, 'heading')
        refs.set(at, 'heading')
        titles.add(b.label)
        words.add(b.points[0])
        continue
      }
    }
    for (const [k, p] of b.points.entries()) {
      const bound = b.pointSources?.[k]
      // An edit cannot be moved to another citation by changing the
      // pointer on the derived outline. A later independent literal
      // still stands on its own, subject to all checks below.
      const update = latest.get(b.topicId + '/' + k)
      if (update && update.after === p && (bound !== update.at || !ids.includes(bound))) {
        const source = live.records[bound]
        if (!Number.isSafeInteger(bound) || !ids.includes(bound) || bound <= update.at ||
            !cited(source, bound, live, rows, blocked) || evidenceScope(source.text) ||
            source.text.replace(/[。！!]$/u, '') !== p || headingRisk(b.label, p, source.text, true)) {
          omit(b, k, update.at)
          continue
        }
      }
      let owners = Number.isSafeInteger(bound) ? [bound] : ids
      // Older serial excerpts may have only a group of cited finals.
      // Literal matches can narrow a check, never supply a missing link.
      if (!owners.length && b.from)
        owners = live.records.flatMap((r, i) => r?.recorded && r.text?.includes(p) ? [i] : [])
      if (owners.length > 1) {
        const exact = owners.filter(i => live.records[i]?.text?.includes(p))
        if (exact.length) owners = exact
      }
      for (const i of owners) {
        const row = live.records[i]
        if (!row?.recorded || blocked.has(i) || !row.text) continue
        const denial = row.text.includes(p) ? denialNeighbor(live.records,i,blocked) : undefined
        if (denial!=null) {
          // Do not leave an orphan "that statement is wrong" pointing
          // at a different claim after its own assertion has disappeared.
          if (!b.from) titles.add(b.label)
          words.add(p)
          words.add(live.records[denial].text.trim().replace(/[，,。！!\s]+$/u,''))
          if (!refs.has(denial)) refs.set(denial,'denialLink')
          refs.set(i,'denial')
          continue
        }
        const advice = unframedAdvice(row, p, live.records, i) ||
          introducedScope(live.records, i) === 'reported'
        const attribution = alteredAttribution(p, row.text) &&
          !(bound === i && ids.includes(i) && cited(row, i, live, rows, blocked) && savedReply(p, row.text))
        const title = !b.from && unframedAdvice(row, b.label, live.records, i)
        const source = rows[i]?.text === row.text ? row.text : ''
        // Follow the explicit correction chain in valueProjection. Its
        // last sentence alone need not repeat the original owner's name.
        const charge = !supportsSavedCharge(p, b.from ? '' : b.label, source) &&
          !edits.some(e => e?.kind === 'value' && e.topicId === b.topicId && e.at === i && e.after === p)
        // Old generated claims can still carry a false assertion in the
        // heading. Don't invent a replacement bound to the original image.
        // A later bare update still needs its predecessor. If an
        // intervening reference changes, invalidate the successor too.
        // A category heading can contain several owners. Preserve its
        // existing slot-level checks and never certify it as an owner.
        const measure = !b.from && bound === i && held?.size && held.has(i) && describeAmount(p)
        const dependent = measure && (measure.subject === b.label || namedMeasure(b, measure))
        const scope = dependent || (!b.from && headingRisk(b.label, p, source, true) === 'scope')
        if (desk?.beforeChoices && desk.choices.has(i + 1) && b.from === row.speaker && !b.spokenTopic &&
            !reportPending(b) && bound === i && ids.includes(i) && !refs.has(i) &&
            (!b.valueReviewRefs || (Array.isArray(b.valueReviewRefs) && !b.valueReviewRefs.includes(i))) &&
            pendingPrice(live, rows, i, p, desk.choices.get(i + 1), desk.beforeChoices)) {
          refs.set(i, 'price')
          words.add(p)
        }
        if (!advice && !attribution && !title && !charge && !scope) continue
        if ((scope || attribution) && !advice && !title && !charge && bound === i) {
          // A fully cited replacement can itself contain a correction
          // verb flagged by the title check. Use the exact slot proof,
          // not the presence of an edit entry or a familiar title.
          if (!attribution && (dependent || prior ||
              (live.id && update?.editSession === live.id && update.at === i && update.after === p))) {
            verified ??= prove()
            const proof = verified.get(i)
            if (proof?.b === b && proof.slot === k) continue
          }
          if (!attribution && !dependent && opposingPositions(b, k, live, rows, blocked)) continue
          if (!attribution && !dependent && bound === i && ids.includes(i) && priorRoleSubject(live, rows, blocked, b.label, p, i))
            continue
          const repeated = !dependent && repeatedTopic(b, p, i, source, ids, live, rows, blocked, refs)
          if (repeated === 'supported') continue
          if (repeated === 'unverified') {
            omit(b, k, i)
            continue
          }
        }
        if (title || scope || (charge && supportsSavedCharge(p, '', source))) titles.add(b.label)
        words.add(p)
        refs.set(i, charge ? 'charge' : scope ? 'heading' : 'quotation')
      }
    }
  }
  if (!refs.size && !omitted.size) return
  const narrowed = new Map()
  const issues = omitted.size ? new Map(refs) : refs
  // Keep siblings from other proven sources, without shifting a sparse
  // citation onto another sentence or keeping a heading with a bad claim.
  const outline = live.outline.flatMap(b => {
    if (titles.has(b.label)) return []
    const ids = sourceIds(live, b.label)
    const bound = Array.isArray(b.pointSources) ? b.pointSources : []
    if (!omitted.has(b) && !ids.some(i => refs.has(i)) && !bound.some(i => refs.has(i))) {
      if (!ids.length && !bound.length && b.points.some(p => words.has(p))) return []
      return [b]
    }
    const keep = (i, k) => Number.isSafeInteger(i) && ids.includes(i) && !refs.has(i) && !omitted.get(b)?.has(k)
    const points = b.points.filter((_, k) => keep(bound[k], k))
    const pointSources = bound.filter(keep)
    if (omitted.has(b)) {
      narrowed.set(b.label, ids.filter(i => pointSources.includes(i)))
      for (const i of omitted.get(b).values()) if (!refs.has(i)) issues.set(i, 'statement')
    }
    return points.length ? [{ ...b, points, pointSources }] : []
  })
  const sources = Object.fromEntries(Object.entries(live.sources || {}).map(([key, ids]) =>
    [key, narrowed.get(key) || (Array.isArray(ids) ? ids.filter(i => !refs.has(i)) : ids)]))
  const labels = [...titles, ...words].filter(Boolean)
  return { refs, outline, sources, issues, copied: s => typeof s === 'string' && labels.some(v => s.includes(v)) }
}

// Apply restrictions to both versions while a trial is active. A withdrawn
// sentence cannot appear in an older held frame or in a legacy fallback.
export function screenSources(live, rows, editing) {
  // A fallback may also reach a legacy or preview window. Keep the
  // journal-keyed runtime cache out of every transferable view.
  if (live.motionCues || live.canvasFill || live.photoJobs || live.artJobs?.some(job=>job.slot)) {
    live = { ...live }
    delete live.motionCues
    delete live.canvasFill
    delete live.artGrant
    delete live.photoJobs
    delete live.artJobs
  }
  const policy = projectionPolicy(live)
  const blocked = new Set(),
    withdrawn = new Set(),
    metrics = new Map()
  const masked = []
  for (const [i, r] of rows.entries()) {
    const record = live.records[i]
    // A privacy command can itself have been redacted in this journal.
    // Unlike the general undo command it always means the adjacent turn.
    // A kept, attributed self-correction can carry an explicit privacy
    // veto even when its journal text is blank. This only masks output.
    const maskPrior = privateWithdrawal(record) ||
      (record?.repair?.selfCorrection === true && record.recorded && !record.imported && !record.replayed &&
        typeof record.speaker === 'string' && record.speaker.trim() && !pendingProjection(record, live.cleanTurns) &&
        typeof record.text === 'string' && privacyRemoval.test(record.text.trim()))
    if (maskPrior || privacyRemoval.test(r.text?.trim())) {
      const prior = live.records[i - 1]
      if (maskPrior && prior && !prior.imported &&
          !!prior.recorded === !!record.recorded && (prior.speaker || '') === (record.speaker || '') &&
          (!r.text || r.text === record.text)) {
        blocked.add(i - 1)
        withdrawn.add(i - 1)
        metrics.delete(i - 1)
      }
      blocked.add(i)
      continue
    }
    if (
      !r.text || (!live.corrected && staleSentence(live.sources, i, record, r)) ||
      (r.sourceId && (r.text !== record?.text || (r.speaker || '') !== (record?.speaker || ''))) ||
      pendingProjection(record, live.cleanTurns) || followsScreenOrder(live.records, i) ||
      !validText(r.text, policy.safe)
    ) {
      blocked.add(i)
      continue
    }
    if (cancelsPreviousChange(live.records, i)) {
      blocked.add(i - 1)
      withdrawn.add(i - 1)
      metrics.delete(i - 1)
      blocked.add(i)
      continue
    }
    if (explicitRemoval.test(r.text.trim())) {
      // A withheld numeric correction is still a real preceding turn.
      // "Undo the last line" must not skip it and erase a public sibling.
      const prior = live.records[i - 1]
      const held = blocked.has(i - 1) && prior?.recorded && !prior.imported &&
        earlyCorrection(prior.text, correctionCue(live.records[i - 2]?.text))
      let last = i - 1
      if (!held) while (last >= 0 && blocked.has(last)) last--
      if (last >= 0) {
        blocked.add(last)
        withdrawn.add(last)
        metrics.delete(last)
      }
      blocked.add(i)
      continue
    }
    const prev = metrics.get(i - 1)
    const m = fastMetric(r, blocked.has(i - 1) ? null : rows[i - 1], prev)
    if (m && !m.corrected) {
      if (evidenceScope(r.text) || introducedScope(live.records,i)) continue
      metrics.set(i, { ...m, origin: i })
    }
  }
  // A question about which claim to correct is not itself a new fact.
  // Allow the correction parser to review that one line locally. None
  // of the privacy or source checks above can be undone by this option.
  const choices = choiceControls(live, rows, blocked)
  // An attributed line is available only to check document continuity.
  // Never offer its number as a metric, a pair input or a stage fact.
  const citations = []
  for (const [ref, status] of choices) if (status === 'citation') {
    metrics.delete(ref)
    citations.push(ref)
  }
  // Check both ends while they are still separate. A superseded source
  // and a source withheld by the evidence check have different meanings.
  const requests = pairRequests(live, rows, metrics, choices)
  const desk = choices.size ? { choices, at: choices.get(editing) === 'pending' ? editing : undefined } : undefined
  // Only projection may hold a price. The editor still sees its original
  // candidates. Check the instruction before choice rows were masked.
  if (desk && editing == null) desk.beforeChoices = blocked
  const check = choices.size ? new Set(blocked) : blocked
  for (const [ref, status] of choices) {
    if (status === 'local' || requests?.has(ref) ||
        (ref === editing && (status === 'pending' || status === 'review'))) continue
    check.add(ref)
  }
  const pending = pendingClaims(live, rows, check, desk)
  if (pending) {
    for (const ref of pending.refs.keys()) {
      blocked.add(ref)
      metrics.delete(ref)
    }
    live = { ...live, outline: pending.outline, sources: pending.sources }
  }
  const retiredPair = projectPairs(live, rows, requests, metrics, choices, blocked, withdrawn, policy.safe)
  let waiting = 0, reviewing
  const formulaCandidates = [], localFormula = [], retiredScalars = [], retiredInputs = new Set()
  for (const [ref, status] of choices) {
    if (status === 'review') {
      const record = live.records[ref]
      const removed = withdrawn.has(ref) || record?.withdrawn
      const match = (!blocked.has(ref) || removed) && scalarCorrection(record?.text)
      if (match) formulaCandidates.push([ref, match[1], removed || rows[ref]?.revision > 1])
    }
    if (status === 'local' || status === 'citation' || blocked.has(ref) || !rows[ref]) continue
    if (status === 'pending' || status === 'review') {
      if (ref === editing) continue
      // Only a final that passed every source check above can put
      // its previous chart on hold while the command is processed.
      if (status === 'review' && ref === rows.length - 1) reviewing = ref
      waiting++
    }
    blocked.add(ref)
    metrics.delete(ref)
  }
  for (const [ref, name, redactOnly] of formulaCandidates) {
    if (pending?.refs.has(ref)) continue
    const proof = scalarProof(live, rows, ref, name, blocked, choices, policy.safe, retiredInputs, redactOnly)
    if (!proof) continue
    retiredInputs.add(proof.prior)
    blocked.add(proof.prior)
    metrics.delete(proof.prior)
    retiredScalars.push(...proof.retired)
    if (redactOnly) continue
    choices.set(ref, 'formula')
    if (ref !== editing) waiting--
    blocked.add(ref)
    metrics.delete(ref)
    if (rows[ref].sourceId) localFormula.push(ref)
  }
  const retiredDirection = retiredDirections(live, rows, blocked)
  const retiredValue = valueProjection(live, rows, blocked, metrics, reviewing)
  const retired = text => retiredDirection(text) || retiredValue(text) || retiredPair?.(text) ||
    obsoleteScalar(text, retiredScalars)
  live = retainPairSibling(live, rows, metrics, blocked, withdrawn, policy.safe)
  const suppressed = new Set()
  const outline = live.outline.filter((b) => {
    const indices = sourceIds(live, b.label)
    if (
      indices.some((i) => blocked.has(i) || !rows[i]) ||
      (live.needsReview && indices.some((i) => rows[i]?.revision > 1)) ||
      (blocked.size && !indices.length && (live.writer !== 'local' || withdrawn.size)) ||
      retired(b.label) || hiddenSpeech(b.label) ||
      b.points.some(hiddenSpeech)
    ) {
      suppressed.add(b.label)
      return false
    }
    return true
  }).flatMap(b => {
    const omit = (p, i) => retired(p) || choices.get(b.pointSources?.[i]) === 'citation'
    if (!b.points.some(omit)) return [b]
    suppressed.add(b.label)
    const points = b.points.filter((p, i) => !omit(p, i))
    if (!points.length) return []
    return [{ ...b, points, ...(Array.isArray(b.pointSources) && {
      pointSources: b.pointSources.filter((_, i) => !omit(b.points[i], i)),
    }) }]
  })
  for (const [i, row] of rows.entries()) {
    if (blocked.has(i) || choices.get(i) === 'citation') continue
    const at = live.records[i]?.at
    const begin = Number.isFinite(row.beginMs) ? row.beginMs : at?.length === 5 ? clock(at) * 1000 : undefined
    const end = Number.isFinite(row.endMs)
      ? row.endMs
      : live.records[i]?.to
        ? clock(live.records[i].to) * 1000
        : undefined
    masked.push({
      ...row, beginMs: begin, endMs: end, order: i,
      ...(live.records[i].provisional && { provisional: true }),
      ...(live.records[i].verifiedShort && { verifiedShort: true }),
    })
  }
  const redacted = pending || suppressed.size || blocked.size || live.needsReview || retired(live.title) || retired(live.subtitle)
  // A generated headline may have been copied from a now-withdrawn source.
  // Labels in a legacy map are public even when no topic remains.
  const publicTitle = (text) =>
    !text ||
    (!retired(text) && !pending?.copied(text) && validText(text, policy.safe) &&
      ![...blocked, ...citations].some((i) => {
        const source = live.records[i]?.text?.trim().replace(/[。！!，,]+$/u, '')
        return (
          source &&
          (source.includes(text) || text.includes(source) || nums(source).some((n) => nums(text).includes(n)))
        )
      }))
  // A split denial retires the two public phrases, not every other
  // speaker action. Keep the user's setting only when this is the sole
  // hold. All stored art is still discarded below; the live renderer
  // must qualify each new stroke from the remaining public words.
  const denialOnly = live.writer === 'excerpt' && !live.needsReview && !live.summaryReview &&
    !withdrawn.size && !suppressed.size && !choices.size && !requests?.size && !retiredScalars.length &&
    blocked.size > 0 && blocked.size === pending?.issues.size &&
    [...blocked].every(i => ['denial','denialLink'].includes(pending.issues.get(i)))
  let fallback = redacted
    ? {
        ...live,
        ...(Array.isArray(live.spokenEdits) && { spokenEdits: visibleEdits(live.spokenEdits, blocked) }),
        ...((retiredScalars.length || retiredPair) && live.sources && {
          sources: Object.fromEntries(Object.entries(live.sources).filter(([key]) =>
            !retiredPair?.(key) && !obsoleteScalar(key, retiredScalars))),
        }),
        title: publicTitle(live.title) ? live.title : '现场记录',
        subtitle: publicTitle(live.subtitle) ? live.subtitle : '',
        outline,
        artPlan: undefined,
        semanticEvents: [],
        structure: { groups: [] },
        cover: undefined,
        photos: {},
        citations: {},
        reactions: {},
        showReactions: !!denialOnly && live.showReactions !== false,
        emphasis: {},
        records: live.records.map((r, i) => (blocked.has(i) || requests?.has(i) ? { text: '' } : r)),
      }
    : live
  if (citations.length) {
    const records = [...fallback.records]
    for (const i of citations) if (!blocked.has(i) && records[i]?.text)
      records[i] = omitLineQuote(records[i], i, rows[i])
    fallback = { ...fallback, records,
      title: publicTitle(fallback.title) ? fallback.title : '现场记录',
      subtitle: publicTitle(fallback.subtitle) ? fallback.subtitle : '' }
  }
  const receipt = receiptChanges(fallback, rows, blocked)
  return { policy, metrics, withdrawn, blocked, masked, fallback, retired, receipt,
    ...(localFormula.length && { localFormula: localFormula.filter(i => !retiredInputs.has(i)) }),
    ...(choices.size && { choices, waiting }), pendingClaims: pending?.issues }
}
export function bindProposals(raw, context, adapter, ticket) {
  if (!adapter?.valid(ticket) || !Array.isArray(raw) || !context) return []
  const rows = new Map(
    context.turns
      .map(({ ref, text }) => [ref, adapter.rows[ref]])
      .filter(([i, r]) => r?.text === context.turns.find((t) => t.ref === i)?.text),
  )
  const proposals = raw.flatMap((p) => {
    const r = rows.get(p?.ref)
    return r ? [{ ...p, ref: r.sourceId, rev: r.revision }] : []
  })
  return validateProposals(proposals, { rows: [...rows.values()], ids: context.topicIndex.map((t) => t.id) })
    .accepted
}
function branchIndex(base) {
  const byId = new Map()
  for (const b of base.branches) {
    byId.set(b.id, { ...b, items: b.groups.find((g) => !g.label)?.items || [] })
    for (const g of b.groups) if (g.label) byId.set(g.id, g)
  }
  return byId
}

// The closing answer may have been filed under an earlier heading than
// its supporting points. Resolve that tie from the spoken ending, never
// by creating an extra summary or following a writer's route hint.
function closingPoint(row, branches, sourceFor, rows) {
  if (!row || row.provisional || row.verifiedShort) return
  const signoff =
    /[。，,！!；;\s]+(?:谢谢(?:大家|各位)?|感谢(?:大家|各位)(?:的)?(?:聆听|收听|观看))[。！!\s]*$/u
  if (!signoff.test(row.text)) {
    const i = rows.indexOf(row)
    if (i < 2 || rows[i - 1].order !== row.order - 1 || rows[i - 2].order !== row.order - 2 ||
        !recapAnswer(row, rows[i - 1], rows[i - 2])) return
  }
  const last = row.text
    .replace(signoff, '')
    .split(/[。！!？?；;\n]/u)
    .at(-1)
    .trim()
  if (
    !/(?:我(?:们)?的|最好|最终)(?:答案|结论)|^(?:总结一下|最后总结|归根结底|综上所述|结论是|答案是)/u.test(
      last,
    ) ||
    isQuestion(last) ||
    openFragment(last) ||
    unreliable.test(last) ||
    disputed.test(last) ||
    /上述|这(?:个|种|些|件)|前面|刚才|如上|他们|有人说|据称|转述|[“”「」]/u.test(last)
  )
    return
  const target = spokenSentence(last)
  if (target.length < 8 || isQuestion(target) || openFragment(target)) return
  let match
  for (const b of branches) {
    if (b.category === 'aside') continue
    for (const g of b.groups)
      for (const p of g.items) {
        if (p.role !== 'claim' || p.mark || p.formula || p.variable || sourceFor(p) !== row) continue
        if (spokenSentence(p.text) !== target) continue
        if (match) return // two equally plausible destinations
        match = p.id
      }
  }
  return match
}

// A privacy phrase is often kept out of the journal entirely. Read only
// the adjacent, settled speaker instruction locally. Transfer an exclusion
// for the existing public *object*, never a word or an additional source.
function posterRetractions(records, rows, blocked, posterRows) {
  if (!posterRows) return
  const retired = new Set()
  for (const row of posterRows) {
    const i = row.order + 1
    const prev = records[i - 1], cue = records[i], next = rows[i]
    if (!cue?.recorded || cue.imported || cue.replayed || prev.imported || prev.replayed ||
        reportPending(cue) || reportPending(prev) ||
        cue.verifiedShort || prev.verifiedShort || !next?.sourceId ||
        (prev.speaker || '') !== (cue.speaker || '') ||
        !withdrawLastPoster(cue.text)) continue
    // A different nonempty revision is never the instruction we saw.
    if (blocked.has(i)) {
      if (next.text || !hiddenSpeech(cue.text)) continue
    } else if (next.text !== cue.text || next.speaker !== (cue.speaker || '')) continue
    const prior = posterClock(rows[i - 1]), final = posterClock(next)
    const start = final.beginMs ?? clock(cue.at) * 1000
    const end = prior.endMs ?? row.endMs
    const begin = prior.beginMs ?? row.beginMs
    const finish = final.endMs ?? clock(cue.to) * 1000
    if (Number.isFinite(start) && Number.isFinite(end) && start - end > 3500) continue
    if (Number.isFinite(start) && Number.isFinite(begin) && start < begin) continue
    if (Number.isFinite(start) && Number.isFinite(finish) && finish < start) continue
    retired.add(row)
  }
  return retired
}

// Recover point identity from a source before using its heading. A topic can
// move between islands. Matching by index alone would recycle a withdrawn id.
export function projectStage(live, adapter, options = {}, previous = null) {
  if (previous?.sessionId !== live.id) previous = null
  const { hidden = false, theme = live.theme || 'ink' } = options
  const cues = live.motionCues instanceof WeakMap && !live.needsReview && !live.summaryReview
    ? live.motionCues : null
  const rows = adapter.rows
  const screened = screenSources(live, rows)
  const { policy, metrics, withdrawn, blocked, masked, retired, receipt } = screened
  const fallback = receiptCaptions(screened.fallback, receipt.captions)
  const offset = excerptOffset(live.outline)
  const map = publicMap({ ...fallback, overview: false }, hidden, offset)
  const base = contentGraph(map, previous?.base, theme)
  const index = branchIndex(base),
    media = new Map(),
    topics = []
  const sourcePoints = new Map(),
    publicTime = new Map()
  const topicByLabel = new Map()
  // Preserve the first and last actual edit for each point. Always read
  // the current journal, including removals, before assigning identities.
  const editsByTopic = new Map()
  if (Array.isArray(live.spokenEdits)) for (const edit of live.spokenEdits) {
    if (edit?.kind !== 'value') continue
    if (!editsByTopic.has(edit.topicId)) editsByTopic.set(edit.topicId, new Map())
    const slots = editsByTopic.get(edit.topicId)
    const history = slots.get(edit.slot)
    if (history) history.last = edit
    else slots.set(edit.slot, { first: edit, last: edit })
  }
  const readingHolds = new Map()
  for (const [i, row] of rows.entries()) {
    const record = live.records[i]
    if (live.writer === 'excerpt' && (screened.choices?.has(i) ||
        (!blocked.has(i) && holdReadings(row.text)))) readingHolds.set(row.speaker, i)
    if (
      (record?.recorded || record?.to || record?.begin != null) &&
      (!options.playable || options.playable(record))
    )
      publicTime.set(row.sourceId, row.beginMs != null ? row.beginMs / 1000 : clock(record.at))
  }
  let activeId,
    latestSource = -1
  for (const [pos, b] of fallback.outline.entries()) {
    const id = b.topicId || 't' + (pos + 1)
    const old = index.get('topic-' + (b.topicId || pos))
    if (!old) continue
    const indices = sourceIds(fallback, b.label)
    const byline = b.from || /^(.{1,4}·\d+|(?:原文)?片段\s*\d*|记录\s*\d+)$/.test(old.label)
    const label = byline ? excerptHeading(b, pos, offset) : old.label
    if (!byline && !validText(label, policy.safe)) continue
    const allowed = indices.filter((i) => !metrics.has(i))
    const generated = map.photos[old.label]?.generatedBy
    if (indices.length && !allowed.length) {
      // A verified chart replaces this topic's text. Keep its illustration
      // when it belongs to that same, still-current source.
      const metric = indices.length === 1 && metrics.get(indices[0])
      const image = old.items.find(
        (item) => item.image && (!item.text || validText(item.text, policy.safe)),
      )?.image
      if (metric && !metric.corrected && image)
        media.set('number:' + rows[metric.origin].sourceId, { image, generated })
      continue
    }
    const points = []
    if (!indices.length && latestSource < 0) activeId = id
    for (const [k, item] of old.items.entries()) {
      if (!validText(item.text, policy.safe)) continue
      const bound = b.points[k] === item.text && Array.isArray(b.pointSources) ? b.pointSources[k] : null
      const verified = Number.isSafeInteger(bound) && indices.includes(bound)
      const matches = (verified ? [bound] : indices).filter((i) => rows[i]?.text.includes(item.text))
      const owners = verified
        ? [bound]
        : matches.length
          ? matches
          : indices.length === b.points.length
            ? [indices[k]]
            : allowed
      if (owners.some((i) => metrics.has(i))) continue
      if (indices.some((i) => metrics.has(i)) && nums(item.text).length && !matches.length) continue
      const refs = owners.map((i) => rows[i]?.sourceId).filter(Boolean)
      // A value correction changes the evidence and seek time. Reuse the
      // original point's public identity, never the old assertion itself.
      const edits = editsByTopic.get(b.topicId)?.get(k)
      const original = edits && edits.last.after === item.text &&
        edits.last.at === bound && indices.includes(edits.first.priorRef)
        ? rows[edits.first.priorRef]?.sourceId : undefined
      const key = original || (refs.length === 1 ? refs[0] : id)
      if (refs.length === 1 && !sourcePoints.has(key)) sourcePoints.set(key, [])
      const n = 1 + (sourcePoints.get(key)?.length || 0)
      const pid = refs.length === 1 ? 'p:' + key + ':' + n : item.id
      const span = verified && refs.length === 1 && sentenceRef(live.records[bound], rows[bound], item.text)
      const detail = matches.length === 1 ? rows[matches[0]].text : ''
      const row = verified && rows[bound]
      const motion = row && cues?.get(row)?.get(item.text)
      const publicLine = !span && detail && !retired(detail) && detail.length <= 56 && !live.needsReview
      const publicDetail = publicLine && detail !== item.text
      // Keep the original edit slot and time. Only an already public,
      // current single-source quotation can supply its missing reading.
      const reading = publicDetail && row && !hidden && !edits && !motion &&
        bound > (readingHolds.get(row.speaker) ?? -1) &&
        fallback.records[bound] === live.records[bound] &&
        (!item.image || (map.photos[old.label]?.automatic && !generated)) &&
        readingContext(live, row, bound, b.topicId, k, item.text)
      const expand = reading && validText(detail, policy.safe) &&
        cited(live.records[bound], bound, live, rows, blocked)
      const data = { id: pid, text: expand ? reading : item.text, refs: span ? [span] : refs }
      if (refs.length === 1) sourcePoints.get(key).push(data)
      points.push(data)
      // The latest contributing source is reproducible even without a previous
      // layout. Do not use the last branch that happened to change on screen.
      const source = owners.length ? Math.max(...owners) : -1
      if (source >= latestSource && source >= 0) {
        latestSource = source
        activeId = pid
      }
      const image = item.image
      // A public cue is a number. Never forward a person's name, the raw
      // recording or a file path through an evidence link.
      const cue = publicTime.get(refs[0])
      // Never infer an art owner from a matching word or a positional
      // fallback. Only the writer's explicit point attribution qualifies.
      const record = motion && live.records[bound]
      const directed = motion && motion.topicId === b.topicId && motion.revision === row.revision &&
        record?.recorded && !record.imported && !record.provisional && record.text === row.text
      media.set(pid, {
        ...(original && { original }),
        // Carry an exact match internally even when the point already IS the
        // full public line. No duplicated quote or private vocabulary travels.
        ...(row && publicLine && b.spokenTopic !== false && !live.showcase && !live.summaryReview &&
          dictatedLabel(live.records[bound], detail, item.text, label) && { dictatedName: item.text }),
        ...(directed && { motion: { ...motion, text: item.text, sourceId: row.sourceId } }),
        attributed:
          !live.summaryReview &&
          !live.needsReview &&
          (verified || matches.length === 1 || indices.length === 1),
        ...(item.mood ? { mood: item.mood } : {}),
        spoken:
          owners.length > 0 &&
          owners.every((i) => {
            const record = live.records[i]
            return record?.recorded || record?.to || record?.begin != null
          }),
        ...(image ? {
          image, generated, automatic: map.photos[old.label]?.automatic === true,
          // The picker writes explicit false. Do not infer a choice from
          // missing flags or a generated image's public credit.
          manualImage: fallback.photos?.[b.label]?.automatic === false &&
            fallback.photos[b.label].src === map.photos[old.label]?.src,
        } : {}),
        ...(Number.isFinite(cue) ? { cue } : {}),
        ...(publicDetail ? { detail } : {}),
      })
    }
    if (!points.length && b.points.length) continue
    const standalone = old.items.find((item) => item.image && !item.text)
    if (standalone) media.set(id, { image: standalone.image, generated })
    topics.push({ id, label, refs: allowed.map((i) => rows[i].sourceId), points })
    topicByLabel.set(label, id)
  }
  activeId = keepSourcePoints(sourcePoints, rows, previous, media, activeId)
  attachNamedExplanations(topics, fallback, rows, blocked, topicByLabel)
  for (const [i, m] of metrics) {
    const row = rows[i],
      origin = rows[m.origin].sourceId
    const id = 'metric:' + origin,
      pid = 'number:' + origin
    const refs = [row.sourceId]
    topics.push({ id, label: m.label, refs, points: [{ id: pid, text: m.text, refs }] })
    const cue = publicTime.get(row.sourceId)
    media.set(pid, {
      ...media.get(pid),
      mark: m.mark,
      deltaLabel: m.deltaLabel,
      ...(Number.isFinite(cue) ? { cue } : {}),
    })
    if (i >= latestSource) {
      latestSource = i
      activeId = pid
    }
  }
  const posterRows = options.presentationCards?.length
    ? new Set(masked.filter(row => live.records[row.order]?.recorded)) : undefined
  const stops = posterRows && adapter.current ? new Map() : undefined
  // A private turn clears cached artwork for this projection. It cannot
  // supply the actor, verb or object of a later public demonstration.
  const firstHold = live.writer === 'excerpt' && live.showReactions === true &&
    !live.needsReview && !live.summaryReview && !live.corrected && blocked.size
    ? live.records.findIndex((_, i) => blocked.has(i)) : -1
  function exactSource(row, allowLocal = false) {
    const record = live.records[row.order]
    const literal = allowLocal && live.speech === 'local' && record && !record.recorded &&
      !record.speaker && !row.speaker && !live.corrected
    return !live.needsReview && !live.summaryReview && (record?.recorded === true || literal) &&
      !record.imported && !record.replayed && !reportPending(record) &&
      record.text === row.text && (record.speaker || '') === (row.speaker || '')
  }
  const output = projectKnowledge(
    {
      ...options,
      presentationCards: live.showcase || live.needsReview || live.summaryReview
        ? undefined : options.presentationCards,
      // Only a proven local formula input joins this projection. The
      // general transcript, outline, model and export stay redacted.
      rows: screened.localFormula
        ? [...masked, ...screened.localFormula.map(i => ({ ...rows[i], order: i }))].sort((a,b) => a.order - b.order)
        : masked,
      topics,
      media,
      publicTime,
      posterRows,
      posterStops: stops ?? options.posterStops,
      posterVetoRows: posterRetractions(live.records, rows, blocked, posterRows),
      // Only share the adjacency decision. Restored clock fractions must
      // stay off the public rows, including on a chain of focus requests.
      posterAdjacent: (a, b) => posterAdjacent(adapter, live.records, b.order),
      receipt,
      receiptExcerpt: (row, text, ref) => receiptSentence(live, row, text, ref),
      laterUtterance: firstHold < 0 ? undefined : row => row.order > firstHold && !blocked.has(row.order) &&
        exactSource(row) && !live.records[row.order].private && !live.records[row.order].withdrawn,
      receiptSource: exactSource,
      // A local split can suppress a previous reference without altering
      // either recording, the image itself, or any presentation grant.
      posterHolds: live.posterHolds?.length ? new Map(live.posterHolds) : undefined,
      posterOrigin: adapter.posterOrigin,
      activeId,
      base,
      safe: policy.safe,
      // Redaction drops all cached illustrations. Only fresh public words
      // on the screened graph may still trigger local, transient expressions.
      speakerReactions: live.showReactions !== false && !live.needsReview,
      narrated: live.voiceDemo === 'press' || live.motionSession === true || !live.showcase && !!live.speech && live.speech !== 'local' &&
        ['excerpt', 'deepseek', 'test-group-2'].includes(live.writer) &&
        !live.records.some((r) => r.imported),
      routeBook: live.routeBook,
      restoredBonds: live.engineV2?.bonds,
      restoredCollections: !previous && !live.routeBook && !blocked.size ? collectionHints(live) : undefined,
      review: live.structureReview,
      relationReview: live.relationReview,
      now: masked.at(-1)?.endMs ?? masked.length * 1000,
    },
    previous,
  )
  if (stops) {
    rememberPosterStops(live, rows, adapter, stops)
    for (const [id, index] of stops) options.posterStops?.set(id, index)
  }
  // Reuse this exact source check for the presenter's other exits. Do not
  // add transcript metadata or capabilities to the public graph.
  const editor = options.editorProjection?.(live, rows, screened)
  const view = { ...output, sessionId: live.id, base, fallback, blocked, withdrawn, topicByLabel,
    ...(editor && { editor }) }
  rememberPresented(view, live.records, rows, options.presentationCards)
  return view
}

// While the outline is catching up, a later spoken instruction may already
// have moved focus away from a return. Resolve it on the evidence available
// at that turn, then require its target to still be public in this revision.
function focusAfterReturn(start, input, knowledge, evidence, visible) {
  const { rows } = input
  const names = nameIndex(knowledge.nodes)
  const structured = new Set()
  for (const item of [...knowledge.groups, ...knowledge.nodes.filter((n) => n.mathematical)])
    for (const ref of item.refs) structured.add(ref.sourceId)
  const withdrawals = []
  let expiredEpisode = false
  for (let i = rows.length - 1; i > start; i--) {
    const row = rows[i]
    if (evidence.get(row.sourceId) !== row || row.provisional || row.verifiedShort) continue
    const hits = names.mentions(row.text)
    const undo = statements(row, hits).retract
    if (undo && !undo.kind) {
      withdrawals.push({ speaker: row.speaker, ids: undo.ids })
      continue
    }
    const decision = row.decision
    if (decision?.reason === 'context_expired') expiredEpisode = true
    const routed =
      (decision?.action === 'resume' || (!expiredEpisode && ['hold', 'explain'].includes(decision?.action))) &&
      validRef(decision.ref, evidence) &&
      (!decision.origin || validRef(decision.origin, evidence)) &&
      (decision.examples || []).every((ref) => validRef(ref, evidence))
    if (!routed && !structured.has(row.sourceId) && !concept(row, hits)) continue

    // Without the outline fallback, only an actual semantic selection can
    // win. Most explanatory turns need no second knowledge projection.
    const { activeId } = buildKnowledge({ ...input, rows: rows.slice(0, i + 1), activeId: undefined }, knowledge)
    if (!visible.has(activeId)) continue
    if (!withdrawals.some((undo) => undo.speaker === row.speaker && (!undo.ids.length || undo.ids.includes(activeId))))
      return activeId
  }
}

// Only this whitelist can reach a screen, poster or screen recording. Keep
// labels and published point ids independent of evidence and model handles.
export function projectKnowledge(
  {
    rows,
    topics,
    media = new Map(),
    presentationCards,
    posterRows,
    posterVetoRows,
    posterAdjacent,
    receipt,
    receiptSource,
    receiptExcerpt,
    laterUtterance,
    posterHolds,
    posterOrigin,
    posterStops,
    narrated = false,
    speakerReactions,
    publicTime = new Map(),
    routeBook,
    restoredBonds,
    restoredCollections,
    review,
    relationReview,
    base,
    safe = () => true,
    actions = [],
    formulaReviews = [],
    proposals = [],
    protectedPublicIds = [],
    activeId,
    now = 0,
  },
  previous,
) {
  const publicIds = new Map(previous?.publicIds)
  const visible = new Set(),
    labels = new Map(),
    children = new Map(),
    aliases = {},
    weights = {}
  const protect = new Set(protectedPublicIds)
  const protectedIds = Array.from(publicIds)
    .filter(([, v]) => protect.has(v))
    .map(([k]) => k)
  const knowledgeInput = { rows, topics, actions, proposals, formulaReviews, protectedIds, activeId, now, safe }
  const knowledge = buildKnowledge(knowledgeInput, previous?.knowledge)
  const evidence = evidenceIndex(rows)
  function permitted(item) {
    for (const ref of item.refs) if (!validRef(ref, evidence)) return false
    if (item.requires) for (const ref of item.requires) if (!validRef(ref, evidence)) return false
    return true
  }
  const key = (id) => {
    if (!publicIds.has(id)) publicIds.set(id, 'v' + (publicIds.size + 1))
    return publicIds.get(id)
  }
  const nodes = new Map()
  for (const n of knowledge.nodes) {
    if (!permitted(n)) continue
    if (n.status !== 'confirmed' && !(n.generated && n.id.startsWith('case:'))) continue
    if (!validText(n.label, safe) && !/^片段 \d+$/.test(n.label)) continue
    nodes.set(n.id, n)
    labels.set(n.id, n.label)
    if (n.owner) {
      if (!children.has(n.owner)) children.set(n.owner, [])
      children.get(n.owner).push(n)
    }
  }
  const belongs = new Map()
  for (const group of knowledge.groups) {
    if (!permitted(group)) continue
    if (!nodes.has(group.parent) || nodes.get(group.parent).owner) continue
    for (const id of group.children)
      if (nodes.has(id) && !nodes.get(id).owner && id !== group.parent) belongs.set(id, group.parent)
  }
  function items(id) {
    return (children.get(id) || []).map((n) => {
      const { image, generated, automatic, cue, detail, mark, deltaLabel, spoken, mood, dictatedName } = media.get(n.id) || {}
      const time = n.formula || n.variable ? publicTime.get(n.refs[0]?.sourceId) : cue
      // Spoken interpretations of a rule have not been checked against the
      // underlying document. Attribute only the public caption. Never change
      // an evidence span, a formula, a quoted question, or an authored note.
      const reported =
        spoken &&
        n.role === 'claim' &&
        !n.formula &&
        !n.variable &&
        /法律(?:规定|强制|效力|约束)|法规(?:规定|要求)|国家标准|强制性标准|推荐性标准|依法(?:应当|必须)|条例(?:规定|要求)|(?:保护规划|规范性文件)要求/u.test(
          n.label,
        ) &&
        !/讲者|发言人|据称|据说|有人说|听说|[？?]|^(?:“|「|如果|假设|是否)/u.test(n.label)
      const caption = reported ? '讲者称，' + n.label : n.label
      const quote = detail && validText(detail, safe)
      visible.add(n.id)
      return {
        id: key(n.id),
        text: reported && validText(caption, safe) ? caption : n.label,
        role: n.role,
        ...(n.formula ? { formula: n.formula } : {}),
        ...(n.variable ? { variable: n.variable } : {}),
        ...(image ? {
          image,
          ...imageCredit(generated),
          ...(automatic && !isImageProvider(generated) && narrated && { autoPhoto: true }),
        } : {}),
        ...(base.reactions !== false && isGesture(mood) && !n.names ? { mood } : {}),
        ...(mark ? { mark, deltaLabel } : {}),
        ...(Number.isFinite(time) ? { cue: time } : {}),
        ...(quote && { detail }),
        ...(dictatedName && dictatedName === n.label && narrated && !n.names && !reported &&
          (quote || (!detail && validText(n.label, safe))) && { dictatedName: true }),
      }
    })
  }
  // Resolve nested membership once per child, in the original group
  // order. Unrelated roots no longer each walk the entire parent chain.
  const byRoot = new Map()
  for (const [child, parent] of belongs) {
    let top = parent, guard = belongs.size
    while (belongs.has(top) && guard-- > 0) top = belongs.get(top)
    if (!byRoot.has(top)) byRoot.set(top, [])
    byRoot.get(top).push(child)
  }
  const branches = []
  for (const n of nodes.values()) {
    if (n.owner || belongs.has(n.id)) continue
    const id = key(n.id),
      members = items(n.id)
    const groups = members.length ? [{ id: 'body-' + id, label: '', items: members }] : []
    // The field has one zone depth. Preserve nested semantic edges, flatten
    // only the *display* of children of an explicitly approved group.
    for (const child of byRoot.get(n.id) || []) {
      visible.add(child)
      groups.push({ id: key(child), label: labels.get(child), items: items(child) })
    }
    if (!groups.length && !n.generated && !n.refs.length && topics.find((t) => t.id === n.id)?.points?.length)
      continue
    visible.add(n.id)
    branches.push({
      id,
      label: chapterTitle(n,children.get(n.id),evidence),
      side: branches.length % 2 ? 1 : -1,
      groups,
      role: n.role,
      core: n.core,
    })
    weights[id] = Math.min(1, (n.score || 0) / 100 + (n.core ? 0.2 : 0) + (n.coverage ? 0.15 : 0))
  }
  for (const [old, next] of Object.entries(knowledge.aliases || {})) {
    if (visible.has(next) && publicIds.has(old)) aliases[key(old)] = key(next)
  }
  const links = []
  for (const e of knowledge.edges) {
    if (!permitted(e)) continue
    if (
      e.status !== 'confirmed' ||
      !Object.hasOwn(relationLabels, e.kind) ||
      !visible.has(e.from) ||
      !visible.has(e.to)
    )
      continue
    links.push({ from: key(e.from), to: key(e.to), kind: e.kind, label: relationLabels[e.kind] })
  }
  const references = commonReferences(knowledge.nodes, knowledge.edges, rows, actions).filter(
    (e) => visible.has(e.from) && visible.has(e.to),
  )
  for (const e of references) links.push({ from: key(e.from), to: key(e.to), kind: e.kind, label: e.label })
  const active = visible.has(knowledge.activeId)
    ? key(knowledge.activeId)
    : visible.has(activeId)
      ? key(activeId)
      : null
  const preserved = Array.from(visible).some((id) => publicIds.get(id) === previous?.graph?.activeId)
  const last = branches.at(-1)
  const visibleNodes = new Map(Array.from(visible, (id) => [publicIds.get(id), nodes.get(id)]))
  const display = (routeBook ? organizeThreads : collectSubjects)({
    branches,
    nodes: visibleNodes,
    evidence,
    links,
    actions,
    protect,
    previous: previous?.graph,
    restored: restoredCollections,
    routeBook,
    bonds: previous?.bonds ?? restoredBonds,
    review,
    relationReview: previous?.lastRelationReview === relationReview ? undefined : relationReview,
    active,
    key,
    safe,
  })
  // The outline can lag behind the transcript. Resolve return cues in speech
  // order, back to the newest source of the selected outline point. A focus
  // selected by the knowledge engine for this turn still takes precedence
  // over older cues. Rechecking current evidence also handles redaction.
  const outlineId = knowledge.aliases[activeId] || activeId
  const followsOutline = !active || active === publicIds.get(outlineId)
  const focus = visibleNodes.get(active)
  const focusSources = new Set(focus?.refs.map(ref => ref.sourceId))
  let revisit, continuedFocus
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i]
    revisit = returnTarget(row, evidence, display.branches, visibleNodes)
    if (revisit && i < rows.length - 1) {
      const selected = focusAfterReturn(i, knowledgeInput, knowledge, evidence, visible)
      if (selected) {
        continuedFocus = publicIds.get(selected)
        revisit = undefined
        break
      }
    }
    if (revisit || !followsOutline || focusSources.has(row.sourceId)) break
  }
  if (revisit && !revisit.collection) revisit.revisit = true
  const speechFocus = continuedFocus || revisit?.id
  // Unanchored topic images are siblings of the published text. Add them
  // after grouping so they cannot count as claims in a structure review.
  function topicPhoto(id) {
    const node = visibleNodes.get(id)
    const photo = node && media.get(node.id)
    if (photo?.image)
      return { id: key('photo:' + node.id), text: '', image: photo.image, ...imageCredit(photo.generated) }
  }
  for (const branch of display.branches) {
    const photo = topicPhoto(branch.id)
    if (photo) {
      const body = branch.groups.find((group) => !group.label)
      if (body) body.items.push(photo)
      else branch.groups.unshift({ id: 'body-' + branch.id, label: '', items: [photo] })
    }
    for (const group of branch.groups) {
      const image = group.label && topicPhoto(group.id)
      if (image) group.items.push(image)
    }
  }
  const sceneMode = stageMode(base.sceneMode)
  function sourceFor(item) {
    const node = visibleNodes.get(item.id)
    if (node?.refs.length !== 1 || node.names || media.get(node.id)?.attributed === false) return
    return evidence.get(node.refs[0].sourceId)
  }
  const closing =
    !speechFocus &&
    !display.bridge &&
    (sceneMode === 'auto' || sceneMode === 'talk') &&
    focus?.role === 'claim' &&
    media.get(focus.id)?.spoken &&
    closingPoint(sourceFor({ id: active }), display.branches, sourceFor, rows)
  const graph = {
    engineVersion: 2,
    ...(narrated && { narrated: true, speakerReactions: speakerReactions ?? (base.reactions !== false) }),
    title: validText(base.title, safe) ? base.title : '现场记录',
    theme: base.theme,
    sceneMode,
    reactions: base.reactions !== false,
    dark: base.dark,
    colors: base.colors,
    cover: validText(base.title, safe) ? base.cover : undefined,
    branches: sceneBranches(display.branches, sceneMode, sourceFor, closing),
    ...(display.bridge && !speechFocus ? { bridge: display.bridge } : {}),
    ...(routeBook ? { connections: regionLinks(display.branches, links, display.connections) } : {}),
    ...(display.affinities?.length ? { affinities: display.affinities } : {}),
    links,
    weights: { ...weights, ...display.weights },
    aliases,
    activeId:
      speechFocus ||
      closing ||
      active ||
      (preserved ? previous.graph.activeId : null) ||
      last?.groups.at(-1)?.items.at(-1)?.id ||
      last?.id,
  }
  placePosters(graph, presentationCards, rows, sourceFor, {
    evidence, key, publicTime, posterRows, posterVetoRows, posterAdjacent, posterHolds, posterOrigin, posterStops, narrated,
    manualImage(item) {
      const current = media.get(visibleNodes.get(item.id)?.id)
      return current?.manualImage && current.image === item.image
    },
    safe: text => validText(text, safe),
  })
  // Several clauses can arrive in a single final. Keep them in one camera
  // shot if they are ordered excerpts under the same public heading.
  // Only share visible item keys, never the record or its source ID.
  if (!speechFocus && !closing && !display.bridge && (sceneMode === 'auto' || sceneMode === 'talk')) {
    const source = sourceFor({ id: graph.activeId })
    if (source && media.get(visibleNodes.get(graph.activeId)?.id)?.spoken) {
      for (const branch of graph.branches) for (const group of branch.groups) {
        const end = group.items.findIndex(p => p.id === graph.activeId)
        if (end < 1) continue
        const points = group.items.filter(p => sourceFor(p) === source)
        if (points.length < 2 || points.length > 3 || points.at(-1).id !== graph.activeId) continue
        let offset = 0
        const verbatim = points.every((p, i) => {
          if (p !== group.items[end - points.length + i + 1] || p.role !== 'claim' ||
              !p.text || p.image || p.mark || p.formula || p.variable) return false
          const index = source.text.indexOf(p.text, offset)
          offset = index + p.text.length
          return index >= 0
        })
        if (verbatim) points.at(-1).readTogether = points.map(p => p.id)
      }
    }
  }
  // Live notes have no playable cue. When a case spans multiple topics,
  // expose only the relative order of its public notes. The layout can
  // reorder topics and raw record numbers could reveal withheld rows.
  const ordered = []
  let needsStoryOrder = false
  for (const b of graph.branches) {
    for (const group of b.groups) {
      for (const item of group.items) {
        if (!item.text || item.mark || item.formula || Number.isFinite(item.cue)) continue
        const refs = visibleNodes.get(item.id)?.refs
        if (!refs?.length) continue
        const order = Math.max(...refs.map((ref) => evidence.get(ref.sourceId)?.order ?? -1))
        if (order < 0) continue
        ordered.push({ id: item.id, order })
        if (/红树|河[涌冲]|湿地|(?:其中的?|这里面|这)[一二两三四五六七八九十百\d]+条.{0,6}(?:穿过|穿越|经过|下穿|途经)/u.test(item.text))
          needsStoryOrder = true
      }
    }
  }
  if (needsStoryOrder) graph.storyOrder = ordered.sort((a, b) => a.order - b.order).map((p) => p.id)
  if (narrated) {
    const orderedPoints = graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
    // Keep corrected entries in their original row positions. The cue
    // and its proof still point to the new final, not the retired amount.
    const revised = new Set(), positions = new Map()
    const orderOf = (p) => positions.get(p.id) ?? sourceFor(p)?.order ?? Infinity
    // Map to public ids only after grouping, labeling, and redaction. The
    // evidence handle and audit offsets never enter a shot or graph payload.
    const directions = new Map()
    for (const point of orderedPoints) {
      const sourceMedia = media.get(visibleNodes.get(point.id)?.id)
      const original = sourceMedia?.original && evidence.get(sourceMedia.original)
      if (original && Number.isSafeInteger(original.order) && sourceFor(point)) {
        revised.add(point.id)
        positions.set(point.id, original.order)
      }
      const motion = sourceMedia?.motion
      if (!motion || motion.text !== point.text) continue
      const source = sourceFor(point)
      if (source && source.sourceId === motion.sourceId && source.revision === motion.revision)
        directions.set(point.id, motion.direction)
    }
    const order = orderedPoints.sort((a, b) => orderOf(a) - orderOf(b)).map((p) => p.id)
    // A lookup with no named object must never join different speakers or
    // bridge a hidden turn. Only a yes/no result reaches the motion code.
    // An edit has two positions. Keep the original order for walking
    // through the list, and require a separately verified instruction
    // to cross its later position. Neither may start a lookup.
    const confirmed = new Map(), consumed = new Set(), names = new Map()
    if (receipt?.edits.size) for (const item of orderedPoints) {
      const source = sourceFor(item)
      if (!source || !receiptSource?.(source)) continue
      const caption = receipt.captions.get(source.order)
      if (caption?.text === item.text) names.set(item.id, caption)
      if (!revised.has(item.id)) continue
      const change = receipt.edits.get(source.order)
      if (!change || change.text !== item.text || positions.get(item.id) !== change.origin) continue
      const original = rows.find(r => r.order === change.origin)
      if (!original || evidence.get(original.sourceId) !== original || !receiptSource(original)) continue
      confirmed.set(item.id, original)
      consumed.add(source)
    }
    const matches = (point, source) => {
      if (confirmed.has(point.id) || names.get(point.id)?.text === point.text || source.text === point.text)
        return true
      const node = visibleNodes.get(point.id)
      const ref = node?.refs[0]
      return point.text === point.excerpt && node?.label === point.text && !revised.has(point.id) &&
        receiptSource?.(source) && validRef(ref, evidence) && receiptExcerpt?.(source, point.text, ref)
    }
    const sameReceiptRun = (prior, row, owner, purchase = false) => {
      const before = confirmed.get(prior.id) || sourceFor(prior)
      const now = confirmed.get(row.id) || sourceFor(row)
      if (purchase && before && now && owner != null && !before.speaker && !now.speaker) {
        // Each quoted purchase states both fields. The sequence can be
        // displayed without inferring a speaker, a shared buyer or a total.
        if (revised.has(owner) || revised.has(prior.id) || revised.has(row.id) ||
            !matches(prior, before) || !matches(row, now) || lineSpeaker(owner,row) !== undefined) return false
        if (receiptSource?.(before) && receiptSource(now)) return adjacentUnattributedFinals(now, before)
        return !receiptSource?.(before) && !receiptSource?.(now) && now.order === before.order + 1 &&
          receiptSource?.(before, true) && receiptSource?.(now, true)
      }
      if (!before || !now || !receiptSource?.(before) || !receiptSource(now) ||
          (revised.has(prior.id) && !confirmed.has(prior.id)) ||
          (revised.has(row.id) && !confirmed.has(row.id)) ||
          !matches(prior, before) || !matches(row, now)) return false
      if (owner == null) {
        if (adjacentPublicFinals(now, before)) return true
        if (!consumed.size || before.order >= now.order) return false
        let last = before
        for (let i = rows.indexOf(before) + 1; last.order + 1 < now.order; i++) {
          const step = rows[i]
          if (!step || !consumed.has(step) || !adjacentPublicFinals(step, last)) return false
          last = step
        }
        return adjacentPublicFinals(now, last)
      }
      if (revised.has(owner) || revised.has(prior.id) || revised.has(row.id) ||
          !adjacentPublicFinals(now, before)) return false
      // Once connected, check only each subsequent link. Resolve the
      // original receipt just once when the implicit inspection begins.
      if (owner === prior.id) return true
      const first = sourceFor({ id: owner })
      if (!first || !receiptSource(first) || !Number.isSafeInteger(first.order) ||
          !Number.isSafeInteger(before.order) || first.order >= before.order) return false
      let prev = first
      for (let i = rows.indexOf(first) + 1; prev !== before; i++) {
        const next = rows[i]
        if (!next || !receiptSource(next) || evidence.get(next.sourceId) !== next || !adjacentPublicFinals(next, prev)) return false
        prev = next
      }
      return true
    }
    // Explicit line numbers survive an actual pause, unlike a lookup or
    // a bare product label. A hidden turn, a different speaker or a gap
    // in the journal still ends the sequence. Build runs once per view.
    let runs
    function lineSpeaker(owner, item) {
      const first = confirmed.get(owner) || sourceFor({ id: owner })
      const now = confirmed.get(item.id) || sourceFor(item)
      if (first && now && first.speaker !== now.speaker) return false
      // A validated edit has two positions. Leave it to the revision
      // proof, but never introduce a subtotal from an ambiguous source.
      if ((revised.has(owner) && !confirmed.has(owner)) ||
          (revised.has(item.id) && !confirmed.has(item.id))) return
      if (!first || !now || now.order <= first.order || !matches(item, now)) return false
      if (!runs) {
        runs = new Map()
        let last, start, recorded
        for (const step of rows) {
          if (!Number.isSafeInteger(step.order) || evidence.get(step.sourceId) !== step || !receiptSource?.(step, true)) {
            last = undefined
            continue
          }
          // Explicit, public lines typed on this desk can list their
          // own ordinals. Never join them to a live recording or use
          // them as evidence for a lookup, a correction or a subtotal.
          const captured = !!receiptSource(step)
          if (!last || step.order !== last.order + 1 || step.speaker !== last.speaker ||
              recorded !== captured) start = step
          recorded = captured
          runs.set(step, start)
          last = step
        }
      }
      if (!runs.has(first) || runs.get(first) !== runs.get(now)) return false
      // No names in an entire run: preserve the stated ordinal only.
      if (typeof first.speaker === 'string' && first.speaker.trim()) return true
    }
    stagePerformances(graph, order, directions, revised, sameReceiptRun, names, lineSpeaker)
    // These ids describe a whole spoken action, never permission to
    // recover an old picture, a hidden row, or a model suggestion.
    if (laterUtterance && !graph.reactions && graph.speakerReactions && !graph.bridge &&
        ['auto','talk'].includes(graph.sceneMode)) {
      for (const b of graph.branches) for (const g of b.groups) for (const p of g.items) {
        if (p.role !== 'claim' || !p.text || p.text.length > 31 || p.actorId || p.manual ||
            p.image || p.artSlot || p.poster || p.generated || p.sceneLabel || p.replyTo || p.edited) continue
        const own = sourceFor(p)
        if (!own || !Number.isSafeInteger(own.order) || !laterUtterance(own) ||
            own.provisional || own.verifiedShort || own.revision !== 1 ||
            own.text.replace(/[。！.!]$/u,'') !== p.text || (p.detail && p.detail !== own.text)) continue
        const gesture = sharedMoment(p.text)
        if (gesture && isLiveGesture(gesture.id,gesture.word) && !penConflict(p))
          (graph.spokenGestures ??= []).push(p.id)
      }
    }
    // A screened correction need not have its own visible card. Carry
    // only a veto on new pen art, never words, identities or evidence.
    if (rows.length > 1 && !graph.bridge && ['auto','talk'].includes(graph.sceneMode)) {
      let rowIndex
      for (const b of graph.branches) for (const g of b.groups) for (const p of g.items) {
        if (!subjectCandidate(p)) continue
        const own = sourceFor(p)
        if (!Number.isSafeInteger(own?.order)) continue
        rowIndex ??= new Map(rows.map((row, i) => [row, i]))
        const i = rowIndex.get(own)
        for (const step of [-1, 1]) {
          const near = rows[i + step]
          if (near?.order !== own.order + step || evidence.get(near.sourceId) !== near ||
              near.provisional || near.verifiedShort || near.imported || near.replayed) continue
          if (penConflict({ text: near.text })) {
            p.holdPenSubject = true
            break
          }
        }
      }
    }
  }
  // No new revision on a status refresh, idle clock tick or editor keystroke.
  // Comparing original data URLs directly avoids constructing a multi-MB
  // UTF-16 string on every new utterance or camera selection.
  const posterSources = []
  const signature = presentationCards?.length
    ? JSON.stringify(graph, function (key, value) {
        if (key === 'image' && this.poster) return posterSources.push(value)
        return value
      })
    : JSON.stringify(graph)
  // A speaker or timing veto can change without changing any public words.
  const same = signature === previous?.signature && receiptStill(graph) === receiptStill(previous?.graph) &&
    posterSources.every((src, i) => src === previous.posterSources?.[i])
  graph.revision = (previous?.graph?.revision || 0) + 1
  const priorCores = new Set(previous?.graph?.branches?.filter((b) => b.core).map((b) => b.id))
  const cores = graph.branches.filter((b) => b.core).map((b) => b.id)
  // Private trace, never attached to a public graph or a room payload.
  const diagnostics = {
    subjects: display.subjects,
    topics: [...nodes.values()]
      .filter((n) => !n.owner && visible.has(n.id))
      .map((n) => ({
        id: key(n.id),
        score: n.score,
        core: n.core,
        coverage: n.coverage,
      })),
    cores,
    promoted: cores.filter((id) => !priorCores.has(id)),
    retired: [...priorCores].filter((id) => !cores.includes(id)),
    relations: {
      proposals: proposals.length,
      confirmed: knowledge.edges.length,
      pending: knowledge.pending.length,
      rejected: knowledge.rejected.map((r) => r.reason),
      visible: links.length - references.length,
      references: references.length,
    },
  }
  return {
    graph: same ? previous.graph : graph,
    knowledge,
    references,
    publicIds,
    signature,
    posterSources,
    diagnostics,
    architecture: display.architecture,
    lastRelationReview: relationReview,
    relationPoints: display.relationPoints,
    relationAudit: display.relationAudit,
    bonds: display.bonds,
  }
}
