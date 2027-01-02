import { normalizeFormulaNumber } from './engine/formulaSyntax.js'
import { displayContext } from './presentationIntent.js'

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
function qualifiedNames(line, name, suffixes) {
  if (!name || !line) return []
  const base = fold(name).trim()
  if (!base || base.includes('\n')) return []
  const parts = line.normalize('NFKC').split(/[,、。;!?：:\n]|(?<!\d)\.|\.(?!\d)/u)
  const forms = new Set()
  const labels = generic.test(base) || isPlaceholder(name) ? suffixes.slice(0, 1) : suffixes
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

const crops = ['局部', '的局部', '选区', '的选区', '截取部分', '的截取部分']
const masks = ['遮盖', '的遮盖', '遮盖版', '的遮盖版', '遮盖副本', '的遮盖副本']
const combine = (first, second) => first.flatMap(a => second.map(b => a + b))
const maskedCrop = combine(masks, crops)
const croppedMask = combine(crops, masks)

export function spokenCropNames(line, card) {
  if (!card?.region) return []
  if (card.reviewReason === 'masked') {
    const pair = card.title?.match(/^(.+) · (遮盖 · 局部|局部 · 遮盖)$/u)
    if (pair) return qualifiedNames(line, pair[1], pair[2].startsWith('遮盖') ? maskedCrop : croppedMask)
  }
  return qualifiedNames(line, card.title?.match(/^(.+?) · 局部$/u)?.[1], crops)
}

function maskedNames(line, card) {
  if (card.reviewReason !== 'masked') return []
  if (card.region) return spokenCropNames(line, card)
  return qualifiedNames(line, card.title?.match(/^(.+?) · 遮盖$/u)?.[1], masks)
}

// A name or alias cannot vouch for masked pixels. Only remove the
// qualifier of the actual derivative. Keep ordinary uses of 马赛克 in
// a literal title, e.g. 马赛克拼贴图, distinct from an editing request.
const conceal = /遮[盖住挡去掉蔽好罩]|掩[盖去掉]|盖[住好]|打上?码|脱敏|去(?:标识化?|辨?识别)|涂[黑掉]|隐[去掉]|抹[去掉]|模糊处理|隐私版|(?:去掉|隐藏|盖上)(?:掉)?(?:姓名|名字|号码|手机号?|电话|住址|地址|头像|人脸|账号|个人信息|隐私)/u
function needsMask(line, card) {
  if (!/[遮打马脱涂隐抹模盖去掩]|redacted|masked/iu.test(line)) return false
  let text = fold(line)
  for (const name of maskedNames(line, card)) text = text.replaceAll(name, '\u0000')
  text = text.replaceAll('\n', '')
  if (conceal.test(text) || /的(?:redacted|masked)(?![a-z])|(?:^|[^a-z])(?:redacted|masked) ?(?:copy|version|副本|版)/u.test(text))
    return true
  const title = fold(card.title).trim()
  if (title && !/马赛克(?:版|副本|处理)|打[了上]?马赛克/u.test(title)) text = text.replaceAll(title, '\u0000')
  return text.includes('马赛克')
}

// A full page is not a fallback for a missing or withheld crop. Do not
// treat an ordinary location within the displayed page as a crop request,
// or infer a region from words that occur inside the literal image title.
export function requestsSelection(line, card) {
  if (!card?.src) return false
  // Don't briefly fall back to a separately approved original while a
  // possessive qualifier is still arriving. A complete location is fine.
  const pending = /的(?:[遮打脱隐涂马裁剪截选局]|马赛)?\s*$/u.exec(line)
  if (pending) {
    const head = fold(line.slice(0, pending.index)).trim()
    if ([...spokenPhrases(card, line)].some(name => head.endsWith(name))) return true
  }
  if (needsMask(line, card)) return true
  if (card.region || !/局部|选区|[框圈截裁剪]|选[中取定]|已选|指定/u.test(line)) return false
  const names = [...phrases(card), ...maskedNames(line, card)].sort((a, b) => b.length - a.length)
  const normalized = line.normalize('NFKC')
  const clauses = normalized.split(/[,、。;!?:\n]/u)
  // Keep individual vetoes as well as a qualifier split by a soft wrap.
  if (normalized.includes('\n')) clauses.push(...normalized.replace(/[\r\n]+/gu, ' ').split(/[,、。;!?:]/u))
  for (const part of clauses) {
    let text = fold(part)
    for (const name of names) text = text.replaceAll(name, '\u0000')
    // Normalize scope words only after masking the approved literal names.
    // This is a veto on the full page, never a new way to authorize a crop.
    text = text
      .replace(/(?:选取|选择|选中|裁剪|选)?[框圈](?:内|里)(?:的?(?:部分|区域|范围|内容))?/gu, '选区')
      .replace(/裁切|剪裁/gu, '裁剪')
      .replace(/(?:被|已经?|所)?(?:手[动工])?(?:[框圈][选定住]|[框圈截裁剪](?:出|下)来?|截选|选[取中定]|已选)/gu, '选中')
      .replace(/(?:裁剪|截取|选中|(?:手[动工])?指定)(?:之后|出来|后|过)?的?(?:部分|区域|范围|选区|版本?|[这那]?[一1]?小?[块片格段])/gu, '选区')
    if (
      /(?:只|仅)(?:要|放|看|展示|出示|显示|保留|用|使用|公开)(?:图中|图上|这张图|这幅图|它|该图)?的?(?:局部|选区|截取的?部分|选中的?区域|裁剪的?(?:部分|区域|范围))/u.test(text) ||
      /\u0000的?(?:局部|选区|截取的?部分|选中的?区域|裁剪的?(?:部分|范围|区域|版本))(?=$|的|中|里|上|下|左|右|放大|即可|就[好行]|吧)/u.test(text) ||
      /(?:裁剪|截取|选中)(?:后|过|出来)?的?(?:这[张幅页]|那[张幅页])?\u0000/u.test(text)
    ) return true
  }
  return false
}

function spokenPhrases(card, line) {
  const words = phrases(card)
  if (!line || !card) return words
  const extra = card.reviewReason === 'masked' ? maskedNames(line, card) : spokenCropNames(line, card)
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

function insideWord(line, start, end, boundary) {
  const alnum = /[a-z0-9]/u
  return (start !== boundary && alnum.test(line[start]) && alnum.test(line[start - 1] || '')) ||
    (alnum.test(line[end - 1]) && alnum.test(line[end] || ''))
}

// The caller supplies eligible cards only. A prefix from the preceding
// transcript may finish a split cue but cannot trigger again on its own.
export function matchPresentation(text, cards, options = {}) {
  const current = fold(text).trim()
  if (!current || !Array.isArray(cards)) return null
  const prefix = fold(options.previousText).trim().slice(-80)
  const line = prefix + current
  const speech = options.localNames ? (options.previousText || '') + text : ''
  // Fold punctuation only after checking the literal wording. Keep exactly
  // the same coordinates as the original. Never alter a match or an alias.
  const guard = options.localNames && text.includes('别展示') ? fold(displayContext(text)).trim() : current
  const guarded = prefix + guard
  const hits = []
  // A row boundary can fall between Latin words or inside a single word.
  // Both readings must compete in the same coordinates. Only accept the
  // added space if an existing literal phrase actually spans the break.
  const gap = options.localNames && /[a-z]$/u.test(prefix) && /^[a-z]/u.test(current)
  const spaced = gap && prefix + ' ' + current
  for (const card of cards) {
    if (gap) {
      for (const phrase of spokenPhrases(card, options.previousText + ' ' + text)) {
        if (!phrase.includes(' ')) continue
        const start = spaced.lastIndexOf(phrase, prefix.length - 1)
        const end = start + phrase.length
        if (start < 0 || end <= prefix.length + 1) continue
        if (insideWord(spaced, start, end)) continue
        if (!blocked(prefix + ' ' + guard, start, end)) hits.push({ card, start, end: end - 1 })
      }
    }
    for (const phrase of spokenPhrases(card, speech)) {
      for (let i = line.indexOf(phrase); i >= 0; i = line.indexOf(phrase, i + 1)) {
        const end = i + phrase.length
        if (end <= prefix.length) continue
        if (insideWord(line, i, end, prefix.length)) continue
        const skip =
          i > prefix.length ? blocked(guard, i - prefix.length, end - prefix.length) : blocked(guarded, i, end)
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
