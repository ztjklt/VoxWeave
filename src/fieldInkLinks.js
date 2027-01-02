// Only the public v2 projection's existing kind/label pairs qualify. Published
// wires normally omit status and verified. Never derive a link from note text,
// order, owners, a bridge, or the evidence behind a connection.
const vocabulary = new Map([
  ['cause', ['cause', '导致']],
  ['compare', ['pair', '对比', '对照', '共同点', '前后对照']],
  ['parallel', ['pair', '并列']],
  ['sequence', ['flow', '步骤', '先后']],
  ['progress', ['flow', '先后']],
  ['condition', ['detail', '条件']],
  ['rebut', ['rebut', '反驳']],
  ['support', ['detail', '支持']],
  ['purpose', ['detail', '为了']],
  ['contains', ['detail', '包含']],
  ['application', ['detail', '应用']],
  ['example', ['detail', '举例']],
  ['input', ['detail', '变量']],
  ['defines', ['detail', '解读']],
])

const publicPart = (p) => p && p.public !== false && p.visible !== false &&
  !p.private && !p.hidden && !p.revoked && !p.withdrawn && !p.manual &&
  !p.draft && !p.pending && !p.temporary && !p.suppressed &&
  (p.status == null || p.status === 'confirmed') && (p.verified == null || p.verified === true)

const point = (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y)

// fieldWires rounds up to 38% of the last segment. Keep the nib on the
// remaining straight run, and shorten it near the existing caption.
function shortTip(points, box) {
  const end = points.at(-1), prev = points.at(-2)
  const run = Math.hypot(end.x - prev.x, end.y - prev.y) * (points.length > 2 ? 0.62 : 1)
  if (run < 20) return true
  if (!box) return false
  const dx = Math.max(0, Math.abs(end.x - box.x) - box.w / 2)
  const dy = Math.max(0, Math.abs(end.y - box.y) - box.h / 2)
  return Math.hypot(dx, dy) < 22
}

// Index-aligned with Lines' two existing passes. A missing treatment leaves
// the original link, arrow, text and all visibility controls alone.
export function inkLinks(world, focus, directional, peripheral) {
  if (world?.engineVersion !== 2 || !world.byId?.get || !Array.isArray(world.wires)) return []
  return world.wires.map((e) => {
    const entry = vocabulary.get(e?.kind)
    if (!entry || !entry.includes(e.label, 1) || e.implicit || !publicPart(e)) return null
    const [tone] = entry
    const directed = directional.has(e.kind)
    if (directed !== (tone !== 'pair') || !e.from || !e.to || e.from === e.to) return null
    const a = world.byId.get(e.from), b = world.byId.get(e.to)
    if (!publicPart(a) || !publicPart(b) || a.id !== e.from || b.id !== e.to) return null
    const { points, caption } = e
    if (typeof e.d !== 'string' || !e.d || !Array.isArray(points) || points.length < 2 ||
        !points.every(point)) return null
    const first = points[0], last = points.at(-1)
    if (first.x === last.x && first.y === last.y) return null
    if (caption && (!point(caption) || !Number.isFinite(caption.w) || !Number.isFinite(caption.h) ||
        caption.w < 23 * e.label.length + 32 || caption.h < 40))
      return null
    const short = directed && shortTip(points, caption)
    const near = (focus === e.from || focus === e.to) && !peripheral(e)
    return {
      tone,
      near: near || undefined,
      short,
      tip: directed ? '-ink-' + tone + (short ? '-short' : '') : undefined,
    }
  })
}
