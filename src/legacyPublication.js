import { spokenRevision } from './engine/spokenEdits.js'
import { conversionReview } from './engine/localConversion.js'
import { correctionProofs, screenSources, unchangedPeer } from './engine/project.js'
import { savedValueRows, valueJournal, visibleEdits } from './engine/valueProjection.js'
import { excerptNumber, publicCover, publicPhoto } from './publicMap.js'
import { pendingProjection, reportPending, reportText } from './reportPolicy.js'
import { privatePhotoTerm } from './terms.js'

const compact = text => text.normalize('NFKC').replace(/[\p{P}\s]/gu, '').toLowerCase()
const clock = /^\d{1,3}:\d\d(?::\d\d)?$/u
const eligibleRows = (live, view) => live.records.every(r => !reportPending(r) && r.recorded &&
  !r.imported && !r.replayed && reportText(r.text) && view.policy.safe(r.text))

// A hand-picked claim and all edits of its slot stay on the desk. A
// different branch needs its own complete, disjoint chain of evidence.
function independentPick(live) {
  const edits = live.spokenEdits
  if (!Array.isArray(edits) || edits.length < 2 || !Array.isArray(live.records) || !Array.isArray(live.outline)) return
  const picks = edits.filter(e => e?.manual)
  const pick = picks[0]
  if (!pick || picks.some(e => e.manual !== true || e.editSession != null || e.pointId !== pick.pointId)) return
  if (edits.some((e, i) => e?.kind !== 'value' || e.version !== i + 1 || e.leadRef != null ||
      e.slot !== 0 || e.pointId !== e.topicId + '/0' || (!e.manual && e.editSession !== live.id) ||
      !Number.isSafeInteger(e.priorRef) || !Number.isSafeInteger(e.at) || e.priorRef >= e.at)) return
  const privateEdits = edits.filter(e => e.pointId === pick.pointId)
  const independent = edits.filter(e => e.pointId !== pick.pointId)
  const first = privateEdits[0], last = privateEdits.at(-1), before = live.records[first.priorRef]
  const matches = live.outline.filter(b => b.topicId === pick.topicId)
  const b = matches[0], refs = live.sources?.[b?.label]
  if (!independent.length || matches.length !== 1 || b.from || reportPending(b) ||
      b.points.length !== 1 || b.points[0] !== last.after || b.pointSources?.length !== 1 ||
      b.pointSources[0] !== last.at || !Array.isArray(refs) || refs.length !== privateEdits.length + 1 ||
      !before?.speaker || typeof before.text !== 'string' || before.text.replace(/[。！!]$/u, '') !== first.before ||
      independent.some(e => refs.includes(e.at) || refs.includes(e.priorRef))) return
  for (const [i, e] of privateEdits.entries()) {
    const row = live.records[e.at]
    if (refs[i] !== e.priorRef || refs[i + 1] !== e.at || (i && privateEdits[i - 1].after !== e.before) ||
        row?.speaker !== before.speaker || typeof row.text !== 'string' ||
        !row.text.replace(/[。！!]$/u, '').split(/[，,]/u).some(s => s.trim() === e.quote)) return
  }
  return { pick, picks, independent, privateEdits, last }
}

