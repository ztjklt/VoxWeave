// Orthographic view. The book lies in XY, with Y along the binding and Z up.
export function projectBook(x, y, z) {
  return [130 + 0.98 * x + 0.2 * y, 116 + 0.72 * (0.98 * y - 0.2 * x) - 0.694 * z]
}

// Integrate the changing tangent of a circular arc across the page. This
// preserves the paper's length as its curl reverses over the spine.
export function bookLeaf(turn) {
  const angle = 0.17 + (Math.PI - 0.34) * turn
  const bend = 0.84 * Math.cos(Math.PI * turn) - 0.46 * Math.sin(Math.PI * turn)
  return (u, v) => {
    const half = (bend * u) / 2
    const chord = 99 * u * (half ? Math.sin(half) / half : 1)
    const a = angle + bend / 2 - half
    const tilt = angle + bend / 2 - 2 * half
    const light = Math.abs(0.82 * Math.cos(tilt) + 0.52 * Math.sin(tilt))
    return { x: chord * Math.cos(a), y: 116 * (v - 0.5), z: chord * Math.sin(a), light }
  }
}
