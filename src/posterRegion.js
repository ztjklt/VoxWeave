import { maskRGB } from './posterPrivacy.js'
import { withheldIntent } from './presentationIntent.js'

// Directions describe a place on the *already approved bitmap*. They are
// neither an OCR result nor a license to look up its parent page.
const corner = { 左上: 'nw', 右上: 'ne', 左下: 'sw', 右下: 'se' }
const column = { 左: 'left', 中: 'middle', 右: 'right', 一: '1', 二: '2', 三: '3', 四: '4' }
const positions =
  /(?:最)?([左右][上下])(?:角落?|方|侧|边|部|位置|区域)?|(?:最|正)?([左中右])(?:边|侧|间)?(?:的|那|这)?(?:一|1)?[栏列]|第([一二三四五六七八九十\d]+)(?:个)?[栏列]|([上下左右])半(?:边|部(?:分)?|幅|区|张)/gu
const halves = { 左: 'west', 右: 'east', 上: 'north', 下: 'south' }
const pointAt = /看(?!到|见|起来|过|不|得|出|法|似)|留意|注意|观察|展示|出示|放大|指向|框选|聚焦|打开|调出|请放出/u

// A second region may be well formed in speech without having a crop
// resolver. Ambiguity must fall back to the whole approved image. The
// original slide title has already been masked by the caller.
const additionalArea =
  /(?:中间|中部|中央|正中|中心|居中|四周|周围|边缘|两端|左边|左侧|右边|右侧|顶部|上端|上方|下方|底部|底端|另一(?:个)?(?:处|边|侧|栏|列|角|块|区|部分)|其余(?:区域|位置|部分)|另外(?:一)?(?:个|处|区域)|剩下的(?:位置|区域))/u
const multipleTargets = /(?:[两多几二三四五六七八九十2-9](?:个)?(?:处|位置|地方|区域|角落|部分)|各(?:处|个位置|个区域)|分别(?:看|放大|框选|展示|指向)|同时(?:看|展示|放大|框选|指向).{1,50}(?:和|与|及|还有|、|跟))/u

export function posterDirection(line) {
  if (
    !line ||
    !pointAt.test(line) ||
    withheldIntent(line) ||
    /(?:大概|好像|也许|不确定|不清楚|错了|有误|反了|可能|或者?|还是|不要|别|不用|不对|不放大|取消|全图|整张|整幅|整页|回到原图|[?？])/u.test(
      line,
    )
  )
    return
  const found = [...line.matchAll(positions)]
  if (found.length !== 1) return
  const rest = line.slice(0, found[0].index) + '▢' + line.slice(found[0].index + found[0][0].length)
  if (multipleTargets.test(line) || additionalArea.test(rest.replace(/[\s\p{Cf}]/gu, ''))) return
  const clause = line.split(/[，,；;。\n]/u).find((part) => part.includes(found[0][0]))
  if (!pointAt.test(clause) && clause?.trim() !== found[0][0]) return
  const [, at, side, index, half] = found[0]
  if (at) return corner[at]
  if (side) return column[side]
  if (half) return halves[half]
  return column[index] || (/^[1-4]$/u.test(index) ? index : undefined)
}

export function withoutPosition(name) {
  return name
    .replace(positions, '')
    .replace(/^的|的$/gu, '')
    .trim()
}

export function validPosterBox(box) {
  return (
    Array.isArray(box) &&
    box.length === 4 &&
    box.every((v) => Number.isFinite(v) && v >= 0 && v <= 1) &&
    box[2] - box[0] >= 0.015 &&
    box[3] - box[1] >= 0.015
  )
}

export function sampleDimensions(w, h) {
  const scale = Math.min(1, 480 / Math.max(w, h))
  return [Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))]
}

function runs(values, test, minimum = 1) {
  const list = []
  let start = -1
  for (let i = 0; i <= values.length; i++) {
    if (i < values.length && test(values[i])) {
      if (start < 0) start = i
    } else if (start >= 0) {
      if (i - start >= minimum) list.push([start, i])
      start = -1
    }
  }
  return list
}