// Never make a retired source generally available. A single exact
// replacement may carry its original subject if the entire public chain
// is present and every former source belongs to that chain.
function releasedValues(live, journal, view, scoped, siblings) {
  if (!journal) return
  const edits = live.spokenEdits
  const details = siblings && correctionProofs(live, journal, view.blocked, edits, undefined, siblings)
  const status = scoped ? scoped.picks.map(e => view.choices?.get(e.at)) : []
  if (view.blocked.size !== (view.waiting || 0) + status.filter(s => s === 'recheck').length ||
      !eligibleRows(live, view)) return
  if (scoped && (status.some(s => s !== 'local' && s !== 'recheck') || view.withdrawn.size || view.pendingClaims?.size ||
      scoped.privateEdits.some(e => journal[e.at]?.sourceId !== e.sourceId ||
        journal[e.at]?.revision !== e.revision || journal[e.priorRef]?.sourceId !== e.priorSourceId ||
        journal[e.priorRef]?.revision !== e.priorRevision))) return
  const verified = details || correctionProofs(live, journal, view.blocked, edits)
  if (scoped) for (const e of scoped.privateEdits) verified.delete(e.at)
  if (!verified.size) return
  const slots = new Set(Array.from(verified.values(), ({ b, slot }) => b.topicId + '/' + slot))
  const active = new Map(), former = new Map(), previous = new Map()
  for (const e of edits) {
    if (scoped && e.pointId === scoped.pick.pointId) {
      former.set(e.priorRef, e.before)
      previous.set(e.at, e.quote)
      if (e === scoped.last) former.set(e.at, e.after)
      continue
    }
    // A repeated display id is not proof that an orphan belongs to this
    // chain. Only consume entries from slots actually checked above.
    if (!slots.has(e.pointId) || e.pointId !== e.topicId + '/' + e.slot ||
        former.has(e.priorRef) || previous.has(e.at)) return
    former.set(e.priorRef, e.before)
    previous.set(e.at, e.quote)
  }
  for (const [ref, { b, slot }] of verified) {
    const refs = live.sources?.[b.label]
    const changes = edits.filter(e => e.topicId === b.topicId)
    if (slot !== 0 || b.from || b.points.length !== 1 || b.pointSources?.length !== 1 ||
        b.pointSources[0] !== ref || !view.fallback.outline.includes(b) || reportPending(b) ||
        !/^t\d{1,9}$/u.test(b.topicId) || !reportText(b.label) || !view.policy.safe(b.label) ||
        !Array.isArray(refs) || refs.length !== changes.length + 1 ||
        !changes.every(e => refs.includes(e.priorRef) && refs.includes(e.at)) ||
        !view.retired(live.records[changes[0].priorRef].text) || view.retired(live.records[ref].text) ||
        !view.policy.safe(b.points[0]) || !reportText(b.points[0]) || view.retired(b.points[0])) return
    active.set(b, ref)
  }
  if (live.records.some((r, i) => view.retired(r.text) && !former.has(i))) return
  return { active, former, previous }
}

// Withhold the whole disputed pair, including both amounts and their
// media. One other independently cited heading may survive the general
// text-overlap filter, never a free-standing name or an image permission.
function retainedPeer(live, journal, view) {
  const edits = live.spokenEdits
  if (view.blocked.size !== 2 || view.withdrawn.size || view.pendingClaims?.size !== 2 ||
      live.restoredFrom || live.outline.some(reportPending) ||
      !Array.isArray(edits) || !edits.length || !eligibleRows(live, view) ||
      !edits.every(e => e?.kind === 'value' && e.editSession === live.id && !e.manual && e.leadRef == null)) return
  const [prior, at] = [...view.blocked].sort((a, b) => a - b)
  if (view.pendingClaims.get(prior) !== 'heading' || view.pendingClaims.get(at) !== 'heading') return
  const entries = edits.filter(e => e.at === at || e.priorRef === prior)
  const edit = entries[0]
  if (entries.length !== 1 || edit.at !== at || edit.priorRef !== prior ||
      !/^t\d{1,9}$/u.test(edit.topicId) || edit.version !== edits.indexOf(edit) + 1) return
  // Check the real source versions again even when a stray row points
  // outside the archive. No part of that row grants anything here.
  const rows = valueJournal({ ...live, spokenEdits: entries }, journal)
  const b = rows && unchangedPeer(live, rows, view, edit)
  if (!b || reportPending(b) || !reportText(b.label) || !view.policy.safe(b.label) || !view.policy.safe(b.points[0]) ||
      !/^t\d{1,9}$/u.test(b.topicId) || view.retired(b.label)) return
  const key = compact(b.label), ref = b.pointSources[0]
  const names = text => typeof text === 'string' && compact(text).includes(key)
  if (live.outline.some(o => o !== b && (o.topicId === b.topicId || names(o.label) || o.points.some(names))) ||
      live.records.some((r, i) => i !== ref && i !== at && names(r.text)) || names(edit.quote) ||
      edits.some(e => e.at === ref || e.topicId === b.topicId || e.pointId === b.topicId + '/0' ||
        names(e.subject) || names(e.before) || names(e.after) || names(e.quote))) return
  return b
}

