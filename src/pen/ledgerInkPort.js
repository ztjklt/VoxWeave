// The performance canvas is centred with object-fit: contain and no padding
// or border. Draw behind it so the paper masks the end of the nib as it opens.
const turn = { left: 0, right: 180, top: 90, bottom: -90 }
const drop = 'M-2 -1 C2 -2 4 -5 8 -4 C13 -3 12 4 7 4 Q3 4 -2 1 Z'
const q = n => Math.round(n * 10) / 10

// subjectBoard and receipt use 800 × 424 units. A single amount occupies
// the wide sheet. On blank, search and itemised pages the right column and
// foot can carry words, prices and controls. Only use the top rule if it
// can't have moved to the bottom alongside a subtotal.
function contact(shot, entry) {
  const wide = !shot.items?.length && shot.main != null && shot.main !== ''
  if (entry === 'left') return [wide ? 80 : 58, 209]
  if (wide && entry === 'right') return [720, 209]
  if (wide) return [400, entry === 'top' ? 46 : 369]
  if (entry === 'top' && !(shot.feeling && shot.items?.length > 1)) return [407, 49]
}

// One slight dip ending in a small pool against the existing edge.
function impression(n) {
  const a = q(n * .31), b = q(n * .64)
  return `M-1 -1.1 C${a} -2.1 ${b} 1.8 ${n-10} -1.5 ` +
    `C${n-6} -2.6 ${n-5} -5 ${n-2} -4.4 C${n+3} -3.6 ${n+2} 4.5 ${n-3} 4.2 ` +
    `C${n-8} 3.9 ${n-7} 1.2 ${n-12} 1.5 C${b} 4.1 ${a} .3 -1 1.2 Z`
}

// On the text side, the loose ends of the brace stay in the unused outer
// margin. SubjectBoard's widest highlight ends at 765 of 800 units. Do
// not draw a second frame around the sheet or cross a price to reach it.
function marginBrace(shot, scale, padding) {
  if (shot.feeling || padding < -1 || padding > 55 * scale ||
      (!shot.items?.length && shot.main != null && shot.main !== '')) return
  const u = n => q(n * scale)
  const x = n => q(padding + n * scale)
  // The caller has already rotated the nib to point inwards from the right.
  return [-1, 1].map(sign => {
    const bend = y => u(sign * y)
    return `M0 0 Q${x(5)} ${bend(.8)} ${x(11)} ${bend(10)}
      C${x(24)} ${bend(30)} ${x(7)} ${bend(56)} ${x(15)} ${bend(96)}
      Q${x(17)} ${bend(111)} ${x(27)} ${bend(sign > 0 ? 113 : 116)}`
  })
}

export function ledgerInkPort(node, entry, end) {
  const shot = node?.performance
  if (shot?.kind !== 'receipt' || shot.layout !== 'map' || shot.picture ||
      node.kind !== 'note' || node.annotation || node.poster || node.folio || node.listPart ||
      node.artSlot || node.hasNotes || !Object.hasOwn(turn, entry)) return
  const { x, y, w, h } = node
  if (![x, y, w, h, end?.x, end?.y].every(Number.isFinite) || w <= 0 || h <= 0) return
  const sx = Math.round(end.x), sy = Math.round(end.y) // fieldWires rounds the SVG spine
  const scale = Math.min(w / 800, h / 424)
  // Leave the standard dot if even the narrowest 35-unit margin cannot
  // hold a drop with its stroke and the router’s rounding allowance.
  if (35 * scale < 14) return
  const orient = angle => `translate(${sx} ${sy}) rotate(${angle})`
  const target = contact(shot, entry)
  if (target) {
    const dx = x + (target[0] - 400) * scale - sx
    const dy = y + (target[1] - 212) * scale - sy
    const length = q(Math.hypot(dx, dy))
    // Extra height from a neighbouring card can leave a large gutter.
    if (length >= 16 && length <= 96)
      return { transform: orient(Math.atan2(dy, dx) * 180 / Math.PI), d: impression(length), reach: true }
  }
  const brace = entry === 'right' && marginBrace(shot, scale, sx - x - 400 * scale)
  return { transform: orient(turn[entry]), d: drop, ...(brace && { brace }) }
}
