import { openFragment, standalone } from './engine/clauseCoverage.js'
import { contentRole, isTransition } from './engine/contentRoles.js'
import { oralReport } from './engine/claimScope.js'
import { evidenceScope } from './engine/evidence.js'
import { publicTerms } from './engine/publicTerms.js'
import { disputed, isQuestion, unreliable } from './statementChecks.js'

// Only consume a whole hesitation or an explicit invitation to talk. Never
// search forwards for a verb: "他让我们看看" and "不是说" have a speaker/scope.
const pause = /^(?:[嗯呃啊唔]+(?:那个|这个)?|好(?:的|了)?|那个|这个(?:呢)?|那么|然后呢|大家好|各位好)[，,。…\s]+/u
const turn = /^(?:那么)?(?:接下来|下面)(?:呢)?[，,。\s]+/u
const subject = /^(?:今天|这次|本次)的?(?:话题|主题)是(?!否|不是)/u
const frame = /^(?:(?:那么|然后呢?|接下来|下面|今天)(?:呢)?){0,2}(?:我(?:们)?|咱们|大家)?(?:今天|现在)?(?:先|再|就)?(?:想|要)?(?:跟大家|和大家|一起)?(?:来)?(?:([说讲看谈聊])一?\1|[说讲看谈聊]一下|介绍一下|[说讲谈聊]的(?:第[一二三四五六七八九十]+个)?(?:话题|主题|问题)?是(?!否|不是))/u
const filler = /^(?:[啊哦唔嗯呃]+|那个|然后呢|关于这个|怎么说呢|(?:这|那)(?:个问题|件事|一点))[，,。！!…\s]*$/u
const weak = /^(?:[这那](?:个|件|些|场|一)|[它他她]们?|大家都知道|所以|于是|但是|而且|才会|就能|的话)|(?:[，,：:；;、…]|\.{2,}|(?:的|把|让|会|在|跟|和|给|要|就是|这个|那个|比如|关于|针对|至于|如果|假如|只有|包括|接着|时候|之前|以后|然后|那么|以及|还是|因为|所以|但是|的话)[。！!]?)$/u

function speechBody(label) {
  let text = label
  while (pause.test(text)) text = text.replace(pause, '')
  const intro = text.replace(turn, '')
  const lead = (subject.exec(intro) || frame.exec(intro))?.[0]
  if (lead) {
    const rest = intro.slice(lead.length)
    // An isolated verb without a pause may itself be the predicate.
    if (!rest || /^[\s，,。:：]/u.test(rest) || /^(?:我们|咱们|今天|接下来|下面|然后)|大家|是$/u.test(lead))
      text = rest.replace(/^[\s，,。:：]+/u, '')
  }
  if (/^(?:这个|那个)[，,]/u.test(label) && /^(?:还|没|已|不|未|是|暂|能|会|在|要|有)/u.test(text)) return label
  return (filler.test(text) || isTransition(text)) && !/^第/u.test(text) ? '' : text
}

const key = text => text.normalize('NFKC').toLowerCase().replace(/\s+|[。.!！…]+$/gu, '')
const useful = text => key(text).length >= 4 && /\p{Script=Han}{2}/u.test(text) &&
  !openFragment(text) && !weak.test(text) &&
  (!/^(?:我们|咱们|大家|[这那]边)/u.test(text) || publicTerms(text).length > 0) &&
  !/^(?:如果|若是|假如|假设|除非|只有|只要|一旦)(?!.*(?:[，,]|就|才|那么|会|[?？]))/u.test(text) &&
  !/^(?:片段|原文片段|话题|记录)\s*\d+/u.test(text)

// Moving to another note or shortening a topic to a noun phrase needs
// stronger evidence than dropping a filler from the very same utterance.
const example = /例子|举例|例如|比如|比方|为例|举个|案例|反例|示范/u
const dependent = /[\p{N}零〇两一二三四五六七八九十百千万亿%％不没未无非否莫勿别仅才若或？?：:“”「」『』]|要是|只要|只有|除非|否则|前提|既然|因为|所以|但|传言|似乎|好像|核实|确认|作废|纠正|收回|改成|应该|觉得|原话|辟谣|猜测|提醒|强调|宣布|[谁哪]|多少|多久|什么|怎么|如何/u
const scoped = text => example.test(text) || dependent.test(text) || isQuestion(text) || disputed.test(text) ||
  unreliable.test(text) || evidenceScope(text) || oralReport(text) || contentRole(text)

const plain = p => !p.role || p.role === 'claim' || p.role === 'observation'

// Also guard the older two-note shortcut before it changes the row ID.
export const plainTopic = point => plain(point) && !scoped(point.label)
export const plainOpening = (first, next) => plain(first) && plainTopic(next)

// An identical, already printed opening has a known boundary. Check
// the whole short label, without asking word segmentation to guess it.
export const compactHeading = label => /^\p{Script=Han}{4,8}[。！]?$/u.test(label) &&
  useful(label) && speechBody(label) === label && !scoped(label)

