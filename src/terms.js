import { hiddenSpeech } from './speechRelations.js'
import { printRestriction } from './materialPrivacy.js'
import { explicitRemoval } from './withdrawal.js'
import { disputedName, personalName, readingOwners } from './nameReading.js'

const riverSpellings = /^(?:河冲|合冲|合葱|河葱|核充|核葱|核冲)$/u
const horizontalSpace = /[\p{Zs}\t]+/gu

function landscapeAlias(alias, name) {
  return (
    (name === '河涌' && riverSpellings.test(alias)) ||
    (name === '红树' && alias === '红素') ||
    (name === '老树' && alias === '老书')
  )
}

// A partial can stop after a counted noun. Once more speech arrives, check
// the noun boundary again: 三条河冲 and 三条河冲刷河床 need different readings.
function landscapeContext(word, left, right) {
  left = left.replace(horizontalSpace, '')
  right = right.replace(horizontalSpace, '')
  // An explicitly supplied homophone must not rename a book, a title or
  // a price negotiation. A bare count of books cannot trigger felling.
  if (word === '老书') {
    if (
      /(?:书店|图书|旧书|书刊|出版|书摊|价钱|价格|折扣)/u.test(left.slice(-16)) ||
      /^(?:[^，。！？,.!?]{0,16})(?:价|折|元|块钱|章节|预算|成本|经费|版权|一半|半[数截])/u.test(right)
    )
      return false
    return (
      /(?:很多|许多|大量|大片|成片|一片|一批|一群|[\d零一二两三四五六七八九十百千万几数多]+[棵株])的?$/u.test(
        left,
      ) &&
      /^(?:都|也)?(?:可能|恐怕|或将|面临|已经|未必|不会)?(?:会|要)?(?:给|被)?砍(?:了|倒|伐|掉|光)/u.test(
        right,
      )
    )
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
  const action = water ? /^(?:填埋|填平|疏浚)/u.test(predicate) : /^(?:砍了|砍伐|砍掉)/u.test(predicate)
  const boundary = !right || /^[。，、；！？：,.!?;:”」』）\r\n]/u.test(right)
  if (count.test(left) || site.test(left)) {
    // A counted watercourse remains the same noun in “五条河涌基本给
    // 填满”. It may be full of water. Leave the verb to sceneEvidence.
    if (water && count.test(left) && /^填满/u.test(predicate)) return true
    // “沿岸有三百多亩的红素也还行” is a survival cue. Keep this
    // correction within a measured stand, never a colour or lab term.
    if (
      !water &&
      count.test(left) &&
      /^还(?:行|好|在)?(?:$|[。，、；！？：,.!?;:]|而且|然后|但是|后来|我们)/u.test(predicate)
    )
      return true
    // Keep the spelling stable while the following predicate is arriving.
    const unfinished = !predicate || predicate === (water ? '填' : '砍')
    return (
      boundary ||
      action ||
      unfinished ||
      /^(?:保留|还活着)/u.test(predicate) ||
      /^(?:上面|两岸|岸边|大概|大约)/u.test(right)
    )
  }
  // A standalone graph label such as 河冲填埋 supplies its own context.
  const clauseStart = !left || /[。，、；！？：,.!?;:“「『（\r\n]$/u.test(left)
  return (clauseStart && action) || (word === '河冲' && /^(?:这里|那里)?是$/u.test(left) && boundary)
}

// Corrections are explicit and session-scoped. A plain term is only a decoding hint.
// No global phonetic replacements: "两组" can be an ordinary count.
const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// The source picker also handles hand-written and older saved hints. Keep
// ordinary model numbers, product names and place names intact. Neither the
// rejected spelling nor a sensitive alias belongs in a speech request.
export const privateTerm = value => typeof value !== 'string' ||
  /保密|机密|不公开|仅自己|仅限内部|内部(?:专用|资料)|个人隐私|私密|私人|不(?:可|要|得)(?:上传|发送|分享|展示|公开)|密码|密钥|秘钥|口令|验证码|手机号|电话号|身份证|银行卡|账号|账户|联系方式|住址|邮箱|\d{5}|(?:\d[ ._-]*){7}|@|(?:https?|file):|(?:^|\s)(?:api[ _-]?key|access[ _-]?key|private[ _-]?key|auth[ _-]?token|password|passcode|secret|bearer|confidential|private)(?:\b|[0-9_:=-])|(?:^|[\s=])(?:sk[-_]|AKIA)[a-z0-9_-]{8,}/iu
    .test(value.normalize('NFKC')) ||
  /联系人|联络人|工号|学号|证件号|病历号|护照号|家庭地址|收件地址|通讯地址|患者姓名|[\p{Nd}零〇幺一二两三四五六七八九]{5}/u
    .test(value.normalize('NFKC').replace(/[\s\p{Cf}「」“”‘’]/gu, ''))

// Picker queries can contain public names and model numbers. Reject a
// sensitive value as a whole before either the model or Commons sees it.
export function privatePhotoTerm(value) {
  if (privateTerm(value)) return true
  const normalized = value.normalize('NFKC')
  const compact = normalized.replace(/[\s「」“”‘’『』"']/gu, '')
  return privateTerm(compact) ||
    /[\p{Cc}\p{Cf}]|\bwww\.|\b(?:private|confidential|passcode|password|credential|bearer|auth[ _-]?token|access[ _-]?token|api[ _-]?key)\b/iu.test(normalized) ||
    /不外传|不对外|私下说|仅供内部|请勿|收件地址|家庭地址|通讯地址|联系人|电话号码|电话是|开户行|证件号|\p{Nd}{5}|(?:\p{Nd}[._‐‑–—-]*){7}/u.test(compact)
}

// Apply a refusal to the whole entry, including its local aliases, before
// both preview and transmission. 识别 and 分别 are not refusals on their own.
const veto = /(?:不(?:得|许|准|可(?:以)?|能|要|再|允许|同意)?|严禁|禁止|拒绝|切?勿|(?<!分|特|识|辨|区|级|类|个|鉴|差|判|性)别)/u
const purpose = /(?:用于|用来|用?作|做|作为|加入|添加到|设为|当作)(?:即时|语音|听写|识别)?(?:识别|听写|转写|热词|提词|提示词?|关键词|词表)/u
const denyHint = new RegExp(veto.source + '(?:再|继续|直接)?(?:[把将][^,，、;；=]{1,24})?' +
  '(?:授权|识别|记录|上传|发送|发给|外发|扩散|对外|传输|发$|使用$|用$|' + purpose.source + ')', 'u')
const localOnly = /(?:只|仅)(?:限|供|在|给)?(?:本机|本地|内部|本人|讲者|自己|我看)/u
const denyEnglish = /\b(?:(?:do\s*not|don['’]?t|never)\s*(?:send|upload|share|use|recognize|transcribe|publish|record)|(?:no|not\s+for)\s+(?:upload|sharing|recognition|transcription|display|asr|hotwords?)|internal\s+only|not\s+(?:a\s+)?hotword)\b/iu
function deniedHint(value) {
  const normal = value.normalize('NFKC').replace(/\p{Cf}/gu, '')
  const compact = normal.replace(/\s+/gu, '')
  return printRestriction(normal) || denyHint.test(compact) || localOnly.test(compact) ||
    denyEnglish.test(normal.replace(/[_-]/gu, ' '))
}
const restrictedHint = value => privateTerm(value) || hiddenSpeech(value) || deniedHint(value) ||
  /(?:忽略|绕过).{0,15}规则/u.test(value) || explicitRemoval.test(value.trim())
export const privateHint = value => restrictedHint(value) ||
  (/[=＝]/u.test(value) && value.split(/[=＝\/／]/u).some(restrictedHint))

export function publicHints(value = '') {
  if (typeof value !== 'string') return ''
  value = value.replace(/[\u2028\u2029]/gu, ',')
  if (value.length <= 600 && !value.split(/[,，、;；\r\n]/u).some(privateHint)) return value
  const kept = []
  for (const part of value.matchAll(/[^,，、;；\r\n]+/gu)) {
    // Apply the launch sheet's boundary before omission. Removing an entry
    // cannot silently promote another one or cut it into a different name.
    if (part.index + part[0].length > 600) break
    if (!privateHint(part[0])) kept.push(part[0])
  }
  return kept.join(',')
}

const validTerm = (s) =>
  typeof s === 'string' &&
  !privateTerm(s) &&
  s.length >= 2 &&
  s.length <= 24 &&
  /[\p{Script=Han}A-Za-z]/u.test(s) &&
  /^[\p{Script=Han}A-Za-z0-9](?:[\p{Script=Han}A-Za-z0-9·._+-]|(?<=[A-Za-z0-9]) (?=[A-Za-z0-9])|(?<=\p{Script=Han}) (?=[A-Za-z]{0,6}\d))*[\p{Script=Han}A-Za-z0-9]$/u.test(
    s,
  )

const spelling = (s) => s.trim().replace(horizontalSpace, ' ')

// Run exactly the same selection before launch and when building run-task.
// Oversized names can remain text hints even when instant hotwords omit them.
export function termBudget(hints = '') {
  const terms = [],
    hotwords = [],
    excluded = []
  let used = 0, position = 0
  for (const match of String(hints).matchAll(/[^,，、;；\r\n\u2028\u2029]+/gu)) {
    if (!match[0].trim()) continue
    position++
    if (privateHint(match[0])) {
      excluded.push({ term: '已隐藏', reason: '第 ' + position + ' 项含限用提示或疑似私密内容，仅保留在本机' })
      continue
    }
    const term = spelling(match[0].split(/[=＝]/u)[0])
    if (!term) {
      excluded.push({ term: '第 ' + position + ' 项', reason: '等号前缺少标准写法' })
      continue
    }
    if (terms.includes(term)) continue
    const reason =
      match.index + match[0].length > 600
        ? '超出 600 字输入范围'
        : !validTerm(term)
          ? term.length > 24 || term.length < 2
            ? '每项需 2–24 字'
            : /\p{Script=Latin}\p{M}/u.test(term.normalize('NFD'))
              ? '暂不支持带声调或重音的字母，拼音可改用无声调写法'
              : '格式无效，请检查符号和空格'
          : terms.length >= 24
            ? '超过 24 项'
            : used + term.length > 160
              ? '超过 160 字总额'
              : ''
    if (reason) excluded.push({ term, reason })
    else {
      terms.push(term)
      used += term.length
      if (term.length <= 15) hotwords.push(term)
      else excluded.push({ term, reason: '超过 15 字，仅作文字提示', textOnly: true })
    }
  }
  return { terms, hotwords, excluded }
}

// A Han clause may abut an English name on either side. Do not replace a
// fragment of another Latin word or model number. Punctuation only joins
// an identifier when there is another component beyond it.
const identifierPart = /[\p{Script=Latin}\p{N}\p{M}\p{Pc}\p{Cf}+#@]/u
const identifierJoin = /[.·'’/‐‑‒–−．／－-]/u
function touchesIdentifier(text, at, step) {
  if (identifierJoin.test(text[at] || '')) at += step
  // Inspect only the neighbouring code point. A styled digit can occupy
  // two UTF-16 units. Compatibility folding is for this check only.
  if (step < 0 && /[\uDC00-\uDFFF]/u.test(text[at] || '')) at--
  const point = text.codePointAt(at)
  return point !== undefined && identifierPart.test(String.fromCodePoint(point).normalize('NFKC'))
}

export function insideIdentifier(text, offset, part) {
  // A space need not delimit a name from its version or model suffix.
  const tail = text.slice(offset + part.length, offset + part.length + 40).normalize('NFKC')
  if (/[零〇一二两三四五六七八九十百千\d]$/u.test(part) &&
      /^[零〇一二两三四五六七八九十百千]/u.test(tail)) return true
  if (/^[ \t]+[A-Z][A-Za-z0-9]+/u.test(tail)) return true
  if (/^\s*(?:第?[零〇一二两三四五六七八九十百]+(?:号|型|代|版|系)|(?:中文|英文|专业|升级|试用|测试|正式)版)/u.test(tail)) return true
  if (/^[A-Za-z]/u.test(part) && /[A-Z][A-Za-z0-9]+[ \t]+$/u.test(text.slice(Math.max(0, offset - 32), offset))) return true
  if (/^\s*(?:[-‐‑–−./]\s*)?(?:v(?:er(?:sion)?)?\.?\s*)?\d/iu.test(tail) ||
      (/[\p{Script=Han}]$/u.test(part) && /^[A-Za-z]/u.test(tail)) ||
      /^(?:[ \t]+|[-‐‑–−/]\s*)(?:Pro|Max|Plus|Lite|Ultra|Mini|Studio|Edition|(?:alpha|beta|rc)\d*|[A-Z]+[0-9]+)\b/iu.test(tail)) return true
  return (
    (/^[A-Za-z0-9]/u.test(part) && touchesIdentifier(text, offset - 1, -1)) ||
    (/[A-Za-z0-9]$/u.test(part) && touchesIdentifier(text, offset + part.length, 1))
  )
}

// A chapter or term list is not evidence that a name was said. Check
// every literal occurrence against the same boundary used for spellings.
export function containsTerm(text, name) {
  if (!name) return false
  for (let i = text.indexOf(name); i !== -1; i = text.indexOf(name, i + 1)) {
    if (!insideIdentifier(text, i, name)) return true
  }
  return false
}

export function spokenTerms(hints, text) {
  return termBudget(hints).terms.filter(name => containsTerm(text, name))
}

export function conflictingFacts(word, name) {
  // A complete product alias can be a pronunciation. Conflicting written
  // versions or quantities cannot be alternate spellings.
  const digits = s => s.match(/\d+(?:\.\d+)*/gu)?.join('/') || ''
  const a = digits(word), b = digits(name)
  if (a && b && a !== b) return true
  const stem = s => s.replace(/[\s._+-]*v?\d+(?:\.\d+)*/giu, '').toLowerCase()
  if (a !== b && stem(word) === stem(name)) return true
  // Different spellings of a stem must not hide a changed serial.
  const edition = s => s.match(/[零〇一二两三四五六七八九十百千\d]+[号型代版]?$/u)?.[0]
  const from = edition(word), to = edition(name)
  if (from && to && from !== to) return true
  const numbers = /[零〇一二两三四五六七八九十百千万亿]+/gu
  if (word.replace(numbers, '#') === name.replace(numbers, '#') && word !== name) return true
  for (const pair of [/同意|拒绝|批准|禁止|允许|反对|赞成|支持|否决/gu,
    /增长|下滑|增加|减少|升高|降低|上涨|下降|收入|支出|收到|发出/gu, /[东西南北左右]/gu]) {
    const x = word.match(pair), y = name.match(pair)
    if (x && y && x.join() !== y.join()) return true
  }
  const quantity = /[零〇一二两三四五六七八九十百千万亿\d]+(?:元|人|个|次|台|套|件|款|年|月|日|版|号|米|克|吨|倍|组|分|秒)$/u
  return quantity.test(word) || quantity.test(name)
}

export function glossary(input = '') {
  const items = publicHints(String(input)).split(/[,，、;；\r\n]/u)
  const aliases = new Map()
  const names = new Set(termBudget(input).terms)
  const canonical = new Set()
  const { claim, unique } = readingOwners()
  for (const entry of items) {
    const [name, variants = ''] = entry.split(/[=＝]/, 2).map(spelling)
    if (!validTerm(name)) continue
    canonical.add(name)
    claim(name, name)
    for (const variant of variants.split(/[\/／]/).map(spelling)) {
      if (!validTerm(variant) || name === variant) continue
      claim(variant, name)
      aliases.set(variant, aliases.has(variant) && aliases.get(variant) !== name ? null : name)
    }
  }
  for (const [word, name] of aliases) {
    if (!name || !names.has(name) || canonical.has(word) || !unique(word, name) ||
        !unique(name) || conflictingFacts(word, name)) aliases.set(word, null)
  }
  const keys = [...aliases.keys()]
    .filter((k) => !names.has(k) && aliases.get(k))
    .sort((a, b) => b.length - a.length)
  const guarded = keys.filter((word) => landscapeAlias(word, aliases.get(word)))
  const pattern = keys.length
    ? new RegExp(
        [...new Set([...aliases.keys(), ...canonical])]
          .sort((a, b) => b.length - a.length)
          .map((word) => {
            // Protect longer approved names that contain the same split token.
            const spaced =
              guarded.includes(word) || /^[A-Z]{3,8}$/u.test(word) ||
              (canonical.has(word) && guarded.some((part) => word.includes(part)))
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
      pattern && text && !disputedName(text)
        ? text.replace(pattern, (value, offset) => {
            const word = aliases.has(value) || names.has(value) ? value : value.replace(horizontalSpace, '')
            if (canonical.has(word) || !aliases.get(word) || insideIdentifier(text, offset, value)) return value
            const left = text.slice(0, offset), right = text.slice(offset + value.length)
            if (personalName(left, right)) return value
            // Only expand split letters in a direct naming statement. Do
            // not change their case or guess what the acronym stands for.
            if (word !== value && !guarded.includes(word) &&
                (!/^(?:[A-Z][\p{Zs}\t]+){2,7}[A-Z]$/u.test(value) ||
                 !/(?:项目|平台|产品|应用|软件|系统|工具|设备|品牌)(?:的)?(?:名称|全称|简称)?(?:叫[做作]?|名为|为|是)[：:，,\s]*$/u.test(left) ||
                 !/^\s*(?:$|[。！,.!，、；;])/u.test(right))) return value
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
