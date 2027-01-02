// Space is measured in CSS pixels after the camera has settled. Obstacles
// include all real hit boxes, also those on other directory pages. Neither
// the surface nor any label may be moved to make room for a bookmark.
const rect = (x, y, w, h) => ({ l:x-w/2, r:x+w/2, t:y-h/2, b:y+h/2 })
const finite = (...values) => values.every(Number.isFinite)
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
const gap = 2.5

function barriers(world, {map, height, scale}, pins, locators, captions) {
  const x = v => (v - world.extent.x) * scale + map / 2
  const y = v => (v - world.extent.y) * scale + height / 2
  const blocks = []
  for (const n of world.nodes) {
    if (!finite(n.x, n.y, n.w, n.h) || n.w <= 0 || n.h <= 0) return
    blocks.push(rect(x(n.x), y(n.y), n.w * scale, n.h * scale))
  }
  // The router returns the same real points used for the drawing. Keep
  // local curves together and reserve individual legs of a long route so
  // we do not write through a turn or block its whole bounding rectangle.
  for (const wire of world.wires || []) {
    const path = wire.points
    if (!Array.isArray(path) || path.length < 2) return
    for (let i = 1; i < path.length; i++) {
      const a = path[i-1], b = path[i]
      if (!finite(a?.x, a?.y, b?.x, b?.y)) return
      const l = x(Math.min(a.x,b.x)), r = x(Math.max(a.x,b.x))
      const t = y(Math.min(a.y,b.y)), bottom = y(Math.max(a.y,b.y))
      if (wire.kind === 'local' && i > 1) {
        const last = blocks.at(-1)
        last.l = Math.min(last.l,l)
        last.r = Math.max(last.r,r)
        last.t = Math.min(last.t,t)
        last.b = Math.max(last.b,bottom)
      } else blocks.push({l, r, t, b:bottom})
    }
  }
  for (const p of [...pins, ...locators, ...captions]) {
    const {x, y} = p.origin || p
    const w = p.w || p.radius * 2, h = p.h || p.radius * 2
    if (!finite(x,y,p.x,p.y,w,h)) return
    blocks.push(rect((p.x+x)/2, (p.y+y)/2, w+Math.abs(x-p.x), h+Math.abs(y-p.y)))
  }
  return blocks.sort((a,b) => a.l - b.l)
}

// Sizes follow directoryInk.css. A picture can stand beside the whole
// word, or sit above just the original number. A word never loses letters.
function forms(row, pick, size) {
  const digits = Math.max(2, String(row.number).length)
  const number = Math.ceil(Math.max(12, size * .78) * .8 * digits)
  const word = Math.ceil([...pick.word].length * size * 1.02)
  const text = number + word + Math.ceil(size * .4) + 4
  const icon = Math.max(32, Math.ceil(size * 2.3))
  const printed = {shape:'word', w:text, h:Math.max(24, Math.ceil(size * 1.55))}
  if (pick.lines) {
    const forms = [{shape:'quote', lines:[pick.label], w:text+4, h:Math.ceil(size*1.65)}]
    if (pick.lines.length === 2) {
      const widest = Math.max(...pick.lines.map(s => [...s].length))
      forms.push({shape:'fold', lines:pick.lines,
        w:Math.max(number,Math.ceil(widest*size*1.02))+6, h:Math.ceil(size*4.1)})
    }
    return forms
  }
  if (!pick.ink) return [printed]
  return [
    {shape:'both', w:text+icon+4, h:icon+2},
    {shape:'stamp', w:Math.max(number,icon)+2, h:icon+Math.max(14,Math.ceil(size*.9))+2},
    printed,
  ]
}

