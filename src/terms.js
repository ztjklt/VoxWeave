const riverSpellings = /^(?:河冲|合冲|合葱|河葱|核充|核葱|核冲)$/u
const horizontalSpace = /[\p{Zs}\t]+/gu

function landscapeAlias(alias, name) {
  return (name === '河涌' && riverSpellings.test(alias)) || (name === '红树' && alias === '红素') ||
    (name === '老树' && alias === '老书')
}

// A partial can stop after a counted noun. Once more speech arrives, check
// the noun boundary again: 三条河冲 and 三条河冲刷河床 need different readings.
function landscapeContext(word, left, right) {
  left = left.replace(horizontalSpace, '')
  right = right.replace(horizontalSpace, '')
  // An explicitly supplied homophone must not rename a book, a title or
  // a price negotiation. A bare count of books cannot trigger felling.
  if (word === '老书') {
    if (/(?:书店|图书|旧书|书刊|出版|书摊|价钱|价格|折扣)/u.test(left.slice(-16)) ||
        /^(?:[^，。！？,.!?]{0,16})(?:价|折|元|块钱|章节|预算|成本|经费|版权|一半|半[数截])/u.test(right))
      return false
    return /(?:很多|许多|大量|大片|成片|一片|一批|一群|[\d零一二两三四五六七八九十百千万几数多]+[棵株])的?$/u.test(left) &&
      /^(?:都|也)?(?:可能|恐怕|或将|面临|已经|未必|不会)?(?:会|要)?(?:给|被)?砍(?:了|倒|伐|掉|光)/u.test(right)
  }
  const water = word !== '红素'
  const count = water
    ? /[\d零〇一二两三四五六七八九十百千万几数多]+条(?:原生态的?|的)?$/u
    : /[\d零〇一二两三四五六七八九十百千万几数多]+[亩棵株]的?$/u
  const site = water
    ? /(?:湿地的?|原生态的?|疏浚|疏通|原地保留)$/u
    : /(?:湿地的?|两岸的?|沿岸的?|补种|种植|砍伐)$/u
  if (!water && right.startsWith('林')) right = right.slice(1)
  const predicate = right.replace(/^(?:基本上?|都|也|已经?|会|给|被|原地|没有?|未)*/u, '')
  const action = water
    ? /^(?:填埋|填平|疏浚)/u.test(predicate)
    : /^(?:砍了|砍伐|砍掉)/u.test(predicate)
  const boundary = !right || /^[。，、；！？：,.!?;:”」』）\r\n]/u.test(right)
  if (count.test(left) || site.test(left)) {
    // A counted watercourse remains the same noun in “五条河涌基本给
    // 填满”. It may be full of water. Leave the verb to sceneEvidence.
    if (water && count.test(left) && /^填满/u.test(predicate)) return true
    // “沿岸有三百多亩的红素也还行” is a survival cue. Keep this
    // correction within a measured stand, never a colour or lab term.
    if (!water && count.test(left) &&
        /^还(?:行|好|在)?(?:$|[。，、；！？：,.!?;:]|而且|然后|但是|后来|我们)/u.test(predicate)) return true
    // Keep the spelling stable while the following predicate is arriving.
    const unfinished = !predicate || predicate === (water ? '填' : '砍')
    return boundary || action || unfinished || /^(?:保留|还活着)/u.test(predicate) ||
      /^(?:上面|两岸|岸边|大概|大约)/u.test(right)
  }
  // A standalone graph label such as 河冲填埋 supplies its own context.
  const clauseStart = !left || /[。，、；！？：,.!?;:“「『（\r\n]$/u.test(left)
  return (clauseStart && action) ||
    (word === '河冲' && /^(?:这里|那里)?是$/u.test(left) && boundary)
}

// Corrections are explicit and session-scoped. A plain term is only a decoding hint.
// No global phonetic replacements: "两组" can be an ordinary count.
const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const validTerm = (s) =>
  typeof s === 'string' &&
  s.length >= 2 &&
  s.length <= 24 &&
  /[\p{Script=Han}A-Za-z]/u.test(s) &&
  /^[\p{Script=Han}A-Za-z0-9](?:[\p{Script=Han}A-Za-z0-9·._+-]*[\p{Script=Han}A-Za-z0-9])?$/u.test(s)