// A flat cover produces a strong rectangular edge. It is not a chart,
// a column or evidence that a requested corner has visible content.
// Ignore only solid runs of the editor's opaque fill plus the resampling
// fringe. Never use a colour as an indication of permission or alter the
// bitmap. An ordinary page with this same background retains its edges.
function coveredEdges(data, w, h) {
  const filled = i => data[4 * i + 3] === 255 &&
    ((data[4 * i] << 16) | (data[4 * i + 1] << 8) | data[4 * i + 2]) === maskRGB
  if ([0, w - 1, w * (h - 1), w * h - 1].every(filled)) return
  let covered
  for (let y = 0; y < h; y++) {
    let start = -1
    for (let x = 0; x <= w; x++) {
      if (x < w && filled(y * w + x)) {
        if (start < 0) start = x
      } else if (start >= 0) {
        if (x - start >= 4) {
          covered ??= new Uint8Array(w * h)
          for (let row = Math.max(0, y - 2); row <= Math.min(h - 1, y + 2); row++)
            covered.fill(1, row * w + Math.max(0, start - 2), row * w + Math.min(w, x + 2))
        }
        start = -1
      }
    }
  }
  return covered
}

// Use structural contrast, never OCR or guessed words. A fixed upper bound
// keeps work independent of the original scan's pixel count.
function structure({ data, width: w, height: h }, masked) {
  const covered = masked ? coveredEdges(data, w, h) : undefined
  const gray = new Uint8Array(w * h)
  const ink = new Uint8Array(w * h)
  const columns = new Uint16Array(w)
  const horizontal = new Uint16Array(h)
  const first = new Uint16Array(w), last = new Uint16Array(w)
  for (let i = 0; i < gray.length; i++) {
    const n = i * 4
    const value = 0.299 * data[n] + 0.587 * data[n + 1] + 0.114 * data[n + 2]
    gray[i] = 255 + (value - 255) * (data[n + 3] / 255)
  }
  for (let y = 1; y < h; y++) {
    let consecutive = 0, longest = 0
    for (let x = 1; x < w; x++) {
      const i = y * w + x
      if (covered?.[i]) {
        consecutive = 0
        continue
      }
      const top = Math.abs(gray[i] - gray[i - w]) > 32
      if (top) horizontal[y]++
      consecutive = top ? consecutive + 1 : 0
      longest = Math.max(longest, consecutive)
      if (top || Math.abs(gray[i] - gray[i - 1]) > 32) {
        ink[i] = 1
      }
    }
    // A continuous running rule in the header or footer can cross every
    // gutter twice. Keep its ink for panel bounds and blank-area checks.
    if (y <= h * 0.12 || y >= h * 0.96) continue
    if ((y < h * 0.25 || y > h * 0.75) && longest >= w * 0.8) continue
    for (let x = 1; x < w; x++) {
      if (!ink[y * w + x]) continue
      if (!columns[x]) first[x] = y
      last[x] = y
      columns[x]++
    }
  }
  // A short obstruction (including an opaque mask across a gap) produces
  // two nearby horizontal edges. An actual column must occupy the body at
  // more than one height. Keep all pixels in ink for the final content check.
  for (let x = 0; x < w; x++)
    if (columns[x] <= 4 && last[x] - first[x] < h * .15) columns[x] = 0
  // Repeated rules can reveal both edges of panels more accurately than
  // cutting the page into equal halves. Ignore single full-width headers.
  const rows = []
  for (let y = 0; y < h; y++) {
    if (horizontal[y] < w * 0.56 || (rows.length && y - rows.at(-1).y < h * 0.05)) continue
    const parts = runs(ink.subarray(y * w, (y + 1) * w), (n) => n > 0, w * 0.14)
    if (parts.length > 1 && parts.length <= 4 && parts[0][0] < w * 0.15 && parts.at(-1)[1] > w * 0.85)
      rows.push({ y, parts })
  }
  const gutters = runs(columns, n => n <= h * 0.005, Math.max(3, w * 0.016))
    .filter(([a, b]) => a > 0 && b < w)
  return { w, h, ink, columns, rows, gutters }
}

function partitionIndex(code, count) {
  if (code === 'left') return 0
  if (code === 'right') return count - 1
  if (code === 'middle') return count === 3 ? 1 : -1
  return Number(code) - 1
}

function panelBounds(row, index, w) {
  const [left, right] = row.parts[index]
  return [clamp((left - 1) / w), clamp((right + 1) / w)]
}