// Candidate shelves touch either a real obstacle or the note's centre.
// Sweep each shelf for the closest true gap. Never float a label across
// the page when its own neighbourhood is full.
function nearby(blocks, pick, form, { map, height }, size, axis) {
  const { w, h } = form
  const home = pick.x, level = pick.home
  const dx = axis === 'x' ? map : axis === 'y' ? size : Math.min(map * .32, size * 6 + w/2)
  const dy = axis === 'y' ? height : axis === 'x' ? size : Math.min(height * .25, size * 4.6)
  const low = Math.max(4+h/2, level-dy), high = Math.min(height-4-h/2, level+dy)
  const left = Math.max(4+w/2, home-dx), right = Math.min(map-4-w/2, home+dx)
  if (high < low || right < left) return
  const halfW = w/2 + gap, halfH = h/2 + gap
  const local = [], shelves = new Set([clamp(level,low,high)])
  for (const b of blocks) {
    if (b.l > right+halfW) break
    if (b.r < left-halfW || b.b < low-halfH || b.t > high+halfH) continue
    local.push(b)
    if (b.b+halfH <= high) shelves.add(b.b+halfH)
    if (b.t-halfH >= low) shelves.add(b.t-halfH)
  }
  let best, distance = Infinity
  for (const y of shelves) {
    const vertical = (level-y) ** 2
    if (vertical >= distance) continue
    let cursor = left
    function consider(end) {
      if (cursor > end) return
      const x = clamp(home, cursor, end)
      const score = vertical + (x-home) ** 2
      if (score >= distance) return
      distance = score
      best = { ...form, x, y }
    }
    for (const b of local) {
      if (y >= b.b+halfH || y <= b.t-halfH) continue
      consider(Math.min(right, b.l-halfW))
      cursor = Math.max(cursor, b.r+halfW)
      if (cursor > right) break
    }
    if (cursor <= right) consider(right)
  }
  return best
}

// The two numbered waypoints can also use an empty end of their own row
// or column. Keep the minor-axis shift within one letter. All other notes,
// including those on other pages, still own their original hit rectangles.
function aligned(blocks, pick, form, layout, size) {
  const horizontal = nearby(blocks, pick, form, layout, size, 'x')
  const vertical = nearby(blocks, pick, form, layout, size, 'y')
  if (!horizontal || !vertical) return horizontal || vertical
  const distance = p => (pick.x - p.x) ** 2 + (pick.home - p.y) ** 2
  return distance(horizontal) <= distance(vertical) ? horizontal : vertical
}

// The second quote can end up on the far side of the first one in a
// shared margin. Exchange only identical, already cleared rectangles,
// and only if both still line up with their own points within one letter.
function alignQuotes(tabs, world, layout) {
  const [a,b] = tabs.filter(t => t.lines)
  if (!b || a.w !== b.w || a.h !== b.h) return
  const p = world.byId.get(a.id), q = world.byId.get(b.id)
  for (const [axis,cross,extent] of [['y','x',layout.map],['x','y',layout.height]]) {
    if ((p[axis]-q[axis]) * (a[axis]-b[axis]) >= 0 || Math.abs(a[cross]-b[cross]) > a.size) continue
    const position = n => (n[cross]-world.extent[cross]) * layout.scale + extent/2
    if (Math.abs(position(p)-b[cross]) > a.size || Math.abs(position(q)-a[cross]) > b.size) continue
    const {x,y} = a
    a.x = b.x
    a.y = b.y
    b.x = x
    b.y = y
    return
  }
}

export function localBookmarks(world, layout, entries, pins, locators, captions, size) {
  if (!entries.length) return []
  const blocks = barriers(world, layout, pins, locators, captions)
  if (!blocks) return []
  const used = new Set(captions.map(t => t.word))
  const tabs = []
  for (const [row, options] of entries) {
    if (tabs.length >= 18) break
    for (const pick of options) {
      if (used.has(pick.word) || !finite(pick.home,pick.x) ||
          pick.home < 0 || pick.home > layout.height || pick.x < 0 || pick.x > layout.map) continue
      const font = pick.guide ? Math.max(16,size) : size
      let cell
      for (const form of forms(row,pick,font)) {
        cell = nearby(blocks, pick, form, layout, font)
        if (!cell && (row.current || row.previous)) cell = aligned(blocks, pick, form, layout, font)
        if (cell) break
      }
      if (!cell) continue
      const b = rect(cell.x,cell.y,cell.w,cell.h)
      const i = blocks.findIndex(other => other.l > b.l)
      blocks.splice(i < 0 ? blocks.length : i, 0, b)
      used.add(pick.word)
      tabs.push({ ...cell, size:font, row, id:pick.id, word:pick.word, label:pick.label,
        ...(pick.guide && { guide:pick.guide }),
        ink:cell.shape === 'word' ? null : pick.ink })
      break
    }
  }
  alignQuotes(tabs, world, layout)
  return tabs.sort((a,b) => a.row.number-b.row.number)
}
