import { strokeMillis } from './pen/drawing.js'
import { mapContourMillis } from './pen/mapContour.js'
import { inStoryMap } from './storyFrame.js'
import { paintArtwork } from './brushArt.js'
import { localPrints } from './inkArt.js'
import { arrivalGuard } from './fieldArrival.js'
import { economyMode, subscribePower } from './fieldPower.js'
import { textQuotation } from './motionScore.js'

// Artwork follows the settled local view. Do not start a drawing while it
// is still offscreen, or replay it on every transcript or camera revision.
const slots = '.field-print, .field-art, .reaction, .field-series, .field-comparison, .field-percent'
const keyOf = (art) =>
  art.dataset.event || art.dataset.pen ||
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
  // Finish the current effect before reducing work. The next new line
  // can still grow, but raster illustrations use their complete image.
  const unsubscribe = subscribePower(() => {
    if (economyMode()) actor.finishAll()
  })
  return {
    ...actor,
    camera(info) {
      guard(info)
      actor.camera(info)
    },
    stop() {
      unsubscribe()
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
      if (art.tagName === 'IMG' && economyMode()) continue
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
    if (root.dataset.motion !== 'true' || reduce.matches || root.ownerDocument?.hidden ||
        (mode && !mode.focusId && !mode.tour))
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
  root.ownerDocument?.addEventListener('visibilitychange', finishAll)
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
      root.ownerDocument?.removeEventListener('visibilitychange', finishAll)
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
const stickerMs = 440
const frameMs = 530
let maskCount = 0

// Reveal the actual SVG group through a solid mask. Never replace a dashed
// reference line, its endpoints or a directional marker with a solid line.
function traceEdge(el, edge, scale, focus, fast) {
  const svg = el.ownerSVGElement
  const doc = el.ownerDocument
  const defs = svg?.querySelector('defs')
  if (!defs || !doc || !edge.d) return
  const ns = 'http://www.w3.org/2000/svg'
  const mask = doc.createElementNS(ns, 'mask')
  mask.id = 'talk-stroke-' + ++maskCount
  mask.setAttribute('maskUnits', 'userSpaceOnUse')
  const xs = edge.points.map((p) => p.x)
  const ys = edge.points.map((p) => p.y)
  // Use the router's samples, without forcing an SVG layout at camera rest.
  let pixels = 0
  for (let i = 1; i < xs.length; i++)
    pixels += Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]) * scale
  // Reverse only the reveal and its temporary tip, never a real arrow.
  const directed = !!el.querySelector('[marker-end]')
  const reverse = edge.from === focus && !directed
  // A single solid local wire owns one visible writing point. InkLink,
  // dashed paths and arrowheads retain their original group reveal.
  const pen = !fast && !directed && edge.kind === 'local' && !economyMode()
  const spine = pen && pixels >= 64 && scale >= .4 && el.querySelector('[data-mind-spine]')
  const guide = spine?.parentNode && spine.getAttribute('d')
  // Let the moving pen use the whole branch interval, even for a
  // short connection. Keep the quick path and the latest-frame cutoff.
  // Travel a little further on a long, unhurried branch. Leave fast
  // speech, dashed links, reduced motion and the final cutoff alone.
  const duration = guide
    ? Math.min(730, Math.round(493 + .82 * pixels))
    : Math.min(edgeMs, Math.round(370 + pixels * 0.46))
  const lead = !guide && pen && pixels >= 140
    ? Math.min(52, Math.round((duration * 26) / pixels))
    : 0
  // A marker can extend behind a final short bend (8 by 4 stroke units,
  // up to 6 world pixels per unit). Cover even its back corners at rest.
  const pad = directed ? 56 : 30
  for (const [name, value] of Object.entries({
    x: Math.min(...xs) - pad,
    y: Math.min(...ys) - pad,
    width: Math.max(...xs) - Math.min(...xs) + 2 * pad,
    height: Math.max(...ys) - Math.min(...ys) + 2 * pad,
  }))
    mask.setAttribute(name, value)
  // A mask can only uncover existing ink. Never paint through a dash gap.
  function pass(d, width, delay) {
    const path = doc.createElementNS(ns, 'path')
    path.setAttribute('d', d)
    path.setAttribute('pathLength', '1')
    path.setAttribute('stroke', 'white')
    path.setAttribute('stroke-width', width)
    path.setAttribute('stroke-linecap', 'round')
    path.setAttribute('stroke-linejoin', 'round')
    path.setAttribute('fill', 'none')
    path.setAttribute('class', 'talk-stroke')
    path.style.setProperty('--trace-pressure', Math.min(width, 16) + 'px')
    path.style.setProperty('--trace-start', reverse ? '-1' : '1')
    path.style.setProperty('--trace-delay', delay + 'ms')
    path.style.setProperty('--trace-duration', duration - lead - 24 + 'ms')
    mask.append(path)
    return path
  }
  let tip
  if (guide) {
    // The real graphite spine (including its bends) is shared by the
    // aperture and the point. Keep one clock and leave 68ms for lift-off.
    const travel = duration - 68 + 'ms'
    const width = Math.max(7, Math.min(16, 8 / scale))
    // Radius 6 covers the halo, dry shadow and the router's rounded dot.
    const aperture = Math.max(12, width + 2)
    const half = Math.min(.04, (aperture - width) * scale / (2 * pixels))
    const sweep = pass(guide, aperture, 0)
    sweep.setAttribute('class', 'talk-stroke mind-sweep')
    sweep.style.setProperty('--trace-duration', travel)
    // Exactly one temporary dash, inside the original group's mask.
    // It inherits the wire colour and cannot appear on a still or print.
    tip = doc.createElementNS(ns, 'path')
    tip.setAttribute('class', 'mind-touch')
    tip.setAttribute('display', 'none')
    tip.setAttribute('d', guide)
    tip.setAttribute('pathLength', '1')
    tip.setAttribute('stroke-width', width)
    tip.setAttribute('stroke-dasharray', 2 * half + ' 2')
    tip.style.setProperty('--trace-start', String(half - (reverse ? 1 : 0)))
    tip.style.setProperty('--trace-end', String(half - (reverse ? 0 : 1)))
    tip.style.setProperty('--trace-duration', travel)
    spine.parentNode.append(tip)
  } else {
    if (lead) pass(el.querySelector('.sketch-stroke')?.getAttribute('d') || edge.d, 1.6, 0)
    pass(edge.d, directed ? 110 : 28, lead)
  }
  defs.append(mask)
  el.style.setProperty('--trace-mask', 'url("#' + mask.id + '")')
  el.dataset.growing = 'play'
  return {
    duration,
    dispose() {
      tip?.remove()
      mask.remove()
      el.style.removeProperty('--trace-mask')
    },
  }
}

