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

const placeholder =
  /^(?:第?[0-9零〇一二两三四五六七八九十百]+(?:张|页|幅|节|章)?|(?:img|image|photo|pic|picture|screen\s?shot|dsc\w?|slide|scan|page|untitled|截[图屏]|屏幕快照|微信图片|图[片像]?|照片|拍摄|插图|幻灯片|扫描件|未命名)[\s_().:-]*[0-9_().: -]*|[a-f0-9-]{12,})$/iu

export function isPlaceholder(s) {
  return placeholder.test(
    String(s ?? '')
      .normalize('NFKC')
      .trim(),
  )
}

const phraseCache = new WeakMap()
function phrases(card) {
  if (!card || typeof card !== 'object') return []
  const old = phraseCache.get(card)
  const granted = !!card.quickGranted && card.visibility === 'auto'
  const title = granted && isPlaceholder(card.title) ? '' : card.title
  const cues = granted ? card.cueHints : undefined
  if (old && old.title === title && old.keywords === card.keywords && old.cues === cues) return old.phrases
  const aliases = typeof card?.keywords === 'string' ? card.keywords.split(/[,，、;；\r\n]+/u) : []
  if (typeof cues === 'string') aliases.push(...cues.split(/[,，、;；\r\n]+/u))
  const result = new Set(
    [title, ...aliases]
      .map((s) => fold(s).trim())
      .filter((s) => [...s].length >= 2 && !generic.test(s) && !s.includes('\n')),
  )
  phraseCache.set(card, { title, keywords: card.keywords, cues, phrases: result })
  return result
}

// A retained selection has its own name. Accept only literal spoken ways of
// qualifying that same name, in one clause. Never read a private parent's
// aliases or infer a crop from its position in the list.
export function spokenCropNames(line, card) {
  const name = card?.region && card.title?.match(/^(.+?) · 局部$/u)?.[1]
  if (!name || !line) return []
  const base = fold(name).trim()
  if (!base || base.includes('\n')) return []
  const parts = line.normalize('NFKC').split(/[,、。;!?：:\n]|(?<!\d)\.|\.(?!\d)/u)
  const forms = new Set()
  const labels = generic.test(base) || isPlaceholder(name)
    ? ['局部']
    : ['局部', '的局部', '选区', '的选区', '截取部分', '的截取部分']
  for (const part of parts) {
    const clause = fold(part).trim()
    for (const ending of labels) {
      const term = base + ending
      const start = clause.lastIndexOf(term)
      if (start < 0) continue
      const rest = clause.slice(start + term.length)
      if (!rest || /^(?:的|中|里|上|即可|就[行好]|吧|[左右][上下]角)/u.test(rest)) forms.add(term)
    }
  }
  return [...forms]
}

function spokenPhrases(card, line) {
  const words = phrases(card)
  if (!line || !card?.region) return words
  const extra = spokenCropNames(line, card)
  return extra.length ? new Set([...words, ...extra]) : words
}

// Avoid showing the wrong poster when a speaker mentions it only to defer
// or rule it out. Check both word orders, including "这张…我们稍后再看".
const withheld =
  /请勿|禁止|先别|别(?:急|给|把|放|看|展示|打开|用|讲|说|提|翻|投)|先不|暂(?:时)?不|并非|还没到|没打算|不(?:该|应该|希望|要|是|会|必|需|再|想|打算|用|放|看|讲|说|提|展示|打开|能|方便|适合|合适|允许|公开|显示|播放|出示|宜|准|投)|跳过|略过|保密|撤[回下销]|取消|说错|暂缓/u
const deferred =
  /预告|稍后|稍晚|晚点|待会|过会|[一1]会儿?|等会|等下|等[一1][下会]|留到|等到.{0,12}(?:再|才)|(?:回头|之后|以后|后面|最后|明天|下半场)(?:再|才|会|将|要|给大家)|下(?:次|[一1]?个?(?:节|章|部分|环节|阶段|话题))/u

// A public heading can repeat a short phrase the speaker actually said.
// Never synthesize it from a normalized alias, a filename, or the next clause.
export function spokenImageName(line, card) {
  const text = line.normalize('NFKC')
  const lower = text.toLowerCase()
  for (const phrase of [...spokenPhrases(card, line)].sort((a, b) => b.length - a.length)) {
    const start = lower.indexOf(phrase)
    if (start < 0 || phrase.length > 26 || isPlaceholder(phrase)) continue
    const name = text.slice(start, start + phrase.length)
    if (/^[\p{L}\p{N} ]+$/u.test(name) && fold(name) === phrase) return name
  }
  return ''
}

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
  const speech = options.localNames ? (options.previousText || '') + text : ''
  const hits = []
  for (const card of cards) {
    for (const phrase of spokenPhrases(card, speech)) {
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
