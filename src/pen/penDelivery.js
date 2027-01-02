import { flattenPath, hairline, inkLine, broadline } from './nib.js'
import { pencilFrame } from './pencilMarks.js'
import { mapContourMillis } from './mapContour.js'

const salt = id => [...String(id)].reduce((n,c) => (31*n + c.codePointAt(0)) % 4057, 17)
const q = x => Math.round(x * 10) / 10
const ramp = x => Math.max(0, Math.min(1, x))

// Use the actual port of each incoming branch. Tall windows may put the
// parent above a card and a reroute can enter it from the far side.
export function incomingPorts({ wires, byId }) {
  const ports = new Map()
  for (const edge of wires) {
    if (edge.kind !== 'local') continue
    const p = edge.points?.at(-1), n = byId.get(edge.to)
    if (!p || !n || !(n.w > 0 && n.h > 0)) continue
    const dx = p.x - n.x, dy = p.y - n.y
    if (Math.abs(dy) <= 1 && Math.abs(Math.abs(dx) - n.w / 2) <= 1)
      ports.set(edge.to, dx < 0 ? 'left' : 'right')
    else if (Math.abs(dx) <= 1 && Math.abs(Math.abs(dy) - n.h / 2) <= 1)
      ports.set(edge.to, dy < 0 ? 'top' : 'bottom')
  }
  return ports
}

// The router emits one cubic or a few straight runs with quadratic elbows.
// Keep the elbows, even on long detours. A compound path would expose every
// subpath at once under a single travelling dash.
export function branchInk(d, breadth) {
  if (typeof d !== 'string' || d.length > 1024 || !/^M[^MOZ]+$/u.test(d) ||
      !(breadth > 0 && Number.isFinite(breadth))) return
  const commands = d.match(/[LCQ]/gu)
  if (!commands || commands.length > 12) return
  const [rail] = flattenPath(d, 5, Math.floor(192 / commands.length))
  if (!rail) return
  const length = rail.at(-1).at
  const seed = salt(d)
  const row = inkLine(rail, seed, breadth, 1.15)
  const grain = []
  // Load the broad side just after leaving the parent. The wrist eases
  // around a bend and rolls off onto the point before the existing end dot.
  // One dry strand splits off on the outside and rejoins at both anchors.
  for (let i = 0; i < row.length; i++) {
    const p = row[i]
    const t = p.at / length
    const a = rail[Math.max(0, i - 2)], b = rail[Math.min(row.length - 1, i + 2)]
    const bend = ramp(9 * (1 - Math.hypot(b.x - a.x, b.y - a.y) / (b.at - a.at)))
    const press = ramp(p.at / Math.min(15, length * .16))
    const lift = ramp((length - p.at) / Math.min(35, length * .23))
    const load = (.74 + .94 * (1 - t)**2 + .42 * bend) * (.46 + .54 * lift)
    // The narrowest sweep has radius 6. Keep even the dry edge and its
    // round cap covered when the temporary mask is removed.
    const radius = Math.max(.001, Math.hypot(p.u, p.v))
    const pressure = Math.min(load, 4.5 / radius)
    p.u *= pressure
    p.v *= pressure
    const split = press * lift * Math.min(1.27 + .42 * Math.sin(seed + t * 9), 5.2 / (radius * pressure))
    grain.push({ x:q(p.x + p.u * split), y:q(p.y + p.v * split) })
  }
  return {
    centre: hairline(row),
    edge: broadline(row),
    shadow: hairline(grain),
    // pathLength=1. CSS converts the world length back to a screen distance.
    pull: Math.min(.15, 10 / length),
  }
}

// Find the join on the existing graphite. Horizontal entry is mirrored
// once on the SVG. An explicit top/bottom port can also pick a later run.
// Never bridge across type to reach a distant edge of an open frame.
export function frameDelivery({ w, h, kind, brief, id, entry, contour }) {
  if (contour) {
    const runs = pencilFrame({ w, h, kind, brief, contour, seed: salt(id) }, { flattenPath, inkLine })
    const span = (mapContourMillis - 28 - 36) / 2
    return runs.map((p, i) => ({ ...p, style: {
      '--ink-at': (span + 28)*i+'ms', '--ink-span': span+'ms',
      '--ink-point': Math.min(.028, 12/p.length),
    }}))
  }
  const vertical = entry === 'top' || entry === 'bottom'
  const x = vertical ? w / 2 : 0
  const y = vertical ? (entry === 'top' ? 0 : h) : h / 2
  let best = Infinity, joint = 0, first = 0, index = 0
  const runs = pencilFrame({ w, h, kind, brief, seed: salt(id) }, {
    flattenPath,
    inkLine(rail, ...args) {
      if (vertical || index === 0) {
        for (const p of rail) {
          const distance = (p.x - x)**2 + (p.y - y)**2
          if (distance >= best) continue
          best = distance
          joint = p.at / rail.at(-1).at
          first = index
        }
      }
      index++
      return inkLine(rail, ...args)
    },
  })
  if (!runs.length) return runs
  if (first) runs.unshift(...runs.splice(first, 1))
  const gap = 24
  // A pair of tiny impressions should not take as long as a broad frame.
  // Finish within fieldDrawing's 530ms slot, including a paint margin.
  const length = runs.reduce((sum, run) => sum + run.length, 0)
  const budget = Math.min(494, Math.round(124 + 18 * Math.sqrt(length))) - gap * (runs.length - 1)
  const weights = runs.map(({ length }) => Math.sqrt(length))
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  let elapsed = 0
  return runs.map((run, i) => {
    const start = Math.round(elapsed)
    elapsed += budget * weights[i] / total
    const style = { '--ink-at': start + i * gap + 'ms', '--ink-span': Math.round(elapsed) - start + 'ms' }
    if (i === 0) {
      if (joint >= .98) style['--ink-from'] = -1.02
      else if (joint > .015) {
        style['--ink-joint'] = joint
        style['--ink-motion'] = joint > .68 ? 'mind-roof' : joint > .32 ? 'mind-bracket' : 'mind-hook'
      }
    }
    return { ...run, style }
  })
}