// Earlier correction instructions can survive in the raw transcript
// even after their target was superseded. Only redact a whole instruction
// on its own, never an unrelated sentence or the presenter's private copy.
function formerCommands(live) {
  const prior = new Map(), hidden = new Map()
  if (live.corrected || !Array.isArray(live.spokenEdits)) return hidden
  for (const e of live.spokenEdits) {
    if (e?.kind !== 'value' || !e.pointId) continue
    const old = prior.get(e.pointId)
    prior.set(e.pointId, e)
    if (!old || old.at !== e.priorRef || old.at >= e.at || old.after !== e.before ||
        !old.sourceId || old.sourceId !== e.priorSourceId || old.revision !== e.priorRevision ||
        typeof old.quote !== 'string' || !old.quote) continue
    const row = live.records?.[old.at]
    if (!row?.recorded || row.imported || typeof row.text !== 'string') continue
    const parts = row.text.trim().replace(/[。！!]$/u, '').split(/[，,]/u).map(s => s.trim())
    if (parts.includes(old.quote) && (parts.length === 1 ||
        (parts.length === 2 && parts.some(s => s !== old.quote && /^\p{L}{2,16}(?:不变|不动|不做调整)$/u.test(s)))))
      hidden.set(old.at, old.quote)
  }
  return hidden
}

// A kept self-correction can affect the canvas even though none of its
// words may enter the transcript. Only the canvas may use that exception.
export const projectionOnly = row => reportPending(row) && !pendingProjection(row)