function options({ points, focus, caption }, row) {
  const lines = points.map(p => {
    const body = speechBody(p.label)
    return { ...p, body, usable: useful(body) }
  })
  const subjects = lines.filter(p => p.body)
  const guarded = lines.filter(p => !plain(p) || (p.body && (!p.usable || scoped(p.body))))
  const complete = text => standalone(text.replace(/[。！!]$/u, ''), text)
  const separate = subjects.length < 2 || (!guarded.length && subjects.every(p => complete(p.body)))
  const result = []
  // With a heading, the earliest distinct public quote and the current
  // or previous bookmark are independent destinations. Do not borrow a
  // fragment of a typeset caption or skip an intervening qualification.
  if (guarded.length && (caption || (row.subject && subjects.length > 1))) return { result, lines }
  if (!guarded.length && (caption || row.subject)) {
    for (const p of subjects) {
      if (p.id === row.id || (caption && p.label !== p.body)) continue
      if (key(p.body) !== key(row.label)) result.push({ id: p.id, label: p.body })
    }
    return { result, lines }
  }
  const anchor = row.subject ? points[0].id : row.id
  for (const p of subjects) {
    const own = p.id === (focus || anchor)
    const text = p.body
    if (!p.usable || (!own && focus)) continue
    if (!plain(p) && !(p.role === 'question' && isQuestion(text)) &&
        !(p.role === 'reported' && oralReport(text))) continue
    // Don't bypass a substantive line unless every statement is
    // independent. A plain opening + one whole note needs no inference.
    if (guarded.length && (guarded.length !== 1 || guarded[0] !== p)) continue
    if (!own) {
      if (!separate) continue
      const role = contentRole(text)
      if (!plain(p) || (role && role !== 'claim') || example.test(text) || oralReport(text) || disputed.test(text)) continue
      if (!complete(text) && (!/[。！!？?]$/u.test(text) ||
          /^(?:在|当|从|对于|关于|为了|根据|至于|比如|只剩|只有|还有|然后|还是|已经|目前|只要|也有)/u.test(text))) continue
    }
    const entire = { id: p.id, label: text }
    if (guarded.length) {
      result.push(entire)
      continue
    }
    // The speaker explicitly supplied a topic boundary. Do not derive
    // headings by cutting an arbitrary sentence at a comma or character.
    const introduced = p.label.slice(0, p.label.length - text.length)
    const topic = /^(?:关于|说到|说起|谈到|谈起)([\p{Script=Han}]{4,16})[，,]/u.exec(text) ||
      (/是[，,：:\s]*$/u.test(introduced) && /^([\p{Script=Han}]{4,16})[，,。]/u.exec(text))
    const phrase = topic && useful(topic[1]) && !scoped(topic[1]) && { id: p.id, label: topic[1] }
    if (!phrase) result.push(entire)
    else if (subject.test(p.label)) result.push(phrase, entire)
    else result.push(entire, phrase)
  }
  return { result, lines }
}

// Use the actual column width after pagination. Reserve the serial, the
// place mark, the detail button and the evidence icon. Match titleRuns'
// unbreakable numbers/words; reject an overflow instead of truncating.
function fits(text, row, page) {
  const { room, type, line, count, across, down, rows } = page
  const start = Math.floor((row.number - 1) / count) * count
  const columns = Math.min(across, Math.ceil(Math.min(count, rows.length - start) / down))
  const controls = (row.current || row.previous ? 3 : 2.6) + (row.evidence ? 1.3 : 0) +
    (row.examples > 1 || row.subject ? Math.max(26 / type, 2) + .5 * String(row.examples).length : 0)
  const width = Math.floor((room / type - 1.1) / columns - controls)
  let remaining = width, lines = line >= type * 2.65 ? 2 : 1
  for (const [token] of text.matchAll(/(?:[+$¥￥€£−-]*\p{N}+(?:[,.:/-]\p{N}+)*(?:[%％‰]|[A-Za-z]+)?|[A-Za-z][A-Za-z0-9_.-]*|.)[，。？！、；：）”]?/gu)) {
    let size = 0
    for (const c of token) size += /[0-9.,:/-]/u.test(c) ? .65 : 1
    if (size > width) return false
    if (size > remaining) {
      if (--lines === 0) return false
      remaining = width
    }
    remaining -= size
  }
  return true
}

// Count a phrase once per group across all pages, including public titles.
// Preserve a fitting opening unless it is empty or shared. Inputs are only
// labels from the already public group, never transcript or detail fields.
export function indexPhrases(page, groups) {
  const mentions = new Map()
  const display = (row, group, text) => row.subject || group?.caption ? row.label + ' · ' + text : text
  const choices = page.rows.map((row, i) => {
    const group = groups[i]
    const { result, lines } = group ? options(group, row) : { result: [], lines: [] }
    // The same sentence under another heading does not make this
    // heading + sentence ambiguous. Bare quotations still compete globally.
    const words = new Set([key(row.label)])
    for (const text of [...lines.map(p => p.body), ...result.map(p => p.label)]) {
      if (!text) continue
      words.add(key(text))
      if (row.subject || group?.caption) words.add(key(display(row, group, text)))
    }
    for (const word of words) mentions.set(word, (mentions.get(word) || 0) + 1)
    return result
  })
  return choices.map((list, i) => {
    const row = page.rows[i]
    for (const q of list) {
      const label = display(row, groups[i], q.label)
      if (mentions.get(key(label)) !== 1 || !fits(label, row, page)) continue
      if (q.id === row.id && label === row.label) return
      // The current/previous reading strip already supplies its full line.
      if (groups[i].focus && q.id !== row.id && mentions.get(key(row.label)) === 1) return
      return { id: q.id, label }
    }
  })
}
