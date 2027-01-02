import { fieldContinuity } from './fieldContinuity.js'
import { seriousPoint, personalAside } from './pen/intent.js'
import { playfulInk } from './pen/library.js'

// An incidental joke in a margin can sound like commentary on a new
// emergency. Keep explicit relations, the original branch and its history.
export function carryAcrossTurn(kind, prior, focus) {
  if (kind !== '前文' || !prior || !focus ||
      !(focus.paperSober || seriousPoint(focus.label) || seriousPoint(focus.detail))) return true
  return !(playfulInk(prior.penKey) || (typeof prior.label === 'string' &&
    personalAside(prior.label, prior.detail || prior.label, prior.detail)))
}

const words = typeof Intl.Segmenter === 'function' && new Intl.Segmenter('zh', { granularity: 'word' })
const intersects = (a, b, pad = 0) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + pad &&
  Math.abs(a.y - b.y) < (a.h + b.h) / 2 + pad

// Only use blank space along the inside margin, beside the existing line.
// This is a reading aid. It never changes the layout, graph, camera fit,
// export, hit targets, title, or the selection used by the presenter.
export function readingMargin(world, view, scale, width, height, cropped) {
  if (!world.simpleMotion || !world.narration || world.bridge || world.previewFocus ||
      width < 780 || height < 320 || scale < .73 || !cropped?.size) return
  const focus = world.byId.get(world.activeId)
  const tab = world.byId.get(focus?.owner)
  if (!tab?.compact || !focus?.compact || !focus.panel || focus.poster || focus.artSlot ||
      focus.formula || focus.listPart || focus.hasNotes || focus.annotation || focus.variable ||
      focus.actorId || focus.mark || focus.inside || cropped.has(tab.id) || cropped.has(focus.id)) return
  const [prior] = fieldContinuity(world, focus.id)
  if (!prior || !cropped.has(prior.id)) return
  const other = world.byId.get(prior.id)
  if (!carryAcrossTurn(prior.kind, other, focus)) return
  if (other?.annotation || other?.actorId || other?.poster || other?.mark || other?.artSlot ||
      other?.hasNotes || other?.performance?.action === 'revise' || other?.listPart) return
  const side = Math.sign(tab.x - focus.x)
  const margin = width / scale * .477
  const depth = height / scale * .474
  const x1 = side * (tab.x - view.x) - tab.w / 2 + 9
  const w = Math.min(254, Math.floor(margin - x1))
  if (!side || w < 178) return
  const size = Math.min(25, Math.floor((w - 12) / 8))
  if (size * scale < Math.max(17, width / 86)) return
  const rows = Math.min(4, Math.ceil([...prior.label].reduce((v, ch) => v + (/[ -~]/u.test(ch) ? .64 : 1), 0) / 7))
  const h = 44 + rows * size * 1.42
  const x = view.x + side * (x1 + w / 2)
  const ys = [1, -1].sort((a,b) => Math.sign(focus.y - tab.y) * (b - a))
  for (const sign of ys) {
    const gap = (tab.h + h) / 2 + 21
    const y = tab.y + gap * sign
    if (Math.abs(y - view.y) + h / 2 > depth) continue
    const box = { x, y, w, h }
    if (world.nodes.some(n => !cropped.has(n.id) && intersects(n, box, 12))) continue
    if (world.wires.some(e => !cropped.has(e.from) && !cropped.has(e.to) && (
      (e.caption && intersects(e.caption, box, 10)) ||
      e.points?.some((b, i, p) => {
        if (!i) return false
        const a = p[i - 1]
        return intersects(box, { x: (a.x+b.x)/2, y: (a.y+b.y)/2, w: Math.abs(a.x-b.x), h: Math.abs(a.y-b.y) }, 4)
      })
    ))) continue
    return { ...prior, ...box, size, side }
  }
}

// Called only at rest. Never animate from yesterday's text during a switch.
// No scale feedback loop. Decline the slip if this system font needs more space.
export function showReadingMargin(layer, data) {
  const slip = layer.querySelector?.('.reading-margin')
  if (!slip?.firstElementChild || !slip.lastElementChild) return
  if (!data) {
    slip.hidden = true
    slip.firstElementChild.textContent = ''
    slip.lastElementChild.textContent = ''
    return
  }
  const { kind, label, w, h, x, y, size, side } = data
  Object.assign(slip.style, { width: w + 'px', height: h + 'px', fontSize: size + 'px',
    left: x - w / 2 + 'px', top: y - h / 2 + 'px' })
  slip.dataset.direction = side < 0 ? 'left' : 'right'
  slip.firstElementChild.textContent = kind
  const line = slip.lastElementChild
  if (line.textContent !== label) {
    const doc = slip.ownerDocument
    line.textContent = ''
    if (!words) line.textContent = label
    else {
      for (const part of words.segment(label)) {
        if (!part.isWordLike || part.segment.length > 6) line.append(part.segment)
        else {
          const word = doc.createElement('span')
          word.textContent = part.segment
          line.append(word)
        }
      }
    }
  }
  slip.hidden = false
  if (slip.scrollWidth > slip.clientWidth + 1 || slip.scrollHeight > slip.clientHeight + 1) slip.hidden = true
}