// Keep transcript indices intact across all the exits that still use the
// original editor. A hole must never turn a citation into a different row.
// This object stays on the desk. Each exit selects the fields it can send.
export function publicSession(live, journal, screened) {
  const outline = live.outline || []
  const original = live.records || []
  const records = original.map((row, i) => {
    const mismatch = journal && journal[i]?.text !== row?.text
    return mismatch || reportPending(row) ? { ...row, private: true } : row
  })
  const hidden = !!(live.hideNames || live.desk?.hideNames)
  const scoped = independentPick(live)
  const versions = valueJournal(scoped ? { ...live, spokenEdits: scoped.independent } : live, journal)
  const reuse = screened && records.every((row, i) => row === original[i] || screened.blocked.has(i))
  const rows = reuse ? undefined : versions || journal || savedValueRows(live)
  let view = reuse ? screened : screenSources({ ...live, records, outline }, rows || records)
  // A repair can itself withdraw a previous line. Resolve both policies
  // first: pre-hiding the target would make a second pass over "withdraw
  // the last line" skip back another turn. Only merge additional vetoes.
  let extra
  if (!reuse && original.some(projectionOnly)) {
    const stage = screened || screenSources({ ...live, outline }, rows || original)
    extra = [...stage.withdrawn].filter(i => !view.withdrawn.has(i))
  }
  let siblings
  if (versions && !scoped && !view.choices?.size && !view.withdrawn.size && !live.restoredFrom) {
    const topics = new Set(live.spokenEdits.map(e => e.topicId))
    if (outline.some(b => b.points.length > 1 && topics.has(b.topicId))) siblings = new Map()
  }
  const replacements = releasedValues(live, versions, view, scoped, siblings)
  const superseded = replacements ? null : formerCommands(live)
  const blocked = new Set(view.blocked)
  if (extra) for (const i of extra) blocked.add(i)
  const omittedText = []
  const localSlots = new Set()
  // The chosen statement has words the ambiguous command itself does
  // not contain. Also protect that complete text when copied to a title,
  // summary, image query, or another point without a usable source.
  if (view.choices?.size) {
    const edits = Array.isArray(live.spokenEdits) ? live.spokenEdits : []
    for (const e of edits) if (e?.manual || view.choices.has(e?.at)) localSlots.add(e?.pointId)
    for (const e of edits)
      if (localSlots.has(e?.pointId) && typeof e?.after === 'string') omittedText.push(compact(e.after))
    for (const b of outline) b.points.forEach((p, k) => {
      if (view.choices.has(b.pointSources?.[k]) && typeof p === 'string') omittedText.push(compact(p))
    })
  }
  const visible = records.map((row, i) => {
    if (replacements?.former.has(i)) {
      blocked.add(i)
      omittedText.push(compact(replacements.former.get(i)))
      if (replacements.previous.has(i)) omittedText.push(compact(replacements.previous.get(i)))
      return { text: '', private: true }
    }
    // The map can pair the original names with the new amounts. A
    // transcript must never pass off a rewritten quote as spoken. Retire
    // the earlier price list here, preserving its private recording.
    if (reportPending(row) || blocked.has(i) || view.choices?.has(i) || view.receipt?.captions.has(i) ||
        !reportText(row.text) || view.retired(row.text)) {
      blocked.add(i)
      if (typeof row.text === 'string' && row.text) omittedText.push(compact(row.text))
      return { text: '', private: true }
    }
    if (superseded?.has(i)) {
      blocked.add(i)
      omittedText.push(compact(superseded.get(i)))
      return { text: '', private: true }
    }
    const speaker = row.speaker == null || reportText(row.speaker) ? row.speaker : ''
    const at = row.at == null || clock.test(row.at) ? row.at : ''
    return speaker === row.speaker && at === row.at ? row : { ...row, at, speaker }
  })
  function allowed(text) {
    if (!reportText(text) || view.retired(text)) return false
    if (hidden && !view.policy.safe(text) && !/^(?:原文)?(?:记录|片段|发言人)\s*\d{1,4}$/u.test(text)) return false
    const value = compact(text)
    return !omittedText.some(old => old && (old.includes(value) || value.includes(old)))
  }
  const title = allowed(view.fallback.title) ? view.fallback.title : '现场记录'
  const subtitle = allowed(view.fallback.subtitle) ? view.fallback.subtitle : ''
  const available = i => Number.isInteger(i) && !!visible[i]?.text && !blocked.has(i)
  const restored = new Map()
  const peer = blocked.size === view.blocked.size && retainedPeer(live, journal, view)
  const retained = new Map()
  const headingAllowed = b => ((replacements?.active.has(b) || b === peer || retained.get(b.topicId) === b) &&
    restored.has(b.label)) || allowed(b.label)
  const complete = branch => {
    const ref = branch === peer ? branch.pointSources[0] : replacements?.active.get(branch)
    if (available(ref) && branch.points.every(allowed)) {
      restored.set(branch.label, [ref])
      return true
    }
    const refs = view.fallback.sources?.[branch.label] ?? []
    const byline = excerptNumber(branch.label)
    const heading = byline ? branch.label.replace(/·\d+$/u, '') : branch.label
    return !reportPending(branch) && ((hidden && (byline || branch.from)) || allowed(heading)) &&
      branch.points.every(allowed) && Array.isArray(refs) && (!blocked.size || refs.length) &&
      refs.every(available) && (!branch.pointSources || branch.pointSources.every(n => n == null || available(n)))
  }
  const branches = []
  for (const branch of view.fallback.outline) {
    if (complete(branch)) {
      branches.push(branch)
      continue
    }
    if (!siblings?.size || !blocked.size || branch.from || reportPending(branch) || !/^t\d{1,9}$/u.test(branch.topicId) ||
        !reportText(branch.label) || !view.policy.safe(branch.label) || view.retired(branch.label)) continue
    const { label, topicId } = branch, refs = view.fallback.sources?.[label]
    if (!Array.isArray(refs) || !Array.isArray(branch.pointSources)) continue
    const points = [], pointSources = [], listed = new Set(refs)
    for (const [k, point] of branch.points.entries()) {
      const ref = branch.pointSources[k], proof = siblings.get(ref)
      if (!proof || proof.label !== label || proof.topicId !== topicId || proof.point !== point ||
          !listed.has(ref) || !available(ref) || !allowed(point) || !view.policy.safe(point)) continue
      points.push(point)
      pointSources.push(ref)
    }
    if (!points.length) continue
    const kept = { label, topicId, points, pointSources }
    branches.push(kept)
    retained.set(topicId, kept)
    restored.set(label, pointSources)
  }
  if (retained.size) for (const e of live.spokenEdits) if (retained.has(e.topicId)) localSlots.add(e.pointId)
  const currentRefs = (key, refs) => restored.get(key) || refs
  if (extra?.length) {
    const withdrawn = new Set([...view.withdrawn, ...extra])
    const fallback = { ...view.fallback, title, subtitle, records: visible, outline: branches }
    if (Array.isArray(fallback.spokenEdits)) fallback.spokenEdits = visibleEdits(fallback.spokenEdits, blocked)
    view = { ...view, withdrawn, blocked, fallback, masked: view.masked.filter(r => !blocked.has(r.order)),
      metrics: new Map([...view.metrics].filter(([i]) => !blocked.has(i))) }
  }
  return { view, visible, blocked, available, allowed, hidden, title, subtitle, branches, currentRefs, headingAllowed, localSlots }
}