export function glossary(input = '') {
  const items = String(input)
    .slice(0, 600)
    .split(/[,，、;；\n]/)
  const aliases = new Map()
  const names = new Set()
  for (const entry of items) {
    const [name, variants = ''] = entry.split(/[=＝]/, 2).map((v) => v.trim())
    if (!validTerm(name)) continue
    names.add(name)
    for (const variant of variants.split(/[\/／]/).map((v) => v.trim())) {
      if (!validTerm(variant) || name === variant) continue
      aliases.set(variant, aliases.has(variant) && aliases.get(variant) !== name ? null : name)
    }
  }
  const keys = [...aliases.keys()]
    .filter((k) => !names.has(k) && aliases.get(k))
    .sort((a, b) => b.length - a.length)
  const guarded = keys.filter((word) => landscapeAlias(word, aliases.get(word)))
  const pattern = keys.length
    ? new RegExp(
        [...new Set([...keys, ...names])]
          .sort((a, b) => b.length - a.length)
          .map((word) => {
            // Protect longer approved names that contain the same split token.
            const spaced =
              guarded.includes(word) ||
              (names.has(word) && guarded.some((part) => word.includes(part)))
            return spaced ? [...word].map(escapeRegExp).join('[\\p{Zs}\\t]*') : escapeRegExp(word)
          })
          .join('|'),
        'gu',
      )
    : null
  return {
    names,
    aliases,
    prompt: [...names].join('、'),
    correct: (text) =>
      pattern && text
        ? text.replace(pattern, (value, offset) => {
            const word = value.replace(horizontalSpace, '')
            if (names.has(word)) return value
            if (
              guarded.includes(word) &&
              !landscapeContext(word, text.slice(0, offset), text.slice(offset + value.length))
            )
              return value
            return aliases.get(word) || value
          })
        : text,
  }
}

// A short isolated studio credit can be decoded over a musical interlude.
// This is a review flag, never a deletion or a ban on discussing songwriting.
export function creditLine(text) {
  const raw = String(text || '').trim()
  if (
    /^(?:作词曲|词曲|作词作曲|词曲创作|词曲编曲|中文字幕|字幕翻译|字幕制作|字幕组)[：:\s]+[\p{Script=Han}]{2,4}[。.]?$/u.test(
      raw,
    )
  )
    return true
  const s = raw.replace(/[\p{P}\s]/gu, '')
  if (/^请订阅订阅(?:明镜与点点?栏目|评论请订阅订阅(?:评论)?)$/u.test(s)) return true
  return /^(?:(?:中文)?字幕志愿者[\p{Script=Han}]{0,4}|请不吝点赞订阅(?:转发)?(?:打赏支持明镜与点点?栏目)?|优优独播剧场(?:YoYoTelevisionSeriesExclusive)?)$/iu.test(
    s,
  )
}

export function recordingGroups(records, indices) {
  const groups = []
  let size = 0
  for (const i of indices) {
    const n = records[i]?.text?.length
    if (!n) continue
    if (!groups.length || size + 1 + n > 12000) {
      groups.push([])
      size = 0
    }
    groups.at(-1).push(i)
    size += n + 1
  }
  return groups
}

// Labels double as edit keys. Disambiguate repeated topics on later pages
// without silently overwriting a branch or its source links.
export function appendRecording(before, incoming) {
  const seen = new Set(before.map((b) => b.label))
  return [
    ...before,
    ...incoming.map((b) => {
      let label = b.label
      // "姓名·2" is a private byline in legacy recordings. Never give an
      // ordinary field topic its shape or recycle its original speaker id.
      const field = Array.isArray(b.pointSources) && !b.from
      const width = field || Array.from(b.label).length > 6 ? 12 : 6
      for (let n = 2; seen.has(label); n++) {
        const suffix = field ? '（' + n + '）' : '·' + n
        label =
          Array.from(b.label)
            .slice(0, Math.max(1, width - suffix.length))
            .join('') + suffix
      }
      seen.add(label)
      return { ...b, label }
    }),
  ]
}
