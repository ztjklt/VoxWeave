// Local pen geometry only. A caller supplies the same two nib functions that
// draw MindWire. No layout reads or clock. The isolated word is used only
// to keep strokes away from punctuation and numbers, never as SVG data.
const q = x => Math.round(x * 10) / 10

export function frameKind({ picture, question, pair, turn }) {
  if (picture) return 'art'
  if (question) return 'question'
  if (pair) return 'pair'
  return turn ? 'turn' : 'idea'
}

// The root of the branch is on the left. Mirroring happens once on the SVG.
// Keep the long edges in the paper margin. Cap the bends in *pixels*, even
// on deep cards. The only jitter in the silhouette comes from the stable id.
function gestures(w, h, kind, seed, brief) {
  const a = seed % 7 - 3
  const b = Math.floor(seed / 7) % 5 - 2
  const r = q(Math.min(h * .28, w * .13, 33 + a))
  const X = t => q(w * t)
  const Y = t => q(h * t)
  const L = 10 + b * .5, R = q(w - 10 + a * .5), B = q(h - 10)
  const M = Y(.5)
  const line = (run, weight, ...path) => ({ run, weight, d: path.join(' ') })

  switch (kind) {
    case 'question':
      // Broad roof, suspended at the far edge. The foot lifts away early.
      return [
        line(0, 2.25, 'M', L + 2, Y(.67),
          'Q', 5, Y(.41), L, 27,
          'C', L + 2, 12, 15, 10, 34, 9,
          'Q', X(.35), 6 + b, X(.51), 10,
          'Q', X(.67), 12, X(.76) + a, 6),
        line(1, 2, 'M', X(.82), 11,
          'Q', R - 24, 8, R - 14, 9,
          'C', R - 2, 10, R, 13, R + 1, 25,
          'Q', R + 3, Y(.32), R - 3, Y(.4)),
        line(2, 2.43, 'M', L - 1, B - 18,
          'Q', L - 2, B + 2, 29, B,
          'C', X(.26), B - 3, X(.36), B + 6, X(.48) + b, B - 3),
      ]
    case 'turn':
      // Two successive turns of the wrist. No arrow, divider or crossed text.
      return [
        line(0, 2.35, 'M', L + 5, Y(.78),
          'C', L - 2, Y(.73), 6, Y(.63), L, M,
          'C', L + 5, Y(.36), L - 3, r, L, 15,
          'Q', L + 1, 8, r + 6, 10,
          'Q', X(.24), 12 + b, X(.48) + a, 8),
        line(1, 2.55, 'M', X(.26), B + 1,
          'C', X(.51), B - 6, X(.69), B + 4, R - 14, B,
          'Q', R + 3, B, R, B - 16,
          'Q', R - 3, M, R + 1, r - 6),
        line(2, 1.55, 'M', R + 3, B - 21,
          'Q', R + 6, B + 5, R - 19, B + 3,
          'Q', X(.80), B + 1, X(.71), B + 4),
      ]
    case 'pair': {
      // Equal reach and pressure on the two margins; nothing between values.
      const t = X(.29) + a
      return [
        line(0, 2.35, 'M', t, 9,
          'Q', r, 7, L + 5, 11,
          'Q', L - 1, 12, L, r,
          'C', L + 2, M, L - 3, B - r, L, B - 9,
          'Q', L, B + 2, r + 7, B,
          'Q', t - 9, B - 2, t + 3, B + 1),
        line(1, 2.35, 'M', w - t - 2, 11,
          'Q', w - r, 6, R - 4, 10,
          'Q', R + 1, 12, R, r,
          'C', R - 2, M - 4, R + 3, B - r, R, B - 10,
          'Q', R - 1, B + 3, w - r - 8, B,
          'Q', w - t + 8, B - 2, w - t - 1, B + 1),
      ]
    }
    case 'art': {
      // Two understated impressions at the incoming tip. The drawing
      // already has a baseline, so leave its three outer margins clear.
      return [
        line(0, 1.84, 'M', L - 3, M - 12,
          'Q', L + 1, M - 8, L + 2, M - 5),
        line(1, 1.46, 'M', L + 1, M + 6,
          'Q', L - 1, M + 10, L - 3, M + 12),
      ]
    }
    default: {
      // Single centred lines receive the end of the branch in the
      // blank space before the first glyph. Leave its baseline to the word.
      const room = Math.max(23, Math.min(107, (w - brief * 52) * .5 - 24))
      if (w >= 540 && h >= 156 && brief > 0 && brief <= 9)
        return [
          line(0, 2.08, 'M', 6, M,
            'C', q(room * .44), M + b, q(room * .74), M - 6 + a, q(room), M - 3,
            'Q', q(room * .87), M - 2, q(room * .71), M + 3),
          line(1, 1.49, 'M', q(room * .68), M + 4,
            'Q', q(room * .83), M + 2, q(room * .91), M + 4),
        ]
      // A loose pressure stroke bends into the bottom edge of a longer
      // sentence. No frame over the text, no disconnected marks.
      const reach = X(.43) + 2 * a
      return [
        line(0, 1.99, 'M', L - 3, M,
          'C', L + 6, M + 1, L - 7, B - r, L + 13, B - 11,
          'C', X(.15), B + 5, X(.25), B + 1, reach, B - 2),
        line(2, 1.24, 'M', X(.20), B + 2,
          'Q', X(.28), B + 2 + b, reach - 9, B - 2),
      ]
    }
  }
}

