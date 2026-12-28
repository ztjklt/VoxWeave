import { enclose } from './fieldPacking.js'

// A single public utterance can be filed under multiple headings. Use
// the actual note buttons and their sound cues in a shared reading frame.
// Every coordinate below is in screen pixels. Keep a permanent two-line
// caption lane even when the current partial is only one character long.
function readingFrame(world, point, rows, map, w, h, captionHeight, ending = false) {
  const review = point.kind === 'core' && point.collection
  if (!rows || (!review && rows.at(-1) !== point.id) || map.h < 390 || map.w < 340) return
  const notes = rows.map((id) => world.byId.get(id))
  if (
    notes.some(
      (n) =>
        !n?.label ||
        n.kind !== 'note' ||
        n.owner !== point.owner ||
        n.image ||
        n.formula ||
        n.variable ||
        n.mark ||
        (n.listPart && n.inside !== point.inside) ||
        n.label.includes('\n'),
    )
  )
    return
  const oneGroup = notes.every((n) => n.inside === point.inside)
  const heading = review ? point : world.byId.get(oneGroup && point.inside ? point.inside : point.owner)
  if (!heading?.label || heading.label.length > 15 || heading.image || (!review && heading.id === point.id))
    return
  const width = Math.round(map.w * 0.814)
  const topMargin = Math.max(65, map.h * 0.102)
  const captionSize = Math.max(16, Math.min(34, Math.round(Math.min(w / 59, h / 31))))
  const captionY = captionHeight
    ? h + captionHeight / 2
    : Math.round(Math.min(map.h * 0.786, map.h - topMargin - 1.8 * captionSize))
  const available = captionHeight ? map.h - 2 * topMargin : captionY - 2.65 * captionSize - topMargin
  const preferred = Math.floor(Math.min(34, width / 22, map.h / 26))
  const units = (s) => Array.from(s).reduce((sum, c) => sum + (/[ -~]/u.test(c) ? 0.62 : 1), 0)
  for (let font = preferred; font >= Math.max(16, Math.round(preferred * 0.78)); font--) {
    const headSize = Math.min(font * 1.55, Math.floor((width - font * 2.5) / units(heading.label)))
    if (headSize < font * 1.1) continue
    // A closing illustration and the sentence share a row. Reserve the
    // finished art's dimensions even while the first stroke is invisible.
    const columns = Math.floor(width / font - (ending ? 10 : 4.4))
    if (columns < 6) continue
    const heights = notes.map(
      (n) => font * Math.max(ending ? 5 : 0, 0.93 + 1.42 * Math.ceil(units(n.label) / columns)),
    )
    const headHeight = headSize * 1.84
    const total = Math.ceil(headHeight + heights.reduce((a, b) => a + b) + font * 0.68)
    if (total > available) continue
    const left = Math.round((map.w - width) / 2)
    const top = Math.round(topMargin + (available - total) * (captionHeight ? 0.54 : 0.69))
    const bounds = { x: left + width / 2, y: top + total / 2, w: width, h: total }
    let y = top
    const boxes = []
    const place = (id, role, height, size, ordinal) => {
      boxes.push({
        id,
        role,
        w: width,
        h: height,
        font: size,
        x: bounds.x - w / 2,
        y: y + height / 2 - h / 2,
        ordinal,
      })
      y += height
    }
    place(heading.id, 'scene-title', headHeight, headSize)
    notes.forEach((note, i) => place(note.id, 'scene-line', heights[i], font, i + 1))
    return { mode: 'story', boxes, bounds, captionY, available }
  }
}

