import { projectionOnly, publicSession } from './legacyPublication.js'
import { savedSentenceSource, sentenceVersion } from './directorySegments.js'
import { publicPhoto } from './publicMap.js'
import { reportPending } from './reportPolicy.js'
import { releaseRecommendations } from './presentationGrant.js'
import { withdrawLastPoster } from './presentation.js'
import { createShadow } from './engine/adapters.js'
import { confirmedPosterHold } from './engine/captureVeto.js'
import { projectStage, screenSources } from './engine/project.js'
import { publicationRights } from './engine/publication.js'
import { readSnapshot, unpackProposals } from './engine/storage.js'
import { restoreValueSources } from './engine/valueRestore.js'
import { expiredValueStep, unverifiedValueRecord } from './engine/valueContinuity.js'
import { replacedValue } from './engine/valueWitness.js'
import { readArrangement } from './engine/arrangementStorage.js'
import { stageView } from './editorial.js'

const unchanged = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// Restoring history is a request for a working copy, not permission to
// reinstate an older speaker grant, a removed picture or a superseded fact.
// Keep the source version intact for local review if we cannot prove this.
function broaderMaterials(before, after, live) {
  if (!before.presentation || before.presentationOff) return false
  // Passive copies drop one-use rights on open. A live peer can still be
  // displaying a quick-granted card or using its term when a writer revokes it.
  const old = live ? before.presentation : releaseRecommendations(before.presentation)
  const now = !after.presentationOff && (live ? after.presentation : releaseRecommendations(after.presentation))
  return old.cards.some(card => card.visibility !== 'private' &&
      !now?.cards?.some(c => c.id === card.id && c.src === card.src &&
        c.title === card.title && c.keywords === card.keywords && c.credit === card.credit &&
        (!c.quickGranted || card.quickGranted) && (!card.cueHints || c.cueHints === card.cueHints) &&
        c.visibility === card.visibility && c.sectionId === card.sectionId && unchanged(c.region, card.region))) ||
    old.sections?.some(s => s.share && !now?.sections?.some(t => t.share && s.id === t.id &&
      s.title === t.title && s.text === t.text)) ||
    old.terms?.some(t => t.selected && !now?.terms?.some(next => unchanged(t, next)))
}

function lostPhoto(a, b) {
  if (!a?.src) return false
  if (a.src !== b?.src || a.source !== b.source || a.anchor !== b.anchor ||
      a.credit !== b.credit || a.author !== b.author || a.license !== b.license || reportPending(b)) return true
  if (a.title === b.title && a.caption === b.caption) return false
  // Use the same credit fallback and caption policy as the public map.
  // Placement was checked above. Adding text cannot retract an older grant.
  const old = publicPhoto(a, [])
  if (!old) return false
  const next = publicPhoto(b, [])
  return !next || (old.title !== undefined && old.title !== next.title) ||
    (old.caption !== undefined && old.caption !== next.caption)
}

function manualHints(data) {
  const text = data.manualHints ?? (!data.desk.presentation && data.hints)
  return typeof text === 'string' ? text.split(/[,，、;；\n]/u).map(word => word.trim()).filter(Boolean) : []
}

// A new sentence can retire a displayed page without changing its source
// text or its card permission. A second window must not retain the old
// frame, even when a fresh request later selects the same bitmap elsewhere.
function posterRights(data, live, posterStops) {
  const desk = data.desk
  const doc = !desk.presentationOff && desk.presentation
  const cards = (live ? doc : releaseRecommendations(doc))?.cards
  const rights = new Map()
  if (!cards?.some(c => !c.region && (c.visibility ?? 'auto') === 'auto')) return rights
  const journal = createShadow(data.id)
  const topics = data.outline.map(b => ({ id: b.topicId, label: b.label }))
  const snapshot = data.engineV2
  journal.sync(data.records, topics, { restoring: true, snapshot })
  const routeBook = data.routeBook ?? (snapshot?.arrangement &&
    readArrangement(data, snapshot.sources, snapshot.arrangement))
  const stage = stageView({ ...data, routeBook, sceneMode: desk.sceneMode || data.sceneMode, hideNames: !!desk.hideNames },
    true, desk.topicRules)
  const view = projectStage(stage, journal, {
    presentationCards: cards, posterStops, hidden: desk.hideNames, actions: snapshot?.actions,
    proposals: unpackProposals(snapshot, journal.rows),
  })
  // A private source id may back a bound point or a standalone picture.
  // The generated v-numbers are local to each projection, never stable ids.
  const source = new Map(), at = new Map()
  for (const [i, row] of journal.rows.entries()) {
    at.set(row.sourceId, i)
    source.set(view.publicIds.get('presentation:' + row.sourceId), i)
  }
  for (const node of view.knowledge.nodes)
    if (node.refs?.length === 1) source.set(view.publicIds.get(node.id), at.get(node.refs[0].sourceId))
  const { posters } = publicationRights(data, { graph: view.graph }, [], false)
  for (const [id, image] of posters) {
    const line = source.get(id)
    if (line == null) throw Error('无法核对原图的来源。')
    rights.set(line, image)
  }
  return rights
}

