// Projection typography only. All parts already belong to the same public
// packet. Never invent a separator, substitute a word or cache prior text.
const opening = /[（〔【《〈「『“‘(\[{]$/u
const closing = /^[，。、！？：；…）〕】》〉」』”’.,!?:;%％)\]}]/u
const sentence = /[。！？!?；;]$/u
const pause = /[，、：,:]$/u
const suffix = /^(?:的|了|着|过|吗|呢|吧|啊|呀|嘛|们|么)$/u
const prefix = /^(?:没|不|无|未|并未|还没|没有|不是|不能|不再|不用|别|把|被|将|向|和|与|在|从|对于|以及|虽然|因为|如果|但是|所以|例如)$/u
const unit = /^(?:[a-zA-Zμµ°]{1,5}[²³]?|[个位张只次件套枚升克辆台把双条棵头本部份班段种组对场封艘元点分秒]|公斤|千克|毫米|厘米|千米|毫升|公里|美元)$/u
const numberEnd = /[\d０-９零〇一二三四五六七八九十百千万亿两]$/u
const followsVerb = /^(?:走|进|出|回|开|起|下|掉|完|清|好)(?:了|来|去)$/u
const eps = 1e-7

// Tokenization for emphasis can cut across a word (a numeral within a
// compound, for example). These extra boundaries affect line breaks only.
function naturalStops(text, segmenter) {
  if (!segmenter) return
  const stops = new Set()
  for (const item of segmenter.segment(text)) stops.add(item.index)
  return stops
}

function breakCost(left, right, natural, space) {
  if (opening.test(left) || closing.test(right)) return 100
  if (!natural) return 65
  if (numberEnd.test(left) && unit.test(right)) return 45
  if (/^\p{Script=Han}$/u.test(left) && followsVerb.test(right)) return 8
  if (sentence.test(left)) return -9
  if (pause.test(left)) return -5
  if (prefix.test(left) || suffix.test(right)) return 8
  if (space) return 2
  return 0
}

// Fill in reading order. A legal word boundary outranks visual balance.
// Reserve space only for punctuation that actually arrived. A preferred
// pause must never turn a fitting pair of rows into three.
export function captionRows(words, columns, limit, measure, segmenter) {
  if (!words.length) return [[]]
  const parts = []
  const widths = [0], indices = [0]
  let offset = 0
  for (const word of words) {
    parts.push({ word, offset })
    offset += Array.from(word).length
    widths.push(widths.at(-1) + measure(word))
    indices.push(indices.at(-1) + word.length)
  }
  const n = parts.length
  const stops = widths[n] > columns + eps && naturalStops(words.join(''), segmenter)
  const lines = []
  for (let start = 0; start < n;) {
    let end = start + 1
    while (end < n && widths[end + 1] - widths[start] <= columns + eps) end++
    // Start a second sentence on its row as soon as the first word
    // arrives. Waiting until overflow would relocate every intervening
    // glyph. Do not displace the first line for an optional third one.
    if (end === n && limit > 1 && !lines.length) {
      for (let k = start + 1; k < n; k++) {
        if (widths[k] < columns * 0.45 || closing.test(words[k])) continue
        if (sentence.test(words[k - 1]) || (widths[k] > columns * 0.5 && pause.test(words[k - 1]))) {
          if (words.slice(k).some(word => word.trim())) {
            lines.push(parts.slice(start, k))
            start = k
          }
          break
        }
      }
    }
    if (end === n) {
      lines.push(parts.slice(start))
      break
    }
    // Once two rows are full, later packets must not reopen the first
    // break. Only look ahead as far as the second row can actually reach.
    let through = end
    if (limit >= 2)
      while (through < n && widths[through + 1] - widths[end] <= columns + eps) through++
    let best = end, cost = Infinity
    for (let k = end; k > start; k--) {
      if (limit >= 2 && widths[through] - widths[k] > columns + eps) break
      const used = widths[k] - widths[start]
      const left = words[k - 1], right = words[k]
      const space = !right.trim()
      // Do not leave a quote, sign or particle attached to the wrong
      // row. Ignore a possible space only for the boundary test.
      const before = left.trim() || words[k - 2] || ''
      const after = right.trim() || words[k + 1] || ''
      const gap = columns - used
      const orphan = used < columns * 0.45
      const penalty = !after ? 110 : breakCost(before, after, !stops || stops.has(indices[k]), space)
      const score = gap + penalty + (orphan ? 10 : 0)
      if (score < cost) {
        cost = score
        best = k
      }
    }
    lines.push(parts.slice(start, best))
    start = best
  }
  return lines
}

// A transient ornament can share spare width, never take a line away
// from the speaker or reflow a line that was already visible.
export function roomForCaptionArt(lines, box, reserve, start, measure) {
  const width = box.columns - reserve
  return box.lines === 2 && width >= 7 && lines[0]?.[0]?.offset <= start &&
    lines.every(line => measure(line.map(p => p.word).join('')) <= width + eps)
}
