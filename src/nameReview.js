import { dictatedLabel, nameSentence, nameSuffix } from './namingOrigin.js'
import { unavailable } from './motion/utterance.js'
import { reportPending, reportText } from './reportPolicy.js'
import { explicitRemoval } from './withdrawal.js'

function withheld(value) {
  return reportPending(value) || value.removed || value.deleted || value.revoked || value.redacted ||
    value.masked || value.suppressed || value.withheld || value.blocked || value.retired ||
    value.needsReview || value.archived || value.preview || value.pending || value.superseded ||
    value.temporary || value.transient || value.noRecord || value.allowed === false ||
    value.public === false || value.visible === false ||
    (value.status != null && !['confirmed','final','public'].includes(value.status))
}

// A public topic can outlive the introductory card. Keep its spelling
// notice attached to that topic only, even if another topic has the same
// words. Read no record text, notes or vocabulary from the presenter.
export function spokenTopicLabels(graph) {
  const labels = new Map()
  if (graph?.engineVersion !== 2 || !graph.narrated) return labels
  for (const branch of graph.branches || []) {
    if (!branch?.id || !branch.label || withheld(branch)) continue
    for (const group of branch.groups || []) {
      if (!group || withheld(group)) continue
      if (group.items?.some(item => item?.dictatedName === true && !withheld(item) &&
          nameSuffix(item.detail || item.text, item.text, branch.label))) {
        labels.set(branch.id, branch.label)
        break
      }
    }
  }
  return labels
}

// Omitted politeness/subject in a standalone retraction is enough to avoid
// resurfacing the previous line. It never authorizes a public deletion.
function possibleRetraction(row, next) {
  if (!next?.recorded || next.imported || typeof next.text !== 'string' ||
      (next.speaker || '') !== (row.speaker || '')) return false
  const line = next.text.trim()
  const command = line.replace(/(撤回|收回|删掉|取消展示)(了?[。！!，,\s]*)$/u, '请$1$2')
  return line !== command && explicitRemoval.test(command)
}

// Find an exact public introduction in ONE live row, never by timestamp,
// phonetics or vocabulary. Position is for textarea (UTF-16), not glyphs.
export function nameReviews(session, graph, unpublished) {
  const found = new Map()
  if (!session?.records?.length || !session.outline?.length || session.showcase ||
      session.accountPause || session.needsReview || session.summaryReview ||
      !graph?.narrated || graph.engineVersion !== 2) return found
  const visible = new Map()
  for (const b of graph.branches || []) {
    if (withheld(b)) continue
    for (const g of b.groups || []) {
      if (withheld(g)) continue
      for (const v of g.items || []) {
        // The public line and source decide the range. A camera's line
        // budget must not disable the presenter's existing correction.
        const detail = v.detail || v.text
        if (withheld(v) || v.dictatedName !== true || !v.text || !b.label ||
            !nameSuffix(detail, v.text, b.label)) continue
        visible.set(detail, visible.has(detail) ? null : { point: v.text, title: b.label })
      }
    }
  }
  if (!visible.size) return found
  const unique = new Map()
  session.records.forEach((row, i) => {
    if (row && visible.get(row.text)) unique.set(row.text, unique.has(row.text) ? -1 : i)
  })
  for (const topic of session.outline) {
    if (!topic.spokenTopic || topic.from || !Array.isArray(topic.pointSources)) continue
    topic.pointSources.forEach((index, i) => {
      if (!Number.isSafeInteger(index) || index < 0) return
      const row = session.records[index]
      const item = visible.get(row?.text)
      const name = topic.label
      if (!item || item.title !== name || item.point !== topic.points?.[i] ||
          unique.get(row.text) !== index || unpublished?.has(row) ||
          withheld(row) || possibleRetraction(row, session.records[index + 1]) ||
          !dictatedLabel(row, row.text, item.point, name)) return
      const end = nameSentence(row.text).length
      found.set(row, { index, row, name, range: [end - name.length, end] })
    })
  }
  return found
}

export function currentNameReview(live, graph, unpublished, target) {
  if (!target || live?.records?.[target.index] !== target.row) return
  const fresh = nameReviews(live, graph, unpublished).get(target.row)
  if (fresh && fresh.name === target.name && fresh.index === target.index &&
      fresh.range[0] === target.range?.[0] && fresh.range[1] === target.range?.[1]) return fresh
}