export function changedVeto(before, after, entry) {
  if (before.desk.presentationOff || !before.desk.presentation?.cards?.length) return false
  if (confirmedPosterHold(entry, before)) return true
  const timing = !unchanged(before.engineV2?.posterTimes, after.engineV2?.posterTimes) ||
    !unchanged(before.engineV2?.posterLinks, after.engineV2?.posterLinks)
  return after.records.some((r, i) => i && withdrawLastPoster(r.text) &&
    (timing || !unchanged(before.records[i], r) || !unchanged(before.records[i - 1], after.records[i - 1])))
}
function retiredPoster(before, after, live) {
  // A newly pinned photo can displace a published page at its own point.
  // Check actual rights rather than treating every new photo as a loss.
  const picked = before.desk.presentation?.cards?.length && Object.entries(after.photos || {}).some(([label, next]) => {
    const prior = before.photos?.[label]
    return next?.automatic === false && next.src && (prior?.automatic !== false || !publicPhoto(prior, []))
  })
  if (!picked && !changedVeto(before, after) && unchanged(before.posterHolds, after.posterHolds) &&
      unchanged(before.engineV2?.posterLinks, after.engineV2?.posterLinks) &&
      unchanged(before.engineV2?.posterSplits, after.engineV2?.posterSplits)) return false
  try {
    const prior = posterRights(before, live)
    if (!prior.size) return false
    const current = posterRights(after, live)
    for (const [at, image] of prior) if (current.get(at) !== image) return true
    return false
  } catch {
    return true
  }
}

// A concurrent speaker may have appended unrelated speech. Do not append
// another speaker's words to it or rewrite its grants. Identify *only*
// references published in the common prefix and absent after a new veto.
// Null requests manual review. An empty list means no such loss occurred.
export function disputedPosters(before, after, current, prefix, entry) {
  if (!changedVeto(before, after, entry)) return []
  const clicked = confirmedPosterHold(entry, before)
  const prior = posterRights(before, true)
  if (!prior.size) return []
  const stops = new Map()
  const now = posterRights(after, true, stops)
  const length = prefix?.count ?? before.records.length
  const lost = [...prior].filter(([line, image]) => line < length && now.get(line) !== image)
  if (!lost.length) return []
  const old = before.engineV2
  if (!old || (!clicked && !after.records.slice(before.records.length).some(r => withdrawLastPoster(r.text)))) return null
  const serial = prefix?.serial ?? old.serial
  for (const peer of [current, after]) {
    const common = peer === current ? length : before.records.length
    if (peer.id !== before.id || peer.speech !== before.speech || peer.writer !== before.writer ||
        !peer.engineV2 || peer.engineV2.serial < serial || peer.desk.presentationOff ||
        !peer.desk.presentation || before.records.slice(0, common).some((record, i) =>
          !unchanged(record, peer.records[i]) || !unchanged(old.sources[i], peer.engineV2.sources[i]))) return null
  }
  const active = posterRights(current, true)
  const holds = []
  for (const [line, image] of lost) {
    const cards = before.desk.presentation.cards.filter(c => c.src === image)
    const card = cards[0]
    // A manual edit applies to the one old reference the user saw. It
    // cannot extend its cutoff to later requests or to another image.
    const exact = clicked?.line === line && clicked.id === card?.id && clicked.serial <= serial &&
      old.sources[line][0] === 'r' + clicked.serial &&
      after.posterHolds?.some(([key, end]) => key === clicked.id && end === clicked.serial)
    if (cards.length !== 1 || card.region || card.visibility !== 'auto' || active.get(line) !== image ||
        (!exact && !(stops.get(card.id) >= before.records.length)) ||
        ![current, after].every(peer => peer.desk.presentation.cards.some(c => unchanged(card, c)))) return null
    holds.push([card.id, exact ? clicked.serial : serial])
  }
  return holds
}

function reopenLedger(data) {
  const { records, sources, outline, spokenEdits, engineV2 } = data
  const file = { ...data, ...structuredClone({ records, sources, outline, spokenEdits, engineV2 }) }
  const journal = createShadow(file.id)
  restoreValueSources(file, journal)
  return { file, journal }
}

