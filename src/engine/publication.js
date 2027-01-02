import { approvedClosing } from './closingSummary.js'

// Each projection window gets a fresh random challenge. No bearer credentials
// or meeting identifiers go over the wire. After a lease expires accept only
// a fresh snapshot issued in response to the next challenge.
export const leaseMs = 6500
export function publisher() {
  let seq = 0,
    version = 0,
    challenge,
    closing
  const expiredPages = new WeakSet()
  const retired = new Set()
  function retirePage() {
    if (closing) expiredPages.add(closing)
    closing = undefined
  }
  function endSession() {
    if (challenge) retired.add(challenge)
    challenge = undefined
    retirePage()
  }
  return {
    endSession,
    connect(id) {
      if (typeof id !== 'string' || id.length < 8 || id.length > 100 || retired.has(id)) return false
      if (id !== challenge) endSession()
      challenge = id
      return true
    },
    disconnect(id) {
      // pagehide from an old window can arrive after the new hello.
      // It must never cut off delivery of later withdrawals.
      if (!challenge || id !== challenge) return false
      endSession()
      return true
    },
    issue(message) {
      if (!challenge) return null
      if (message.type === 'show') {
        version++
        const frame = message.data?.infinite
        const page = frame?.graph?.closing
        if (closing !== page || message.data?.blackout) retirePage()
        // The underlying map remains public. A previous display's
        // recap permission does not follow a reconnect or blackout.
        if (page && (message.data?.blackout || !approvedClosing(frame.graph) || expiredPages.has(page))) {
          if (typeof page === 'object') expiredPages.add(page)
          const graph = { ...frame.graph }
          delete graph.closing
          message = { ...message, data: { ...message.data, infinite: { ...frame, graph } } }
        } else if (page) closing = page
      }
      return { ...message, challenge, seq: ++seq, version }
    },
  }
}
export function subscriber(challenge, now = () => performance.now()) {
  let seq = 0,
    version = 0,
    last = now(),
    allowed = false
  return {
    get challenge() {
      return challenge
    },
    expired() {
      return now() - last > leaseMs
    },
    renew(token) {
      challenge = token
      allowed = false
      last = now()
      seq = version = 0
    },
    accept(m) {
      if (
        !m ||
        m.challenge !== challenge ||
        !Number.isSafeInteger(m.seq) ||
        m.seq <= seq ||
        !Number.isSafeInteger(m.version) ||
        m.version < 1 ||
        this.expired()
      )
        return false
      if (m.type === 'show') {
        if (m.version <= version || !m.data) return false
        version = m.version
        allowed = !!m.data.infinite && !m.data.blackout
      } else if (
        m.version !== version ||
        !(m.type === 'pulse' || (allowed && (m.type === 'canvas-view' || m.type === 'caption')))
      )
        return false
      seq = m.seq
      last = now()
      return true
    },
  }
}

