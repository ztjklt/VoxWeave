import { hiddenSpeech } from './speechRelations.js'
import { explicitRemoval } from './withdrawal.js'

// The caller supplies the current automatic public field. Never follow a
// remembered key, look up a transcript, or borrow text from a wire or a shot.
function blocked(n) {
  return !n || n.hidden || n.private || n.withdrawn || n.removed || n.deleted || n.revoked ||
    n.blocked || n.withheld || n.retired || n.masked || n.needsReview || n.archived ||
    n.redacted || n.superseded || n.manual || n.imported || n.temporary || n.transient ||
    n.provisional || n.draft || n.partial || n.preview || n.pending || n.checking || n.review ||
    n.speakerReview || n.gapReview || n.captionCheck || n.verifiedShort || n.repair ||
    n.visible === false || n.public === false || n.final === false || n.allowed === false ||
    (n.status != null && !['confirmed', 'public', 'final'].includes(n.status))
}

const clean = (s) => typeof s === 'string' && s.length > 0 && s.length <= 512 && s.trim() === s &&
  !/[<>\p{Cc}\p{Cf}\u2028\u2029]|(?:https?|javascript|data|file):|www\.|:\/\//iu.test(s) &&
  !hiddenSpeech(s) && !explicitRemoval.test(s)

// Fold typography for duplicate detection only. Do not turn 1.5 into 15,
// remove a minus sign, or collapse a question into a statement.
const key = (s) => s.normalize('NFKC').replace(/\s+/gu, ' ').replace(/[。.]$/u, '')
function readability(s) {
  if (s.length > 80 || /…|\.{3}/u.test(s)) return 0
  const words = s.match(/[\p{L}\p{N}]/gu)
  if (!words || words.length < 2) return 0
  let width = 0
  for (const c of s) width += /[ -~]/u.test(c) ? 0.58 : 1
  if (width > 22) return 0
  return /\p{L}/u.test(s) ? 2 : 1
}

// Name the side endpoint, using the direction in engine/plan.js. A
// reference, a timeline or a grouping explains no cause. An objection
// does not certify a correction.
function relation(edge, incoming) {
  if (edge.implicit) return '前文'
  switch (edge.kind) {
    case 'compare': return '对照'
    case 'parallel': return '并列'
    case 'example': return incoming ? '例子' : '对应观点'
    case 'support': return incoming ? '依据' : '支持对象'
    case 'rebut': return incoming ? '异议' : '讨论对象'
    case 'condition': return incoming ? '条件' : '条件成立时'
    case 'purpose': return incoming ? '做法' : '目的'
    case 'application': return incoming ? '做法' : '应用场景'
    case 'contains': return incoming ? '范围' : '其中一项'
    case 'cause': return edge.verified === true ? (incoming ? '原因' : '结果') : '关联'
    case 'sequence':
    case 'progress': return incoming ? '前一步' : '后一步'
    case 'related': return '关联'
    case 'local':
    case 'timeline':
    case 'reference':
    case undefined: return incoming ? '前文' : '关联'
    default: return null
  }
}

