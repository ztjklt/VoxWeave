import { readingMargin, showReadingMargin } from './readingMargin.js'
import { storyFrame, inStoryMap } from './storyFrame.js'
import { soloName } from './motionScore.js'
import { enclose, frameBox } from './fieldLayout.js'
import { readingLevel, readingPlan } from './fieldReading.js'
import { drawAtlas } from './fieldAtlas.js'
import { economyMode } from './fieldPower.js'
import {
  bindContinuousGestures,
  continuousScale,
  interpolateCamera,
  zoomContinuous,
} from './continuousCanvas.js'
const unit = (w, h) => Math.min(w / 1920, h / 1080) || 1
// Global presenter commands must never consume letters while editing.
export function editingText(event) {
  const target = event?.target
  return !!(target?.isContentEditable ||
    target?.closest?.('input,select,textarea,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="combobox"],[role="searchbox"]'))
}
export function followShortcut(event, view) {
  if (!view || event?.key?.toLowerCase() !== 'g' || event.defaultPrevented ||
    event.repeat || event.isComposing || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey)
    return false
  return !!event.target && !editingText(event)
}
export function frameView(rect, w, h, margin = 0.91, limit = 6) {
  const k = Math.min(
    limit,
    (Math.min(w / Math.max(1, rect.w), h / Math.max(1, rect.h)) * margin) / unit(w, h),
  )
  return { x: rect.x, y: rect.y, k }
}
export function insideFrame(node, view, w, h, pad = 0.94) {
  const scale = continuousScale(view, w, h)
  return (
    (Math.abs(node.x - view.x) + node.w / 2) * scale <= (w / 2) * pad &&
    (Math.abs(node.y - view.y) + node.h / 2) * scale <= (h / 2) * pad
  )
}
export function fieldViewport(view, w, h) {
  const k = continuousScale(view, w, h)
  return { x: view.x, y: view.y, w: w / k, h: h / k }
}
function intersection(a, b) {
  const overlap = (x, y, w, h) => Math.max(0, Math.min(w, h, (w + h) / 2 - Math.abs(x - y)))
  return overlap(a.x, b.x, a.w, b.w) * overlap(a.y, b.y, a.h, b.h)
}
export function anchorForRegion(world, region, preferredId) {
  const linked = new Set()
  for (const e of world.wires) {
    if (e.from === preferredId) linked.add(e.to)
    if (e.to === preferredId) linked.add(e.from)
  }
  const candidates = []
  for (const node of world.nodes) {
    const area = intersection(region, node)
    if (!area) continue
    candidates.push({
      id: node.id,
      primary: node.id === preferredId,
      area,
      linked: linked.has(node.id),
      distance: Math.hypot(node.x - region.x, node.y - region.y),
    })
  }
  if (!candidates.length) return null
  candidates.sort(
    (a, b) => b.primary - a.primary || b.area - a.area || b.linked - a.linked || a.distance - b.distance,
  )
  const ids = candidates.map((n) => n.id)
  return { primaryId: ids[0], ids, padding: 0.13, revision: world.revision }
}
// A fixed crop is still a coordinate view. Give the layout the existing
// object under the pointer as a *placement* hint while its own branch
// grows. Never convert the view to a follow request, and never send the
// private crop, history or hit test to another display.
export function layoutLocks(view, current) {
  const world = current?.world
  const ids = view?.anchor?.ids || [view?.focusId].filter(Boolean)
  if (!view || !world?.byId) return { lockedIds: ids }
  let primary = view.anchor?.primaryId || view.focusId
  if (view.fit) primary = current.backFocus
  else if (view.region) primary = anchorForRegion(world, view.region)?.primaryId
  else if (!primary && view.k) {
    primary = world.nodes.findLast((n) =>
      Math.abs(n.x - view.x) <= n.w / 2 && Math.abs(n.y - view.y) <= n.h / 2,
    )?.id
  }
  const node = world.byId.get(primary)
  if (!node) return { lockedIds: ids }
  return {
    lockedIds: ids.length ? ids : [node.id],
    fixedPoint: {
      id: node.id, owner: node.owner, x: node.x, y: node.y,
      simple: world.simpleMotion, hideScenes: world.hideScenes,
    },
  }
}

// A presenter can zoom around the gap between a heading and two notes.
// Bind that saved crop to a visible item without pinning the item during
// subsequent live layout. An empty part of the canvas has no such binding.
export function bookmarkTarget(view, current) {
  if (!view || view.fit) return
  const hit = layoutLocks(view, current).fixedPoint?.id
  if (hit || !(view.k > 0) || !(current?.width > 0 && current?.height > 0)) return hit
  const box = fieldViewport(view, current.width, current.height)
  return anchorForRegion(current.world, box)?.primaryId
}
// Follow explicit public migrations only. Never infer identity from text or
// recover a missing selection by jumping to the latest speaker.
function liveId(world, id) {
  const seen = new Set()
  while (typeof id === 'string' && Object.hasOwn(world.aliases || {}, id)) {
    if (seen.has(id)) return null
    seen.add(id)
    id = world.aliases[id]
  }
  return world.byId.has(id) ? id : null
}
export function validateFieldView(world, view) {
  if (!view || world.engineVersion !== 2) return view
  if (typeof view !== 'object' || Array.isArray(view)) return { fit: true }
  if (view.anchor) {
    const a = view.anchor
    const list = Array.isArray(a.ids) ? a.ids : []
    const ids = [...new Set([a.primaryId, ...list].map((id) => liveId(world, id)).filter(Boolean))]
    if (!ids.length) return { fit: true }
    const padding = Number.isFinite(a.padding) ? Math.min(0.32, Math.max(0.06, a.padding)) : 0.13
    if (
      ids[0] === a.primaryId &&
      padding === a.padding &&
      ids.length === list.length &&
      ids.every((id, i) => list[i] === id)
    )
      return view
    return { anchor: { primaryId: ids[0], ids, padding, revision: a.revision } }
  }
  if ('focusId' in view) {
    const id = liveId(world, view.focusId)
    return !id ? { fit: true } : id === view.focusId ? view : { focusId: id }
  }
  if (view.fit) return view
  const r = view.region || view
  if (
    ![r.x, r.y, ...(view.region ? [r.w, r.h] : [r.k])].every(Number.isFinite) ||
    (view.region ? r.w <= 0 || r.h <= 0 : r.k <= 0)
  )
    return { fit: true }
  return view
}
// A projector can address twice as many pixels without being physically
// larger. Preserve the same angular size and framing above 1080p.
const projectionScale = (w, h) => Math.max(1, unit(w, h))
const minimumType = (w, h) => Math.min(32 * projectionScale(w, h), Math.max(16, Math.min(w / 52, h / 30)))
const readable = (node, view, w, h) => (node.font || 30) * continuousScale(view, w, h) >= minimumType(w, h)
function anchorView(world, anchor, w, h) {
  const focus = world.byId.get(anchor.primaryId)
  const limit = Math.min(6, Math.max(2.8, (h / w) * 2.6))
  const fit = (box) => frameView(box, w, h, 1 - anchor.padding, limit)
  let area = focus
  for (const id of anchor.ids) {
    if (id === focus.id) continue
    const next = enclose([area, world.byId.get(id)])
    if (readable(focus, fit(next), w, h)) area = next
  }
  return fit(area)
}
const spanLength = (s) => Array.from(s).reduce((total, c) => total + (/[ -~]/.test(c) ? 0.61 : 1), 0)
const textHeight = (s, size, width) =>
  (Math.ceil(spanLength(s) / Math.max(1, Math.floor(width / (1.13 * size)))) * 1.44 + 0.9) * size

