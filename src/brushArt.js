// Coordinates are in a 1000 × 1000 mask. Each sweep follows a different
// curve and reverses direction, with a short overlap at the lift of the brush.
const sweeps = [
  ['M-132 215 Q132 58 529 -130', 0, 242],
  ['M771 -118 C462 -10 123 235 -128 340', 153, 272],
  ['M-140 552 C149 336 766 12 1140 -28', 325, 305],
  ['M1140 73 Q474 305 -140 684', 536, 311],
  ['M-140 811 C258 619 751 333 1140 215', 756, 344],
  ['M1140 372 C851 575 72 798 -140 996', 988, 318],
  ['M-140 1135 Q495 762 1140 540', 1194, 284],
  ['M1140 705 C769 888 499 937 202 1155', 1382, 238],
  ['M514 1172 Q880 952 1140 849', 1540, 182],
]

// The wet fringe runs ahead. Thin parallel bristles leave traces which
// disappear under the following stroke. Only the original <img> supplies colour.
const bristles = [
  // width, vertical offset, delay, alpha, brush tilt
  [204, 0, 22, 0.34, 0],
  [169, 0, 61, 1, 0],
  [15, 93, 6, 0.83, -1.8],
  [6, 115, 0, 0.59, -1.2],
  [2, 130, 19, 0.44, -0.9],
  [8, -99, 16, 0.63, 2.2],
]

// Small live stickers get four broader passes. Start outside the image
// even with round caps, and let each wet edge overlap the preceding one.
const stickerSweeps = [
  ['M-240 235 Q494 29 1240 64', 0, 116],
  ['M1240 260 Q495 351 -240 525', 74, 124],
  ['M-240 793 C270 687 802 515 1240 521', 153, 124],
  ['M1240 857 Q582 850 -240 1090', 224, 113],
]
const stickerBristles = [
  [354, 0, 17, 0.42, 0],
  [309, 0, 33, 1, 0],
  [16, 174, 3, 0.69, -0.8],
  [7, 190, 0, 0.5, -0.5],
  [10, -160, 8, 0.6, 1.1],
]

function add(parent, name, attributes) {
  const shape = document.createElementNS('http://www.w3.org/2000/svg', name)
  for (const [key, value] of Object.entries(attributes)) shape.setAttribute(key, value)
  parent?.appendChild(shape)
  return shape
}

let count = 0
export function paintArtwork(img, surface = 'field', speed = 1) {
  if (!img.naturalWidth || !CSS.supports('mask-image', 'url("#brush")')) return
  const id = 'zhiyu-brush-' + ++count
  const guide = add(null, 'svg', { width: 0, height: 0, 'aria-hidden': true, class: 'brush-guide' })
  const mask = add(guide, 'mask', { id, maskContentUnits: 'objectBoundingBox' })
  const group = add(mask, 'g', {
    transform: 'scale(.001)',
    fill: 'none',
    stroke: 'white',
    'stroke-linecap': 'round',
  })
  const compact = surface === 'field' && img.dataset.sketch != null
  for (const [d, start, duration] of compact ? stickerSweeps : sweeps) {
    for (const [width, dy, delay, opacity, tilt] of compact ? stickerBristles : bristles) {
      const path = add(group, 'path', {
        d,
        pathLength: 1,
        'stroke-width': width,
        opacity,
        transform: 'translate(0 ' + dy + ') rotate(' + tilt + ' 500 500)',
      })
      path.style.animationDelay = (start + delay) / speed + 'ms'
      path.style.animationDuration = duration / speed + 'ms'
    }
  }
  // A little pigment settles into any remaining dry gaps at the end.
  const dry = add(mask, 'rect', { width: 1, height: 1, fill: 'white' })
  dry.style.animationDuration = (compact ? 108 : 218) / speed + 'ms'
  dry.style.animationDelay = (compact ? 273 : 1550) / speed + 'ms'
  document.body.append(guide)
  img.style.setProperty('--brush', 'url("#' + id + '")')
  img.dataset.brushing = surface
  return () => {
    guide.remove()
    img.style.removeProperty('--brush')
    delete img.dataset.brushing
  }
}

// InfiniteStage starts paintArtwork from its camera controller. Other live
// stages start as soon as the source is decoded. Leave static exports,
// previews and transitions already painted by useArtMist alone.
export function brushArrival(img) {
  if (
    !img.closest('.app:not(.motion-off) .viewport') ||
    img.closest('.motion-off, .forma-print, .blurred, .dialog, [data-page-return]')
  )
    return
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  if (reduced.matches || document.hidden) return
  let dispose, timer, stopped
  function stop() {
    stopped = true
    delete img.dataset.brushWait
    img.removeEventListener('load', start)
    img.removeEventListener('error', stop)
    reduced.removeEventListener('change', stop)
    document.removeEventListener('visibilitychange', stop)
    clearTimeout(timer)
    dispose?.()
    dispose = null
  }
  function start() {
    if (stopped) return
    if (img.hasAttribute('data-gathering') || !img.naturalWidth) return stop()
    try {
      dispose = paintArtwork(img, 'stage')
    } finally {
      delete img.dataset.brushWait
    }
    timer = setTimeout(stop, 1840)
  }
  reduced.addEventListener('change', stop)
  document.addEventListener('visibilitychange', stop)
  // A theme change can reuse a cached print. Give the parent layout
  // effect the same chance to claim it that it has for a cold image.
  if (img.complete) queueMicrotask(start)
  else {
    // Progressive images may paint before their load event. Keep the
    // allocated space while the first brush mask is being prepared.
    img.dataset.brushWait = ''
    img.addEventListener('load', start, { once: true })
    img.addEventListener('error', stop)
  }
  return stop
}