// A named column needs a real gutter on the page. Do not assume the same
// number of columns, or a uniform width, across documents.
function columnBox(code, { w, h, columns, rows, gutters }) {
  const top = rows.find((row) => row.y < h * 0.22)
  if (top) {
    // A masthead may have its own layout. Check for content underneath
    // each heading and a persistent gutter between neighboring headings.
    for (const [i, [a, b]] of top.parts.entries()) {
      if (!columns.subarray(a, b).some(n => n >= 3)) return
      if (!i) continue
      const last = top.parts[i - 1][1]
      if (!gutters.some(([l, r]) => Math.min(a, r) - Math.max(last, l) >= 2)) return
    }
    const index = partitionIndex(code, top.parts.length)
    if (!top.parts[index]) return
    const [left, right] = panelBounds(top, index, w)
    return [left, clamp((top.y - 2) / h), right, 1]
  }
  const cuts = gutters
    .map(([a, b]) => (a + b) / 2)
    .filter((x) => x > w * 0.14 && x < w * 0.86)
  if (!cuts.length || cuts.length > 3) return
  const bounds = [0, ...cuts, w]
  for (let i = 1; i < bounds.length; i++)
    if (bounds[i] - bounds[i - 1] < w * 0.135 || bounds[i] - bounds[i - 1] > w * 0.69) return
  const index = partitionIndex(code, cuts.length + 1)
  if (!Number.isInteger(index) || index < 0 || index > cuts.length) return
  return [bounds[index] / w, 0, bounds[index + 1] / w, 1]
}