// On a deliberate return, preserve the geographic extent of the entire
// topic. Show its beginning and its most recent sections at reading size
// when fitting all its notes would reduce them to unrecognisable dots.
export function arcReading(world, w, h) {
  const hub = world.byId.get(world.activeId)
  if (!hub?.arc || hub.kind !== 'core' || w < 260 || h < 235) return null
  const family = world.nodes.filter((n) => n.owner === hub.id)
  const view = frameView(enclose(family), w, h, 0.76, 1.7)
  if (family.every((n) => readable(n, view, w, h))) return null
  const groups = family.filter((n) => n.kind === 'group')
  if (!groups.length) return null
  const portrait = w < h * 0.88
  const width = Math.min(w * 0.87, h * (portrait ? 1 : 1.84))
  const gap = Math.min(w, h) * 0.03
  const limit = h - Math.max(60, h * 0.17)
  for (const detail of [true, false]) {
    const shown = groups.length > 3 ? [groups[0], ...groups.slice(-2)] : groups
    const count = portrait ? 1 : shown.length
    const colw = (width - gap * (count - 1)) / count
    const groupsAndNotes = shown.map((g) => {
      const items = family.filter(
        (n) => n.kind === 'note' && n.inside === g.id && !n.formula && !n.variable && !n.mark,
      )
      const note = detail && items.find((n) => n.label && n.label !== g.label && n.label.length <= 42)
      return { g, note }
    })
    if (detail && groupsAndNotes.every((r) => !r.note)) continue
    for (let font = Math.floor(Math.min(colw / 10, h / 19)); font >= Math.min(16, h / 22); font--) {
      const top = font * 1.25
      const head = textHeight(hub.label, top, width - 2 * top)
      const boxes = [{ id: hub.id, role: 'index', x: 0, y: head / 2, w: width, h: head, font: top }]
      const band = Math.max(...shown.map((g) => textHeight(g.label, font, colw - 1.2 * font)))
      const noteHeight = Math.max(
        0,
        ...groupsAndNotes.map(({ note }) =>
          note ? textHeight(note.label, font * 0.91, colw - 1.2 * font) : 0,
        ),
      )
      let last = head + gap
      for (const [i, { g, note }] of groupsAndNotes.entries()) {
        const x = portrait ? 0 : (i - (count - 1) / 2) * (colw + gap)
        const y = portrait ? last : head + gap
        boxes.push({ id: g.id, role: 'heading', x, y: y + band / 2, w: colw, h: band, font })
        if (note)
          boxes.push({
            id: note.id,
            role: 'support',
            x,
            y: y + band + noteHeight / 2 + gap / 3,
            w: colw,
            h: noteHeight,
            font: font * 0.91,
          })
        last = Math.max(last, y + band + (note ? noteHeight + gap / 3 : 0) + gap)
      }
      if (last > limit) continue
      for (const box of boxes) box.y += Math.max(28, h * 0.05) - last / 2
      return { boxes, view }
    }
  }
  return null
}
// A meeting of two themes is a semantic zoom over the actual public objects.
// Keep geometry, public ids and audio on those same objects. The projection
// only lays out their labels at reading size, like an overview title. A pan,
// crop, manual focus or revision that drops an endpoint cancels this lens.
export function bridgeReading(world, w, h) {
  const bridge = world.bridge
  if (!bridge || bridge.focus !== world.activeId || w < 260 || h < 235) return null
  const left = world.byId.get(bridge.from),
    right = world.byId.get(bridge.to)
  if (!left || !right || left === right) return null
  const active = world.byId.get(bridge.focus)
  if (!active || active.formula || active.variable || active.mark) return null
  const statement = active.kind === 'note' ? active : null
  const sample = (hub, suggested) => {
    const available = world.nodes.filter(
      (n) =>
        n.owner === hub.id &&
        n.kind === 'note' &&
        n !== statement &&
        !n.formula &&
        !n.variable &&
        !n.mark &&
        n.role !== 'question' &&
        n.label &&
        n.label !== hub.label &&
        n.label.length <= 48,
    )
    return available.find((n) => n.id === suggested)
  }
  const duo = [sample(left, bridge.fromPoint), sample(right, bridge.toPoint)]
  if (!duo.every(Boolean)) duo.fill(null)
  const portrait = w < h * 0.88
  const W = Math.min(w * 0.89, h * (portrait ? 1 : 1.87))
  const pad = Math.max(10, Math.min(w, h) * 0.023)
  const column = portrait ? W : (W - 0.12 * W) / 2
  const height = h - Math.max(68, h * 0.15)
  for (const detail of [true, false]) {
    const a = detail ? duo[0] : null,
      b = detail ? duo[1] : null
    let size = Math.floor(Math.min(column / 10.5, h / 20))
    for (; size >= Math.min(16, h / 22); size--) {
      const boxes = []
      const push = (node, role, x, y, width, height, font) => {
        if (node) boxes.push({ id: node.id, role, x, y: y + height / 2, w: width, h: height, font })
      }
      const head = size * 1.2
      const main = size * 1.11
      const titles = [left.label, right.label]
      if (bridge.verified) {
        titles[0] = bridge.fromTitle || titles[0]
        titles[1] = bridge.toTitle || titles[1]
      }
      const caseH = Math.max(...titles.map((text) => textHeight(text, head, column - 2 * head)))
      const support = Math.max(
        0,
        ...[a, b].filter(Boolean).map((n) => textHeight(n.label, size, column - 1.15 * size)),
      )
      const citation = statement
        ? textHeight((bridge.verified && bridge.statement) || statement.label, main, W - 1.15 * main) + pad
        : 0
      const label = Math.min(size * 0.92, (portrait ? W : 0.67 * W) / (spanLength(bridge.label) + 2))
      if (label < 12) continue
      const bar = label * 2.16
      const remaining =
        height - citation - bar - pad * 2 - (caseH + (a || b ? support + pad : 0)) * (portrait ? 2 : 1)
      const artSpace = (remaining - pad) / (portrait ? 2 : 1)
      const art = bridge.verified && artSpace >= 54 ? Math.min(column * 0.39, h * 0.235, artSpace) : 0
      let y = 0
      if (statement) {
        push(statement, 'statement', 0, y, W, citation, main)
        y += citation + pad
      }
      const add = (hub, note, x) => {
        push(hub, 'heading', x, y, column, caseH + art, head)
        boxes.at(-1).drawing = art
        push(note, 'support', x, y + caseH + art + pad * 0.5, column, support, size)
        return caseH + art + (note ? pad * 0.5 + support : 0)
      }
      if (portrait) y += add(left, a, 0) + pad * 0.6
      const caption = { x: 0, y: y + bar / 2, w: W, h: bar, font: label }
      y += bar + pad * 0.6
      if (portrait) y += add(right, b, 0)
      else y += Math.max(add(left, a, -W * 0.263), add(right, b, W * 0.263))
      if (y > height) continue
      for (const box of [...boxes, caption]) box.y += Math.max(28, h * 0.038) - y / 2
      return {
        boxes,
        mode: bridge.verified ? 'relation' : 'pair',
        caption,
        view: frameView(enclose([left, right, active, ...[a, b].filter(Boolean)]), w, h, 0.79, 1.65),
      }
    }
  }
  return null
}
function applyBridge(layer, plan, lens, cam, scale, w, h) {
  if (!lens && layer.dataset.bridge == null) return
  if (lens) layer.dataset.bridge = ''
  else delete layer.dataset.bridge
  if (lens) layer.dataset.lens = lens.mode || 'return'
  else delete layer.dataset.lens
  if (lens?.edges) drawAtlas(layer, lens, cam, scale)
  const place = (el, box) => {
    if (!box) {
      if (!el.hasAttribute('data-pair')) return
      el.removeAttribute('data-pair')
      el.removeAttribute('data-tier')
      el.removeAttribute('data-index-count')
      el.removeAttribute('data-speaking')
      el.removeAttribute('data-route')
      return
    }
    el.dataset.pair = box.role || 'caption'
    el.toggleAttribute('data-speaking', !!box.current)
    if (box.ordinal) el.dataset.route = box.ordinal
    else el.removeAttribute('data-route')
    if (box.tier) el.dataset.tier = box.tier
    else el.removeAttribute('data-tier')
    if (box.meta) el.setAttribute('data-index-count', box.meta)
    else el.removeAttribute('data-index-count')
    const style = el.style
    for (const [key, px] of Object.entries({
      x: cam.x + (box.x - box.w / 2) / scale,
      y: cam.y + (box.y - box.h / 2) / scale,
      w: box.w,
      h: box.h,
      font: box.font,
      drawing: box.drawing || 0,
    }))
      style.setProperty('--pair-' + key, px + 'px')
  }
  const slots = new Map(lens?.boxes?.map((b) => [b.id, b]))
  if (lens) {
    plan.states.clear()
    plan.captions.clear()
    for (const id of slots.keys()) plan.states.set(id, 'detail')
  }
  for (const el of layer.querySelectorAll('.field-node')) place(el, slots.get(el.dataset.id))
  const caption = layer.querySelector('.field-bridge')
  if (caption) {
    place(caption, lens?.caption)
    if (lens?.caption) caption.toggleAttribute('data-stacked', w < h * 0.88)
  }
}
// Follow a short branch together. In longer discussions, prefer its current
// row and the fork it grew out of. Explicit topic visits still show the index.
function composedView(world, focus, w, h, automatic) {
  const owner = world.byId.get(focus.owner)
  const family = world.nodes.filter((n) => n.owner === focus.owner)
  const margin = automatic && w > h ? 0.76 : focus.arc && w <= h ? 0.92 : 0.86
  const fit = (items, limit = 2.02) => {
    const view = frameView(enclose(items), w, h, margin, automatic && w < h ? 5.5 : limit)
    if (automatic && w > h) view.y -= (h * 0.024) / continuousScale(view, w, h)
    return view
  }
  const enough = (list, view) => list.every((n) => readable(n, view, w, h))
  if (focus === owner) {
    const all = fit(family)
    const longTopic = !owner.collection && !owner.arc && (family.length > 5 || !enough(family, all))
    if (automatic && (longTopic || !readable(owner, all, w, h))) {
      const nearby = family
        .filter((n) => n.linkTo === owner.id)
        .sort((a, b) => Math.hypot(a.x - owner.x, a.y - owner.y) - Math.hypot(b.x - owner.x, b.y - owner.y))
      const context = [owner]
      for (const n of nearby.slice(0, 2)) {
        const next = [...context, n]
        if (enough(next, fit(next))) context.push(n)
      }
      return fit(context)
    }
    if (!owner.arc || readable(owner, all, w, h)) return all
    const sections = family.filter((n) => n.kind === 'group')
    const front = sections.filter((n) => n.y <= Math.min(...sections.map((g) => g.y)) + 10)
    const context = [owner, ...front]
    return context.every((n) => readable(n, fit(context), w, h)) ? fit(context) : fit([owner])
  }
  const semantic = world.wires
    .filter((e) => e.kind !== 'reference' && e.kind !== 'local' && (e.from === focus.id || e.to === focus.id))
    .map((e) => world.byId.get(e.from === focus.id ? e.to : e.from))
  const group = focus.inside && world.byId.get(focus.inside)
  const section = family.filter((n) => n.kind === 'note' && n.inside === focus.inside)
  const pair = section.filter((n) => n.row === focus.row)
  const row = group && (!automatic || focus === group || section.length <= 3) ? section : pair
  const whole = fit(family)
  if (focus.arc && group) {
    const groupFrame = fit([group, ...row])
    if (enough([group, ...row], groupFrame)) return groupFrame
    const pairFrame = fit(pair, w > h ? 2.25 : 5.5)
    if (pair.length && enough(pair, pairFrame)) return pairFrame
  }
  // Keep an explicit cross-topic explanation together whenever it fits.
  const cross = semantic.find((n) => n.owner !== owner.id)
  if (cross && automatic) {
    const both = [focus, cross, owner, world.byId.get(cross.owner)]
    if (enough(both, fit(both))) return fit(both)
    const endpoints = fit([focus, cross])
    if (enough([focus, cross], endpoints)) return endpoints
  }
  if (automatic && family.length <= 5 && enough(family, whole)) {
    // Keep the parent completely legible when it is directly above this
    // fork. A distant parent must not shrink its children into a whole map.
    const parent = world.wires.find((e) => e.kind === 'contains' && e.to === owner.id)
    const context = parent && world.byId.get(parent.from)
    if (context && Math.abs(context.x - whole.x) <= context.w / 2 && context.y < owner.y) {
      const set = [context, ...family]
      const nested = frameView(enclose(set), w, h, 0.88, 2.02)
      if (enough(set, nested)) return nested
    }
    // A slight pan can move the cut edge of a neighbouring card out of
    // view. Do this only when the entire foreground retains its margins.
    if (w > h) {
      const frame = fieldViewport(whole, w, h)
      let dx = 0
      for (const n of world.nodes) {
        if (n.owner === focus.owner || Math.abs(n.y - frame.y) * 2 >= n.h + frame.h) continue
        const intrusion = (n.w + frame.w) / 2 - Math.abs(n.x - frame.x)
        if (intrusion > 0 && intrusion < frame.w * 0.115) {
          const shift = -Math.sign(n.x - frame.x) * (intrusion + frame.w * 0.018)
          if (dx * shift < 0) return whole
          if (Math.abs(shift) > Math.abs(dx)) dx = shift
        }
      }
      const adjusted = { ...whole, x: whole.x + dx }
      if (dx && family.every((n) => insideFrame(n, adjusted, w, h, 0.92))) return adjusted
    }
    return whole
  }
  for (const set of [
    ...(group
      ? [[group, ...row], ...(automatic && pair.length > 1 ? [[group, ...pair], pair] : []), [group, focus]]
      : []),
    ...(semantic.length
      ? [
          [owner, focus, semantic[0]],
          [focus, semantic[0]],
        ]
      : []),
    ...(automatic ? [[owner, ...row], row] : []),
    [owner, focus],
  ]) {
    if (!set.includes(focus)) continue
    const result = fit(set, automatic ? 2.25 : 2.7)
    if (enough(set, result)) return result
  }
  return fit([focus], w > h ? 2.85 : 5.5)
}
// Score crops, not templates. A legible nearby explanation or a core is
// usually worth more than another distant detail. Never crop the target.
export function fieldFocus(world, id, w, h, automatic = false) {
  const focus = world.byId.get(id)
  if (focus?.poster) return frameView(focus, w, h, automatic ? 0.9 : 0.97)
  const global = frameView(world.extent, w, h, 0.94, 1.65)
  const modern = world.engineVersion === 2
  if ((modern || automatic) && focus?.composition) return composedView(world, focus, w, h, automatic)
  if (
    !focus ||
    (automatic && global.k >= 1.07 && world.nodes.length <= 18 && (!modern || readable(focus, global, w, h)))
  )
    return global
  if (modern && focus.collection)
    return frameView(
      enclose(
        world.nodes.filter((n) => n.owner === focus.id),
        36,
      ),
      w,
      h,
      0.9,
      1.7,
    )
  const companions = automatic ? world.companions || [] : []
  const related = new Set([focus.owner, focus.inside, ...companions])
  for (const e of world.wires) {
    if (e.terminus) continue
    if (e.from === id) related.add(e.to)
    if (e.to === id) related.add(e.from)
  }
  const near = world.nodes
    .filter((n) => n !== focus && (n.owner === focus.owner || related.has(n.id)))
    .sort(
      (a, b) =>
        Number(companions.includes(b.id)) - Number(companions.includes(a.id)) ||
        Number(related.has(b.id)) - Number(related.has(a.id)) ||
        Math.hypot(a.x - focus.x, a.y - focus.y) - Math.hypot(b.x - focus.x, b.y - focus.y),
    )
    .slice(0, 12)
  const cluster = focus.kind === 'core' || focus.kind === 'group'
  const vertical = Math.min(1.7, Math.max(1, h / w))
  const limit = vertical * (cluster ? 2.12 : automatic ? 1.84 : 2.72)
  const canRead = modern && readable(focus, frameView(focus, w, h, cluster ? 0.85 : 0.8, limit), w, h)
  const options = [[focus]]
  for (const n of near) {
    options.push([focus, n])
    if (focus.owner !== focus.id) options.push([focus, n, world.byId.get(focus.owner)])
  }
  for (let j = 2; j <= near.length; j++) options.push([focus, ...near.slice(0, j + 1)])
  let best,
    top = -Infinity
  for (const set of options) {
    const area = enclose(set)
    const v = frameView(area, w, h, cluster ? 0.85 : 0.8, limit)
    if (!insideFrame(focus, v, w, h) || (canRead && !readable(focus, v, w, h))) continue
    const visible = near.filter((n) => insideFrame(n, v, w, h, 0.965))
    let score = Math.log(v.k) * 2.4
    for (const n of visible) {
      if (companions.includes(n.id)) score += 3
      if (n.id === focus.owner) score += 2.5
      else if (n.id === focus.inside) score += 1.45
      else if (n.owner === focus.owner) score += cluster ? 0.89 : 0.23
      else if (related.has(n.id)) score += 0.48
    }
    score -= Math.hypot(((focus.x - v.x) * v.k) / 1920, ((focus.y - v.y) * v.k) / 1080) * 1.8
    // Measure readability at the projected resolution. A portrait phone
    // needs a different crop from a 16:9 projector.
    const density = projectionScale(w, h)
    const targetSize = Math.min(36, Math.max(19, w / density / 51))
    const pixels = continuousScale(v, w, h) * (focus.font || 30) / density
    score -= Math.max(0, 1.1 - v.k) * 20 + Math.max(0, targetSize - pixels) * 0.51
    if (score > top) {
      top = score
      best = v
    }
  }
  return best || global
}

