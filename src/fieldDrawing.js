import { inStoryMap } from './storyFrame.js'
import { paintArtwork } from './brushArt.js'

// Artwork follows the settled local view. Do not start a drawing while it
// is still offscreen, or replay it on every transcript or camera revision.
const slots = '.field-print, .field-art, .reaction, .field-series, .field-comparison, .field-percent'
const keyOf = (art) =>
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

export function observeDrawing(root, layer) {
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