// A final can supply several literal points. Its in-memory source table
// remembers a journal revision, but IndexedDB cannot retain that WeakMap.
// In both directions compare what a reader of the saved version can see.
// Only normalise a live table after matching each receipt against both
// the original object and the snapshot. Never grant a new public outlet.
function archivePublication(data, other) {
  let snapshot, peer
  for (const [i, row] of data.records.entries()) {
    const bound = sentenceVersion(data.sources, i)
    if (!bound) continue
    const source = savedSentenceSource(row)
    if (!source || source.sourceId !== bound[0] || source.revision !== bound[1] ||
        source.text !== row.text || source.speaker !== (row.speaker || '') || reportPending(row)) return
    snapshot ??= readSnapshot(data, data.engineV2)
    const saved = snapshot?.sources[i]
    if (!saved || saved[0] !== bound[0]) return
    if (saved[1] !== bound[1]) {
      // Undo can return the exact original record with a newer revision.
      // The transition itself requires cover. Later appends keep that
      // revision without ever reissuing the original character offsets.
      peer ??= readSnapshot(other, other.engineV2)
      const prior = peer?.sources?.[i]
      if (saved[1] < bound[1] || prior?.[0] !== saved[0] || prior[1] !== saved[1] ||
          !unchanged(row, other.records[i])) return
    }
  }
  if (data.spokenEdits?.some(e => e?.kind === 'value')) {
    snapshot ??= readSnapshot(data, data.engineV2)
    if (!snapshot) return
    // A cold copy can never repair the loss of a live receipt. Check
    // vetoes while the original identities are still available.
    const branches = new Map(data.outline.map(b => [b.topicId, b]))
    for (const edit of data.spokenEdits) {
      if (edit?.kind !== 'value' || edit.valueReview) continue
      const b = branches.get(edit.topicId)
      if (expiredValueStep(data, edit, b) || replacedValue(data, edit, b) ||
          [edit.at, edit.priorRef, edit.leadRef].some(i => Number.isInteger(i) &&
            unverifiedValueRecord(data.records[i]))) return
    }
    // Projection may attach an archive to a journal in a WeakMap. Reading
    // the writer here used to mark an unrelated later save as unverified.
    // Reopen both serialized ledgers independently. No image bytes, live
    // objects, permission tokens or offset proofs are copied into the UI.
    const { file, journal } = reopenLedger(data)
    return publicSession(file, journal.rows)
  }
  // Copy just the index. Keep every ordinary withdrawal, value, privacy
  // and attribution check in publicSession, including the original rows.
  return publicSession(snapshot ? { ...data, sources: { ...data.sources } } : data)
}

// Two people can say identical words. Only the same recording can keep
// an attributed quote alive. Allow it to move to a different heading.
function lostQuote(original, current) {
  const active = new Map()
  for (const branch of current.branches) {
    const refs = current.currentRefs(branch.label, current.view.fallback.sources?.[branch.label])
    for (const [k, text] of branch.points.entries()) {
      if (!active.has(text)) active.set(text, new Set())
      const at = branch.pointSources?.[k]
      if (Number.isInteger(at) && refs?.includes(at)) active.get(text).add(at)
    }
  }
  for (const branch of original.branches) {
    const refs = original.currentRefs(branch.label, original.view.fallback.sources?.[branch.label])
    for (const [k, text] of branch.points.entries()) {
      const at = branch.pointSources?.[k]
      if (!active.has(text) || !current.allowed(text) ||
          (Number.isInteger(at) && refs?.includes(at) && !active.get(text).has(at))) return true
    }
  }
  return false
}

// The report can omit the same line on both sides of a withdrawal.
// Compare the canvas's own source decisions as an additional veto only.
function archiveStage(data) {
  const { file, journal } = reopenLedger(data)
  const view = screenSources(file, journal.rows)
  return { view, branches: view.fallback.outline, currentRefs: (_, refs) => refs,
    allowed: text => !view.retired(text) }
}

