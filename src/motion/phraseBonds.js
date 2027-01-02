import { nounPart } from './nounBoundary.js'

// Keep stronger links inside a name or expression before spending the
// remaining width on a verb with its object. Never change token indices.
const han = /^\p{Script=Han}{1,4}$/u
const lead = /^(?:[你我他她它咱]们?|大家|今晚|这里|那里|原本|一边|[说叫按向往为请想走谈位名个场只]|[你我他她它][在想把要]|[这那每].)$/u
const action = /^(?:[看听读写记量测找试做取开关收拿买装修拍摘学敲搭提放推拉举铺]|\p{Script=Han}[起开出回进到下上好完住清紧]|经过|路过|穿越|参观|叫做|记录|分析|观察|收集|发现|介绍|展示|检查|测量|打磨|校准|寻找|关闭|选择|使用|保存|整理|核对|采用|沿着)$/u
const close = /^[，。？！：；、,.?!:;%％…）】》”’」』)\]]/u
const open = /[（【《“‘「『(\[]$/u
const tail = /[，。？！：；、,.?!:;%％…）】》”’」』)\]]+$/u
const code = /^[a-zA-Z0-9]+(?:[._‑-][a-zA-Z0-9]+)*$/u
const identifier = /\d+(?:\.\d+)?[ \u00a0]?[a-zA-Z]{1,4}\b|[A-Za-z0-9]+(?:[._‑-][A-Za-z0-9]+)+|[A-Z][a-zA-Z]{0,8}[ \u00a0][A-Z][a-zA-Z]{0,8}/gu
const spoken = /(\p{Script=Han})[一了不没]\1|没想到|但是|然而|而是|反而|不过|可是|虽然|起来|下来|出来|一下|[《“「『]\p{Script=Han}{1,4}[》”」』]/gu
let segmenter

function wordSegments(text) {
  segmenter ??= new Intl.Segmenter('zh-CN',{granularity:'word'})
  return segmenter.segment(text)
}

// An accent or another caller may have cut a syllable off a word.
export function naturalBoundary(left, right) {
  return typeof Intl.Segmenter === 'function' &&
    wordSegments(left + right).containing(left.length).index === left.length
}

export function phraseBonds(words, weights) {
  if (words.length < 2 || words.length > 64 || words.reduce((n,w) => n+w.length,0) > 160) return
  const text = words.join('')
  // Offsets use UTF-16 just like Intl, including after astral characters.
  // Accept an attached stop at a word end, never inside another word.
  const core = words.map(w => w.replace(tail,''))
  const offsets = new Map([[0,0]])
  let pos = 0
  words.forEach((w,i) => {
    if (core[i]) offsets.set(pos + core[i].length, i+1)
    pos += w.length
    offsets.set(pos,i+1)
  })
  const bond = (at, strength) => { weights[at] = Math.max(weights[at], strength) }
  function span(start,end,strength) {
    const a = offsets.get(start), b = offsets.get(end)
    if (a == null || b == null) return
    for (let i = a+1; i < b; i++) bond(i,strength)
  }
  for (const pattern of [identifier,spoken])
    for (const m of text.matchAll(pattern)) span(m.index,m.index+m[0].length,7)

  // Accent extraction can split a word. Consult ICU at most once per
  // short fragmented phrase. Keep no transcript cache between frames.
  if (typeof Intl.Segmenter === 'function' && core.some(w => /^\p{Script=Han}$/u.test(w))) {
    for (const {index,segment,isWordLike} of wordSegments(text)) {
      if (isWordLike && segment.length > 1 && han.test(segment) && !segment.startsWith('了'))
        span(index,index+segment.length,6)
    }
  }
  for (let i=1; i<words.length; i++) {
    const a = words[i-1], b = core[i]
    if (close.test(words[i]) || open.test(a)) bond(i,8)
    if (a !== core[i-1] || !b) continue
    if (/^[他她它你我咱]$/u.test(a) && b === '们') bond(i,5)
    if (a === b && han.test(a) && a.length <= 2 && !lead.test(a)) bond(i,5)
    if (code.test(a) && code.test(b)) bond(i,7)
    if (han.test(a) && /^(?:起来|下来|出来|一下|一点|一遍|一眼|一声|清楚)$/u.test(b) && !lead.test(a)) bond(i,5)
    if (action.test(a) && /^(?:了|着|过|开|起|紧|住|好|完)$/u.test(b)) bond(i,5)
  }

  // Between grammatical boundaries, prefer a short object. In longer
  // phrases protect a run of single syllables without swallowing the rest.
  const content = i => nounPart(core[i]) && !lead.test(core[i]) && !action.test(core[i]) &&
    !(core[i] === '画' && han.test(core[i+1]) && core[i+1].length > 1)
  for (let i=0; i<words.length; i++) {
    if (!content(i)) continue
    let j=i, length=core[i].length
    while (words[j] === core[j] && content(j+1)) length += core[++j].length
    const prev = words[i-1]
    for (let k=i+1; k<=j; k++) {
      if (length <= 4) bond(k,4)
      else if (core[k-1].length === 1 && core[k].length === 1) bond(k,4)
      else if (core[k].length === 1 && (k === j || core[k+1].length > 1)) bond(k,3)
    }
    // ASR can leave an actual space between a model number and a noun.
    // Keep it in place and prefer a break after it if the whole run is wide.
    const spaced = /^[ \u00a0]$/u.test(prev)
    const label = spaced ? words[i-2] : prev
    if (length <= 4 && code.test(label || '') && /[A-Z0-9]/u.test(label)) {
      if (spaced) bond(i-1,5)
      bond(i,4)
    }
    if (length <= 3 && (action.test(prev) || prev === '画' ||
        (/^[了着过]$/u.test(prev) && action.test(words[i-2])))) bond(i,2)
    i=j
  }
}