function sticker(el, node) {
  if (!el || !node || node.poster || node.mark || node.formula || node.variable) return
  // A photo, diagram or screenshot must remain readable even while a new
  // relationship draws. Only known illustrations may take the bitmap path.
  if (node.image) {
    const pen = el.querySelector('.pen-stamp.field-art, .pen-stamp.album-original, .pen-stamp.field-slot-pen')
    if (pen?.dataset?.pen) return pen
    if (!node.generated && !localPrints.has(node.image)) return
    return el.querySelector('img.field-art, img.album-original')
  }
  if (node.performance?.layout === 'map' && !textQuotation(node))
    return el.querySelector('canvas.motion-object[data-event]')
  return el.querySelector('.field-print, .reaction') || el.querySelector('.pen-stamp') || el.querySelector('.ms-letter-strokes, .ms-underline')
}

function fitsCard(n, { view, width, height, scale }) {
  return n && (Math.abs(n.x - view.x) + n.w / 2) * scale <= width / 2 &&
    (Math.abs(n.y - view.y) + n.h / 2) * scale <= height / 2
}

export function visibleRelation(edge, camera) {
  const { world, view, width, height, scale } = camera
  const a = world.byId.get(edge.from)
  const b = world.byId.get(edge.to)
  return !!(
    fitsCard(a, camera) &&
    fitsCard(b, camera) &&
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
  const departed = new Set()
  let camera,
    prior,
    beat,
    deferred,
    lastEntrance = -Infinity,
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
    beat.disposeLine = null
    delete beat.line.dataset.growing
    beat.line = null
  }
  function finishAll() {
    if (!beat) return
    clearTimeout(beat.timeout)
    clearTimeout(beat.timer)
    finishLine()
    if (beat.frame) delete beat.frame.dataset.borderInk
    if (beat.origin) delete beat.origin.dataset.borderInk
    releaseArt()
    beat = null
  }
  function releaseArt() {
    if (!beat.art) return
    beat.disposeBrush?.()
    if (beat.art.dataset.event) beat.art.dispatchEvent(new Event('subject-still'))
    delete beat.node.dataset.drawing
    delete beat.art.dataset.sketch
    beat.art.removeEventListener('load', paint)
    beat.art.removeEventListener('error', skipImage)
    beat.art = beat.node = beat.version = beat.disposeBrush = null
  }
  // The decode deadline belongs to the image, not the pencil frame.
  // Release it now, without restarting either clock or extending the beat.
  function skipImage() {
    if (!beat?.frame?.isConnected || quiet() || !camera.settled) return finishAll()
    const remaining = beat.frameEnd - performance.now()
    if (!(remaining > 0)) return finishAll()
    clearTimeout(beat.timer)
    releaseArt()
    beat.awaitingArt = true
    beat.timer = setTimeout(finishAll, remaining)
  }
  function paint() {
    if (!beat) return
    finishLine()
    const { node, art, frame } = beat
    const frameSpan = frame?.querySelector?.('[data-map-rim]') ? mapContourMillis : frameMs
    if (frame) {
      if (beat.frameEnd == null) {
        frame.dataset.borderInk = 'draw'
        beat.frameEnd = performance.now() + frameSpan
      }
      if (!art) {
        beat.timer = setTimeout(finishAll, frameSpan)
        return
      }
    }
    if (
      !art ||
      !art.isConnected ||
      !camera.settled ||
      quiet() ||
      !camera.world.byId.has(beat.id) ||
      !drawingInView(camera.world.byId.get(beat.id), camera)
    )
      return finishAll()
    if (!art.getClientRects().length) return art.tagName === 'IMG' ? skipImage() : finishAll()
    if (art.dataset.event) {
      art.dispatchEvent(new Event('subject-sketch'))
    } else if (art.tagName === 'IMG') {
      if (!art.complete) {
        art.addEventListener('load', paint, { once: true })
        art.addEventListener('error', skipImage, { once: true })
        beat.timer = setTimeout(skipImage, 220)
        return
      }
      clearTimeout(beat.timer)
      if (!art.naturalWidth) return skipImage()
      beat.disposeBrush = paintArtwork(art)
      if (!beat.disposeBrush) return skipImage()
    } else {
      for (const stroke of art.querySelectorAll(
        '.field-print-symbol :is(path,line,circle,rect,polygon,polyline)',
      ))
        stroke.setAttribute('pathLength', '1')
    }
    node.dataset.drawing = 'play'
    const span = art.dataset.pen || art.dataset.hand ? strokeMillis + 54 : art.dataset.event ? inkMs : stickerMs
    beat.timer = setTimeout(finishAll, frame ? Math.max(frameSpan, span) : span)
  }
  function lineFits() {
    return beat.line?.isConnected && beat.line.dataset.edge == null && visibleRelation(beat.edge, camera)
  }
  function followsVisibleInk() {
    const target = camera.inkArrival
    return !!(target && brushes && !beat.fast && !economyMode() &&
      camera.world.engineVersion === 2 && !camera.scene && !camera.departingReading &&
      layer.dataset.following != null && beat.edge?.kind === 'local' &&
      beat.edge.to === beat.id && beat.line?.dataset.arriving == null && lineFits() &&
      visibleRelation(beat.edge, { ...camera, ...target }) &&
      beat.line.querySelector('[data-mind-spine]'))
  }
  function received() {
    // A stalled pan can outlast the wire. Leave the completed line visible
    // but never start a new drawing while the camera is still moving.
    if (!beat) return
    if (!camera.settled && beat.approaching) beat.inked = true
    else paint()
  }
  function holdSticker(node, art, version) {
    Object.assign(beat, { node, art, version })
    node.dataset.drawing = 'wait'
    if (art.dataset.plate) art.dispatchEvent(new Event('plate-wait'))
    if (!art.dataset.event) art.dataset.sketch = ''
  }
  function settle() {
    if (!beat || beat.running || (!camera.settled && !followsVisibleInk())) return
    beat.running = true
    beat.approaching = !camera.settled
    if (lineFits()) {
      // The chapter is a new parent. Draw it once under the starting
      // point of the branch. Its text stays readable during the stroke.
      if (beat.origin?.isConnected) beat.origin.dataset.borderInk = 'draw'
      const trace = traceEdge(beat.line, beat.edge, camera.scale, beat.id, beat.fast)
      if (trace) {
        beat.disposeLine = trace.dispose
        beat.timer = setTimeout(received, trace.duration)
        return
      }
    } else if (beat.origin) {
      // A clipped branch has no starting stroke. Restore its parent now.
      delete beat.origin.dataset.borderInk
      beat.origin = null
    }
    received()
  }
  // A newly published neighbour can already be fully visible while the
  // planner finishes reading the previous card. Keep no DOM or bitmap.
  function rememberInk(cards, now) {
    const { world } = camera
    if (!brushes || !world.narration || !deferred.added || !camera.settled || !(camera.scale > 0) ||
        camera.scene || layer.dataset.following == null || layer.dataset.transfer != null) return
    const n = world.byId.get(deferred.id)
    if (n?.kind !== 'note' || !fitsCard(n, camera)) return
    const card = (cards || Array.from(layer.querySelectorAll('.field-node'))).find(el => el.dataset.id === n.id)
    if (!card?.isConnected || card.dataset.edge != null || card.dataset.arriving != null ||
        card.dataset.drawing || card.dataset.borderInk) return
    const art = sticker(card, n)
    const hand = art?.dataset.hand || art?.dataset.pen
    if (!hand || !art.isConnected) return
    const version = 'hand:' + hand
    if (deferred.ink?.version !== version) deferred.ink = { version, at: now }
    const edge = world.wires.find(e => e.kind === 'local' && e.to === n.id)
    if (edge && visibleRelation(edge, camera)) {
      const key = relationKey(edge)
      if (deferred.trace?.key !== key) deferred.trace = { key, at: now }
    }
  }
  function scan(world) {
    const id = world.activeId
    const focus = world.byId.get(id)
    // A page visit can expose unfamiliar IDs without a new utterance.
    // Seed this page like a reconnect. An advancing live revision can
    // still introduce a freshly spoken point across the split.
    const crossed = prior && (world.sessionSection ?? 0) !== (prior.sessionSection ?? 0)
    const reset = !prior || world.revision < prior.revision || (crossed && !(world.revision > prior.revision))
    if (crossed) deferred = null
    if (reset) {
      seen.clear()
      prints.clear()
      departed.clear()
      deferred = null
      lastEntrance = -Infinity
      lastChange = -Infinity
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
    const now = performance.now()
    // Two synchronous publications can both settle before a single paint.
    // Require a full low-power camera interval. An unseen line stays fresh.
    const exposed = part => handoff && part && now - part.at >= 32
    const shown = exposed(deferred?.ink)
    if (exposed(deferred?.trace)) deferred.keys.delete(deferred.trace.key)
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
    const cards = brushes && (focus || incoming) && Array.from(layer.querySelectorAll('.field-node'))
    const el = cards && focus && cards.find((n) => n.dataset.id === id)
    const art = sticker(el, focus)
    // One public point can use the same drawing on a plate and on paper.
    // The plate event describes the topic, not necessarily its literal noun.
    const hand = art?.dataset.hand || art?.dataset.pen
    const version = hand ? 'hand:' + hand : art && keyOf(art)
    const changed = id !== prior?.activeId
    const revisiting = focus?.revisit || (focus?.collection && changed && prior?.byId.has(id))
    const before = prior
    const arriving = !departed.has(id) && (!prior?.byId.has(id) || (handoff && deferred.added))
    const continuing = !changed && prior?.byId.has(id)
    const newPrint = art && version !== prints.get(id) && (continuing || arriving) &&
      (!shown || version !== deferred.ink.version)
    deferred = incoming
    if (deferred) rememberInk(cards, now)
    // Do not retain withdrawn picture data. Returning to any existing node
    // with a different focus is a visit, even if its artwork arrived late.
    for (const key of prints.keys()) if (!world.byId.has(key)) {
      prints.delete(key)
      departed.add(key)
    }
    if (art) prints.set(id, version)
    const changedPart = newPrint && art.dataset.event
    const fast = (changed || changedPart) && now - lastChange < (changed ? edgeMs + inkMs : inkMs)
    const draw = newPrint && !fast && (art.tagName !== 'IMG' || !economyMode())
    if ((changed || changedPart) && !reset) lastChange = now
    prior = world
    if (beat) {
      const current = beat.line && world.wires.find((edge) => relationKey(edge) === beat.key)
      // Only hand off an unpainted, still mounted drawing. A moving camera
      // can still interrupt a started line. Never extend the outer deadline.
      if (hand && beat.line && !crossed && !reset && !changed &&
          !revisiting && !quiet() && beat.node === el && beat.art === art &&
          beat.version === version && el.dataset.drawing === 'wait' &&
          (!beat.line.isConnected || current?.d !== beat.edge.d)) {
        const route = current || fresh.find(e => e.to === id && e.kind === 'local')
        const nextLine = route && layer.querySelector('[data-path="' + world.wires.indexOf(route) + '"]')
        if (beat.running && camera.settled && nextLine?.isConnected &&
            nextLine.dataset.edge == null && visibleRelation(route, camera)) {
          // The branch already started. Complete the reroute in place and
          // let the waiting pen start once, without tracing another line.
          clearTimeout(beat.timer)
          paint()
          return
        }
        if (!beat.running && nextLine?.isConnected) {
          finishLine()
          Object.assign(beat, { line: nextLine, edge: route, key: relationKey(route) })
          nextLine.dataset.growing = 'wait'
          return
        }
      }
      if (
        reset ||
        changed ||
        revisiting ||
        quiet() ||
        (beat.frame && beat.frame !== el) ||
        (beat.line && (!beat.line.isConnected || current?.d !== beat.edge.d)) ||
        (beat.art && (beat.art !== art || beat.version !== version))
      )
        finishAll()
      else {
        // The first illustration may arrive in the next publication while
        // its branch is growing. Share this beat, never restart the line.
        if (beat.line && beat.awaitingArt && !beat.art && draw) holdSticker(el, art, version)
        else if (hand && beat.awaitingArt && !beat.art && draw && !crossed &&
            !beat.line && beat.frame === el && beat.running && camera.settled) {
          // The line ended but its frame is still forming. Replace only the
          // frame's short finish timer, not the beat's outer timeout.
          clearTimeout(beat.timer)
          holdSticker(el, art, version)
          paint()
        }
        return
      }
    }
    if (reset || quiet() || !focus || revisiting) return
    const edge =
      fresh.find((e) => e.to === id && e.kind === 'local') || fresh.find((e) => e.to === id) || fresh[0]
    const line = edge && layer.querySelector('[data-path="' + world.wires.indexOf(edge) + '"]')
    if (!line && !draw) return
    // Consume a burst in place instead of repeatedly hiding new branches.
    const crowded = now - lastEntrance < 300
    lastEntrance = now
    if (crowded) return
    beat = { id, line, edge, fast, key: edge && relationKey(edge), awaitingArt: !art && !fast }
    if (line && el && !fast && arriving && !shown && !economyMode()) {
      if (el.dataset?.framed || el.dataset?.headingPaper || el.dataset?.chapter) {
        beat.frame = el
        el.dataset.borderInk = 'hold'
      }
      // Old parents, including temporarily hidden ones, should stay still.
      const parent = edge.from === id ? edge.to : edge.from
      if (!crossed && edge.kind === 'local' && !before?.byId.has(parent) && !departed.has(parent)) {
        const origin = Array.from(layer.querySelectorAll('.field-node')).find(n =>
          n.dataset.id === parent && (n.dataset.chapter || n.dataset.headingPaper))
        if (origin) {
          beat.origin = origin
          origin.dataset.borderInk = 'hold'
        }
      }
    }
    if (line) line.dataset.growing = 'wait'
    if (draw) holdSticker(el, art, version)
    beat.timeout = setTimeout(finishAll, art?.dataset?.pen || art?.dataset?.hand ? 4120 : 3200)
  }
  const interrupt = () => {
    // A postponed handoff has no active timer or mask to dispose of yet.
    // Consume it too, or a subsequent camera tick can replay old content.
    deferred = null
    lastEntrance = -Infinity
    lastChange = -Infinity
    finishAll()
  }
  reduced.addEventListener('change', interrupt)
  doc?.addEventListener('visibilitychange', interrupt)
  return {
    camera(info) {
      camera = info
      const updated = info.world !== prior
      if (updated) scan(info.world)
      if (!beat && !deferred) return
      if (quiet()) return interrupt()
      if (!updated && deferred && info.settled) rememberInk(null, performance.now())
      if (!beat) return
      // Resizing the viewport or showing captions can clip either endpoint
      // without creating a new world. Remove the mask in that same frame.
      if (beat.running) {
        if (beat.line && !lineFits()) return finishAll()
        if (!info.settled && (!beat.approaching || !followsVisibleInk())) return finishAll()
        if (beat.approaching && info.settled) {
          beat.approaching = false
          if (beat.inked) paint()
        }
        return
      }
      settle()
    },
    finishAll: interrupt,
    stop() {
      finishAll()
      reduced.removeEventListener('change', interrupt)
      doc?.removeEventListener('visibilitychange', interrupt)
      seen.clear()
      prints.clear()
      departed.clear()
      camera = prior = deferred = null
    },
  }
}
