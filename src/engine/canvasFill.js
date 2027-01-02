import { artOptOut, permittedArtwork, sceneObject, sceneParticipant } from '../artPlan.js'
import { remainingImages, unlimited, validImageLimit } from '../imageLimits.js'
import { imageCredit, isImageProvider } from '../artProvider.js'
import { confirmedBrief } from './brief.js'
import { evidenceIndex, validRef, refKey } from './evidence.js'
import { hasResource } from './enrichment.js'
import { localPrints } from '../inkArt.js'
import { photoTerm, takeLivePhoto } from '../autoPhoto.js'
import { takeComparison } from '../photoComparison.js'
import { publicImageCredit } from '../publicMap.js'
import { reportPending } from '../reportPolicy.js'

// Permissions and the exact evidence snapshot must never be serialized.
// A cloned/reopened job has no right to publish a pending preview.
const heldPhotos = new WeakMap()
const reviewSessions = new WeakMap()
const reviewOptions = new WeakMap()
const previewBudget = 8 * 1024 * 1024

// Private and tied to the current review card. Never attach the alternate
// to the public graph, the session's job or any persisted snapshot.
export function photoOptions(card) {
  return reviewOptions.get(card)
}

function rememberPreview(job, result, ticket, jobs) {
  const view = takeComparison(result)
  const details = {
    access: ticket.access, id: ticket.id, visuallyChecked: result.visuallyChecked,
    original: Object.freeze({ ...job }), cue: view?.cue || '',
  }
  const other = view?.other
  if (other && other.source !== job.source && other.src !== job.src &&
      slotImage(other.src) && publicImageCredit(other)?.author) {
    const used = jobs.reduce((total, entry) => total + (heldPhotos.get(entry)?.other?.src.length || 0), 0)
    if (used + other.src.length <= previewBudget) {
      Object.assign(details, { other, otherCue: view.otherCue, otherChecked: view.otherChecked })
    }
  }
  heldPhotos.set(job, details)
}

function mayReview(session, job) {
  const scope = job && heldPhotos.get(job)
  return !!scope && session?.canvasFill?.photos === true &&
    scope.id === session.id && scope.access === session.canvasFill &&
    Object.keys(scope.original).every(key => scope.original[key] === job[key])
}

export function fillAccess(value) {
  const { grant, limit, photos, photoLimit = unlimited } = value || {}
  const generate =
    isImageProvider(grant?.provider) && grant.status?.[grant.provider] === true && validImageLimit(limit)
  const search = photos === true && validImageLimit(photoLimit)
  return {
    artGrant: generate ? grant : null,
    artLimit: generate ? limit : 0,
    canvasFill: generate || search ? {
      photos: search, photoLimit: search ? photoLimit : 0, generate,
      // An older launch approval permitted a private preview only.
      ...(search && value.photoMode === 'auto' && { photoMode: 'auto' }),
    } : null,
  }
}

// Manual and automatic attempts share the current canvas's count. A manual
// choice carries no public slot or prompt, and cannot start automatic jobs.
export function manualImageAttempt(session, kind, theme) {
  const photo = kind === 'photo'
  if (!photo && kind !== session.artGrant?.provider) return {}
  const limit = photo
    ? session.canvasFill?.photos ? session.canvasFill.photoLimit : unlimited
    : session.artLimit
  const field = photo ? 'photoJobs' : 'artJobs'
  const jobs = session[field] || []
  if (!remainingImages(limit, jobs.length))
    throw Error('已达本场' + (photo ? '搜实景' : '生图') + '上限，可在配图设置中调整')
  const job = { key: 'manual:' + crypto.randomUUID(), slot: 'manual', theme, pending: false }
  return { limit, patch: { [field]: [...jobs, job] } }
}

export function slotImage(source) {
  return (
    typeof source === 'string' &&
    source.length <= 8 * 1024 * 1024 &&
    /^data:image\/(?:png|webp|jpeg);base64,[a-zA-Z0-9+/]+=*$/u.test(source)
  )
}