// Same world and same pixel-to-world transform as the rest of the map. A
// split is only possible while following a confirmed story point. In free,
// region and overview modes every pixel belongs to the original canvas.
export function storyFrame(world, mode, w, h, previous, destination, captionHeight = 0) {
  const id = mode ? mode.focusId : world.activeId
  const point = world.byId.get(id)
  const story = world.stories?.get(id)
  if (!point || point.formula || mode?.anchor || mode?.region || mode?.fit || w < 320 || h < 300) return null
  // The writer may move a closing claim to another group while the
  // credits play. Keep its published heading and text at screen coordinates.
  if (!mode && world.stories && point.sceneLabel === '结论' && point.kind === 'note') {
    const map = { x: w / 2, y: h / 2, w, h }
    const reading = readingFrame(world, point, [id], map, w, h, captionHeight, true)
    if (reading) {
      delete reading.boxes[1].ordinal
      reading.boxes[1].tier = 'ending'
      return {
        id,
        map,
        reading,
        ending: true,
        view: { x: point.x, y: point.y, k: 1 },
      }
    }
  }
  if (!story && !mode && world.stories && point.kind === 'note' &&
      Array.isArray(point.readTogether) && point.readTogether.length >= 2 && point.readTogether.length <= 3) {
    const map = { x: w / 2, y: h / 2, w, h }
    const reading = readingFrame(world, point, point.readTogether, map, w, h, captionHeight)
    if (reading) return { id, map, reading, view: { x: point.x, y: point.y, k: 1 } }
  }
  if (!story) return null
  const side = w >= 708 && w / h >= 1.05
  if (!side && h < 540) return null
  const split = Math.round(side ? w - Math.min(0.425 * w, h * 1.03) : h - Math.min(0.43 * h, w * 0.72))
  const mw = side ? split : w,
    mh = side ? h : split
  const map = { x: mw / 2, y: mh / 2, w: mw, h: mh }
  const gutter = side
    ? { x: (w + split) / 2, y: h / 2, w: w - split, h }
    : { x: w / 2, y: (h + split) / 2, w, h: h - split }
  const font = Math.max(13, Math.min(25, w / 60, h / 29))
  const full = Math.min((mw * 0.86) / point.w, (mh * 0.75) / point.h)
  if (full * (point.font || 30) < Math.min(font * 0.82, 16)) return null
  // Consecutive clauses often already fit on the paper beside the drawing.
  // Leave a margin for the map's feathered edge and nearby captions.
  const frame = { story, id, side, map, gutter, split }
  const single =
    point.kind === 'note' &&
    (story.subject === 'wetland' ||
      (story.subject === 'town' && story.route) ||
      (story.subject === 'grove' && story.signal === 'risk'))
  if (!mode)
    frame.reading = readingFrame(world, point, story.rows || (single ? [id] : null), map, w, h, captionHeight)
  if (
    !mode &&
    destination &&
    previous?.story?.key === story.key &&
    previous.side === side &&
    previous.map.w === mw &&
    previous.map.h === mh &&
    point.inside &&
    world.byId.get(previous.id)?.inside === point.inside
  ) {
    const scale = destination.k * Math.min(w / 1920, h / 1080)
    const safeMap = { ...map, w: map.w * 0.88, h: map.h * 0.78 }
    if (scale * (point.font || 30) >= font && inStoryMap(point, { map: safeMap }, destination, scale, w, h)) {
      return { ...frame, view: destination }
    }
  }
  const siblings = world.nodes.filter(
    (n) => n.inside && n.inside === point.inside && n !== point && n.kind !== 'core',
  )
  const candidates = siblings.sort(
    (a, b) =>
      Math.abs(a.y - point.y) - Math.abs(b.y - point.y) || Math.abs(a.x - point.x) - Math.abs(b.x - point.x),
  )
  const group = [point]
  // Prefer the entire short list, or a nearby heading. Never shrink a
  // clause into fine print in order to include the previous branch.
  const fit = (box) =>
    Math.min(
      (mw * 0.86) / box.w,
      (mh * 0.69) / box.h,
      Math.min(Math.max(font * 1.42, 21), 43) / (point.font || 32),
    )
  for (const n of candidates) {
    const scale = fit(enclose([...group, n]))
    if (scale * (point.font || 32) >= font * 1.06 && scale * (n.font || 32) >= font * 0.73) group.push(n)
  }
  const box = enclose(group)
  const scale = fit(box)
  const centerX = map.x,
    centerY = map.h * 0.475
  const view = {
    x: box.x + (w / 2 - centerX) / scale,
    y: box.y + (h / 2 - centerY) / scale,
    k: scale / Math.min(w / 1920, h / 1080),
  }
  return { ...frame, view }
}
export function inStoryMap(node, { map }, view, scale, w, h, centerOnly = false) {
  return (
    Math.abs((node.x - view.x) * scale + w / 2 - map.x) + (centerOnly ? 0 : (node.w * scale) / 2) <=
      map.w / 2 &&
    Math.abs((node.y - view.y) * scale + h / 2 - map.y) + (centerOnly ? 0 : (node.h * scale) / 2) <= map.h / 2
  )
}