// Send only an existing public ID. Each screen composes the shot to its own
// aspect ratio, keeping short lists together and room around the speaker's
// focal point. Long sections have separate close-ups in the tour.
function tourFrame(world, focus, w, h) {
  const fit = (nodes) => frameView(enclose(nodes), w, h, w > h ? 0.82 : 0.9, w > h ? 2.4 : 5)
  if (focus.kind === 'note') return fit([focus])
  const family = world.nodes.filter((n) =>
    focus.kind === 'core' ? n.owner === focus.id : n.inside === focus.id,
  )
  const all = fit(family)
  if (family.length <= 3 || readable(focus, all, w, h)) return all
  return fit([focus])
}

// A model-directed return still lives on the same map. Keep the parent
// and its real connector in view while the current illustration animates.
const soloPage = (node) => node?.performance && node.performance.layout !== 'map'

// Across branches the previous card is not a sibling. Keep it, or its
// visible heading, in the same crop when both are still readable. Project
// the old centre onto the safe interval for each axis instead of centring
// both axes again. The zoom budget is relative to this new card, never to
// the preceding crop, so it cannot compound over a long presentation.
function branchLanding(context, view, last, prior, heading, minZoom, w, h) {
  const floor = Math.max(minZoom, view.k * 0.68)
  let box = enclose(context)
  if (last.k >= floor && last.k <= view.k && insideFrame(box, last, w, h, 0.93)) return last
  // When neither anchor fits, leave at most the existing shallow pan
  // allowance for context and never go below the actual lettering floor.
  let k = Math.max(minZoom, view.k * 0.82)
  let aim = last
  for (const anchor of [prior, heading]) {
    if (!anchor || !insideFrame(anchor, last, w, h, 1)) continue
    const pair = enclose([box, anchor])
    const shared = frameView(pair, w, h, 0.93, view.k)
    if (shared.k >= floor && readable(anchor, shared, w, h)) {
      box = pair
      k = shared.k
      // Compensate for zoom on any axis where the anchor can stay put.
      aim = {
        x: anchor.x + (last.x - anchor.x) * last.k / k,
        y: anchor.y + (last.y - anchor.y) * last.k / k,
      }
      break
    }
  }
  const scale = continuousScale({ k }, w, h)
  const nearest = (centre, span, old, length) => {
    const room = Math.max(0, (length * 0.93 / scale - span) / 2)
    return centre + Math.min(room, Math.max(-room, old - centre))
  }
  return { x: nearest(box.x, box.w, aim.x, w), y: nearest(box.y, box.h, aim.y, h), k }
}

