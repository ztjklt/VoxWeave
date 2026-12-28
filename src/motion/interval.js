// A strip of landscape under a quotation. It supplies movement, never a
// guess about the object or sentiment of an unknown or uncertain word.
const { sin, cos, PI } = Math
function bird(g, x, y, t, size, shade) {
  g.save()
  g.translate(x, y)
  g.scale(size, size)
  g.rotate(-0.16 + 0.12 * sin(t))
  g.fillStyle = shade
  const path = (...points) => {
    g.beginPath()
    for (const [x, y] of points) g.lineTo(x, y)
    g.closePath()
    g.fill()
  }
  for (const side of [-1, 1]) {
    g.save()
    g.translate(2, 0)
    const k = sin(t * 4.2 + side * 0.22),
      spread = k * 14
    g.transform(1, 0.08, 0, 1, 0, 0)
    g.fillStyle = side === 1 ? shade : '#709784'
    path(
      [-4, 0],
      [-10, spread * 0.63],
      [-12 + 8 * side, spread],
      [-10 + 14 * side, spread * 1.17],
      [3, spread * 0.63 - 1],
      [6, 1],
    )
    g.restore()
  }
  path([-24, 3], [-6, 0], [4, -2], [11, -1], [18, 2], [9, 1], [4, 3], [-7, 2])
  g.restore()
}
export function riverVerse(g, t, age, level, mirror) {
  g.save()
  if (mirror) {
    g.translate(800, 0)
    g.scale(-1, 1)
  }
  g.globalAlpha *= Math.min(1, age / 0.76)
  const rise = 1 - Math.exp(-age * 3.5)
  const sun = g.createRadialGradient(648, 93, 0, 648, 93, 79)
  sun.addColorStop(0, '#ef9b5545')
  sun.addColorStop(1, '#e78b4600')
  g.fillStyle = sun
  g.fillRect(552, 0, 195, 189)
  g.fillStyle = '#c35839'
  g.beginPath()
  g.arc(645, 105 - rise * 16, 22 + level * 2, 0, PI * 2)
  g.fill()
  for (let a = 0; a < 3; a++) {
    const x = 550 + 10 * a + 20 * sin(0.35 * t + a)
    g.fillStyle = '#f8efdaaa'
    g.beginPath()
    g.ellipse(x + 70, 86 + a * 8, 62 - a * 11, 1.8, 0, 0, PI * 2)
    g.fill()
  }
  for (let j = 0; j < 3; j++) {
    const ridge = new Float32Array(741)
    const ramp = g.createLinearGradient(0, 304, 0, 397)
    ramp.addColorStop(0, ['#588a7570', '#28756798', '#1f574ede'][j])
    ramp.addColorStop(1, '#588a7500')
    const at = (x) => {
      const v = x + 0.55 * j * 16 + 13 * sin(0.37 * t + j),
        height = rise * (36 + 9 * level)
      const f = Math.sin((PI * (x - 30)) / 740) ** 0.8
      return (
        397 -
        (73 - j * 19) * Math.min(1, f * 1.75) -
        height *
          f *
          (0.68 * sin(0.021 * v + j * 4) +
            0.63 * cos(0.011 * v + j * 2) +
            0.13 * sin(0.065 * v + j) +
            0.06 * cos(0.32 * v + j))
      )
    }
    for (let x = 30; x <= 770; x++) ridge[x - 30] = at(x)
    g.beginPath()
    g.moveTo(30, 397)
    for (let x = 30; x < 771; x += 2) g.lineTo(x, ridge[x - 30])
    g.lineTo(770, 397)
    g.closePath()
    g.fillStyle = ramp
    g.fill()
    for (let k = 0; k < 11; k++) {
      g.beginPath()
      for (let x = 30; x < 771; x += 3)
        g.lineTo(x, ridge[x - 30] + (397 - ridge[x - 30]) * k * 0.043 + sin(x / 12 + k / 2) * k * 0.41)
      g.strokeStyle = k === 0 ? '#20584968' : k % 2 ? '#faefd959' : '#1a634535'
      g.lineWidth = k === 0 ? 1.2 : 0.68
      g.stroke()
    }
  }
  for (let i = 0; i < 7; i++) {
    const phi = (t * 0.051 + 0.16 + i * 0.032) % 1
    const s = 0.35 + 0.33 * sin(phi * PI)
    g.globalAlpha = Math.max(0, Math.min(1, age * 1.4)) * Math.sin(phi * PI) ** 0.65
    bird(
      g,
      45 + phi * 675,
      85 + sin(i * 5) * 18 + sin(t * 1.2 + i * 2) * 4 - 0.021 * phi * 675,
      t + i * 2,
      s,
      '#224137',
    )
  }
  g.restore()
}