// Providers may see the permitted words, never the desk metadata or a
// speaker byline. Keep sparse positions so their answers refer to the same
// source at the final check, even when several turns were withheld.
export function modelSource(live, journal) {
  const { title, branches, visible, view, available } = publicSession(live, journal)
  return {
    title: view.policy.safe(title) ? title : '现场记录', available,
    records: visible.map(({ text }) => ({ text })),
    outline: live.needsReview || live.summaryReview ? [] : branches
      .filter(b => !b.from && view.policy.safe(b.label) && b.points.every(view.policy.safe))
      .map(({ label, points, topicId }) => ({ label, points, topicId })),
  }
}

export function publicImageTerm(view, value) {
  if (privatePhotoTerm(value) || !reportText(value)) return false
  return !view || (!view.failed && view.allowed(value) && view.policy.safe(value))
}

// An issue is a local capability, not a serializable copy of a transcript
// or amount. Never carry even the presenter hint to a replaced source.
const conversionNotes = new WeakMap()
const selectionNotes = new WeakMap()

// Reopening a transcript loses its ephemeral button tokens. Reconstruct
// them only when the presenter needs the notes, from this exact journal.
// A stale token still has to pass the ordinary revalidation on click.
function currentSelection(issue, rows, index) {
  const source = selectionNotes.get(issue)
  if (!source || source.live.records !== rows || source.journal[index] !== source.version ||
      source.version.text !== rows[index].text || source.version.speaker !== (rows[index].speaker || '')) return
  const revision = spokenRevision(source.live, [index], source.journal)
  if (revision?.choices?.length) return {
    reviewOnly: true, reason: revision.reason, choices: revision.choices,
  }
  if (revision?.reviewOnly) return { reviewOnly: true, reason: revision.reason }
}

