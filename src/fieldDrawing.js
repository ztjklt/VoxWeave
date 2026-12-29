import { inStoryMap } from './storyFrame.js'
import { paintArtwork } from './brushArt.js'
import { localPrints } from './inkArt.js'
import { arrivalGuard } from './fieldArrival.js'

// Artwork follows the settled local view. Do not start a drawing while it
// is still offscreen, or replay it on every transcript or camera revision.
const slots = '.field-print, .field-art, .reaction, .field-series, .field-comparison, .field-percent'
const keyOf = (art) =>
  art.dataset.event ||
  art.getAttribute('src') ||
  (art.dataset.motif && art.dataset.motif + ':' + (art.dataset.motifVariant || '')) ||
  art.querySelector('.field-print-symbol')?.getAttribute('class') ||
  art.getAttribute('class')

export function drawingInView(n, { view, width, height, scale, scene }) {
  if (scene?.reading) return scene.reading.boxes.some((box) => box.id === n.id)
  if (scene) return inStoryMap(n, scene, view, scale, width, height, true)
  // The whole node can be wider than the physical display. Use its centre
  // and a little grace at the edge for a neighbouring panel.
  return (
    Math.abs(n.x - view.x) * scale < width / 2 + n.w * scale * 0.18 &&
    Math.abs(n.y - view.y) * scale < height / 2 + n.h * scale * 0.18
  )
}

export function observeDrawing(root, layer, mode = 'classic') {
  const actor = mode === 'simple' || mode === 'lines'
    ? observeTalk(root, layer, mode === 'simple')
    : observeClassic(root, layer)
  const guard = arrivalGuard(layer)
  return {
    ...actor,
    camera(info) {
      guard(info)
      actor.camera(info)
    },
    stop() {
      guard()
      actor.stop()
    },
  }
}

function observeClassic(root, layer) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  const slotsByNode = new Map()
  let last, camera
  function stop(slot) {
    clearTimeout(slot.timer)
    slot.disposeBrush?.()
    slot.disposeBrush = null
    slot.art.removeEventListener('load', slot.ready)
    slot.art.removeEventListener('error', slot.ready)
    delete slot.el.dataset.drawing
  }
  function finishAll() {
    for (const slot of slotsByNode.values()) if (slot.el.dataset.drawing) stop(slot)
  }
  function reveal(slot, delay) {
    const { el, art } = slot
    if (art.tagName === 'IMG' && !art.complete) return
    if (art.tagName === 'IMG' && !art.naturalWidth) return stop(slot)
    // The delay also ensures that replacing a loaded picture in place
    // restarts its brush animation even if React reused the same <img>.
    el.dataset.drawing = 'queued'
    slot.timer = setTimeout(() => {
      if (!el.isConnected || !layer.contains(el)) return stop(slot)
      if (!camera?.settled || !visibleNode(slot)) {
        el.dataset.drawing = 'wait'
        return
      }
      for (const stroke of art.querySelectorAll(
        '.field-print-symbol :is(path, line, circle, rect, polygon, polyline)',
      ))
        stroke.setAttribute('pathLength', '1')
      el.dataset.drawing = 'play'
      if (art.tagName === 'IMG') slot.disposeBrush = paintArtwork(art)
      slot.timer = setTimeout(() => stop(slot), 2400)
    }, delay)
  }
  function scan() {
    for (const [el, slot] of slotsByNode) {
      if (!layer.contains(el)) {
        stop(slot)
        slotsByNode.delete(el)
      }
    }
    for (const el of layer.querySelectorAll('.field-node')) {
      // A chart and a supplied image may share the same panel. A newly
      // supplied picture must still be detected after the chart was seen.
      const art = el.querySelector('.field-art') || el.querySelector(slots)
      const prior = slotsByNode.get(el)
      if (!art) {
        if (prior) stop(prior)
        slotsByNode.delete(el)
        continue
      }
      const key = keyOf(art)
      if (prior?.key === key && prior.art === art) continue
      if (prior) stop(prior)
      const slot = { el, art, key, ready: () => settle() }
      slotsByNode.set(el, slot)
      el.dataset.drawing = 'wait'
      if (art.tagName === 'IMG' && !art.complete) {
        art.addEventListener('load', slot.ready, { once: true })
        art.addEventListener('error', slot.ready, { once: true })
      }
    }
  }
  function visibleNode(slot) {
    const node = camera.world.byId.get(slot.el.dataset.id)
    return node && drawingInView(node, camera) && slot.art.getClientRects().length ? node : null
  }
  function settle() {
    if (!camera) return
    const { mode, world, settled } = camera
    // Show the complete painting in overview, manual crops and static
    // mode. Selecting a point or a tour stop can still introduce new art.
    if (root.dataset.motion !== 'true' || reduce.matches || (mode && !mode.focusId && !mode.tour))
      return finishAll()
    if (!settled) return
    const focus = world.byId.get(mode?.focusId || world.activeId)
    const drawing = []
    for (const slot of slotsByNode.values()) {
      if (slot.el.dataset.drawing !== 'wait') continue
      const node = visibleNode(slot)
      if (!node) continue
      slot.rank = node === focus ? 0 : node.inside && node.inside === focus?.inside ? 1 : 2
      drawing.push(slot)
    }
    drawing.sort((a, b) => a.rank - b.rank)
    drawing.forEach((slot, i) => reveal(slot, 40 + Math.min(i, 3) * 160))
  }
  const changed = () => {
    if (reduce.matches) finishAll()
  }
  reduce.addEventListener('change', changed)
  return {
    finishAll,
    camera(info) {
      camera = info
      if (last !== info.world) {
        last = info.world
        scan()
      }
      if (info.settled || info.mode) settle()
    },
    stop() {
      reduce.removeEventListener('change', changed)
      finishAll()
      slotsByNode.clear()
      camera = last = null
    },
  }
}

