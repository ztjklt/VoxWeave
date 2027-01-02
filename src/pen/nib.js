// All coordinates are local to one printed subject. We sample the small
// authored paths once. No viewport reads or path measurements during a take.
const clamp = x => Math.min(1, Math.max(0, x))
const q = x => Math.round(x * 10) / 10
const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y)
const point = (x,y) => ({x,y})
function add(row, x, y) {
  const prev = row.at(-1)
  const length = prev ? Math.hypot(x-prev.x, y-prev.y) : 0
  if (prev && length < .025) return
  row.push({ x, y, at:(prev?.at || 0) + length })
}
const pieces = (length, step) => Math.min(240, Math.max(2, Math.ceil(length / step)))
function join(row, b, c, d, step, limit) {
  const a = row.at(-1)
  const length = dist(a,b) + (c ? dist(b,c) : 0) + (d ? dist(c,d) : 0)
  const n = Math.min(pieces(length, step), limit)
  for (let i = 1; i <= n; i++) {
    const t = i / n, v = 1-t
    const axis = k => d
      ? v*v*v*a[k] + 3*v*v*t*b[k] + 3*v*t*t*c[k] + t*t*t*d[k]
      : c ? v*v*a[k] + 2*v*t*b[k] + t*t*c[k] : v*a[k] + t*b[k]
    add(row,axis('x'),axis('y'))
  }
}

// Restricted to the app's own vector vocabulary. A raw transcript, URL or
// imported drawing can never be interpreted as drawing instructions.
// Long branches can share a point budget across commands. Illustration
// and frame callers retain the full resolution of each segment.
export function flattenPath(path, step = 3.6, limit = 240) {
  if (typeof path !== 'string' || path.length > 6000 || /[^MLCQOZ0-9,. \s-]/u.test(path)) return []
  const values = path.match(/[MLQCZO]|-?(?:\d+\.?\d*|\.\d+)/gu)
  if (!values || !['O','M'].includes(values[0])) return []
  let pos = 0, row
  const get = () => Number(values[pos++])
  const pair = () => point(get(),get())
  const result = []
  while (pos < values.length) {
    const op = values[pos++]
    if (op === 'M' || op === 'O') {
      row = []
      result.push(row)
      const {x,y} = pair()
      if (op === 'M') add(row,x,y)
      else {
        const { x:rx, y:ry } = pair()
        const n = Math.max(16,pieces(Math.PI*(rx+ry),step))
        for (let i=0;i<=n;i++) {
          const a = 2*Math.PI*i/n - 1.93
          add(row, x+rx*Math.cos(a), y+ry*Math.sin(a))
        }
      }
    } else if (op === 'Z') join(row,row[0],null,null,step,limit)
    else if (op === 'L') join(row,pair(),null,null,step,limit)
    else if (op === 'Q') join(row,pair(),pair(),null,step,limit)
    else if (op === 'C') join(row,pair(),pair(),pair(),step,limit)
    else return []
    // Never return a valid-looking prefix for a truncated final command.
    if (pos > values.length) return []
  }
  return result.filter(r => r.length > 1 && Number.isFinite(r.at(-1).at))
}

// Slow drift, tooth of the paper and a changing wrist angle. The ends stay
// on their original anchors. The same stroke can be sampled in a still, a
// printed map or a live drawing without random changes between frames.
export function inkLine(row, seed, width, wobble = .68) {
  const len = row.at(-1).at
  const result = []
  for (let i=0;i<row.length;i++) {
    const {x,y,at} = row[i]
    const a = row[Math.max(0,i-1)], b = row[Math.min(row.length-1,i+1)]
    const n = Math.max(.001,dist(a,b))
    const dx = (a.y - b.y)/n, dy = (b.x-a.x)/n
    const lift = clamp(Math.min(at,len-at) / 13)
    const drift = (.62*Math.sin(seed + at*.094) + .25*Math.sin(seed*.57 + at*.245) +
      .18*Math.cos(at*1.312+seed*3.7)) * lift * wobble
    const pressure = (.72 + .21*Math.sin(.64*seed+at*.07) + .09*Math.cos(seed+at*.21) +
      .11*Math.abs(dx)) * (.46 + .65*clamp(Math.min(at+2,len-at+.65)/10))
    const r = width * .5 * pressure
    result.push({ x:q(x+dx*drift), y:q(y+dy*drift), at, u:dx*r, v:dy*r })
  }
  return result
}
export const hairline = row => row.map((p,i) => (i ? 'L':'M') + p.x + ' ' + p.y).join('')
export const broadline = row => {
  const side = (p,m) => q(p.x+p.u*m) + ' ' + q(p.y+p.v*m)
  return 'M'+row.map(p=>side(p,1)).join('L')+'L'+row.map(p=>side(p,-1)).reverse().join('L')+'Z'
}