// Exactly one world per call. The output contains only fresh {id,label,kind}
// records. Missing or ambiguous IDs cannot be repaired with a stale byId.
export function fieldContinuity(world, focusId) {
  if (blocked(world) || !Array.isArray(world.nodes) || !focusId || world.blackout ||
      world.held || world.paused || world.previewFocus ||
      (world.engineVersion != null && world.engineVersion !== 2) ||
      (world.activeId != null && world.activeId !== focusId)) return []
  const nodes = new Map()
  for (const n of world.nodes) {
    if (typeof n?.id !== 'string' || !n.id) continue
    nodes.set(n.id, nodes.has(n.id) ? null : n)
  }
  const get = id => nodes.get(id)
  // planField may publish the next point while the camera is still
  // reading the previous one. Respect the same handoff as fieldDrawing.
  const waiting = world.speakerId !== focusId && get(world.speakerId)
  const anchor = (id, kind) => get(id)?.kind === kind && !blocked(get(id))
  function eligible(n) {
    return n?.kind === 'note' && n !== waiting && !blocked(n) && !n.clipped && !n.truncated && !n.compressed &&
      !n.variable && !n.formula && n.role !== 'manual' &&
      (!n.owner || anchor(n.owner, 'core')) &&
      (!n.inside || (anchor(n.inside, 'group') && get(n.inside).owner === n.owner)) &&
      clean(n.label) && (n.text === undefined || n.text === n.label)
  }
  const focus = get(focusId)
  if (!eligible(focus)) return []
  const focusKey = key(focus.label)
  const choices = new Map()
  function offer(id, kind, priority) {
    const n = get(id)
    if (id === focusId || !eligible(n)) return
    const quality = readability(n.label)
    if (!quality) return
    const text = key(n.label)
    if (text === focusKey) return
    // A drawing can play a different note's action. Only a self-owned
    // revision describes this note; never read a retired phrase or value.
    if (n.performance?.action === 'revise' && n.performance.id === id && n.performance.owner === id)
      kind = '更正'
    const old = choices.get(id)
    if (!old || old.priority < priority) choices.set(id, { id, kind, text, priority, quality })
    else if (old.priority === priority && old.kind !== kind) old.kind = '关联'
  }

  // In interview mode replyTo already passed the turn and speaker checks.
  if (focus.replyTo) offer(focus.replyTo, '提问', 6)
  let previousHub, ambiguous = false
  function direct(e, from, to) {
    if (from === focusId || to === focusId) {
      const incoming = to === focusId
      const kind = relation(e, incoming)
      if (kind) offer(incoming ? from : to, kind, kind === '前文' || kind === '关联' ? 1 : 4)
    }
  }
  for (const e of Array.isArray(world.wires) ? world.wires : []) {
    if (blocked(e) || e.verified === false || e.from === e.to) continue
    if (e.kind === 'timeline' && e.to === focus.owner && focus.compact && world.narration) {
      if (previousHub && previousHub !== e.from) ambiguous = true
      previousHub = e.from
    }
    if (e.kind === 'timeline' && e.to !== focusId) continue
    if (e.kind !== 'local' || e.to === focusId) direct(e, e.from, e.to)
  }
  // Region links can point at two headings. Never substitute arbitrary
  // children of those headings for the explicitly verified point pair.
  const pair = e => e.from && e.to && e.from !== e.to && e.fromPoint !== e.toPoint &&
    get(e.fromPoint)?.owner === e.from && get(e.toPoint)?.owner === e.to
  for (const e of Array.isArray(world.connections) ? world.connections : []) {
    if (e?.verified !== true || blocked(e)) continue
    if (e.fromPoint == null && e.toPoint == null) direct(e, e.from, e.to)
    else if (pair(e)) direct(e, e.fromPoint, e.toPoint)
  }
  // A confirmed comparison can have a third, spoken focus. In that case
  // both sides must stand on their own. Never quote the bridge statement.
  const bridge = world.bridge
  if (bridge?.verified === true && bridge.focus === focusId && bridge.kind === 'compare' &&
      !bridge.implicit && !blocked(bridge) && pair(bridge)) {
    const a = get(bridge.fromPoint), b = get(bridge.toPoint)
    if (eligible(a) && eligible(b)) {
      if (a === focus || b === focus) direct(bridge, a.id, b.id)
      else if (readability(a.label) && readability(b.label) &&
          new Set([focusKey, key(a.label), key(b.label)]).size === 3)
        return [a, b].map(({ id, label }) => ({ id, label, kind: '对照' }))
    }
  }

  const parent = focus.inside || focus.owner
  const siblings = n => parent && n?.kind === 'note' && n.owner === focus.owner &&
    (n.inside || null) === (focus.inside || null) && n.linkTo === parent && focus.linkTo === parent
  let prior, previousInBlock, last, conflict = false
  for (const n of world.nodes) {
    if (n?.kind !== 'note') continue
    if (n.replyTo === focusId) offer(n.id, '回应', 6)
    if (previousHub && n.owner === previousHub) last = n
    if (!siblings(n)) continue
    if (focus.compact) {
      if (n === focus) prior = previousInBlock
      previousInBlock = n
    } else if (Number.isSafeInteger(focus.ordinal) && focus.ordinal > 1 && n.ordinal === focus.ordinal - 1) {
      if (prior) conflict = true
      prior = n
    }
  }

  // readTogether is a short, ordered list of public point IDs, not quotes.
  // A missing or suppressed member breaks the chain instead of being skipped.
  const ids = focus.readTogether
  if (Array.isArray(ids) && ids.length >= 2 && ids.length <= 3 && ids.at(-1) === focusId &&
      new Set(ids).size === ids.length && ids.every(id => siblings(get(id)) && eligible(get(id)))) {
    for (let i = ids.length - 2; i >= 0; i--) offer(ids[i], '前文', 3)
  }
  if (prior && !conflict) offer(prior.id, '前文', 2)
  else if (focus.compact && !ambiguous && last?.compact && last.linkTo === previousHub &&
           get(previousHub)?.compact && focus.linkTo === focus.owner) offer(last.id, '前文', 2)

  const result = []
  const seen = new Set()
  const ranked = [...choices.values()].sort((a, b) => b.priority - a.priority || b.quality - a.quality)
  for (const pick of ranked) {
    if (seen.has(pick.text)) continue
    seen.add(pick.text)
    result.push({ id: pick.id, label: get(pick.id).label, kind: pick.kind })
    if (result.length === 2) break
  }
  return result
}