// Explain a decision already made by projectionPolicy. Checking the same
// normalized run here never grants publication or rewrites the source.
function presenterHolds(live, journal, view, blocked) {
  let issues = view.pendingClaims
  for (const [index, status] of view.choices || []) {
    if (status === 'formula') continue
    const row = live.records?.[index]
    if (row && view.withdrawn.has(index)) {
      if (issues === view.pendingClaims) issues = new Map(issues)
      issues.set(index, { withdrawnChoice: new WeakSet([row]) })
      continue
    }
    if (!row?.recorded || reportPending(row) ||
        !view.policy.safe(row.text) || (journal && journal[index]?.text !== row.text)) continue
    if (issues === view.pendingClaims) issues = new Map(issues)
    const issue = { choiceRow: new WeakSet([row]), status }
    if (status === 'pending' && journal?.[index]?.sourceId)
      selectionNotes.set(issue, { live, journal, version: journal[index] })
    issues.set(index, issue)
  }
  for (const index of blocked) {
    const row = live.records?.[index]
    if (journal && row?.recorded && !row.imported && !reportPending(row) && !issues?.has(index) &&
        view.choices?.get(index) !== 'formula' &&
        !view.withdrawn.has(index) && reportText(row.text) && view.policy.safe(row.text) &&
        (journal[index]?.text !== row.text || (journal[index]?.speaker || '') !== (row.speaker || ''))) {
      if (issues === view.pendingClaims) issues = new Map(issues)
      issues.set(index, { staleRow: new WeakSet([row]) })
      continue
    }
    if (!view.blocked.has(index)) continue
    if (!row?.recorded || row.imported || reportPending(row) || typeof row.text !== 'string' ||
        (journal && journal[index]?.text !== row.text) || view.withdrawn.has(index) || issues?.has(index) ||
        !/\d{5}/u.test(row.text.normalize('NFKC').replace(/[\s「」“”‘’]/gu, '')) ||
        view.policy.safe(row.text)) continue
    if (issues === view.pendingClaims) issues = new Map(issues)
    // An edited line or another session may reuse this index. Keep only
    // a local identity check, never the number or a copy of the transcript.
    const issue = { numberRow: new WeakSet([row]) }
    const conversion = conversionReview(live, journal, index, view)
    if (conversion?.revisit && !blocked.has(conversion.ref)) {
      conversionNotes.set(issue, { ref: conversion.ref, notice: conversion.notice,
        source: new WeakSet([live.records[conversion.ref]]), journal,
        prior: journal[conversion.ref], current: journal[index] })
    } else if (conversion?.reviewOnly) conversionNotes.set(issue, conversion)
    issues.set(index, issue)
  }
  return issues
}

// These notes exist only in the presenter's transcript. They do not
// enqueue a paid retry, change the saved source or hide revision choices.
export function presenterSourceNotes(rows, pending, existing) {
  if (!pending?.size || !rows) return existing
  const notes = new Map(existing || [])
  for (const [index, issue] of pending) {
    const row = rows[index]
    if (issue?.withdrawnChoice?.has(row)) {
      notes.delete(row)
      continue
    }
    if (!row || reportPending(row) || (notes.get(row)?.choices && !issue?.choiceRow)) continue
    if (issue?.staleRow) {
      if (issue.staleRow.has(row)) notes.set(row, {
        reviewOnly: true,
        reason: '当前原话或发言人与已核对版本不同，暂停采用。请点这句核对。',
      })
      continue
    }
    if (issue?.choiceRow) {
      if (!issue.choiceRow.has(row)) continue
      const available = currentSelection(issue, rows, index)
      notes.set(row, available || { reviewOnly: true, localChoice: issue.status === 'local',
        reason: issue.status === 'local'
          ? '仅在本机生效，重开后请重新核对。'
          : issue.status === 'review'
            ? '尚未确认数值更正，请点这句核对原话、对象和单位。'
            : issue.status === 'recheck'
              ? '本机保留了手选记录，当前无法确认更正对象。请点这句核对原话和提纲。'
              : '这句没有指明要改哪一项，暂不采用。请点这句核对原话。' })
      continue
    }
    if (issue?.numberRow) {
      if (!issue.numberRow.has(row)) continue
      const proof = conversionNotes.get(issue)
      const prior = rows[proof?.ref]
      const verified = proof?.source?.has(prior) && !reportPending(prior) &&
        proof.journal[proof.ref] === proof.prior && proof.journal[index] === proof.current &&
        proof.prior.text === prior.text && proof.current.text === row.text &&
        proof.prior.speaker === (prior.speaker || '') && proof.current.speaker === (row.speaker || '')
      notes.set(row, verified
        ? { reviewOnly: true, verifiedConversion: true, origin: proof.ref, reason: proof.notice }
        : { reviewOnly: true, reason: proof?.reason ||
          '这句定稿含长数字，出于隐私保护未上屏。收音结束后可点此行核对原文。' })
      continue
    }
    const reason = issue === 'charge'
      ? '这笔费用的归属或合并关系缺少依据，已暂停展示。请核对原话和提纲。'
      : issue === 'heading'
        ? '标题单独看可能改变原意，已暂停展示。请在提纲中对照原话核对标题。'
      : issue === 'price'
        ? '价格更正尚未核实，原价已暂停展示。请对照相邻两句核对。'
      : issue === 'statement'
        ? '这句有一项提炼与原话不符，已暂时隐藏该项。请对照提纲核对原话。'
      : issue === 'denial' || issue === 'denialLink'
        ? '前后有否定，这句话单独看可能意思相反。已暂停展示，请对照相邻两句核对。'
      : '这句可能在转述他人的意见，已暂停展示。请在原话和提纲中核对来源。'
    notes.set(row, { reviewOnly: true, reason, ...(issue === 'denial' && { denial:true }) })
  }
  return notes
}