// Follow the actual local tree. The caption lane has already been
// subtracted from h by the viewport, so this rectangle is all usable.
export function narrationView(world, w, h, last, previousId, typeSize) {
  const point = world.byId.get(world.activeId) || world.nodes.find((node) => node.opening)
  if (soloName(world)) return frameView(point, w, h, 0.89, 2.66)
  if (soloPage(point)) return frameView(point, w, h, 0.91, 2.5)
  if (point?.poster) return fieldFocus(world, point.id, w, h, true)
  if (!point) return frameView(world.extent, w, h)
  if (point.opening) return frameView(point, w, h, 0.84, 2.1)

  const parentOf = (node) =>
    [node.linkTo, node.inside, node.owner].find((id) => id && id !== node.id && world.byId.has(id))
  const parent = world.byId.get(parentOf(point))
  const limit = w >= h ? 2.12 : 3.2
  const frame = (nodes) => frameView(enclose(nodes), w, h, w >= h ? 0.86 : 0.92, limit)
  let context = parent ? [parent, point] : [point]
  let view = frame(context)
  // A tall branch or a narrow window can make even the first pair too
  // small. Use spare border on that pair only. Optional neighbours must
  // still pass the ordinary framing test. Keep the full card and zoom cap.
  const font = Number.isFinite(typeSize) && typeSize > 0 ? typeSize : point.font || 30
  const minZoom = world.engineVersion === 2 && world.simpleMotion && !world.bridge && !world.previewFocus &&
    point.kind === 'note'
    ? frameView(point, w, h, 0.94, Math.min(limit, minimumType(w, h) / (font * unit(w, h)))).k
    : 0
  if (view.k < minZoom) {
    view.k = minZoom
    if (!context.every(node => insideFrame(node, view, w, h))) {
      context = [point]
      view = frame(context)
      view.k = Math.max(view.k, minZoom)
    }
  }
  const prior = world.byId.get(previousId)
  const sibling = (node) =>
    parent && node && node !== point && node.kind === point.kind && parentOf(node) === parent.id
  // A correction can focus the first card again. On the second render the
  // previous id is already the active id. Keep the one other public sibling
  // in a two-card branch, subject to the usual readability and distance gates.
  const peers = parent ? world.nodes.filter(sibling) : []
  const preceding = peers.length === 1
    ? peers[0]
    : parent && world.nodes.slice(0, world.nodes.indexOf(point)).findLast(sibling)
  for (const previous of new Set([prior, preceding])) {
    if (!sibling(previous)) continue
    const both = frame([...context, previous])
    // Keep a nearby example readable. A long return should not reduce
    // the whole branch to miniature text just to retain the old card.
    if (both.k >= Math.max(minZoom, view.k * 0.68) &&
        (readable(point, both, w, h) || both.k === view.k)) {
      context.push(previous)
      view = both
      break
    }
  }
  // The real connector can bend outside its endpoints. Keep its path
  // and label in the crop unless doing so requires an excessive pullback.
  if (parent) {
    const local = new Set(context.map((node) => node.id))
    const wires = world.wires.filter((e) => local.has(e.from) && local.has(e.to))
    const bounds = wires.flatMap((e) => e.bounds || [])
    if (bounds.length) {
      const linked = frame([...context, ...bounds])
      if (linked.k >= Math.max(minZoom, 0.93 * view.k)) {
        context.push(...bounds)
        view = linked
      }
    }
  }
  if (last && minZoom && world.narration && !world.previewFrom && !point.revisit && !point.collection &&
      prior?.kind === 'note' && !prior.poster && !soloPage(prior) && insideFrame(prior, last, w, h, 1)) {
    // Preserve the size of an already readable sibling as well as the
    // current card's measured lettering when several notes arrive together.
    let floor = minZoom
    for (const n of context) {
      if (n !== point && n.kind === 'note')
        floor = Math.max(floor, Math.min(view.k, minimumType(w, h) / ((n.font || 30) * unit(w, h))))
    }
    // A repeat publication must not undo an off-centre landing mid-flight.
    if (prior === point && last.k >= Math.max(floor, view.k * 0.68) && last.k <= view.k &&
        context.every(n => insideFrame(n, last, w, h))) return last
    if (parent && parentOf(prior) !== parent.id)
      return branchLanding(context, view, last, prior, world.byId.get(parentOf(prior)), floor, w, h)
  }
  if (last && last.k >= minZoom && Math.abs(Math.log(last.k / view.k)) < 0.1) {
    const scale = continuousScale(last, w, h)
    if (
      Math.abs(last.x - view.x) * scale <= w * 0.08 &&
      Math.abs(last.y - view.y) * scale <= h * 0.1 &&
      context.every((node) => insideFrame(node, last, w, h, 0.93))
    )
      return last
  }
  return view
}

export function resolveFieldView(world, requested, w, h, last, readingLens = true) {
  requested = validateFieldView(world, requested)
  if (requested?.anchor && world.engineVersion === 2) return anchorView(world, requested.anchor, w, h)
  if (requested?.region) return frameView(requested.region, w, h, 0.96, 12)
  // The extent already includes the perimeter of the cards, routes and captions.
  if (requested?.fit) return frameView(world.extent, w, h, 1, Infinity)
  if (requested?.tour && world.byId.has(requested.focusId))
    return tourFrame(world, world.byId.get(requested.focusId), w, h)
  if (requested?.focusId && world.byId.has(requested.focusId))
    return fieldFocus(world, requested.focusId, w, h,
      requested.posterFit === true && !!world.byId.get(requested.focusId)?.poster)
  if (requested && [requested.x, requested.y, requested.k].every(Number.isFinite) && requested.k > 0)
    return requested
  if (!requested && soloPage(world.byId.get(world.activeId)))
    return frameView(world.byId.get(world.activeId), w, h, 0.91, 2.5)
  if (!requested && world.byId.get(world.activeId)?.poster) return fieldFocus(world, world.activeId, w, h, true)
  if (!requested && world.narration) return narrationView(world, w, h, last)
  // A semantic overview needs its own enlarged labels. The live stage draws
  // the actual map, so a distant comparison must stay at reading distance.
  const bridge = readingLens && !requested && (bridgeReading(world, w, h) || arcReading(world, w, h))
  if (bridge) return bridge.view
  const point = world.byId.get(world.activeId)
  if (point?.collection || point?.composition) {
    const next = fieldFocus(world, world.activeId, w, h, true)
    // A changed line wrap or an adjacent addition need not move the camera.
    // Hold only when the foreground and its visible context remain legible.
    if (last && Math.abs(Math.log(next.k / last.k)) < 0.09) {
      const scale = continuousScale(last, w, h)
      if (
        Math.abs(next.x - last.x) * scale < w * 0.08 &&
        Math.abs(next.y - last.y) * scale < h * 0.1 &&
        insideFrame(point, last, w, h, 0.9) &&
        readable(point, last, w, h) &&
        world.nodes.every(
          (n) =>
            (n.owner !== point.owner && !world.companions?.includes(n.id)) ||
            !insideFrame(n, next, w, h, 0.9) ||
            (insideFrame(n, last, w, h, 0.94) && readable(n, last, w, h)),
        )
      )
        return last
    }
    return next
  }
  if (
    !requested &&
    last &&
    point &&
    last.k >= 1.1 &&
    last.k <= 2.1 &&
    insideFrame(point, last, w, h, world.engineVersion === 2 ? 0.9 : 0.78) &&
    (world.engineVersion !== 2 ||
      (readable(point, last, w, h) &&
        world.companions.every((id) => insideFrame(world.byId.get(id), last, w, h))))
  )
    return last
  if (world.excerpts && point && world.nodes.length > 5) {
    // Leave room for the next line. Stay until a line actually approaches
    // the safe edge. Automatic crops still guarantee visible foreground text.
    const group = world.nodes.filter((n) => n.owner === point.owner)
    const compact = frameView(enclose(group), w, h, 0.82, w > h ? 1.18 : 2.15)
    if (insideFrame(point, compact, w, h) && (world.engineVersion !== 2 || readable(point, compact, w, h)))
      return compact
  }
  return fieldFocus(world, world.activeId, w, h, true)
}

export function selectedFieldId(world, requested) {
  const view = validateFieldView(world, requested)
  const id = view?.anchor?.primaryId || view?.focusId || (!view && world.activeId)
  return world.byId.has(id) ? id : null
}

// A camera can travel a public connection in either direction. Compute one
// short path per change of focus, never a new relationship or a layout.
export function branchRoute(world, previousId, end = world.activeId) {
  const start = liveId(world, previousId)
  if (!start || start === end || !world.byId.has(end)) return null
  const links = new Map()
  for (const edge of world.wires) {
    for (const id of [edge.from, edge.to]) {
      if (!links.has(id)) links.set(id, [])
      links.get(id).push(edge)
    }
  }
  const queue = [{ id: start, depth: 0 }]
  const seen = new Set([start])
  for (const step of queue) {
    // Enough hops for two leaves, their headings and a cross-topic link.
    if (step.depth >= 5) break
    for (const edge of links.get(step.id) || []) {
      const id = edge.from === step.id ? edge.to : edge.from
      if (seen.has(id)) continue
      const next = { id, edge, prior: step, depth: step.depth + 1 }
      if (id === end) {
        const path = []
        for (let p = next; p.prior; p = p.prior) {
          path.push(...p.edge.bounds)
          if (p.prior.id !== start) path.push(world.byId.get(p.prior.id))
        }
        return enclose(path)
      }
      queue.push(next)
      seen.add(id)
    }
  }
  return null
}

// Only explicit containment can justify a detour to a common heading.
// Nearby siblings already share the same reading lane. A semantic link
// (or an identical title) alone does not make two branches siblings.
export function sharedBranchView(world, previousId, w, h) {
  const path = (id) => {
    const nodes = []
    let n = world.byId.get(liveId(world, id))
    while (n && !nodes.includes(n)) {
      nodes.push(n)
      n = world.byId.get(n.linkTo)
    }
    return nodes
  }
  const from = path(previousId)
  const to = path(world.activeId)
  if (!from[1] || !to[1] || from[1] === to[1]) return null
  const heading = from.slice(1).find((n) =>
    (n.kind === 'core' || n.kind === 'group') && to.indexOf(n) > 0,
  )
  if (!heading) return null
  const branches = [heading, from[1], to[1]]
  for (const nodes of [[...branches, from[0], to[0]], branches, [heading]]) {
    const view = frameView(enclose(nodes), w, h, 0.83, 1.7)
    if (readable(heading, view, w, h)) return view
  }
  return null
}