// A stored frame is invalidated by a withdrawal, change of the original
// source, privacy tightening, or the loss of a previously allowed source.
// Unrelated appends and ordinary semantic re-grouping preserve a presenter hold.
export function publicationRights(live, projection, rows, hidden, fieldGraph) {
  if (!live || !projection) return null
  const sources = new Map()
  for (const [i, row] of (rows || []).entries())
    if (row.text && !projection.blocked?.has(i) && !projection.editor?.blocked?.has(i))
      sources.set(row.sourceId, row.revision)
  // A verbal correction can be a new final. The old recording remains
  // legitimate evidence but a held *result* may no longer be current.
  const equations = new Map()
  for (const n of projection.knowledge?.nodes || []) {
    if (n.formula) equations.set(n.id, { text: n.label, values: n.formula.values })
    if (n.variable?.bound) equations.set(n.id, { text: n.label })
  }
  const posters = new Map(), resources = new Map()
  // In the live engine a manually chosen picture is a normal point or a
  // cover, not a document poster. Both editors share the screened map.
  // Treat the pixels and their public credit as a single permission.
  const map = (projection.editor ?? projection).fallback
  const library = Array.isArray(live.library) ? new Set(live.library.map(item => item?.src)) : null
  const track = (id, src, photo) => {
    // Automatic house drawings may change during an ordinary regrouping.
    // A local upload keeps its withdrawal right even when placed for us.
    if (!src || (photo?.automatic && !library?.has(src))) return
    posters.set(id, src)
    // A screened caption can be withdrawn independently of the pixels.
    if (id !== 'legacy-cover' && photo?.caption) resources.set('caption:' + id, photo.caption)
    if (photo?.source || photo?.anchor) resources.set('origin:' + id, JSON.stringify([
      photo.source, photo.title, photo.author, photo.license, photo.anchor,
    ]))
  }
  if (map) {
    track('legacy-cover', map.cover, map.coverSource)
    for (const [label, photo] of Object.entries(map.photos || {})) track('legacy-photo:' + label, photo?.src, photo)
  }
  for (const b of projection.graph?.branches || [])
    for (const g of b.groups) for (const p of g.items) if (p.poster) posters.set(p.id, p.image)
  // A retracted supplement must also disappear from a frozen projection.
  for (const b of fieldGraph?.branches || [])
    for (const g of b.groups) for (const p of g.items)
      if (p.artSlot && p.image) {
        posters.set('slot:' + p.id, p.image)
        if (p.artSlot.credit) resources.set('slot-credit:' + p.id, p.artSlot.credit)
      }
  // Public research cards can live in a detail view and a phone thumbnail
  // even when the node itself has no poster. Additions need not cancel a hold.
  for (const [anchor, cards] of Object.entries((fieldGraph ?? projection.graph)?.resources || {})) {
    for (const card of cards) {
      const key = JSON.stringify([anchor, card.id ?? card.name])
      resources.set('card:' + key, JSON.stringify([card.name, card.fullName]))
      if (card.summary)
        resources.set('note:' + key, JSON.stringify([card.summary, card.example, card.source?.title, card.source?.url]))
      if (card.image?.src) {
        const { src, url, title, author, license, licenseUrl } = card.image
        resources.set('thumb:' + key, src)
        resources.set('credit:' + key, JSON.stringify([url, title, author, license, licenseUrl]))
      }
    }
  }
  return {
    id: live.id,
    ...(projection.legacyRows && { legacyTitle: projection.fallback?.title }),
    closing: fieldGraph?.closing,
    lastSpokenEdit: live.spokenEdits?.at?.(-1)?.version,
    posters,
    resources,
    equations,
    hidden,
    failed: !!projection.failed,
    sources,
    withdrawn: projection.withdrawn?.size || 0,
  }
}
export function revoked(before, after) {
  if (after?.failed) return true
  if (!before) return false
  if (!after) return true
  if (before.id !== after.id || (!before.hidden && after.hidden)) return true
  if (before.legacyTitle !== undefined && before.legacyTitle !== after.legacyTitle) return true
  if (before.closing && before.closing !== after.closing) return true
  if (before.lastSpokenEdit !== after.lastSpokenEdit) return true
  for (const [id, src] of before.posters || []) if (after.posters?.get(id) !== src) return true
  for (const [id, item] of before.resources || []) if (after.resources?.get(id) !== item) return true
  for (const [id, rev] of before.sources) if (after.sources.get(id) !== rev) return true
  for (const [id, old] of before.equations || []) {
    const next = after.equations?.get(id)
    if (
      next?.text !== old.text ||
      Object.entries(old.values || {}).some(([name, v]) => next.values?.[name] !== v)
    )
      return true
  }
  return false
}

// This exception applies only to the next packet of an independently
// opened caption. It never authorizes a held frame, old export or replay.
export function priorCaptionEdit(before, after, live, rows) {
  const prior = before?.lastSpokenEdit ?? 0
  const edits = live?.spokenEdits
  const index = live?.records?.length - 1
  const row = rows?.[index]
  const record = live?.records?.[index]
  if (!before || !after || before.failed || before.hidden || after.hidden ||
      !live?.id || live.id !== after.id || live.needsReview || live.summaryReview ||
      !Number.isSafeInteger(prior) || prior < 0 || !Array.isArray(edits) ||
      after.lastSpokenEdit !== edits.length || prior >= edits.length ||
      before.withdrawn !== after.withdrawn ||
      revoked({ ...before, lastSpokenEdit: after.lastSpokenEdit }, after) ||
      !row?.sourceId || !row.revision || after.sources?.get(row.sourceId) !== row.revision ||
      !record?.recorded || !record.text || row.text !== record.text ||
      record.private || record.withdrawn || record.speakerReview || record.imported ||
      record.draft || record.partial || record.final === false) return
  for (let i = prior; i < edits.length; i++) {
    const edit = edits[i]
    if (!['value', 'direction', 'answer'].includes(edit?.kind) || edit.manual ||
        edit.version !== i + 1 || edit.at !== index || edit.revision !== row.revision ||
        edit.sourceId !== row.sourceId) return
  }
  return record
}
