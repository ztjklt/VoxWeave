import { nounBoundaries } from './nounBoundary.js'
import { naturalBoundary, phraseBonds } from './phraseBonds.js'

// Word segmentation sometimes leaves the final character of a short noun,
// or the counter in a quantity, on its own. The indices below are *soft*
// line-break penalties, never new labels, evidence or accent candidates.
const suffix = /^(?:人员|[员者师生馆厅场室站店院厂楼园校机器体夹件包盒车船路桥树花图库板屏带帽鞋营社坊展班杯赛])$/u
const count = /^[一两二三四五六七八九十百千万几每这那半]$/u
const unit = /^[个名位台部辆座份瓶张块段所杯次件只种家对副双条朵片架本门套棵项场章支把款组颗封班轮卷袋箱道桌层间趟步页天年周月]$/u
// A short verb with a result or destination can be a separate token from 了.
// Keep that particle on the same line when space allows. A word starting
// with 了 (了解, 了结) and any punctuation before it remain independent.
const resultEnd = /^\p{Script=Han}{1,2}[住稳妥完好齐紧清熟满尽净着到通成在进出回给上下起开]$/u
// In speech, 一 is often omitted after an aspect marker. Segmenters may
// then attach a one-character object to the following verb. Keep the
// counter next to this short run, without moving either token's emphasis.
const classifier = /^[本杯碗盆束首幅张封朵辆套摞棵件只盏支袋块盒壶串颗份条瓶卷把个片枚根架匹双箱册扇枝盘台顶层间座面盅团对篮页包碟缕道场段艘部桶摊排栋副幢锅线局]$/u
const apart = /^(?:[了着过的地得在是和与给向去来说就也把让跟都这那你我他她它等才从而又能很还到上下后前不没更再并会有小大新旧好坏长短红绿]|[你我他她它咱]们|这里|那个|这[些个]|再说|之前|以后|之后|所以|出来|过去|回来|起来|下来|然后|里面|几个|但是|真的|可以|还是|继续)$/u
function shortObject(words,i,left,right) {
  if (!/^\p{Script=Han}{1,2}$/u.test(right) || apart.test(right)) return false
  if (classifier.test(left)) {
    const before = words[i-2]
    if (before && /[了着过]$/u.test(before)) return true
    if (right.length===1 && before && (count.test(before) || /[一两几]$/u.test(before))) return true
  }
  return right.length===1 && left.length===2 && count.test(left[0]) && classifier.test(left[1])
}
const punctuation = /[，。；：！？、,;:!?.]+$/u
const contextWord = /^(?:然后|就是|这个|那个|这些|那些|怎么|但是|还是|已经|需要|只是|一起|没有|觉得|一直|开始|可以|应该|因为|所以|现在|我们|他们|大家|今天|明天|昨天|正在|有的|或者|一下|新的|还有|发现|这里|那里|是否|只能)$/u

// A determiner followed by two unsegmented Han characters often names
// one object. Prefer a break *before* the determiner to an orphan syllable.
// Only join the two printed tokens. Never guess a spelling from the context.
const collective = /^(?:所有|全部|这些|那些|每种|各类|各项|各种|这批|那批|这份|那份)$/u
function objectPair(words, i, left, right) {
  if (!/^\p{Script=Han}$/u.test(left) || !/^\p{Script=Han}$/u.test(right) ||
      apart.test(left) || apart.test(right)) return false
  const prev = words[i-2]
  return collective.test(prev) || (prev?.length === 2 && count.test(prev[0]) && classifier.test(prev[1])) ||
    (classifier.test(prev) && count.test(words[i-3]))
}

// Segmenters disagree on whether a delivery verb ends at 给. Bond
// 递 | 给 | 了 and 接 | 过 | 了, without absorbing the noun or the
// start of a new clause. These are line hints only, never extra emphasis.
const toPerson = /^(?:递|转交|转|发|交|还|寄|传|送|分|卖|留|让|借)$/u
function directional(words,i,left,right) {
  if ((right==='给' && toPerson.test(left)) ||
      (right==='交给' && left==='转') || (left==='接' && right==='过')) return true
  if (right!=='了' || (words[i]===right && /^(?:解|结|断|却|然|不起)$/u.test(words[i+1]))) return false
  return (left==='给' && toPerson.test(words[i-2])) ||
    (left==='过' && words[i-2]==='接') || left==='接过'
}