// On a distant return pull back far enough to see where the two sections
// live in relation to each other, then move into the destination paragraph.
export function sceneFlight(from, to, t, w, h, route) {
  if (t <= 0) return from
  if (t >= 1) return to
  const start = fieldViewport(from, w, h),
    end = fieldViewport(to, w, h)
  // Branches alternate between neighbouring columns. Keep panning across
  // the same band instead of pulling all the way out and stopping midway.
  if (
    Math.abs(from.x - to.x) < (start.w + end.w) * (w > h ? 1.05 : 0.47) &&
    Math.abs(from.y - to.y) < (start.h + end.h) * 0.47
  ) {
    const view = interpolateCamera(from, to, t)
    if (!route) return view
    // Ease sideways towards the shared fork without braking at each elbow.
    // Limit the bow on very long branches and on small corrections.
    const dx = to.x - from.x,
      dy = to.y - from.y
    const d = Math.hypot(dx, dy)
    if (d < 1) return view
    const offset = ((route.y - from.y) * dx - (route.x - from.x) * dy) / d
    const limit = Math.min(d * 0.24, Math.min(start.w, start.h, end.w, end.h) * 0.14)
    const bow = Math.max(-limit, Math.min(limit, offset)) * (16 * t * t * (1 - t) ** 2)
    return { ...view, x: view.x - (bow * dy) / d, y: view.y + (bow * dx) / d }
  }
  let joint = frameView(enclose([start, end]), w, h, 0.93)
  if (route) {
    const area = enclose([start, route, end])
    const via = frameView(area, w, h, 0.93)
    // Skip a detour that would take the audience out to the whole map.
    if (via.k >= joint.k * 0.75) {
      // Use spare room on the short axis to centre the shared reference,
      // while keeping both outgoing and incoming viewports in frame.
      const frame = fieldViewport(via, w, h)
      const adjust = (delta, space) => Math.sign(delta) * Math.min(Math.abs(delta), Math.max(0, space) / 2)
      via.x += adjust(route.x - via.x, frame.w * 0.93 - area.w)
      via.y += adjust(route.y - via.y, frame.h * 0.93 - area.h)
      joint = via
    }
  }
  // Translate in proportion to the visible world width. Moving by a full
  // screen while still zoomed in makes distant text race across the room.
  const a = t < 0.5 ? from : to
  const progress = t < 0.5 ? 2 * t : 2 * (1 - t)
  // Ramp up and down over a fifth of each leg. Constant log speed between
  // ramps avoids a burst of zoom just before a distant point comes into view.
  const u = Math.min(progress, 1 - progress)
  const travel = (u < 0.2 ? 2.5 * u * u : u - 0.1) / 0.8
  const k = a.k * (joint.k / a.k) ** (progress < 0.5 ? travel : 1 - travel)
  const f = (1 / k - 1 / a.k) / (1 / joint.k - 1 / a.k)
  return { x: a.x + (joint.x - a.x) * f, y: a.y + (joint.y - a.y) * f, k }
}

// A complete heading or a numbered landscape alone is not a readable
// handoff. The arrival guard hides clipped notes, so at least one of the
// two actual statements has to fit throughout the automatic move.
// Direct interpolation has monotone centres and log zoom. The endpoint
// maxima bound the entire interval, even on frames that fall between ticks.
// Infinity requests the short live-to-live transfer, never a stale snapshot.
export function readingPanMargin(before, after, from, to, w, h) {
  if (before?.kind !== 'note' || after?.kind !== 'note' || before === after ||
      !insideFrame(before, from, w, h, 1) || !insideFrame(after, to, w, h, 1)) return 0
  let need = 0, left = from
  for (let i = 1; i <= 32; i++) {
    const right = interpolateCamera(from, to, i / 32, false)
    const scale = Math.max(continuousScale(left,w,h), continuousScale(right,w,h))
    const extent = n => Math.max(
      (2 * Math.max(Math.abs(n.x-left.x), Math.abs(n.x-right.x)) + n.w) / w,
      (2 * Math.max(Math.abs(n.y-left.y), Math.abs(n.y-right.y)) + n.h) / h,
    )
    const ratio = scale * Math.min(extent(before), extent(after))
    if (ratio > 1) {
      const weight = Math.sin(Math.PI * Math.min(i-1,32-i) / 32)
      if (!weight) return Infinity
      need = Math.max(need, (1 - .99 / ratio) / weight)
      if (need > .18) return Infinity
    }
    left = right
  }
  return need
}

// For a distant speaker change the space between the two branches is not
// part of the explanation. Move a few pixels in the direction of travel
// on each side, crossing the intervening world only while the ink is hidden.
function distantTransfer(from, to, w, h, fromReading, active, skipGap) {
  const dx = to.x - from.x, dy = to.y - from.y
  const a = continuousScale(from, w, h), b = continuousScale(to, w, h)
  const distance = Math.hypot(dx / w, dy / h) * Math.min(a, b)
  // A split reading card has screen coordinates, not the branch's world
  // scale. Revealing its underlying map mid-flight strands the presenter
  // among miniature neighbours when the transcript sidebar is open.
  if (!fromReading && !skipGap && distance < 1.3) {
    if (distance < .85 || !active) return null
    const mid = sceneFlight(from, to, .5, w, h)
    if (mid.k >= .67 * Math.min(from.k, to.k) || readable(active, mid, w, h)) return null
  }
  const drift = Math.min(w, h) * 0.035 / Math.max(1, Math.hypot(dx, dy))
  return {
    exit: { x: from.x + dx * drift / a, y: from.y + dy * drift / a, k: from.k },
    entry: { x: to.x - dx * drift / b, y: to.y - dy * drift / b, k: to.k },
    fromReading,
    arrived: false,
  }
}

// A narrow projector can trim both cards halfway through a short pan.
// Test the path once, keeping the direct crop unless both ends and their
// headings would be cut off. A shallow easing leaves endpoints untouched.
function panMargin(world, from, to, w, h, simple, route) {
  let margin = 0
  for (let i = 1; i < 32; i++) {
    const t = i / 32
    const view = simple ? interpolateCamera(from, to, t, false) : sceneFlight(from, to, t, w, h, route)
    const k = continuousScale(view, w, h)
    let best = 0
    for (const n of world.nodes) {
      const scale = Math.min(w / (2 * Math.abs(n.x - view.x) + n.w), h / (2 * Math.abs(n.y - view.y) + n.h))
      best = Math.max(best, scale / k)
      if (best >= 1.025) break
    }
    if (best < 1.025) margin = Math.max(margin, (1 - best * 0.94) / Math.sin(Math.PI * t))
  }
  return Math.min(0.24, margin)
}

function directionCue(world, mode, cam, w, h) {
  const away = (mode?.anchor?.ids || [])
    .map((id) => world.byId.get(id))
    .filter((n) => !insideFrame(n, cam, w, h, 1))
  if (!away.length) return ''
  const angle = Math.atan2(away[0].y - cam.y, away[0].x - cam.x)
  const direction = '→↘↓↙←↖↑↗'[(Math.round(angle / (Math.PI / 4)) + 8) % 8]
  return direction + ' ' + away[0].label + (away.length > 1 ? ' · 共 ' + away.length + ' 项在画面外' : '')
}

// A second publication can move both statements while their handoff is
// still in progress. Only intervene when the new layout would leave no
// complete statement. Before the midpoint the reader may still be looking
// at the departure, not the requested destination. Keep that same public
// point at the same screen position, never a copy of the previous content.
function interruptedSource(last, world, outgoingId, transfer, cam, w, h) {
  if (last.bridge || world.bridge || last.previewFocus || world.previewFocus ||
      !world.byId.has(last.activeId) || !world.byId.has(world.activeId)) return
  const incoming = last.byId.get(last.activeId)
  const id = incoming && (!transfer || transfer.arrived) && insideFrame(incoming, cam, w, h, 1)
    ? incoming.id : outgoingId
  const before = last.byId.get(id), after = world.byId.get(id)
  if (before?.kind !== 'note' || after?.kind !== 'note' || before.owner !== after.owner ||
      (before.x === after.x && before.y === after.y) || !insideFrame(before, cam, w, h, 1)) return
  const view = { ...cam, x: cam.x + after.x - before.x, y: cam.y + after.y - before.y }
  if (!insideFrame(after, view, w, h, 1) ||
      world.nodes.some(n => n.kind === 'note' && insideFrame(n, cam, w, h, 1))) return
  return { id, view }
}