const clamp = (n) => Math.min(1, Math.max(0, n))
// Use both axes to confirm an unequal two-by-two layout. A blank strip
// between bars in just one chart or a standalone heading is insufficient.
// Inspect the outer portion of both columns so a mark across the centre
// cannot hide the row boundary. Never read outside the authorized image.
function panelGrid({ w, h, ink, gutters, columns }, east, south) {
  const divides = gutters.filter(([l, r]) => l > w * .2 && r < w * .8)
  if (divides.length !== 1) return
  const [a, b] = divides[0]
  const middle = (a + b) / 2
  const rows = new Uint16Array(h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (Math.abs(x - middle) > w * .11) rows[y] += ink[y * w + x]
  const gaps = runs(rows, n => n <= 1, Math.max(4, h * .028))
  const splits = gaps.filter(([l, r]) => l > h * .27 && r < h * .77 && r - l <= h * .18)
  if (splits.length !== 1) return
  const [upper, lower] = splits[0]
  const header = gaps.find(([l, r]) => l < .2 * h && r < Math.min(upper * .55, h * .24))
  const start = header?.[1] ?? 0
  // Require four substantial panels. Isolated labels and narrow strips
  // should fall through to the existing single-area reader.
  for (const [l, r] of [[0, a], [b, w]]) {
    for (const [top, bottom] of [[start, upper], [lower, h]]) {
      let lines = 0, left = w, right = 0
      for (let y = top; y < bottom; y++) {
        let n = 0
        for (let x = l; x < r; x++) if (ink[y * w + x]) {
          left = Math.min(left, x)
          right = Math.max(right, x)
          n++
        }
        if (n >= 2) lines++
      }
      if (lines < (bottom - top) * .32 || right - left < (r - l) * .6) return
    }
  }
  const left = columns.findIndex(n => n > 2)
  const right = columns.findLastIndex(n => n > 2)
  return [east ? b / w : clamp((left - 2) / w), south ? lower / h : start / h,
    east ? clamp((right + 2) / w) : a / w, south ? 1 : upper / h]
}

function cornerBox(code, layout) {
  const { w, h, ink, rows } = layout
  const east = code.endsWith('e'),
    south = code.startsWith('s')
  const panel = panelGrid(layout, east, south)
  if (panel) return panel
  const x1 = east ? Math.ceil(0.62 * w) : 0,
    x2 = east ? w : Math.floor(0.38 * w)
  const profile = new Uint16Array(h)
  for (let y = 0; y < h; y++) for (let x = x1; x < x2; x++) profile[y] += ink[y * w + x]
  const occupied = runs(profile, (n) => n > 1)
  const inSide = occupied.filter(([a, b]) => (south ? b > 0.56 * h : a < 0.44 * h))
  if (!inSide.length) return
  // Repeated aligned rules on dashboards identify their rows, even when
  // the heading pushes the dividing line below the middle of the page.
  const first = rows.find((row) => row.y < h * 0.22)
  // Text baselines and chart guides can form as many segments as the
  // headings. Require the panel edges to line up as well. Two rules
  // separated by a clear gap bound the two panels independently.
  const aligned = first && rows.filter(row =>
    row.y > h * 0.38 && row.y < h * 0.68 && row.parts.length === first.parts.length &&
    row.parts.every(([a, b], i) => Math.abs(first.parts[i][0] - a) < w * 0.035 &&
      Math.abs(first.parts[i][1] - b) < w * 0.035))
  if (aligned?.length) {
    const [middle, next] = aligned
    const separated = next && next.y - middle.y < h * 0.16 &&
      profile.subarray(middle.y + 3, next.y - 1).every(n => n <= 1)
    const row = south ? (separated ? next : middle) : first
    const [left, right] = panelBounds(row, east ? row.parts.length - 1 : 0, w)
    const end = middle.y + (separated ? 3 : -2)
    return [left, clamp((row.y - 2) / h), right, south ? 1 : end / h]
  }
  // An isolated strip near the edge (e.g. a branch on an otherwise blank
  // background) can be read at a larger scale than the whole quadrant.
  const gaps = runs(profile, (n) => n <= 1, h * 0.09).filter(([a, b]) => a > 0 && b < h)
  const gap = south ? gaps.at(-1) : gaps[0]
  const top = south ? gap?.[1] : occupied[0][0]
  const bottom = south ? occupied.at(-1)[1] : gap?.[0]
  if (gap && (south ? top > h * 0.61 : bottom < h * 0.39) && bottom - top >= h * 0.055) {
    const px = new Uint16Array(w)
    for (let y = top; y < bottom; y++) for (let x = 0; x < w; x++) px[x] += ink[y * w + x]
    const divide = runs(px, (n) => n === 0, w * 0.012).find(
      ([a, b]) => a < w * 0.7 && b > w * 0.3 && a > 0 && b < w,
    )
    if (divide) {
      const blocks = runs(px, (n) => n > 0).filter(([a, b]) => (east ? a >= divide[1] : b <= divide[0]))
      if (blocks.length) {
        const left = blocks[0][0],
          right = blocks.at(-1)[1]
        if (right - left > w * 0.18 && (east ? left >= w * 0.45 : right <= w * 0.55))
          return [
            clamp(left / w - 0.015),
            clamp(top / h - 0.045),
            clamp(right / w + 0.015),
            clamp(bottom / h + 0.045),
          ]
      }
    }
  }
  return [east ? 0.5 : 0, south ? 0.5 : 0, east ? 1 : 0.5, south ? 1 : 0.5]
}

// An invalid box means "show all authorized pixels". Nothing in this module
// ever receives, fetches or reconstructs the excluded part of a page.
export function resolvePosterRegion(code, image, masked = false) {
  if (
    !code ||
    !image?.data ||
    !Number.isInteger(image.width) ||
    !Number.isInteger(image.height) ||
    image.width < 32 ||
    image.height < 32 ||
    image.width > 480 ||
    image.height > 480 ||
    image.data.length !== image.width * image.height * 4
  )
    return
  const layout = structure(image, masked)
  let box
  if (Object.values(corner).includes(code)) box = cornerBox(code, layout)
  else if (Object.values(halves).includes(code))
    box = [
      code === 'east' ? 0.5 : 0,
      code === 'south' ? 0.5 : 0,
      code === 'west' ? 0.5 : 1,
      code === 'north' ? 0.5 : 1,
    ]
  else if (Object.values(column).includes(code)) box = columnBox(code, layout)
  if (!validPosterBox(box)) return
  const { w, h, ink } = layout
  // A hairline mask may lose its exact fill during downsampling. A lone
  // horizontal or vertical stroke cannot establish a readable detail.
  let count = 0, left = w, right = 0, top = h
  for (let y = Math.ceil(box[1] * h); y < box[3] * h; y++) {
    for (let x = Math.ceil(box[0] * w); x < box[2] * w; x++) {
      if (!ink[y * w + x]) continue
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      if (++count >= 12 && (!masked || (right - left >= 5 && y - top >= 5))) return box
    }
  }
}
