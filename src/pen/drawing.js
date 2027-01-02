import { flattenPath, inkLine, hairline, broadline } from './nib.js'

// A drawing consists of ordered pen lifts, not frame images. Replaying the
// same amount of ink at any pixel density produces the same local geometry.
const pigment = {
  w:'#fff8df', a:'#b4d4bb', j:'#478878', y:'#e9af4e', c:'#d76843', p:'#f2c6a2',
  m:'#a3734c', n:'#8daebb', k:'#203b33', s:'#3054472b', l:'#d8d9c7',
}
const width = { b:4.6, p:3.3, s:2.1, h:1.35, t:3.2, r:3.4, o:2.8, w:2.5, _:0 }
const ink = { h:'#627567', t:'#326d60', r:'#b94a2b', w:pigment.w, o:'#bd8038' }
const clamp = x => Math.min(1, Math.max(0, x))
const smooth = x => x*x*(3-2*x)
const recent = new Map()
export const strokeMillis = 1400

// A dense scene can have a hundred short marks. With a uniform clock
// even its defining contours finish between two display frames. Reserve
// a little of each quarter for one substantial contour, in source order.
// An accent, shadow or stray hair cannot outrank a longer inked outline.
const contourTime = stroke => Math.min(105, 44 + stroke.len * .21) / strokeMillis
function pace(strokes, total) {
  if (!total) return
  const leads = Array(4)
  const score = s => s.len * Math.min(4,s.size)
  for (const stroke of strokes) {
    if (stroke.size < 2.1 || stroke.len < 90) continue
    const slot = Math.min(3, Math.floor(4 * stroke.at / total))
    if (!leads[slot] || score(leads[slot]) < score(stroke)) leads[slot] = stroke
  }
  let reserved = 0
  for (const stroke of leads) {
    if (!stroke) continue
    stroke.contact = true
    reserved += contourTime(stroke)
  }
  const unit = (1 / 1.05 - reserved) / total
  let cursor = 0
  for (const stroke of strokes) {
    stroke.at = cursor
    stroke.span = stroke.span * unit + (stroke.contact ? contourTime(stroke) : 0)
    cursor += stroke.span + 1.6 * unit
  }
}
export const washAlpha = fill => fill === pigment.w ? .985 : fill === pigment.k ? .98 : .91

function writePaths(stroke) {
  stroke.d = hairline(stroke.line)
  if (stroke.size >= 2.1) stroke.ribbon = broadline(stroke.line)
}

// A stamp needs only path strings. A first canvas request for that entry
// restores the pressure samples from the original deterministic commands.
function samples(entry, stampOnly) {
  if (!entry) return
  const hit = recent.get(entry)
  if (hit) {
    recent.delete(entry)
    if (stampOnly || hit.strokes[0]?.line !== null) {
      recent.set(entry,hit)
      return hit
    }
  }
  const [id,,,strokes] = entry
  const result = []
  let at = 0, seed = 7
  for (const ch of id) seed = (seed*23+ch.charCodeAt(0)) % 293
  for (const mark of strokes) {
    const split = mark.indexOf(' ')
    const nib = mark[0], size = width[nib]
    const fill = split === 2 ? pigment[mark[1]] : undefined
    if (size == null || (!size && !fill)) continue
    const color = size ? ink[nib] || pigment.k : undefined
    const paths = flattenPath(mark.slice(split+1).trim(), 3.7)
    for (const path of paths) {
      const len = path.at(-1).at
      const factor = size ? Math.sqrt(len)*1.7 + len*.069 + 5 : 4 + Math.min(13, len*.044)
      const line = inkLine(path, ++seed, size, Math.min(.83, len*.006, size ? .18+size*.17 : .46))
      const prior = hit?.strokes[result.length]
      const stroke = { d:prior?.d ?? null, ribbon:prior?.ribbon ?? '', color, size, fill, at, span:factor, line, len }
      if (stampOnly) {
        writePaths(stroke)
        stroke.line = null
      }
      result.push(stroke)
      at += factor + 1.6
    }
  }
  pace(result, at)
  const picture = { id, strokes:result }
  if (recent.size >= 48) recent.delete(recent.keys().next().value)
  recent.set(entry,picture)
  return picture
}

// Canvas needs the sampled pressure, never the rounded SVG path strings.
function withPaths(picture) {
  if (picture?.strokes[0]?.d === null) {
    for (const stroke of picture.strokes) writePaths(stroke)
  }
  return picture
}

export function penDrawing(entry) {
  return withPaths(samples(entry))
}

export function stampDrawing(entry) {
  return withPaths(samples(entry,true))
}

function lineToPoint(g,p,m) {
  g.lineTo(p.x+p.u*m,p.y+p.v*m)
}
function shape(g,line,last,tip) {
  const start = line[0]
  g.beginPath()
  g.moveTo(start.x, start.y)
  for (let i=1; i<=last; i++) g.lineTo(line[i].x,line[i].y)
  if (tip) g.lineTo(tip.x, tip.y)
}
function tipPoint(a,b,at) {
  const t = (at-a.at)/(b.at-a.at)
  return { x:a.x+t*(b.x-a.x), y:a.y+t*(b.y-a.y),
    u:a.u+t*(b.u-a.u), v:a.v+t*(b.v-a.v) }
}
function paintStroke(g,stroke,stage,alpha) {
  const {at,span,line,len,fill,color,size} = stroke
  const ribbon = size >= 2.1
  const raw = clamp((stage-at)/span)
  const travel = len * (raw*.67 + smooth(raw)*.33)
  let last = line.length-1
  if (raw < 1) while (last && line[last].at > travel) last--
  const tip = last === line.length-1 ? null : tipPoint(line[last],line[last+1],travel)
  // Colour settles into a closed outline only once its tip arrives.
  if (fill && (!size || raw===1)) {
    const strength = size ? smooth(clamp((stage-at-span)/.046)) : smooth(raw)
    g.globalAlpha = alpha*strength*washAlpha(fill)
    shape(g,line,line.length-1)
    g.closePath()
    g.fillStyle = fill
    g.fill()
  }
  if (!size || raw<=0) return
  g.globalAlpha = alpha*.97
  shape(g,line,last,tip)
  g.lineWidth = ribbon ? Math.max(.9,size*.46) : size
  g.strokeStyle = color
  g.stroke()
  if (ribbon) {
    g.fillStyle = color
    g.beginPath()
    g.moveTo(line[0].x+line[0].u,line[0].y+line[0].v)
    for (let i=1; i<=last; i++) lineToPoint(g,line[i],1)
    if (tip) {
      lineToPoint(g,tip,1)
      g.lineTo(tip.x, tip.y)
      lineToPoint(g,tip,-1)
    }
    for (let i=last;i>=0;i--) lineToPoint(g,line[i],-1)
    g.closePath()
    g.fill()
  }
  if (tip && size >= 2.1 && raw>.035) {
    g.beginPath()
    g.arc(tip.x,tip.y,Math.max(1.8,size*.86),0,Math.PI*2)
    g.fillStyle = color
    g.fill()
  }
}
export function drawPen(g,entry,progress=1) {
  if (!(progress>0) || !entry) return
  const drawing = samples(entry)
  g.save()
  const a = Number.isFinite(g.globalAlpha) ? g.globalAlpha : 1
  g.lineCap = g.lineJoin = 'round'
  for (const stroke of drawing.strokes) {
    if (stroke.at >= progress) break
    paintStroke(g,stroke,progress,a)
  }
  g.restore()
}