// Ref identities refer to the private journal. The public node gets only an
// empty/pending/ready slot, the validated local image and a visible credit.
function pointSubject(p, node, context) {
  const { session, rows, valid, order, blocked, names } = context
  if (
    !node?.owner ||
    node.status !== 'confirmed' ||
    node.generated ||
    !node.refs?.length ||
    // A generic bundled sticker is only an interim illustration. Keep
    // originals, hand-selected library art and reviewed results intact.
    (p.image && !(p.autoPhoto === true && localPrints.has(p.image) && !p.generated && !p.hasNotes)) ||
    p.mark ||
    p.formula ||
    p.variable ||
    p.poster ||
    p.collection ||
    p.role === 'question' ||
    !p.text ||
    p.text !== node.label ||
    p.text.length > 78 ||
    names.some((s) => p.text.includes(s))
  )
    return
  const refs = [...node.refs, ...(node.requires || [])]
  if (!refs.every((ref) => validRef(ref, valid))) return
  // Only a public name that already qualifies for a photo lookup may
  // satisfy a photo request. No generator may take over on a miss.
  const term = photoTerm(p.text)
  if (!permittedArtwork(p.text, !!term)) return
  const indexes = refs.map((r) => order.get(r.sourceId))
  const records = session.records
  const evidence = indexes.map((i) => records[i])
  if (
    evidence.some(
      (r, k) =>
        blocked?.has(indexes[k]) ||
        reportPending(r) ||
        r.allowArt === false ||
        r.allowUpload === false ||
        rows[indexes[k]]?.text !== r.text ||
        !permittedArtwork(r.text, !!term),
    )
  )
    return
  // Real entities are never handed to the image generator in case of a miss.
  const scene = term || sceneObject(p.text)
  const subject = scene || sceneParticipant(p.text)
  if (!subject || (!term && /学院|学校|大学|研究院|公司|集团|机构|真实|实景|原貌|复原/u.test(p.text))) return
  const i = indexes.slice(0, node.refs.length).findLast((i) => records[i].text.includes(subject))
  if (i == null) return
  if (
    records.some(
      (r, k) =>
        k > i &&
        !r.partial &&
        r.final !== false &&
        /撤回|收回|别放|说错|弄错|更正|改口|口误|不公开|改成|取消|先别|别展示/u.test(r.text) &&
        (k === i + 1 || r.text.includes(subject)),
    )
  )
    return
  const row = records[i]
  // A short label can omit "they said", "a model of", or a future cue.
  // The original spoken turn must independently identify the same subject.
  if (term && (photoTerm(row.text) !== term ||
      evidence.some(r => r.text.includes(term) && photoTerm(r.text) !== term))) return
  const short = p.text.replace(/[。!.！]+$/u, '')
  // A role-only illustration requires a literal recorded sentence and a
  // second independent confirmation. Keep the full statement in the card.
  if (!scene && (!row.recorded || row.text.replace(/[。!.！]+$/u, '') !== short)) return
  let brief = term || (short.length <= 40 && row.text.includes(short) ? short : subject)
  if (!term && row.recorded) {
    const history = records
      .slice(0, i)
      .filter((r, k) => !blocked?.has(k) && !r.provisional && (scene || r.recorded) &&
        valid.has(rows[k]?.sourceId) && permittedArtwork(r.text))
    brief = confirmedBrief(subject, scene ? short : subject, row, history)
  }
  if (!brief || brief.length > 40 || !/^[\p{L} ，,、。·'-]+$/u.test(brief)) return
  const kind = term ? 'photo' : 'illustration'
  const identity = JSON.stringify([node.id, p.text, refs.map(refKey)])
  // Keep a short spoken lead and a short public name intact across
  // pending, settled and failed slots. Never publish a lookup string.
  const split = term && p.text.indexOf(term)
  const wrapAt = split > 0 && p.text.length > 8 && split <= 8 && p.text.length - split <= 8 &&
    /^[\p{Script=Han}，,。！!]+$/u.test(p.text) && split
  return { identity, kind, brief, wrapAt, key: JSON.stringify(['slot', kind, subject]), id: p.id }
}

export function fillPlan({ graph, session, projection, rows, theme, hidden, allowDraw, allowPhoto, canReview = allowPhoto }) {
  const empty = { graph, queue: [], candidates: [], inserts: [] }
  if (
    !graph ||
    graph.engineVersion !== 2 ||
    !session?.id ||
    !projection?.publicIds ||
    !rows ||
    session.id !== projection.sessionId ||
    session.showcase ||
    hidden ||
    projection.failed ||
    session.needsReview ||
    session.summaryReview ||
    session.allowUpload === false ||
    session.allowArt === false ||
    (!session.canvasFill && !session.artJobs?.some((j) => j.slot) && !session.photoJobs?.length) ||
    session.records.some((r) => !r.partial && r.final !== false && artOptOut(r.text))
  )
    return empty
  const valid = evidenceIndex(rows)
  const byPublic = new Map(projection.knowledge.nodes.map((n) => [projection.publicIds.get(n.id), n]))
  const order = new Map(rows.map((r, i) => [r.sourceId, i]))
  const context = {
    session,
    valid,
    order,
    rows,
    blocked: projection.blocked,
    names: [...new Set(session.records.map((r) => r.speaker).filter((s) => s?.length >= 2))],
  }
  const available = []
  for (const branch of graph.branches)
    for (const group of branch.groups) {
      const label = group.label || branch.label
      if (
        Object.hasOwn(session.photos || {}, label) ||
        /校徽|商标|官网|公司|大学|研究院|头像|人物|产品界面|截图/u.test(label)
      )
        continue
      for (const p of group.items) {
        if (hasResource(graph, p.id, group.id) || hasResource(graph, branch.id)) continue
        const node = byPublic.get(p.id)
        const origin = session.outline.find((b) => b.topicId === node?.owner)
        if (origin && Object.hasOwn(session.photos || {}, origin.label)) continue
        const candidate = pointSubject(p, node, context)
        if (candidate) available.push(candidate)
      }
    }
  const jobs = [...(session.photoJobs || []), ...(session.artJobs || [])]
  const waiting = new Set()
  const selected = new Map(),
    used = new Set(jobs.map((j) => j.key))
  let pictures = allowPhoto && session.canvasFill?.photos
    ? remainingImages(session.canvasFill.photoLimit, session.photoJobs?.length || 0) : 0
  let drawings =
    allowDraw && session.canvasFill?.generate ? remainingImages(session.artLimit, session.artJobs?.length || 0) : 0
  const queue = [],
    candidates = [],
    inserts = []
  function place(c, job) {
    const photo = c.kind === 'photo'
    // A proposed photograph never enters the public projection, timeline,
    // archive or exports. Keep the placeholder footprint until a decision.
    const held = photo && job?.candidate === true
    const credit = photo && publicImageCredit(job)
    const ready = !held && job?.src && slotImage(job.src) && (!photo || !!credit)
    // "只留文字" is a choice about this exact point. It outlives the
    // network grant, but never removes a subsequent hand-picked image.
    if (photo && job?.textOnly === true && !job.src && !job.pending) {
      selected.set(c.id, {})
      return
    }
    // A completed image can be revisited. A stopped job has no further
    // right to a placeholder or preview after its access is removed.
    if (!ready && !(photo ? session.canvasFill?.photos : session.canvasFill?.generate)) return
    if (held && session.canvasFill.photoMode !== 'auto' && credit && canReview && mayReview(session, job) && slotImage(job.src)) {
      const { visuallyChecked, cue, other, otherCue, otherChecked } = heldPhotos.get(job)
      const card = { job, term: c.brief, visuallyChecked }
      reviewOptions.set(card, Object.freeze({ cue, other, otherCue, otherChecked }))
      candidates.push(card)
      waiting.add(c.id)
    }
    const state = ready ? 'ready' : job && !job.pending ? 'empty' : 'pending'
    const slot = { kind: c.kind, state, ...(c.wrapAt && { wrapAt: c.wrapAt }) }
    const extra = { artSlot: slot }
    if (ready) {
      extra.image = job.src
      inserts.push(job)
      if (photo) slot.credit = job.credit || ['Wikimedia Commons', credit.author, credit.license].filter(Boolean).join(' · ')
      else Object.assign(extra, imageCredit(job.provider))
    }
    if (state === 'pending') queue.push({ ...c, job })
    selected.set(c.id, extra)
    used.add(c.key)
  }
  // Existing slots win, even when the active node, camera or topic order changed.
  for (const c of available) {
    const job = jobs.find(
      (j) => j.slot === c.identity && j.key === c.key && (c.kind === 'photo' || j.theme === theme),
    )
    if (job) place(c, job)
  }
  // Distinct confirmed points can share a topic. Deduplicate the subject,
  // not the whole topic, so one drawing never blocks a later photograph.
  for (const c of available) {
    if (selected.has(c.id) || used.has(c.key)) continue
    if (c.kind === 'photo') {
      if (pictures <= 0) continue
      pictures--
    } else {
      if (drawings <= 0) continue
      drawings--
    }
    place(c, null)
  }
  if (!selected.size) return empty
  const branches = graph.branches.map((b) => ({
    ...b,
    groups: b.groups.map((g) => ({
      ...g,
      items: g.items.map((p) => {
        const extra = selected.get(p.id)
        if (!extra) return p
        const result = { ...p, ...extra }
        delete result.pendingPrint
        if (p.image) {
          delete result.autoPhoto
          if (extra.artSlot?.state === 'empty' && !waiting.has(p.id)) {
            result.artSlot = { ...extra.artSlot, state: 'fallback', credit: '本机贴图' }
          } else if (!extra.image) {
            if (extra.artSlot?.state === 'pending' && session.canvasFill?.photoMode === 'auto' &&
                extra.artSlot.kind === 'photo' && p.autoPhoto === true && localPrints.has(p.image))
              result.pendingPrint = true
            else delete result.image
          }
        }
        // An excerpt sometimes carries the very same sentence prefixed by its
        // visible heading. Keep genuinely different quotations in the footer.
        if (
          [g.label, b.label].some(
            (label) => label && ['：', ': ', ':'].some((colon) => p.detail === label + colon + p.text),
          )
        )
          delete result.detail
        return result
      }),
    })),
  }))
  if (candidates.length) reviewSessions.set(candidates, session)
  return { graph: { ...graph, branches }, queue, inserts, candidates }
}

// The presenter may have changed the wording, selected another original,
// revoked permission or changed session while the preview was open.
export function decidePhoto(session, plan, job, publish, selection = job) {
  if (!job?.candidate || !mayReview(session, job) || reviewSessions.get(plan?.candidates) !== session ||
      !session.photoJobs?.includes(job) ||
      !plan?.candidates?.some(candidate => candidate.job === job) ||
      !slotImage(job.src) || !publicImageCredit(job) || job.pending) return null
  const { original, other } = heldPhotos.get(job)
  if (selection !== job &&
      (!other || selection !== other || !slotImage(other.src) || !publicImageCredit(other)?.author)) return null
  const item = { ...original, ...(selection === job ? {} : other) }
  delete item.candidate
  const decided = publish === true ? item :
    { key: item.key, slot: item.slot, theme: item.theme, pending: false, textOnly: true }
  return { photoJobs: session.photoJobs.map(old => old === job ? decided : old) }
}

// One lane per service. Settlement belongs to the evidence, not to the
// currently visible viewport. Appending a sentence must not restart either timer.
export function createFillQueue({ draw, search, read, settle = 1800, timeout = 120000 }) {
  const lanes = new Map()
  const field = (kind) => (kind === 'photo' ? 'photoJobs' : 'artJobs')
  function current(ticket, snapshot = read()) {
    const { session, theme, items } = snapshot
    return (
      lanes.get(ticket.kind) === ticket &&
      session &&
      session.id === ticket.id &&
      session.canvasFill === ticket.access &&
      (ticket.kind === 'photo' || (ticket.grant === session.artGrant && theme === ticket.theme)) &&
      items.some(
        (p) =>
          p.identity === ticket.identity &&
          p.key === ticket.key &&
          p.brief === ticket.brief &&
          (!ticket.reserved || ticket.reserved === p.job),
      )
    )
  }
  function cancel(ticket) {
    clearTimeout(ticket.start)
    clearTimeout(ticket.deadline)
    ticket.controller.abort()
    lanes.delete(ticket.kind)
  }
  function finish(ticket, result) {
    if (lanes.get(ticket.kind) !== ticket) return
    const state = read()
    // A rejection or timeout can beat the reservation's React commit.
    // Abort now, but settle against the next current jobs array in sync().
    if (ticket.reserved && !state.fresh()) {
      ticket.result = null
      clearTimeout(ticket.deadline)
      ticket.controller.abort()
      return
    }
    const name = field(ticket.kind)
    const jobs = state.session?.[name]
    const automatic = ticket.kind === 'photo' && ticket.access?.photoMode === 'auto'
    const accepted = current(ticket, state) && slotImage(result?.src) &&
      (!automatic || (!state.paused && state.fresh() && !result.candidate &&
        takeLivePhoto(result, ticket.brief, ticket.id, ticket.controller.signal)))
    cancel(ticket)
    if (state.session?.id !== ticket.id || !ticket.reserved || !jobs?.includes(ticket.reserved)) return
    const completed = { ...ticket.reserved, pending: false }
    if (accepted) {
      completed.src = result.src
      if (ticket.kind === 'photo') {
        const { credit, source, title, license, author } = result
        Object.assign(completed, { credit, source, title, license, author })
        if (result.candidate === true) {
          completed.candidate = true
          rememberPreview(completed, result, ticket, jobs)
        }
      }
    }
    state.update({ [name]: jobs.map((j) => (j === ticket.reserved ? completed : j)) })
  }
  async function begin(ticket) {
    const state = read()
    if (!current(ticket, state) || state.paused) return cancel(ticket)
    // A new final or the other lane's reservation can precede its layout
    // commit. The delay has elapsed, but only a fresh plan may spend.
    if (!state.fresh()) {
      ticket.start = null
      return
    }
    const { session } = state
    const photo = ticket.kind === 'photo',
      name = field(ticket.kind),
      jobs = session[name] || []
    const limit = photo ? session.canvasFill?.photoLimit : session.artLimit
    if (!remainingImages(limit, jobs.length) || jobs.some((j) => j.key === ticket.key)) return cancel(ticket)
    // Pay for at most one attempt per object. No automatic retry on network errors.
    const job = {
      key: ticket.key,
      slot: ticket.identity,
      theme: ticket.theme,
      pending: true,
      ...(!photo && { provider: ticket.grant.provider }),
    }
    ticket.reserved = job
    state.update({ [name]: [...jobs, job] })
    ticket.deadline = setTimeout(() => finish(ticket, null), timeout)
    const signal = ticket.controller.signal
    try {
      const result = photo
        ? await search({ term: ticket.brief, sessionId: ticket.id, photoLimit: limit, signal,
            ...(ticket.access?.photoMode === 'auto' && { photoMode: 'auto' }) })
        : {
            src: await draw(
              {
                provider: job.provider,
                automatic: true,
                theme: ticket.theme,
                placement: 'point',
                title: ticket.brief,
              },
              signal,
            ),
          }
      if (signal.aborted) return
      // A mutable Studio edit can precede the next React commit.
      ticket.result = result || null
      if (read().fresh()) finish(ticket, ticket.result)
    } catch {
      if (!signal.aborted) finish(ticket, null)
    }
  }
  return {
    sync() {
      const state = read()
      for (const t of [...lanes.values()]) {
        if (!current(t, state) || (!t.reserved && state.paused)) finish(t, null)
        else if (!t.reserved && t.start === null && state.fresh()) {
          // Leave the layout effect before dispatch and recheck in begin().
          t.start = setTimeout(() => begin(t), 0)
        } else if ('result' in t && state.fresh()) finish(t, t.result)
      }
      if (state.paused || !state.fresh()) return
      for (const item of state.items) {
        if (item.job || lanes.has(item.kind)) continue
        const ticket = {
          ...item,
          id: state.session.id,
          theme: state.theme,
          grant: state.session.artGrant,
          access: state.session.canvasFill,
          controller: new AbortController(),
        }
        lanes.set(item.kind, ticket)
        ticket.start = setTimeout(() => begin(ticket), settle)
      }
    },
    close() {
      for (const t of [...lanes.values()]) cancel(t)
    },
  }
}