// Presenter memory only. No property on the record, journal, public item or
// correction draft. A copied/deserialized handle has no authority.
const pins = new WeakMap()

function eligible(row) {
  return row?.recorded === true && !row.typed && !row.imported && !row.replayed &&
    !withheld(row) && !unavailable(row) && reportText(row.text)
}

export function reviewTargets({ session, projection, shadow, hearing, notes, epoch }) {
  const targets = new Map()
  const graph = projection?.graph
  if (!session?.id || !session.records?.length || session.showcase || session.accountPause ||
      session.needsReview || session.summaryReview || !graph?.narrated || graph.engineVersion !== 2 ||
      projection.failed || projection.sessionId !== session.id || !projection.blocked || !projection.withdrawn ||
      !projection.publicIds || shadow?.rows.length !== session.records.length) return targets
  const items = new Map()
  for (const b of graph.branches || []) {
    if (withheld(b)) continue
    for (const g of b.groups || []) {
      if (withheld(g)) continue
      for (const item of g.items || [])
        if (!withheld(item) && item.id && item.text) items.set(item.id, items.has(item.id) ? null : item)
    }
  }
  const offsets = new Map(shadow.rows.map((source, index) => [source.sourceId, index]))
  for (const node of projection.knowledge?.nodes || []) {
    if (node.status !== 'confirmed' || node.refs?.length !== 1 || withheld(node)) continue
    const item = items.get(projection.publicIds.get(node.id))
    if (!item) continue
    const [ref] = node.refs
    const index = offsets.get(ref.sourceId)
    const source = shadow.rows[index]
    const row = session.records[index]
    if (!source || source.revision !== ref.revision || !row || targets.has(row) ||
        projection.blocked.has(index) || projection.withdrawn.has(index) || notes?.has(row) ||
        source.text !== row.text || source.speaker !== (row.speaker || '') ||
        (item.detail || item.text) !== row.text || !eligible(row) ||
        possibleRetraction(row, session.records[index + 1])) continue
    const hit = hearing?.get(row)
    if (item.dictatedName && !hit) continue
    if (hit && (hit.index !== index || hit.row !== row || row.text.slice(...hit.range) !== hit.name)) continue
    const pin = Object.freeze({ index })
    pins.set(pin, { row, source, id:session.id, speech:session.speech, writer:session.writer, epoch,
      sourceId:source.sourceId, revision:source.revision, version:source.epoch,
      at:row.at, to:row.to, begin:row.begin, end:row.end, speaker:source.speaker, text:source.text,
      name:hit?.name, range:hit ? [...hit.range] : [0,row.text.length] })
    targets.set(row, pin)
  }
  return targets
}

export function currentReview(pin, targets) {
  const held = pins.get(pin)
  if (!held) return false
  const next = targets.get(held.row)
  const live = pins.get(next)
  return !!live && pin.index === next.index && held.source === live.source &&
    held.sourceId === live.sourceId && held.revision === live.revision && held.version === live.version &&
    held.epoch === live.epoch && held.at === live.at && held.to === live.to &&
    held.begin === live.begin && held.end === live.end &&
    held.id === live.id && held.speech === live.speech && held.writer === live.writer &&
    held.name === live.name && held.text === live.text && held.speaker === live.speaker &&
    held.range[0] === live.range[0] && held.range[1] === live.range[1] &&
    eligible(held.row) && held.row.text === held.text && (held.row.speaker || '') === held.speaker
}

export function reviewDraft(pin, targets, { idle, presenter, following, explicit }) {
  if (!idle || !presenter || (!following && !explicit) || !currentReview(pin, targets)) return
  const { row, text, speaker, range } = pins.get(pin)
  return { index:pin.index, original:row, text, speaker, nameRange:[...range] }
}

// This shortcut is only for an unambiguous spoken name while the transcript
// is closed. Never replace an existing pin or choose among different names.
export function dockName(input, recording) {
  const { hearing, session, projection, notes } = input
  if (hearing?.size !== 1) return
  const [candidate] = hearing.values()
  if (recording && session.records.length - 1 - candidate.index > 1) return
  const target = currentNameReview(session, projection?.graph, notes, candidate)
  if (!target) return
  const pin = reviewTargets(input).get(target.row)
  if (pin?.index === target.index) return { target, pin }
}