// The same path can acquire a different route as its neighbours grow. Only
// the relationship itself (including a revised label) is an entrance.
const relationKey = (e) => JSON.stringify([e.kind, e.from, e.to, e.label || '', e.version ?? ''])
const edgeMs = 570
const inkMs = 550
let maskCount = 0

// Reveal the actual SVG group through a solid mask. Never replace a dashed
// reference line, its endpoints or a directional marker with a solid line.
function traceEdge(el, edge) {
  const svg = el.ownerSVGElement
  const doc = el.ownerDocument
  if (!svg || !doc || !edge.d) return
  const ns = 'http://www.w3.org/2000/svg'
  const mask = doc.createElementNS(ns, 'mask')
  mask.id = 'talk-stroke-' + ++maskCount
  mask.setAttribute('maskUnits', 'userSpaceOnUse')
  const xs = edge.points.map((p) => p.x)
  const ys = edge.points.map((p) => p.y)
  for (const [name, value] of Object.entries({
    x: Math.min(...xs) - 30,
    y: Math.min(...ys) - 30,
    width: Math.max(...xs) - Math.min(...xs) + 60,
    height: Math.max(...ys) - Math.min(...ys) + 60,
  }))
    mask.setAttribute(name, value)
  const path = doc.createElementNS(ns, 'path')
  path.setAttribute('d', edge.d)
  path.setAttribute('pathLength', '1')
  path.setAttribute('stroke', 'white')
  path.setAttribute('stroke-width', '42')
  path.setAttribute('stroke-linejoin', 'round')
  path.setAttribute('fill', 'none')
  path.setAttribute('class', 'talk-stroke')
  path.style.setProperty('--trace-duration', edgeMs + 'ms')
  mask.append(path)
  svg.querySelector('defs').append(mask)
  el.style.setProperty('--trace-mask', 'url("#' + mask.id + '")')
  el.dataset.growing = 'play'
  return () => {
    mask.remove()
    el.style.removeProperty('--trace-mask')
  }
}