// Two or three graphite filaments share one sampled spine and one clock.
// The core carries the point. The lighter outside edge runs dry as the hand
// tilts, then both edges converge on the last few pixels of the upstroke.
function graphite(row, seed, light) {
  const length = row.at(-1).at
  const roll = .28 + seed % 23 / 50
  let core = '', leading = '', trailing = ''
  for (const { x, y, at, u, v } of row) {
    const tip = Math.min(1, at / 12, (length - at) / 21)
    const p = (at === 0 ? 'M' : 'L')
    const edge = s => p + q(x + u * s) + ' ' + q(y + v * s)
    core += p + x + ' ' + y
    leading += edge(-.76 * tip)
    if (!light) {
      const grain = Math.max(0, 1 - Math.abs(at / length - roll) * 6)
      trailing += edge((.85 + .88 * grain * grain) * tip)
    }
  }
  const lines = [
    { d: leading, width: .95, opacity: .85 },
    { d: core, width: light ? 1.14 : 1.06, opacity: .96 },
  ]
  if (!light) lines.unshift({ d: trailing, width: .8, opacity: .57 })
  return lines
}

export function pencilFrame({ w, h, kind, seed, brief, contour }, { flattenPath, inkLine }) {
  if (!(Number.isFinite(w) && Number.isFinite(h) && w >= 220 && h >= 94) ||
    Math.max(w, h) > Number.MAX_SAFE_INTEGER) return []
  const s = Number.isSafeInteger(seed) ? Math.abs(seed) % 4057 : 17
  // Keep local work bounded for very wide panels. No per-frame resampling.
  const step = Math.max(5.5, (w + h) / 142)
  return (contour || gestures(w, h, kind, s, brief)).map(({ run, weight, d }) => {
    const [rail] = flattenPath(d, step)
    const wrist = s + run * 7
    return { run, length: rail.at(-1).at, lines: graphite(inkLine(rail, wrist, weight, .61), wrist, run === 2) }
  })
}

// Only refine an existing, isolated emphasis. Never choose a different word,
// underline a comparison as a winner, or put a flick against punctuation.
export function wordPencil({ simpleType, kind, amountCount, featured, units, room, word }) {
  if (!simpleType || featured || amountCount !== 0 || kind === 'question' || kind === 'pair' ||
    !(units >= 1.8 && units <= 6.5 && units * 1.08 <= room) || typeof word !== 'string' ||
    !/^\p{L}[\p{L}\p{M}]*$/u.test(word)) return null

  // Entire drawing fits the existing underline slot. About .24 em of the
  // word is reserved for one small lift, independent of the word's length.
  const inset = 24 / units
  const x = f => q(99 - inset * f)
  if (kind === 'art') {
    // A light rub at the very end, leaving space for the illustration.
    return {
      ink: `M1 8.3 C14 2.3 36 3 54 4.1 Q75 5.4 ${x(.8)} 3.8 Q${x(.18)} 3.5 ${x(0)} 2.1 C${x(.45)} 6.8 78 9.1 52 8.2 Q26 6.8 1 8.3Z`,
      grain: `M14 9.2 Q26 7.1 48 9.1 Q27 8.7 14 9.2Z M${x(1.45)} 9.8 Q${x(.37)} 6.6 ${x(.1)} 6.8 Q${x(.51)} 9.5 ${x(1.45)} 9.8Z`,
    }
  }
  if (kind === 'turn') {
    // The weight arrives late. Lift the point into a separate short glide.
    return {
      ink: `M1 4.2 Q17 5 32 4.2 C54 3.7 71 5.2 ${x(.81)} 3.1 C${x(1)} 7.9 66 10.4 43 9.4 Q8 8.4 1 4.2Z`,
      grain: `M2 3.3 Q12 2.2 26 3.9 Q9 3.4 2 3.3Z M42 10.5 Q62 11.3 75 8.8 Q61 12 42 10.5Z`,
      lift: `M${x(1.24)} 10.1 Q${x(.55)} 6.8 ${x(.08)} .5 C${x(.01)} 5.6 ${x(.33)} 9.4 ${x(1.24)} 10.1Z`,
    }
  }
  // A flatter landing, with the short side of the lead briefly showing.
  return {
    ink: `M.7 8.4 C7 5 23 2.8 38 3.2 C60 4.2 71 2.2 ${x(1.12)} 4.8 Q${x(.72)} 5.8 ${x(1.61)} 7.5 C67 7.5 52 9.4 32 8.5 Q14 7.4 .7 8.4Z`,
    grain: `M5 10.1 C18 8.2 36 10.4 53 9.7 Q22 10.8 5 10.1Z M26 2.1 Q48 .4 61 2.7 Q46 1.8 26 2.1Z`,
    lift: `M${x(.97)} 8.2 Q${x(.9)} 2.4 ${x(.45)} .35 C${x(.36)} 2.2 ${x(.61)} 6.4 ${x(.97)} 8.2Z M${x(.69)} 9.5 Q${x(.26)} 3.1 ${x(0)} 3.9 Q${x(.16)} 8.7 ${x(.69)} 9.5Z`,
  }
}