export function versionRestricted(before, after, { live = false } = {}) {
  if ((after.desk.hideNames && !before.desk.hideNames) ||
      (after.needsReview && !before.needsReview) || (after.summaryReview && !before.summaryReview) ||
      broaderMaterials(before.desk, after.desk, live)) return true
  const hints = new Set(manualHints(after))
  if (manualHints(before).some(word => !hints.has(word))) return true
  if (before.desk.ideas?.some(idea => idea.shown && !after.desk.ideas?.some(next =>
    next.shown && next.id === idea.id && next.text === idea.text))) return true
  if (before.desk.poll?.shown && !unchanged(before.desk.poll, after.desk.poll)) return true
  if (before.cover && (after.cover !== before.cover || !unchanged(before.coverSource, after.coverSource))) return true
  for (const [label, photo] of Object.entries(before.photos || {}))
    if (lostPhoto(photo, after.photos?.[label])) return true
  for (const field of ['artJobs', 'photoJobs'])
    if (before[field]?.some(job => job.src &&
        lostPhoto(job, after[field]?.find(next => next.key === job.key && next.slot === job.slot)))) return true
  if (before.records.some((row, i) => {
    const latest = after.records[i]
    const source = before.engineV2?.sources?.[i], next = after.engineV2?.sources?.[i]
    return !latest || row.text !== latest.text || (row.speaker || '') !== (latest.speaker || '') ||
      (!reportPending(row) && reportPending(latest)) ||
      (source && (!reportPending(row) || projectionOnly(row)) &&
        (source[0] !== next?.[0] || source[1] !== next?.[1]))
  })) return true
  // A corrected figure may be visible only on the canvas. The export
  // filter can omit both readings even before this edit is withdrawn.
  if (before.spokenEdits?.some((e, i) => e?.kind === 'value' && !e.valueReview &&
      !unchanged(e, after.spokenEdits?.[i]))) return true
  if (before.spokenEdits?.length && after.spokenEdits?.length > before.spokenEdits.length) {
    // The previous step can remain byte-identical while a later one
    // replaces the visible result, even if both exports omit the point.
    const active = new Set(before.spokenEdits.filter(e => e?.kind === 'value' && !e.valueReview)
      .map(e => e.pointId))
    if (after.spokenEdits.slice(before.spokenEdits.length).some(e =>
      e?.kind === 'value' && active.has(e.pointId))) return true
  }
  if (retiredPoster(before, after, live)) return true
  // Approving a pending speaker can activate a withdrawal without changing
  // the words, the speaker label, the outline, or even the row count.
  if (before.records.length !== after.records.length || !unchanged(before.records, after.records) ||
      !unchanged(before.spokenEdits, after.spokenEdits) ||
      !unchanged(before.outline, after.outline) || !unchanged(before.sources, after.sources)) {
    const original = archivePublication(before, after)
    const current = archivePublication(after, before)
    if (!original || !current || original.view.failed || current.view.failed ||
        before.records.some((_, i) => original.available(i) && !current.available(i))) return true
    if (lostQuote(original, current)) return true
    if (before.records.some(projectionOnly) || after.records.some(projectionOnly)) {
      const prior = archiveStage(before), next = archiveStage(after)
      if (prior.view.masked.some(row => next.view.blocked.has(row.order)) || lostQuote(prior, next)) return true
    }
  }
  return false
}

// Deliberately return neither a playable canvas nor a network-capable URL.
// Only an explicit request in the local library may display this material.
export function speakerReview(data) {
  // A private conflict may contain the only copy of an unsubmitted edit.
  // Extract plain text separately from the verified transcript. Do not
  // revive a work item, a presentation grant or a pending recognition job.
  const line = (...values) => values.filter(value => typeof value === 'string' && value).join('　')
  const prep = data.desk.presentation
  const materials = line(prep?.outline)
  const extra = (prep?.sections || []).filter(s => s.text && !materials.includes(s.text))
    .map(s => line(s.title, s.text))
  const interrupted = Array.isArray(data.interruptedDrafts)
    ? data.interruptedDrafts.filter(r => typeof r?.text === 'string' && r.text).map(r => line(r.at, r.text))
    : []
  const images = new Set()
  function collect(src) {
    if (typeof src === 'string' && /^data:image\/(?:png|jpeg|webp|gif);base64,[a-z\d+/]+={0,2}$/iu.test(src))
      images.add(src)
  }
  collect(data.cover)
  for (const item of Object.values(data.photos || {})) collect(item?.src)
  for (const item of [...(data.desk.presentation?.cards || []), ...(data.artJobs || []), ...(data.photoJobs || [])])
    collect(item.src)
  return {
    title: data.title,
    notes: data.desk.notes,
    draft: line(data.draft),
    outlineDraft: data.edit === true || data.writer === 'local',
    interrupted,
    materials: [materials, ...extra].filter(Boolean),
    records: data.records.map(({ at, text, speaker }) => line(at, speaker, text)),
    outline: data.outline.map(b => [b.label, ...b.points].join('\n')),
    images: [...images],
  }
}