export function fieldController(
  root,
  layer,
  selection,
  {
    bounds = root,
    interactive,
    onChange,
    onSelect,
    onFocus,
    onAudio,
    onSettled,
    onCamera,
    onStory,
    onDeparture,
    onDirection,
    overviewLayout,
    overviewBounds,
  },
) {
  let world,
    cam,
    source,
    route,
    fork,
    margin,
    target,
    mode = null,
    motion = true,
    raf = 0,
    start = 0,
    lastPaint = 0,
    slip = 0,
    duration = 0
  let transfer = null, outgoingId, opacity = 1, initialOpacity = 1
  function setOpacity(value) {
    if (opacity === value) return
    opacity = value
    layer.style.opacity = value === 1 ? '' : String(value)
  }
  let selecting = false,
    drag = null,
    w = 0,
    h = 0,
    captionHeight = 0,
    gesture = false
  let lastTap = '',
    hitId = '',
    reading,
    settling = 0,
    choice,
    lastDirection = ''
  const stack = []
  let scene = null
  let arriving = null
  const activeScore = () => layer.querySelector?.('.field-node.is-near .ms-score[data-spot]')
  function actualView(last, previous) {
    const prior = scene
    const narrating = world.narration && !mode && !selecting
    scene = selecting || narrating ? null : storyFrame(world, mode, w, h, prior, last, captionHeight)
    if (scene || prior) onStory?.(scene)
    if (narrating) {
      // MotionScore fits the lettering independently of the layout box.
      // Read only its inline pixel size, never measure a moving element.
      const spot = world.simpleMotion && activeScore()
      const size = spot && spot.dataset?.spot === world.activeId && spot.dataset?.contrast == null
        ? spot.style?.getPropertyValue?.('--size') : null
      const typeSize = size?.endsWith('px') ? Number(size.slice(0, -2)) : null
      // Existing destinations keep their own framing on a return. A newly
      // published speaker point may already be waiting for its first turn.
      const visit = previous && world.simpleMotion && (world.revision < previous.revision ||
        (previous.activeId !== world.activeId && previous.byId.has(world.activeId) &&
          previous.speakerId !== world.activeId))
      return narrationView(world, w, h, visit ? null : last, previous?.activeId, typeSize)
    }
    // Keep the real map underneath the gestures. A dense fit can reserve
    // room beside it for a directory without reflowing any public object.
    if (!scene && mode?.fit && mode.overview !== 'complete' && world.engineVersion === 2) {
      const bounds = overviewBounds?.(world, w, h)
      if (bounds) return frameView(bounds, w, h, 1, Infinity)
    }
    return scene?.view || resolveFieldView(world, mode, w, h, prior ? null : last, false)
  }
  function renderDetails(k, settled, landing = false) {
    const focusId = selectedFieldId(world, mode)
    if (!settled) showReadingMargin(layer, null)
    // Reopen the surrounding map before a pan, an overview or a new flight.
    if (!settled && layer.dataset.readingVisit != null) delete layer.dataset.readingVisit
    const page = settled && !mode && !selecting && world.narration && !world.bridge &&
      !world.previewFocus && (soloPage(world.byId.get(focusId)) || soloName(world))
    if (page) layer.dataset.readingPage = ''
    else if (layer.dataset.readingPage != null) delete layer.dataset.readingPage
    reading = readingLevel(k, w, h, reading, mode?.fit)
    // During a flight transform the whole sheet. Changing an inherited
    // variable on every frame repaints every SVG outline and connector,
    // including hundreds outside the camera. Re-ink at the destination.
    if (!settled && !landing && layer.dataset.bridge == null) return
    layer.style.setProperty('--read-scale', 1 / k)
    layer.dataset.reading = 'detail'
    const plan = readingPlan(world, cam, k, w, h)
    const focus = world.byId.get(focusId)
    const owner = focus && world.byId.get(focus.owner)
    const remote = !mode && focus?.composition && owner && !insideFrame(owner, cam, w, h, 0.98)
    // Only an authored presentation may supply its own layout. The live
    // stage, replay and projector always share the same world positions.
    const lens =
      settled && !selecting
        ? scene?.reading || (mode?.fit ? overviewLayout?.(world, w, h, mode) : null)
        : null
    applyBridge(layer, plan, lens, cam, k, w, h)
    // A settled visit to one claim can leave half the next line beside the
    // caption lane. Keep complete neighbours and their connecting ink. An
    // exact crop, a guided tour and part inspection retain their own framing.
    if (settled || landing) {
      const crop = landing ? target : cam
      const cropScale = landing ? continuousScale(target, w, h) : k
      const visit = settled && !selecting && !scene && !lens && mode?.focusId && !mode.tour &&
        !mode.partEvent && !mode.anchor && focus && !focus.poster
      if (visit) layer.dataset.readingVisit = ''
      else if (layer.dataset.readingVisit != null) delete layer.dataset.readingVisit
      if (!mode && !selecting) layer.dataset.following = ''
      else delete layer.dataset.following
      const cropped = new Set()
      for (const el of layer.querySelectorAll('.field-node, [data-caption]')) {
        const node = el.dataset.id ? world.byId.get(el.dataset.id) : world.wires[el.dataset.wire]?.caption
        const clipped = !!(
          !lens &&
          (!mode || scene || visit) &&
          node &&
          node.id !== focusId &&
          (scene
            ? (node.owner && node.owner !== focus?.owner) || !inStoryMap(node, scene, crop, cropScale, w, h)
            : !insideFrame(node, crop, w, h, 1))
        )
        el.toggleAttribute('data-edge', clipped)
        if (clipped && el.dataset.id) cropped.add(el.dataset.id)
      }
      if (settled) showReadingMargin(layer,
        !mode && !selecting && !scene && !lens && !page && layer.querySelector?.('.reading-margin')
          ? readingMargin(world, crop, cropScale, w, h, cropped) : null)
      // In captioned follow mode even a single hidden card can leave a
      // visible dot attached to empty paper. The direction label still
      // points to the parent. Pan and overview restore the entire graph.
      for (const el of layer.querySelectorAll('[data-path], [data-caption]')) {
        const edge = world.wires[el.dataset.path ?? el.dataset.wire]
        if (!edge) continue
        const detached = cropped.has(edge.from) || cropped.has(edge.to)
        if (el.dataset.path != null || detached) el.toggleAttribute('data-edge', detached)
      }
    }
    layer.dataset.context = lens ? 'pair' : remote ? 'remote' : 'near'
    if (!settled) return
    const direction = scene?.reading ? '' : directionCue(world, mode, cam, w, h)
    if (direction !== lastDirection) onDirection?.(direction)
    lastDirection = direction
    if (!onSettled || selecting || world.previewFocus) return
    const visibleIds = [...plan.states.keys()].filter(
      (id) => !scene || lens || inStoryMap(world.byId.get(id), scene, cam, k, w, h, true),
    )
    // A pending camera or newer revision cancels this callback. No stale
    // image requests for every intermediate frame of a flight across the map.
    settling = requestAnimationFrame(() =>
      onSettled({ visibleIds, focusId, width: w, height: h, view: cam, mode, graphRevision: world.revision }),
    )
  }
  function paint(now) {
    raf = 0
    // On a long follow move, consuming a missed redraw in one paint can
    // jump across several lines. Allow up to 110 ms of camera slack and
    // recover at 10% above normal pace. Captions use their own clock.
    // User moves and a tab returning from suspension stay on wall time.
    const step = Math.max(0, now - lastPaint)
    // Keep the first pose, landing and every manual input. Only the
    // in-between automatic camera redraws share the 30 Hz budget.
    if (duration && !mode && step > 0 && step < 32 &&
        now - start - slip < duration && economyMode()) {
      raf = requestAnimationFrame(paint)
      return
    }
    lastPaint = Math.max(now, lastPaint)
    if (duration && !mode && step <= 200)
      slip = Math.min(110, Math.max(0, slip - step * 0.1) + Math.max(0, step - 34))
    else slip = 0
    const f = duration ? Math.max(0, Math.min(1, (lastPaint - start - slip) / duration)) : 1
    const landing = transfer && !transfer.arrived && f >= 0.5
    if (landing) {
      transfer.arrived = true
      if (transfer.picture) layer.dataset.transfer = 'landing'
    }
    if (transfer && f < 1) {
      const floor = transfer.floor || 0
      if (f < 0.48) {
        const p = f / 0.48
        cam = interpolateCamera(source, transfer.exit, p, false)
        setOpacity(initialOpacity + (floor - initialOpacity) * p * p * (3 - 2 * p))
      } else if (f < 0.52) {
        setOpacity(floor)
        // A tap or a slice taken between visible frames still addresses a
        // real branch, never an unrelated point halfway across the board.
        cam = transfer.arrived ? transfer.entry : transfer.exit
      } else {
        const p = (f - 0.52) / 0.48
        cam = interpolateCamera(transfer.entry, target, p, false)
        setOpacity(floor + (1 - floor) * p * p * (3 - 2 * p))
      }
    } else {
      cam =
        f >= 1
          ? target
          : fork
            ? f <= 0.5
              ? interpolateCamera(source, fork, Math.min(1, f / 0.41), false)
              : interpolateCamera(fork, target, Math.max(0, (f - 0.59) / 0.41), false)
          : !mode && root.dataset?.simpleMotion
            ? interpolateCamera(source, target, f, false)
          : !mode || mode.tour
            ? sceneFlight(source, target, f, w, h, route)
            : interpolateCamera(source, target, f)
      if (margin && f < 1) cam.k *= 1 - margin * Math.sin(Math.PI * f)
      setOpacity(f >= 1 ? 1 : initialOpacity + (1 - initialOpacity) * Math.min(1, f * duration / 160))
    }
    const k = continuousScale(cam, w, h)
    const x = w / 2 - cam.x * k,
      y = h / 2 - cam.y * k
    layer.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) scale(' + k + ')'
    if (world.engineVersion === 2 && (!transfer || transfer.arrived)) renderDetails(k, f >= 1, landing && f < 1)
    if (f >= 1 && transfer) {
      if (transfer.picture) onDeparture?.(null)
      transfer = null
      delete layer.dataset.transfer
    }
    if (!['plain', 'paper', 'halo'].includes(root.dataset?.texture)) {
      const step = 42 * k * 2 ** Math.floor(Math.log2(1 / k))
      root.style.backgroundPosition = x + 'px ' + y + 'px'
      root.style.backgroundSize = step + 'px ' + step + 'px'
    }
    onCamera?.({
      world,
      ...(!mode && !selecting && world.previewFocus ? { focusId: world.previewFocus } : {}),
      view: cam,
      mode,
      width: w,
      height: h,
      captionHeight,
      scale: k,
      scene,
      // Until the midpoint the outgoing text still uses screen-space
      // reading rows. Its invisible map has different bounds.
      departingReading: !!(transfer?.fromReading && !transfer.arrived),
      // Only the final, directed leg of a follow pan can share its last
      // moments with a pen stroke. Pass geometry, never a copy of old ink.
      inkArrival: world.simpleMotion && !mode && !selecting && !scene &&
        f < 1 && f >= (transfer ? .8 : fork ? .63 : .22) && duration * (1 - f) <= 400
        ? { view: target, scale: continuousScale(target, w, h) }
        : undefined,
      settled: f >= 1,
    })
    if (f < 1) raf = requestAnimationFrame(paint)
    else outgoingId = undefined
  }
  function go(to, animated = true, previousId, prior) {
    cancelAnimationFrame(raf)
    cancelAnimationFrame(settling)
    lastPaint = start = performance.now()
    slip = 0
    target = to
    source = cam || target
    const d = Math.hypot(source.x - to.x, source.y - to.y)
    const moved = d > 0.05 || Math.abs(source.k - to.k) > 0.0001
    const active = world?.byId.get(world.activeId)
    const explicitReturn = !mode && (active?.collection || active?.revisit)
    // A removed object is no longer a departure point. Even a short pan
    // from its old coordinates can begin over blank or unrelated content.
    const removed = !mode && previousId && world.engineVersion === 2 && !liveId(world, previousId)
    duration =
      motion &&
      animated &&
      !removed &&
      cam &&
      moved &&
      !scene?.reading &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches
        ? Math.min(
            explicitReturn ? 880 : world.engineVersion === 2 ? 1100 : 1350,
            (world.engineVersion === 2 ? 310 : 490) + d * 0.38 + Math.abs(Math.log(to.k / source.k)) * 160,
          )
        : 0
    initialOpacity = opacity
    if (transfer?.picture) onDeparture?.(null)
    const narrating = world.narration && !mode && !selecting
    const simple = !mode && !!root.dataset?.simpleMotion
    if (duration && simple) {
      // Direct tracking near the current point. Far jumps reuse the brief
      // handoff below rather than zooming through unrelated topics.
      duration = Math.min(620, 200 + 0.41 * d * continuousScale(to, w, h))
    } else if (duration && narrating) {
      const distance = Math.hypot((source.x - to.x) / w, (source.y - to.y) / h) *
        Math.min(continuousScale(source, w, h), continuousScale(to, w, h))
      duration = Math.min(1280, 365 + 490 * Math.sqrt(distance) + 190 * Math.abs(Math.log(to.k / source.k)))
    }
    fork = duration && !mode && !scene && !prior?.reading && world.engineVersion === 2 && previousId
      ? sharedBranchView(world, previousId, w, h) : null
    // A remote common ancestor would turn a short move between two
    // visible notes into two long flights away from the reading lane.
    if (fork && simple && narrating && world.simpleMotion && !explicitReturn && !world.bridge &&
        !world.previewFocus && active?.kind === 'note' && !active.poster && !soloPage(active)) {
      const before = world.byId.get(previousId)
      if (before?.kind === 'note' && insideFrame(before, source, w, h, 1) &&
          insideFrame(before, to, w, h) && !insideFrame(before, fork, w, h, 1)) fork = null
    }
    if (fork) duration = Math.max(duration, 760)
    const outgoing = duration && !fork && simple && narrating && !scene && !prior?.reading &&
      previousId && world.engineVersion === 2 && world.byId.get(liveId(world, previousId))
    outgoingId = outgoing?.id
    const inkMargin = outgoing && outgoing !== active
      ? readingPanMargin(outgoing, active, source, to, w, h) : 0
    transfer =
      duration && !fork && !mode && (!narrating || simple) && world.engineVersion === 2 && previousId && (transfer || previousId !== world.activeId)
        ? distantTransfer(source, to, w, h, layer.dataset.lens === 'story' && !scene?.reading, active, inkMargin === Infinity)
        : null
    route = duration && previousId && !transfer ? branchRoute(world, previousId, mode?.focusId) : null
    margin = duration && !mode && !scene && !prior?.reading && previousId && !fork && !transfer
      ? Math.max(inkMargin, panMargin(world, source, to, w, h, simple, route)) : 0
    if (transfer) {
      layer.dataset.transfer = ''
      // A live speaker can go straight from one public point to another.
      // Keep the outgoing ink legible until the incoming crop is ready.
      // Both views resolve against the current world, with no cloned text or
      // imagery that could survive a revocation. Detailed scenes keep their
      // short fade across unrelated artwork.
      if (simple && active && liveId(world, previousId)) transfer.floor = 0.84
      if (outgoing && active) {
        if (!insideFrame(outgoing, transfer.exit, w, h, 1)) transfer.exit = source
        if (!insideFrame(active, transfer.entry, w, h, 1)) transfer.entry = to
      }
      duration = transfer.floor ? 300 : 420
      // In a split view the illustration is outside the moving layer.
      // Keep just its slot while the two text layouts trade places. The
      // renderer must resolve its contents from the *current* public graph.
      if (!scene && prior?.story && prior.id === previousId &&
          world.stories?.get(previousId)?.key === prior.story.key) {
        transfer.picture = true
        onDeparture?.({ id: prior.id, key: prior.story.key, gutter: prior.gutter, side: prior.side })
      }
    } else {
      delete layer.dataset.transfer
    }
    if (duration && !mode && !transfer && !simple) {
      const mid = sceneFlight(source, to, 0.5, w, h, route)
      const zoom = Math.log(Math.max(source.k, to.k) / mid.k)
      // A long return needs time to reveal the shared route. Do not make
      // adjacent moves wait, or queue old frames behind a new destination.
      duration = Math.max(duration, Math.min(1650, 720 * zoom))
    }
    if (duration && !transfer) {
      for (const el of layer.querySelectorAll('[data-edge]')) el.removeAttribute('data-edge')
    }
    // Start the new point's lettering in the last stretch of a flight.
    // Remember that physical element, so manual zoom, a return or a cue
    // cannot hide an already legible sentence for a second entrance.
    const spot = narrating && activeScore()
    if (arriving !== spot) {
      if (arriving) arriving.dataset.inked = ''
      arriving = spot || null
      if (arriving) arriving.style.setProperty('--flight', Math.round(Math.max(0, duration * .68 - 210)) + 'ms')
    }
    paint(start)
  }
  function stopSelect(resume = true) {
    selecting = false
    drag = null
    selection.hidden = true
    root.classList.remove('weaving-box')
    onSelect(false)
    if (resume && world?.engineVersion === 2) go(actualView())
  }
  function overviewFocus(view) {
    if (!interactive || !mode?.fit || selecting || view !== mode) return
    const back = stack.at(-1)?.view
    if (back?.focusId && !back.tour && !back.temporary) return back.focusId
  }
  function remember() {
    const focusId = world.previewFrom || world.activeId
    const view =
      mode ||
      (world.engineVersion === 2 && world.byId.has(focusId) ? { focusId } : { ...cam })
    stack.push({ view, choice })
    if (stack.length > 32) stack.shift()
  }
  function commit(next, animate = true, save = false, savedChoice) {
    if (!world) return
    if (save) remember()
    const preferred = mode?.anchor?.primaryId || mode?.focusId
    const previousId = next?.tour ? selectedFieldId(world, mode) : null
    mode = validateFieldView(world, next)
    choice =
      world.engineVersion === 2 && mode?.region
        ? savedChoice !== undefined
          ? savedChoice
          : anchorForRegion(world, mode.region, preferred)
        : undefined
    gesture = false
    if (selecting) stopSelect(false)
    const to = actualView()
    go(to, animate, previousId)
    onChange(mode)
  }
  function back() {
    if (selecting) {
      stopSelect()
      return true
    }
    if (!stack.length && (!mode || mode.fit)) return false
    const last = stack.pop()
    commit(last?.view || { fit: true }, true, false, last?.choice)
    return true
  }
  function followContent(id) {
    const anchor = mode?.anchor || choice
    if (!anchor) return false
    const next = anchor.ids.includes(id) ? { ...anchor, primaryId: id } : anchor
    commit({ anchor: next }, true, true)
    return true
  }
  function fixRegion() {
    if (!mode?.anchor) return false
    const region = fieldViewport(cam, w, h)
    region.w *= 0.96
    region.h *= 0.96
    commit({ region }, false, true, mode.anchor)
    return true
  }
  function focus(id, play = false) {
    if (!world?.byId.has(id)) return
    if (play && world.engineVersion === 2) {
      onAudio?.(id)
      return
    }
    if (
      choice?.ids.includes(id) ||
      (mode?.anchor && mode.anchor.primaryId !== id && mode.anchor.ids.includes(id))
    ) {
      followContent(id)
      onFocus?.(id)
      return
    }
    if (mode?.focusId !== id || mode?.tour) commit({ focusId: id }, true, true)
    onFocus?.(id)
    if (play) onAudio?.(id)
  }
  function change(v) {
    if (!gesture) remember()
    commit(v, false)
    gesture = true
  }
  function tap(pt) {
    if (scene?.reading && !hitId) return
    if (scene && !inStoryMap(pt, scene, cam, continuousScale(cam, w, h), w, h, true)) return
    const hit =
      world.byId.get(hitId) ||
      world.nodes.findLast((n) => Math.abs(n.x - pt.x) <= n.w / 2 && Math.abs(n.y - pt.y) <= n.h / 2)
    // A tap on empty paper cannot open a clipped, hidden neighbour via
    // the world-coordinate fallback. A drag immediately restores it.
    if (hit && (layer.dataset.readingVisit == null || hit.id === mode?.focusId || insideFrame(hit, cam, w, h, 1)))
      focus(hit.id, lastTap === hit.id)
    lastTap = ''
    hitId = ''
  }
  function resize() {
    const lane = root.clientHeight - bounds.clientHeight
    if (w === bounds.clientWidth && h === bounds.clientHeight && lane === captionHeight) return
    w = bounds.clientWidth
    h = bounds.clientHeight
    captionHeight = lane
    if (world && w && h) go(actualView(), false)
  }
  const preference = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
  function settleMotion() {
    // A change in system preferences can arrive halfway through a transfer,
    // without an accompanying render, resize or new speech event.
    if (preference.matches && raf && target) go(target, false)
  }
  preference?.addEventListener?.('change', settleMotion)
  const observe = new ResizeObserver(resize)
  observe.observe(root)
  if (bounds !== root) observe.observe(bounds)
  resize()
  const xy = (e) => {
    const r = root.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const worldPoint = (q) => ({
    x: cam.x + (q.x - w / 2) / continuousScale(cam, w, h),
    y: cam.y + (q.y - h / 2) / continuousScale(cam, w, h),
  })
  function begin() {
    if (!interactive) return
    if (transfer?.picture) onDeparture?.(null)
    transfer = null
    setOpacity(1)
    delete layer.dataset.transfer
    selecting = true
    if (scene) {
      scene = null
      onStory?.(null)
    }
    cancelAnimationFrame(settling)
    if (world?.engineVersion === 2) cancelAnimationFrame(raf)
    root.classList.add('weaving-box')
    onSelect(true)
    if (cam && (layer.dataset.bridge != null || layer.dataset.readingVisit != null))
      renderDetails(continuousScale(cam, w, h), true)
  }
  function capture(e) {
    if (e.type === 'pointerdown' && !selecting) {
      const guide = e.target.closest('[data-guide]')
      if (guide) {
        e.stopImmediatePropagation()
        return
      }
    }
    if (e.type === 'pointerdown' && !drag) {
      gesture = false
      hitId = e.target.closest('.field-node')?.dataset.id || ''
      lastTap = e.target.closest('[data-sound]')?.dataset.sound || ''
      if (!selecting && !e.shiftKey) return
      if (e.button > 0 || !cam) return
      begin()
      cancelAnimationFrame(raf)
      drag = { point: xy(e), pointer: e.pointerId }
      root.setPointerCapture(e.pointerId)
    }
    if (!drag) return
    e.stopImmediatePropagation()
    if (e.pointerId !== drag.pointer) return
    e.preventDefault()
    if (e.type === 'pointermove') {
      const v = frameBox(drag.point, xy(e))
      selection.hidden = false
      Object.assign(selection.style, {
        left: v.x - v.w / 2 + 'px',
        top: v.y - v.h / 2 + 'px',
        width: v.w + 'px',
        height: v.h + 'px',
      })
    }
    if (e.type === 'pointerup') {
      const a = drag.point,
        b = xy(e)
      const region = frameBox(worldPoint(a), worldPoint(b))
      if (Math.abs(a.x - b.x) > 12 && Math.abs(a.y - b.y) > 12) commit({ region }, true, true)
      else stopSelect()
    } else if (e.type === 'pointercancel' || e.type === 'lostpointercapture') stopSelect()
  }
  function wheel(e) {
    if (selecting) {
      e.stopImmediatePropagation()
      e.preventDefault()
    }
  }
  const names = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture']
  if (interactive) {
    for (const n of names) root.addEventListener(n, capture, true)
    root.addEventListener('wheel', wheel, { passive: false, capture: true })
  }
  const detach = interactive ? bindContinuousGestures(root, () => cam, change, tap) : null
  return {
    update(next, view = null, animated, splitFocus) {
      motion = animated !== false
      const changed = world !== next
      const own = interactive && mode === view
      if (!changed && mode === view && raf && !motion) return go(target, false)
      if (!changed && own) return
      // Different sections have independent coordinate systems. The first
      // section is also the original unsplit map. Keep its manual history
      // when the first extra section becomes available.
      const crossed = !!world && (world.sessionSection ?? 0) !== (next.sessionSection ?? 0)
      // Only the local host can supply a checked automatic page split.
      // Keep one verified point, never coordinates or a previous page stack.
      const returning = crossed && splitFocus && view?.fit && mode !== view &&
        world.engineVersion === 2 && next.engineVersion === 2 && next.revision >= world.revision &&
        overviewFocus(mode) === splitFocus && world.byId.has(splitFocus) && next.byId.has(splitFocus)
      const last = crossed ? null : world,
        oldMode = mode
      if (crossed) {
        if (selecting) stopSelect(false)
        gesture = false
        lastTap = hitId = ''
        if (scene) onStory?.(null)
        scene = null
      }
      world = next
      const modern = world.engineVersion === 2
      if (last?.engineVersion !== world.engineVersion || world.revision < last?.revision) {
        stack.length = 0
        if (returning) stack.push({ view: { focusId: splitFocus } })
        reading = undefined
        choice = undefined
        if (lastDirection) onDirection?.('')
        lastDirection = ''
      }
      mode = validateFieldView(world, crossed && oldMode === view ? null : view)
      if (modern) {
        // Clean every saved target now: an ID later reused in a different
        // context must not revive a withdrawn selection through Escape.
        const clean = (anchor) => anchor && (validateFieldView(world, { anchor }).anchor || null)
        if (changed) {
          for (const entry of stack) {
            entry.view = validateFieldView(world, entry.view)
            entry.choice = clean(entry.choice)
          }
          if (lastDirection) onDirection?.('')
          lastDirection = ''
        }
        choice = !mode?.region
          ? undefined
          : choice !== undefined && oldMode?.region === mode.region
            ? clean(choice)
            : anchorForRegion(world, mode.region)
        if (interactive && mode !== view) onChange(mode)
        if (selecting && cam) {
          go(cam, false)
          return
        }
      }
      if (!w || !h) return
      const following = changed && oldMode === null && mode === null && last
      const held = following && raf && cam && motion && modern && world.narration &&
        last.narration && root.dataset?.simpleMotion && outgoingId && world.revision >= last.revision
        ? interruptedSource(last, world, outgoingId, transfer, cam, w, h) : null
      if (held) cam = held.view
      // A growing section can move the last card before the handoff.
      // Keep it under the reader's eyes on the first frame of a narrated
      // flight. Manual and overview views never rebase.
      if (following && cam && !raf && (last.activeId === world.activeId || world.narration) &&
          world.revision >= last.revision) {
        const prior = last.byId.get(last.activeId)
        const point = world.byId.get(last.activeId)
        if (prior && point && (prior.x !== point.x || prior.y !== point.y)) {
          cam = { ...cam, x: cam.x + (point.x - prior.x), y: cam.y + (point.y - prior.y) }
          target = cam
        }
      }
      const prior = scene
      const v = actualView(following ? target : null, following ? last : null)
      if (!changed && mode === oldMode) return
      // Unrelated speech events can arrive many times in one flight. Keep
      // travelling on the original clock if the actual destination is stable.
      if (
        !held && (following || mode?.tour) &&
        raf &&
        target &&
        v.x === target.x &&
        v.y === target.y &&
        v.k === target.k &&
        motion
      )
        return
      const withdrawn = modern && mode !== view && mode?.fit
      // While fit is locked, include arriving material on its first frame.
      const sameMap = mode?.fit && oldMode?.fit
      // The preview already covers this move. Place the incoming cards
      // before it starts fading so a previously hidden scene stays hidden.
      const covered = following && root.querySelector?.('[data-covering-move]')
      // A bare opening has no point to follow. Once the first real item
      // replaces it, frame the new item immediately. Its own drawing still
      // plays. A cover, preview, previous selection or manual view retains
      // the normal handoff.
      const firstItem =
        following && modern && last.engineVersion === 2 && !last.activeId &&
        !last.previewFocus && !world.previewFocus && world.revision >= last.revision &&
        last.nodes.length === 1 && last.nodes[0].opening && !last.nodes[0].image &&
        !last.nodes[0].performance && !world.byId.has('root') && world.byId.has(world.activeId)
      go(
        v,
        !!last &&
          !firstItem &&
          !covered &&
          !withdrawn &&
          !sameMap &&
          (!mode || !!(mode.fit || mode.region || mode.focusId || mode.anchor)),
        following ? held?.id || last.activeId : mode?.tour && last ? selectedFieldId(last, oldMode) : null,
        following && world.revision >= last.revision ? prior : null,
      )
    },
    zoom(factor) {
      change(zoomContinuous(cam, w, h, { x: w / 2, y: h / 2 }, factor))
    },
    select() {
      if (selecting) stopSelect()
      else begin()
    },
    // Both choices retain the exact same graph and the same return
    // destination. Only the explicit fit preference crosses the channel.
    switchOverview() {
      if (!interactive || !mode?.fit || world?.engineVersion !== 2) return
      commit(mode.overview === 'complete' ? { fit: true } : { fit: true, overview: 'complete' }, false)
    },
    fit() {
      if (world.engineVersion !== 2) stack.length = 0
      commit({ fit: true }, true, world.engineVersion === 2 && !mode?.fit)
    },
    fitDuringReview() {
      // Only leave live follow. An existing selection, a tour, a manual
      // camera or an unfinished gesture belongs to the presenter.
      if (!interactive || mode || drag || gesture || selecting || !world?.narration ||
          world.engineVersion !== 2 || world.bridge || world.previewFocus ||
          world.nodes.filter(n => n.kind === 'note').length < 3) return
      commit({ fit: true }, true, true)
      return mode
    },
    follow() {
      stack.length = 0
      commit(null)
    },
    tourTo(id) {
      if (!interactive || !world || (id != null && !world.byId.has(id))) return null
      // One history entry for the entire tour, not one for each camera cut.
      if (id == null && mode?.tour && stack.at(-1)?.view?.fit) stack.pop()
      commit(id == null ? { fit: true } : { focusId: id, tour: true }, true, id != null && !mode?.tour)
      return mode
    },
    back,
    focus,
    followContent,
    overviewFocus,
    fixRegion,
    get current() {
      const canBack = !!stack.length || !!(mode && !mode.fit)
      const back = stack.at(-1)?.view
      const backFocus = back?.anchor?.primaryId || back?.focusId
      return { world, view: cam, mode, selecting, choice, reading, canBack, backFocus, width: w, height: h }
    },
    destroy() {
      setOpacity(1)
      delete layer.dataset.transfer
      detach?.()
      observe.disconnect()
      preference?.removeEventListener?.('change', settleMotion)
      cancelAnimationFrame(raf)
      cancelAnimationFrame(settling)
      for (const n of names) root.removeEventListener(n, capture, true)
      root.removeEventListener('wheel', wheel, true)
    },
  }
}