// A card can keep a noun together without charging a canvas line break
// for a guessed counter. A single syllable after 的 may be a fragment
// of an intact word. Before a modifier, a short verb + aspect + counter
// can balance the noun on a narrow line if the verb was split naturally.
function canvasNouns(words) {
  const nouns = nounBoundaries(words)
  for (const i of nouns) {
    const left = words[i-1], right = words[i].replace(punctuation,'')
    if (left.length !== 1 || right.length < 2) continue
    const prev = words[i-2], aspect = words[i-3], verb = words[i-4]
    if (prev === '的' && classifier.test(left) && !naturalBoundary(left,right)) nouns.delete(i)
    if (apart.test(left) && classifier.test(prev) && /^[了着过]$/u.test(aspect) &&
        (!/^\p{Script=Han}$/u.test(verb) || !naturalBoundary(verb,aspect))) nouns.delete(i)
  }
  return nouns
}

export function joinedBreaks(words, nouns = canvasNouns(words)) {
  const joins = new Set()
  for (let i = 1; i < words.length; i++) {
    const left = words[i - 1], right = words[i].replace(punctuation, '')
    if (nouns.has(i)) joins.add(i)
    if (left === '子' && /^(?:里|内|旁|前|后)$/u.test(right) && /^(?:院|屋|桌|箱|柜|房)$/u.test(words[i-2])) joins.add(i)
    if (/^[桌盒箱房院屋柜台椅杯车盘被筷帽袜本瓶桃橘]$/u.test(left) && right==='子' ||
        /^[桌院屋房室厅楼门]$/u.test(left) && /^(?:内|里|外|旁|前|后)$/u.test(right) ||
        /^(?:桌子|院子|屋子|房间|门厅|柜子|箱子|车站|家门|老宅)$/u.test(left) && /^(?:内|里|外|旁|前|后)$/u.test(right))
      joins.add(i)
    if (directional(words,i,left,right) || (count.test(left) && unit.test(right))) joins.add(i)
    else if (collective.test(left) && !apart.test(right) &&
      (/^\p{Script=Han}{2}$/u.test(right) || objectPair(words,i+1,words[i],words[i+1]?.replace(punctuation,'')))) joins.add(i)
    else if (shortObject(words,i,left,right) || objectPair(words,i,left,right)) joins.add(i)
    else if (left === '同' && (right === '一' ||
      (right.length === 2 && right[0] === '一' && unit.test(right[1])))) joins.add(i)
    else if (left === '小' && /^\p{Script=Han}{2}$/u.test(right) &&
      (unit.test(words[i - 2]) || /^(?:一|这|那|每).$/u.test(words[i - 2]))) joins.add(i)
    else if (/^\p{Script=Han}{2,3}$/u.test(left) && !contextWord.test(left) && suffix.test(right) &&
      left.length + right.length <= 4) joins.add(i)
    else if (right==='了' && (resultEnd.test(left) || /^(?:来|到|走|办|进|出|回|收|带|拿|找|站|开|送|用|过|做|说|搭|装)$/u.test(left)) && !contextWord.test(left) &&
      (words[i]!==right || !/^(?:解|结|断|却|然|不起)$/u.test(words[i+1]))) joins.add(i)
  }
  return joins
}