function sticker(el, node) {
  if (!el || !node || node.poster || node.mark || node.formula || node.variable) return
  // A photo, diagram or screenshot must remain readable even while a new
  // relationship draws. Only known illustrations may take the bitmap path.
  if (node.image) {
    if (!node.generated && !localPrints.has(node.image)) return
    return el.querySelector('img.field-art, img.album-original')
  }
  if (node.performance?.layout === 'map') return el.querySelector('canvas.motion-object[data-event]')
  return el.querySelector('.field-print, .reaction')
}

export function visibleRelation(edge, camera) {
  const { world, view, width, height, scale } = camera
  const a = world.byId.get(edge.from)
  const b = world.byId.get(edge.to)
  return !!(
    a &&
    b &&
    [a, b].every((n) =>
      (Math.abs(n.x - view.x) + n.w / 2) * scale <= width / 2 &&
      (Math.abs(n.y - view.y) + n.h / 2) * scale <= height / 2) &&
    edge.points?.length &&
    edge.points.every(
      (p) => Math.abs(p.x - view.x) * scale <= width / 2 && Math.abs(p.y - view.y) * scale <= height / 2,
    )
  )
}

// One current beat, never a backlog. Projection joins, restorations and
// manual navigation consume the current state without staging it again.
function observeTalk(root, layer, brushes) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const doc = root.ownerDocument
  const seen = new Set()
  const prints = new Map()
  let camera,
    prior,
    beat,
    deferred,
    lastChange = -Infinity
  const quiet = () =>
    root.dataset.motion !== 'true' ||
    root.dataset.frozen != null ||
    reduced.matches ||
    doc?.hidden ||
    camera.mode ||
    camera.world.previewFocus ||
    camera.scene?.reading ||
    layer.dataset.bridge != null ||
    root.classList.contains('weaving-box')
  function finishLine() {
    if (!beat?.line) return
    beat.disposeLine?.()
    delete beat.line.dataset.growing
    beat.line = null
  }
  function finishAll() {
    if (!beat) return
    clearTimeout(beat.timeout)
    clearTimeout(beat.timer)
    finishLine()
    beat.disposeBrush?.()
    if (beat.art) {
      if (beat.art.dataset.event) beat.art.dispatchEvent(new Event('subject-still'))
      delete beat.node.dataset.drawing
      delete beat.art.dataset.sketch
      beat.art.removeEventListener('load', paint)
      beat.art.removeEventListener('error', finishAll)
    }
    beat = null
  }
  function paint() {
    if (!beat) return
    finishLine()
    const { node, art } = beat
    if (
      !art ||
      !art.isConnected ||
      !camera.settled ||
      quiet() ||
      !camera.world.byId.has(beat.id) ||
      !drawingInView(camera.world.byId.get(beat.id), camera) ||
      !art.getClientRects().length
    )
      return finishAll()
    if (art.dataset.event) {
      art.dispatchEvent(new Event('subject-sketch'))
    } else if (art.tagName === 'IMG') {
      if (!art.complete) {
        art.addEventListener('load', paint, { once: true })
        art.addEventListener('error', finishAll, { once: true })
        beat.timer = setTimeout(finishAll, 220)
        return
      }
      clearTimeout(beat.timer)
      if (!art.naturalWidth) return finishAll()
      beat.disposeBrush = paintArtwork(art, 'field', 3.4)
      if (!beat.disposeBrush) return finishAll()
    } else {
      for (const stroke of art.querySelectorAll(
        '.field-print-symbol :is(path,line,circle,rect,polygon,polyline)',
      ))
        stroke.setAttribute('pathLength', '1')
    }
    node.dataset.drawing = 'play'
    beat.timer = setTimeout(finishAll, inkMs)
  }
  function settle() {
    if (!beat || beat.running || !camera.settled) return
    beat.running = true
    if (
      beat.line &&
      beat.line.isConnected &&
      beat.line.dataset.edge == null &&
      visibleRelation(beat.edge, camera)
    ) {
      beat.disposeLine = traceEdge(beat.line, beat.edge)
      if (beat.disposeLine) {
        beat.timer = setTimeout(paint, edgeMs)
        return
      }
    }
    paint()
  }
  function scan(world) {
    const id = world.activeId
    const focus = world.byId.get(id)
    const reset = !prior || world.revision < prior.revision
    if (reset) {
      seen.clear()
      prints.clear()
      deferred = null
    }
    // The planner can publish a point before releasing the camera from the
    // previous sentence. Reserve only that destination until the handoff.
    const next = world.speakerId
    const incoming =
      !reset && !quiet() && next && next !== id && world.byId.has(next)
        ? next === deferred?.id
          ? deferred
          : { id: next, keys: new Set(), added: !prior.byId.has(next) }
        : null
    const handoff = !!deferred && deferred.id === id
    const fresh = []
    for (const edge of world.wires) {
      const key = relationKey(edge)
      if (incoming && (edge.from === next || edge.to === next) && !seen.has(key)) incoming.keys.add(key)
      else if (
        edge.kind !== 'timeline' &&
        (edge.to === id || edge.from === id) &&
        (!seen.has(key) || (handoff && deferred.keys.has(key)))
      )
        fresh.push(edge)
      seen.add(key)
    }
    const el =
      brushes && focus && Array.from(layer.querySelectorAll('.field-node')).find((n) => n.dataset.id === id)
    const art = sticker(el, focus)
    const version = art && keyOf(art)
    const changed = id !== prior?.activeId
    const newPrint =
      art && version !== prints.get(id) && (!changed || !prior?.byId.has(id) || (handoff && deferred.added))
    deferred = incoming
    // Do not retain withdrawn picture data. Returning to any existing node
    // with a different focus is a visit, even if its artwork arrived late.
    for (const key of prints.keys()) if (!world.byId.has(key)) prints.delete(key)
    if (art) prints.set(id, version)
    const now = performance.now()
    const changedPart = newPrint && art.dataset.event
    const fast = (changed || changedPart) && now - lastChange < (changed ? edgeMs + inkMs : inkMs)
    if ((changed || changedPart) && !reset) lastChange = now
    prior = world
    if (beat) {
      const current = beat.line && world.wires.find((edge) => relationKey(edge) === beat.key)
      if (
        reset ||
        changed ||
        quiet() ||
        (beat.line && (!beat.line.isConnected || current?.d !== beat.edge.d)) ||
        (beat.art && (beat.art !== art || beat.version !== version))
      )
        finishAll()
      else return
    }
    if (reset || quiet() || !focus) return
    const draw = newPrint && !fast
    const edge =
      fresh.find((e) => e.to === id && e.kind === 'local') || fresh.find((e) => e.to === id) || fresh[0]
    const line = edge && layer.querySelector('[data-path="' + world.wires.indexOf(edge) + '"]')
    if (!line && !draw) return
    beat = { id, line, edge, key: edge && relationKey(edge), node: el, art: draw && art, version }
    if (line) line.dataset.growing = 'wait'
    if (draw) {
      el.dataset.drawing = 'wait'
      if (!art.dataset.event) art.dataset.sketch = ''
    }
    beat.timeout = setTimeout(finishAll, 3200)
  }
  const interrupt = () => finishAll()
  reduced.addEventListener('change', interrupt)
  doc?.addEventListener('visibilitychange', interrupt)
  return {
    camera(info) {
      camera = info
      if (info.world !== prior) scan(info.world)
      if (!beat) return
      if (quiet() || (beat.running && !info.settled)) return finishAll()
      settle()
    },
    finishAll,
    stop() {
      finishAll()
      reduced.removeEventListener('change', interrupt)
      doc?.removeEventListener('visibilitychange', interrupt)
      seen.clear()
      prints.clear()
      camera = prior = deferred = null
    },
  }
}
