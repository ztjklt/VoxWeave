// One set of pen paths for the map at its final screen scale. Each mark
// occupies its own public card. The real wires, images and hit targets stay
// in the scaled layer underneath. Never derive a graph from the index order.
const q = x => Math.round(x * 10) / 10

function paper(x, y, w, h, k) {
  const r = Math.min(h / 4, w / 4, 3)
  const right = x + w
  const bottom = y + h
  const tilt = ((k % 7) - 3) * Math.min(.32, h * .018)
  // The long sides bow separately, with a small overlap at the join.
  return 'M'+q(x+r)+' '+q(y-tilt)+' Q'+q(x+.57*w)+' '+q(y+tilt)+' '+q(right-r)+' '+q(y)+
    ' Q'+q(right)+' '+q(y)+' '+q(right-.13)+' '+q(y+r)+
    ' L'+q(right)+' '+q(bottom-r)+' Q'+q(right)+' '+q(bottom-tilt)+' '+q(right-r)+' '+q(bottom-tilt)+
    ' Q'+q(x+.28*w)+' '+q(bottom+tilt)+' '+q(x+r)+' '+q(bottom)+
    ' Q'+q(x)+' '+q(bottom)+' '+q(x)+' '+q(bottom-r)+
    ' L'+q(x+.11)+' '+q(y+r)+' Q'+q(x)+' '+q(y-tilt)+' '+q(x+r*1.5)+' '+q(y-tilt)+'Z'
}
function brush(x, y, w, h, k) {
  const a = w * .032
  const b = h * .09
  const s = k % 2 ? b : -.6*b
  return 'M'+q(x+a)+' '+q(y+b+s)+' Q'+q(x+w*.58)+' '+q(y)+' '+q(x+w)+' '+q(y+b-s)+
    ' L'+q(x+w-a)+' '+q(y+h*.49)+' L'+q(x+w)+' '+q(y+h*.42)+
    ' L'+q(x+w-a*1.25)+' '+q(y+h-b-s)+' Q'+q(x+w*.4)+' '+q(y+h)+' '+q(x)+' '+q(y+h-b+s)+'Z'
}

// Use the same screen-space floor as the word and picture layers. A note
// smaller than either has an address and a wire, but no readable card face.
function tiny(n, { scale, type }) {
  const size = Math.max(14, Math.round(type * .69))
  const w = n.w * scale, h = n.h * scale
  return Math.min(w, h) < 28 && (w < size * 2 + 8 || h < size * 1.13 + 4)
}

export function compactDirectory(world, layout) {
  if (!world.simpleMotion || world.bridge || world.engineVersion !== 2 || layout.hidden) return false
  let total = 0, small = 0
  for (const row of layout.rows) for (const id of row.members) {
    const n = world.byId.get(id)
    if (n?.kind !== 'note' || n.image || n.poster || n.artSlot) continue
    total++
    if (tiny(n, layout)) small++
  }
  return small > 2 && small * 2 > total
}

export function directoryMarks(world, layout, compact = false) {
  const { map, height, scale, rows } = layout
  const { x, y } = world.extent
  const pools = new Map()
  const seen = new Set()
  // Work directly from the checked rows, including other index pages.
  for (const row of rows) {
    for (const key of row.members) {
      if (seen.has(key)) continue
      seen.add(key)
      const p = world.byId.get(key)
      if (!p || p.image || p.poster || p.cover || p.opening || p.artSlot || p.kind==='root') continue
      const w = p.w * scale, h = p.h * scale
      const l = map/2 + (p.x-x)*scale - w/2
      const t = height/2 + (p.y-y)*scale - h/2
      if (![w,h,l,t].every(Number.isFinite) || w < 1 || h < 1 ||
          l+w < 0 || l > map || t+h < 0 || t > height) continue
      const hue = ((row.number-1) % 4)
      if (!pools.has(hue)) pools.set(hue,{ tone:hue, body:[], edge:[], fibre:[], dabs:[] })
      const pool = pools.get(hue)
      const k = seen.size
      if (compact && tiny(p, layout)) {
        // A short brush stroke ends exactly where the real wire arrives.
        // The invisible hit target still occupies the whole original card.
        const right = p.x < (world.byId.get(row.mark)?.x ?? p.x)
        const start = right ? l + w : l
        const width = (right ? -1 : 1) * w * (.67 + (k % 4) * .06)
        const depth = Math.min(5, h * .43)
        pool.dabs.push(brush(start + Math.min(0, width), t+(h-depth)/2, Math.abs(width), depth, k))
        continue
      }
      pool.body.push(brush(l,t,w,h,k))
      if (h >= 6 && w >= 10) pool.edge.push(paper(l+.6,t+.5,w-1.2,h-1,k))
      // One dry edge catches the ink on larger cards. No invented text.
      if (w >= 21 && h >= 10) {
        const bx=l+w*.075, by=t+h*.79
        pool.fibre.push('M'+q(bx)+' '+q(by)+'q'+q(.26*w)+' '+q(h*.08)+' '+q(.51*w)+' '+q(-h*.042))
      }
    }
  }
  return [...pools.values()].map(({tone,body,edge,fibre,dabs})=>({
    tone,body:body.join(''),edge:edge.join(''),fibre:fibre.join(''),dabs:dabs.join(''),
  }))
}
