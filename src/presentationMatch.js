import { normalizeFormulaNumber } from './engine/formulaSyntax.js'

// Match what the presenter wrote. No phonetic guesses, fuzzy neighbours or
// cues inferred from file paths, notes, outline position or image contents.
function fold(value) {
  if (typeof value !== 'string') return ''
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[。!?;\n]+/gu, '\n')
    .replace(/[^\p{L}\p{N}\n]+/gu, (gap, i, s) =>
      /[a-z]/u.test(s[i - 1] || '') && /[a-z]/u.test(s[i + gap.length] || '') ? ' ' : '',
    )
    .replace(
      /(?<=第)[零〇一二两三四五六七八九十百]{1,8}|[零〇一二两三四五六七八九十百]{1,8}(?=[号版张幅页款组代年月日])/gu,
      (n) => normalizeFormulaNumber(n) ?? n,
    )
}

const generic =
  /^(?:第?[零〇一二两三四五六七八九十百\d]+(?:张|页|个|版|步|部分|幅|节|章)?|[这那上下前后][一1]?[张页个幅版]|海报|图片|照片|插图|配图|素材|展示|看看|来看|文档|内容|分享|主题|设计|制作|作品|大家|我们|这个|那个|今天|现在|接下来|未命名)$/u

const phraseCache = new WeakMap()
function phrases(card) {
  if (!card || typeof card !== 'object') return []
  const old = phraseCache.get(card)
  if (old && old.title === card.title && old.keywords === card.keywords) return old.phrases
  const aliases = typeof card?.keywords === 'string' ? card.keywords.split(/[,，、;；\r\n]+/u) : []
  const result = new Set(
    [card?.title, ...aliases]
      .map((s) => fold(s).trim())
      .filter((s) => [...s].length >= 2 && !generic.test(s) && !s.includes('\n')),
  )
  phraseCache.set(card, { title: card.title, keywords: card.keywords, phrases: result })
  return result
}

// Avoid showing the wrong poster when a speaker mentions it only to defer
// or rule it out. Check both word orders, including "这张…我们稍后再看".
const withheld =
  /请勿|禁止|先别|别(?:急|给|把|放|看|展示|打开|用|讲|说|提|翻)|先不|暂不|并非|还没到|没打算|不(?:该|应该|希望|要|是|会|必|需|再|想|打算|用|放|看|讲|说|提|展示|打开|能|方便|适合|允许|公开|显示|播放|出示)|跳过|略过|保密|撤回|取消|说错|暂缓/u
const deferred =
  /预告|稍后|稍晚|晚点|待会|过会|[一1]会儿?|等会|等下|等[一1][下会]|留到|(?:回头|之后|以后|后面|最后)(?:再|才|会|将|要|给大家)|下(?:次|[一1]?(?:节|章|部分|环节))/u

function blocked(line, start, end) {
  const before = line
    .slice(Math.max(0, start - 16), start)
    .split('\n')
    .at(-1)
  const after = line.slice(end, end + 16).split('\n')[0]
  return withheld.test(before) || withheld.test(after) || deferred.test(before) || deferred.test(after)
}

// The caller supplies eligible cards only. A prefix from the preceding
// transcript may finish a split cue but cannot trigger again on its own.
export function matchPresentation(text, cards, options = {}) {
  const current = fold(text).trim()
  if (!current || !Array.isArray(cards)) return null
  const prefix = fold(options.previousText).trim().slice(-80)
  const line = prefix + current
  const hits = []
  for (const card of cards) {
    for (const phrase of phrases(card)) {
      for (let i = line.indexOf(phrase); i >= 0; i = line.indexOf(phrase, i + 1)) {
        const end = i + phrase.length
        if (end <= prefix.length) continue
        if (i !== prefix.length && /[a-z0-9]/u.test(phrase[0]) && /[a-z0-9]/u.test(line[i - 1] || ''))
          continue
        if (/[a-z0-9]/u.test(phrase.at(-1)) && /[a-z0-9]/u.test(line[end] || '')) continue
        const skip =
          i > prefix.length ? blocked(current, i - prefix.length, end - prefix.length) : blocked(line, i, end)
        if (!skip) hits.push({ card, start: i, end })
      }
    }
  }
  // A more specific phrase wins only if it contains the shorter one. Two
  // independent mentions, or two cards sharing the same cue, stay ambiguous.
  hits.sort((a, b) => a.start - b.start || b.end - a.end)
  let best = null
  for (const hit of hits) {
    if (best && hit.end <= best.end && (hit.start !== best.start || hit.end !== best.end)) continue
    if (best && hit.card !== best.card) return null
    best = hit
  }
  return best?.card ?? null
}
