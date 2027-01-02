import { branchPoints, indexDetailLink, indexFocusLine, publicFieldPoint } from '../fieldIndex.js'
import { reportText } from '../reportPolicy.js'
import { purchaseDrawing } from '../motion/purchaseDrawing.js'
import { artWithheld, sourceOnly } from './intent.js'
import { detailDrawings } from './directoryWords.js'

// Reading an index never traverses a session, a transcript or a previous
// layout. The exact public row and the exact published title are required.
const safe = n => publicFieldPoint(n) && !n.covered && !n.unverified && !n.repair?.falseStart &&
  !n.pending && !n.blocked && !n.withheld && !n.retired && n.visibility !== 'private'
const fits = (value, count) => value.length <= 100 && !/[\p{C}\u2028\u2029]/u.test(value) &&
  Array.from(value).length <= count && reportText(value)

function lineDrawing(world, row, n, label, drawings) {
  const literal = drawings.get(n.id)
  if (literal) return literal
  // On a ledger, a miniature belongs to the explicitly bought object in
  // this sentence. Never pair by price, order or a nearby unlabelled mark.
  if (!n.annotation || !n.actorId || !row.members.includes(n.actorId) || n.allowArt === false ||
      n.detail || n.manual || n.role !== 'claim' || sourceOnly(label) ||
      n.image || n.mark || n.paperQuiet || n.paperBlank || n.paperSober || artWithheld(n)) return
  const owner = world.byId.get(n.actorId)
  const shot = owner?.performance
  if (!safe(owner) || owner.owner !== n.owner || owner.allowArt === false || owner.edited ||
      owner.paperBlank || owner.paperQuiet || owner.paperSober || artWithheld(owner) ||
      !shot?.purchaseList || shot.kind !== 'receipt' || shot.owner !== owner.id ||
      !Array.isArray(shot.items) || shot.items.length > 4 || shot.action === 'revise' || artWithheld(shot)) return
  const matches = shot.items.filter(x => typeof x?.label === 'string' && x.label && label.includes(x.label))
  if (matches.length !== 1) return
  const word = matches[0].label
  const key = purchaseDrawing(word)?.[0]
  if (key && label.indexOf(word) === label.lastIndexOf(word)) return { key, word }
}

// At a small meeting, the whole set of short public points often fits
// below their titles. Keep the ordinary directory for a crowded page. The
// last line is never clipped or shortened to make an incomplete thought fit.
export function branchNotebook(world, layout, orientation, inset = 0) {
  if (!world?.narration || !world.simpleMotion || world.engineVersion !== 2 || world.bridge ||
      !layout || layout.hidden || layout.pages !== 1 || layout.across !== 1 || !layout.rows.length ||
      layout.rows.length > 7 || layout.rows.length !== layout.down || !world.nodes ||
      !orientation?.current || orientation.current.id !== world.activeId || world.covered ||
      world.unverified || world.visibility === 'private' || world.repair?.falseStart) return
  const { rows, type, line, height, header, room } = layout
  const space = height - inset - header - line * rows.length - 12
  const min = Math.ceil(type * 2.55)
  if (![space, min, room, type].every(Number.isFinite) || type < 14 ||
      space < min || room < type * 19 || world.nodes.length > 72) return
  const unique = new Set()
  for (const n of world.nodes) {
    if (unique.has(n.id)) return
    unique.add(n.id)
  }
  const notes = new Map(), words = new Map()
  let count = 0
  for (const row of rows) {
    if (row.locatorId || row.entries || !safe(world.byId.get(row.mark))) return
    const reading = indexFocusLine(world, row, orientation)
    const group = []
    const points = branchPoints(world, row)
    if (points.length !== row.examples) return
    const drawings = detailDrawings(world, layout, row)
    for (const p of points) {
      const n = world.byId.get(p.id)
      const heading = p.id === reading.id && p.label === reading.label
      if (!unique.has(p.id) || !safe(n) || !row.members.includes(n.id) ||
          !safe(world.byId.get(n.owner)) || (n.inside && !safe(world.byId.get(n.inside))) ||
          n.formula || n.listPart || n.variable || n.generated || n.poster || n.private ||
          n.edited || n.repair || n.live || (!heading && n.sceneLabel) || n.performance?.action === 'revise' ||
          p.label !== Object.getOwnPropertyDescriptor(n, 'text')?.value ||
          !fits(p.label, Math.floor(room / type / 1.08 - 8))) return
      const target = indexDetailLink(world, row, p)
      if (!target()) return
      const drawing = lineDrawing(world, row, n, p.label, drawings)
      if (n.annotation && drawing) words.set(n, { word: drawing.word, tone: (row.number-1)%4 })
      if (!n.annotation && !drawing && !n.detail && !n.image && !n.penKey && !n.artSlot &&
          !n.paperQuiet && !n.paperSober && !n.paperBlank && !artWithheld(n) &&
          n.performance?.picture === 'verse' && n.performance.phrase === p.label &&
          n.role === 'claim' && !sourceOnly(p.label) && /^\p{Script=Han}{2,13}$/u.test(p.label))
        words.set(n, { word: p.label, tone: (row.number-1)%4 })
      if (heading) continue
      group.push({ point: p, target, drawing })
    }
    if (group.length) {
      notes.set(row, group)
      count += group.length
    }
  }
  if (!count || count * min > space) return
  const size = Math.min(Math.floor(space / count), Math.round(type * 4.05))
  const tracks = rows.flatMap(r => notes.has(r) ? [line, notes.get(r).length * size] : [line])
  return { notes, size, template: tracks.map(h => h + 'px').join(' '), words }
}

export function notebookLabels(world, layout, book, captions, pins, locators, tabs) {
  if (!book || !world.extent) return []
  const out = [], { scale, map, height, type } = layout
  const masks = [...tabs, ...captions]
  for (const { x, y, w, h, origin } of [...pins, ...locators]) {
    const u = origin?.x ?? x, v = origin?.y ?? y
    masks.push({ x: (x+u)/2, y: (y+v)/2, w: Math.abs(x-u)+(w || 24), h: Math.abs(y-v)+(h || 24) })
  }
  for (const [n, item] of book.words) {
    if (world.byId.get(n.id) !== n || !safe(n) || captions.some(c => c.id === n.id)) continue
    const size = Math.min(Math.floor((n.h * scale - 2) / 1.25), Math.max(14, Math.ceil(type * .88)))
    const x = map / 2 + (n.x - world.extent.x) * scale, y = height / 2 + (n.y - world.extent.y) * scale
    const h = Math.ceil(size * 1.25), w = Math.ceil(item.word.length * size * 1.1) + 6
    if (size < 14 || ![size,x,y,w,h].every(Number.isFinite) || w + 3 > n.w * scale ||
        x < w/2 + 2 || x+w/2 > map-2 || y < h/2+2 || y+h/2 > height-2 ||
        [...masks, ...out].some(b => Math.abs(x-b.x) < (w+b.w)/2+2 && Math.abs(y-b.y) < (h+b.h)/2+2)) continue
    out.push({ ...item, id:n.id, x, y, size, w, h })
  }
  return out
}