// Each printed token keeps its index, entrance time, emphasis and literal
// text. Leave a gap before a forced break and let narrow lines break again.
export function lineGroups(words, capacity, turn, breakAt) {
  const nouns = nounBoundaries(words)
  const joins = joinedBreaks(words, nouns)
  const weights = words.map((word,i) => {
    if (joins.has(i)) return 6
    if (capacity >= 6 && i > 0 && word === '的' && nouns.has(i+2) &&
        /^\p{Script=Han}{1,4}$/u.test(words[i-1])) return 3
    return 0
  })
  phraseBonds(words, weights)
  // Same em estimate as MotionScore, in hundredths to avoid rounding a
  // mixed identifier over the edge. Prefix widths make every fit check O(1).
  const widths = [0], room = Math.floor(capacity * 100 + 1e-8)
  for (const word of words) {
    let width = widths.at(-1)
    for (const ch of word) width += ch.codePointAt(0) < 128 ? 64 : 100
    widths.push(width)
  }
  // Leave CSS balance at least one good two-line split per spoken clause.
  // Do not relax punctuation, an existing bond or an intact segmented word.
  let start = 0
  for (let end=1; end<=words.length; end++) {
    if (end !== turn && end !== breakAt && end !== words.length) continue
    if (end < words.length) weights[end] = 0
    const total = widths[end] - widths[start]
    if (total > room && total <= 2*room) {
      let cut, best = Infinity
      for (let i=start+1; i<end; i++) {
        const left = widths[i] - widths[start]
        if (left > room || total-left > room || weights[i] >= 5) continue
        const score = weights[i]*300 + Math.abs(total-2*left)
        if (score < best) { best = score; cut = i }
      }
      if (cut != null) weights[cut] = 0
    }
    start = end
  }
  // Merge strongest neighbours first. Only the two exterior endpoints
  // of an interval are ever consulted at a still-open boundary.
  const first = words.map((_,i) => i), last = [...first]
  for (let strength=8; strength>0; strength--) {
    for (let i=1; i<words.length; i++) {
      if (weights[i] !== strength) continue
      const a = first[i-1], b = last[i]
      const limit = strength >= 7 ? room : Math.min(room, nouns.has(i) || strength === 4 ? 600 : 500)
      if (widths[b+1]-widths[a] > limit) continue
      first[b] = a
      last[a] = b
    }
  }
  const groups = []
  for (let i=0; i<words.length; i=last[i]+1)
    groups.push(Array.from({length:last[i]-i+1}, (_,k) => i+k))
  return groups
}

// Let a short spoken pause choose two lines of equal weight. Require
// real room on both sides, including the comma. Never cut a token,
// add punctuation, infer a causal relation, or shrink an entire slide.
export function inkPause(words, width, font) {
  if (!(font >= 30 && width > 0)) return
  const phrase = words.join('')
  if (!/^\p{Script=Han}{4,11}[，,]\p{Script=Han}{4,11}$/u.test(phrase)) return
  const at = words.findIndex(word => /[，,]$/u.test(word)) + 1
  if (!at || at >= words.length) return
  const a = words.slice(0,at).join('').length
  const b = phrase.length - a
  if (Math.min(a-1, b) < .55 * Math.max(a-1, b) ||
      (a + b) * font <= width - 4) return
  const size = Math.min(font, Math.floor(width / Math.max(a, b)))
  if (size >= Math.max(30, font - 7)) return { at, size }
}

// Let short illustrated sentences use the same large type as plain speech.
// Try only real breaks between word groups. A bound name, action or unit
// must still fit on one line and the paper has room for at most two lines.
export function illustratedSize(words, width, height, base) {
  const text = words.join('')
  if (height < 266 || width < 275 || text.length > 16 ||
      !/^\p{Script=Han}+$/u.test(text)) return base
  const cells = Array.from(text).length
  let left = 0, longest = cells
  const groups = lineGroups(words, 5)
  for (const group of groups) {
    for (const i of group) left += Array.from(words[i]).length
    longest = Math.min(longest, Math.max(left, cells - left))
  }
  // A single pronoun beside a complete gesture reads as a nameplate.
  // Keep the subject on the same line if the full sentence still fits
  // at a legible size. Do not break up the underlined phrase.
  if (cells <= 8 && longest === cells - 1 && groups.length === 2) {
    const single = Math.floor((width - 6) / cells)
    if (single >= 37) return Math.min(46, single)
  }
  // A little extra paper for the freehand stroke and font substitution.
  return Math.max(base, Math.min(46, Math.floor((width - 6) / longest)))
}
