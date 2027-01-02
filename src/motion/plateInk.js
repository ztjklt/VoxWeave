// The same five strokes are evaluated on both canvases, in the local
// coordinates of the drawing. The mask touches the picture only. Its
// label, number, text, background paper and supporting evidence stay put.
export const sketchablePlate = shot =>
  shot?.kind === 'spread' && shot.layout === 'map' && shot.picture &&
  !['verse', 'scroll'].includes(shot.picture) && !shot.manual && !shot.live && !shot.cover &&
  !!shot.id && shot.id === shot.owner && shot.action === 'introduce'

export const plateMs = 520
const clamp = v => Math.min(1, Math.max(0, v))

export function clipInk(g, progress, left) {
  if (progress >= 1) return
  g.beginPath()
  const mirror = x => left ? 480 - x : x
  for (let i = 0; i < 5; i++) {
    const t = clamp((progress - i * .172) / .305)
    if (!t) break
    const reach = 546 * (t * t * (3 - 2 * t))
    const x = k => mirror(i % 2 ? 514 - k : k - 34)
    const height = k => i * 83 + 45 - (x(k) - 240) * .084 + 5 * Math.sin(k / 76 + i)
    // Broad dry stroke with separate hairs near the advancing edge.
    // Keep the winding identical on the backstroke, including when mirrored.
    const forward = i % 2 === 0
    const start = forward ? 0 : reach
    const end = forward ? reach : 0
    const tooth = y => Math.min(reach, Math.max(0, reach -
      (1 - t) * (10 + 13 * Math.sin(y * 2.5) + 12 * Math.cos(y * .9) + Math.abs(y - 55) * .46)))
    g.moveTo(x(start), height(start) - 62)
    for (let k = 1; k <= 12; k++) {
      const u = start + (end - start) * (k / 12)
      g.lineTo(x(u), height(u) - 60 + 3 * Math.sin(i + k * 3.1))
    }
    for (let y = 2; y < 120 && forward; y += 2) {
      const u = tooth(y)
      g.lineTo(x(u), height(u) - 60 + y)
    }
    for (let k = 0; k <= 12; k++) {
      const u = end + (start - end) * (k / 12)
      g.lineTo(x(u), height(u) + 60 - 2 * Math.cos(i + k * 3.4))
    }
    for (let y = 118; y > 0 && !forward; y -= 2) {
      const u = tooth(y)
      g.lineTo(x(u), height(u) - 60 + y)
    }
    g.closePath()
  }
  g.clip()
}