export function legacyProjection(live, journal, screened) {
  const { view, visible, blocked, available, allowed, hidden, title, subtitle, branches, currentRefs, localSlots } =
    publicSession(live, journal, screened)
  const clean = view.fallback
  const outline = live.needsReview || live.summaryReview ? [] : branches
  const changed = blocked.size || (live.title && title !== live.title) || subtitle !== (live.subtitle || '') ||
    clean.outline !== live.outline || outline.length !== live.outline.length ||
    !!live.needsReview || !!live.summaryReview
  const names = new Set(outline.map(b => b.label))
  const fallback = {
    ...clean,
    ...(Array.isArray(clean.spokenEdits) && (blocked.size || localSlots.size || clean.spokenEdits.some(e => e?.editSession)) && {
      spokenEdits: visibleEdits(clean.spokenEdits, blocked).filter(e => !localSlots.has(e?.pointId)).map(e => {
        if (!e?.editSession) return e
        const { editSession, ...visibleEdit } = e
        return visibleEdit
      }),
    }),
    title, subtitle,
    cover: publicCover(clean),
    ...(!changed && clean.photos && {
      photos: Object.fromEntries(outline.filter(b => Object.hasOwn(clean.photos, b.label))
        .map(b => [b.label, publicPhoto(clean.photos[b.label], b.points)])),
    }),
    records: visible.every((r, i) => r === live.records[i]) ? live.records : visible,
    ...(changed && {
      outline,
      sources: Object.fromEntries(Object.entries(clean.sources || {}).filter(([key]) => names.has(key))
        .map(([key, refs]) => [key, currentRefs(key, refs)])),
      cover: undefined, coverSource: undefined, artPlan: undefined,
      photos: {}, citations: {}, reactions: {}, showReactions: false, emphasis: {},
      semanticEvents: [], structure: { groups: [] }, overview: false,
    }),
  }
  // The original editor has no journal. Make the presenter's existing hold
  // invalidation work for it too, including an edit to a speaker or time.
  // These local comparators never enter a public frame, storage or a request.
  const legacyRows = journal || visible.map(({ text, speaker, at, to }, sourceId) =>
    ({ text, sourceId, revision: JSON.stringify([text, speaker, at, to]) }))
  return { fallback, blocked, legacyRows, available, allowed, hidden, policy: view.policy,
    withdrawn: view.withdrawn, pendingClaims: presenterHolds(live, journal, view, blocked) }
}
