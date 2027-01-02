import { assertedCause, clauses, openFragment, standalone } from './engine/clauseCoverage.js'
import { headingTerms, publicTerms } from './engine/publicTerms.js'
import { liveSourceSafe, captionAfterCondition } from './motion/album.js'
import { conditionalClause } from './captionScope.js'
import { spokenExcerpt } from './spokenExcerpt.js'
import { suppressAccent } from './motion/visualAccent.js'

// A wash over existing caption glyphs only. Offsets address this rendering
// of this utterance. They can never form a node, title, request or archive.
const length = (text) => Array.from(text).length
const clean = (text) => text.replace(/\s+/gu, ' ')
const reserved =
  /[\p{N}A-Za-z=＋+%％<>“”‘’「」『』"'《》]|[零〇一二三四五六七八九十百千万亿两]+(?:元|人|个|条|项|件|天|次|年|月|日|秒|度|班|点|万|亿|倍|块)|星期|周[一二三四五六日天]|名字|名称|名叫|叫做|称为|命名|同学|老师|先生|女士|教授|经理|博士|公司|学院|大学|集团/u
const dependency =
  /例如|比如|是否|能否|也许|或者|还是说|撤回|作废|不对|改为|改成|改到|(?<!淹|沉|埋|吞)没|不|并非|未|禁止|取消|口误|更正|说反|说错|纠正|原本|本来|以为|认为|曾经|打算|可能|计划|预计|准备|希望/u
const dangling =
  /(?:的?时候|之前|之后|为了|关于|的话|因为|到时候|有些|有的|比如|而且|但是|首先|那就|然后|可能|叫|还是|可以|能够|就是|需要|现在|刚才|已经|还在|招收|通过|根据|依据|按照|为了|随着|其中|这个|那个|一些|一种|一个|这些|那些|[是要着到将了的把在有给让向已想跟和也对能从于会更])$/u
const completeAction =
  /(?:已经|终于|刚刚|正在|能够|支持|可以|完成了|解决了|实现了|发现了|遇到了|包含|包括|具有|完成|增加了|减少了|变成了|保留了|恢复了|更新了|开始了|决定了).{2,}|(?:成功|完成|结束|有效|通过|解决|上线|恢复|出发|开始|打开|关闭|出现|更新|完成了|结束了|成功了|上线了|恢复了|出现了|更新了|流畅|顺利|清晰|稳定|正常)的?$/u
// Distinguish a complete predicate from the beginning of a list, a
// preparatory phrase or a recognizer cut immediately after a verb.
const openPredicate =
  /(?:正在|准备|尝试|打算|考虑|需要|负责|可以|能够|希望|计划|直接|会)(?:更新|检查|整理|查看|看到|听到|获得|找到|完成|提供|展示|介绍|生成|使用|增加|发送|处理|切换|选择|支持|保留|记录|解决|实现|修订|规划|决定|补充|说明|发布|安排|确认|核对|比较|建立|改进|调整|设计|优化|分析|减少|开始)$|(?:依据|根据|按照|随着|为了|通过对|直到|有了|在.+(?:之?前|之?后|当中|之中))|(?:关于|所需|产生的|新的|其他|第一个|不同的|目前的|以后|之前|的时间|的过程|的情况|的方面|的内容|为例|作为|来看|等等|接下来|然后|于是|如何|该怎么|那种|很多|任何|另外|对于|包括|拥有|设想|其中)$/u
const finishedPredicate =
  /^[\p{Script=Han}]{2,14}(?<!的)(?:(?:获得|取得|得到|建立|使用|采用|提供|展示|公布|生成|改进|保留|成为|保存|形成|处理|降低|减少|达到|完成|找到|作出|增加|解决|带来|促进|保护|实现|启动|改变|避免|发起|改善|采取|遇到|带给)了?|具备|拥有|需要|有助于|负责|允许|包含|适合|属于|依靠|用来|用于|用的是)[\p{Script=Han}]{2,12}$/u
const description =
  /^[\p{Script=Han}]{2,10}(?:重点|关键|优势|目标|任务|核心|职责|主题|功能|特点|作用|原理|难点|意义|区别|用途|目的|范围|来源)(?:是|在于)[\p{Script=Han}]{2,12}$|^[\p{Script=Han}]{2,10}(?:是由|由)[\p{Script=Han}]{2,10}(?:负责|完成|完成的|承担|制作|组成|发起|管理|维护|保管|运营|支持)$|^[\p{Script=Han}]{2,14}(?:比较|更加|非常|变得|变成|逐渐)(?:简单|方便|复杂|困难|清楚|清晰|丰富|明显|直接|相似|接近|容易|灵活|准确|熟练|可靠|稳定|安全|顺利|繁琐|有趣|直观|有效|合适)$/u
const pending =
  /(?:尚待|等待|待|有待|仍需|还需|需要|再次|重新).{0,5}(?:核实|确认|检查|核对|复查|验证|讨论|商量|决定|评估|批准|审批|审核)|暂时|暂且|仅供|待定|再看看|可能性/u
const qualifier =
  /^(?:但|其实不|只是|然而|不过|不|没|并非|并不|而非|而是|除了|除外|仅限|只限|只在|前提|当且仅当|在.+条件下|尚未|还要|仍需|还得|仍然要|未能|本来)/u
const continuation =
  /(?:接下来我们|然后我们|另外我们|下面我们|接着我们|紧接着|除此之外|与此同时|下一步我们|下一项是)/gu
const correction = /(?:不对|不是|并非|有误|口误|更正|纠正|说错|说反|撤回|收回|改口|改为|改成|改到|应该是|别再|作废|刚才.{0,8}错)/u
const piece = /第[零〇一二三四五六七八九十百千万亿两]|[两三四五六七八九十百千亿]|(?:依据|根据|按照|随着|为了|通过对|一边|分别|故意|错误|误认|从.+到|以前|原来|目的|有个|当时|的时候|之间|的时间|的问题)/u
const conversion =
  /^[\p{Script=Han}]{1,9}(?:可以|能够|已经|正在)?(?:将|把)[\p{Script=Han}]{2,8}(?:转换|转化|转变|改造|改建|整理|归纳|编写|加工|分解|合并|组合|翻译|分配)(?:成|为)[\p{Script=Han}]{2,8}$/u
const explanation =
  /^[\p{Script=Han}]{2,11}(?:的(?:好处|优点|缺点|收益|价值|原因|结果|用途|优势|意义|作用)(?:是|在于)|让[\p{Script=Han}]{2,6}(?:逐渐|重新|明显|更加)|(?:淹|沉|吞|埋)没了)[\p{Script=Han}]{2,12}$|^(?:这|那)(?:也|就)?是[\p{Script=Han}]{2,12}的(?:结果|成果|意义|作用|初衷|目标|优点|优势|来源|价值|依据|区别|用途)$/u

// A speaker may signpost a list of topics. Only wash a complete action
// or noun phrase, never the ordinal, the introductory words or a name.
// This extra range lives in a draft and cannot become an opening title.
function signpostedTopic(raw) {
  const match = /^(?:(?:第[一二三四五六七八九十]{1,2}(?:项|个|点|步|类|种|部分|方面|阶段))(?:是|介绍|讨论)|(?:我们|我|现在|接下来|下面|然后)(?:接下来|现在|先|再|来|跟大家|给大家|向大家){0,3}(?:介绍|分享|讨论|讲解|讲|聊)(?:一下|的是)?)([\p{Script=Han}]{4,16})$/u.exec(raw)
  const body = match?.[1]
  if (!body || reserved.test(body) || piece.test(body) || openFragment(body) || dangling.test(body) ||
    openPredicate.test(body) || pending.test(body) || assertedCause(body) ||
    /叫|名|姓|谁|哪|什么|怎么|如何|尚|已经|已被|了|先|再来|某|我的|他的|她的|一些|一个|我们|你们|他们|认为|当前|自己|如下|包括|^关于|(?:应该|必须|要|将要|可能|会|正在|可以|需要|能够|暂|新的|还|让|把|第)/u.test(body)) return
  if (/^(?:检查|培训|优化|规划|改进|改善|保护|分析|处理|比较|调整|研究|整理|创建|收集|完成|实现|搭建|增加|减少|建立|设计|识别|记录|保存|修复|确定|选择|提高|更新|协调|准备|核对|验证|评估)[\p{Script=Han}]{2,14}$/u.test(body) ||
      /[\p{Script=Han}]{2,12}(?:规划|治理|保护|管理|控制|特点|原理|方法|变化|结构|改造|功能|工作|流程|处理|应用|建设|发展|设计|实践|策略|分析|保障|维护|研究|环境|服务|技术|安全|原因|分布|现象|方案)$/u.test(body)) return body
}

export function keepPreviousLine(previous, next) {
  if (!previous || !next || correction.test(next)) return false
  // When another value arrives let the live line own the number. A carried
  // amount has no subject on the new row and may already be obsolete.
  const value = /[\p{N}零〇一二三四五六七八九十百千万亿两]/u
  return !(value.test(previous) && value.test(next))
}

function allowed(event) {
  return typeof event?.text === 'string' && !!event.text && !event.private && !event.speakerReview && !event.replayed &&
    !event.withdrawn && !event.checking && !event.review && !event.captionCheck &&
    !event.imported && !event.draft && !event.hold && !event.clear &&
    (!event.clipped || (event.final === false && event.continued === true &&
      event.phraseSafe === true))
}

// A speaker can move on after finishing a statement. Mark only the
// preceding stable words, never the new plan. Test the whole turn again
// with just the transition adverb masked, preserving all other vetoes.
function transitionAt(event) {
  if (event.final || event.clipped) return -1
  const line = clean(event.text)
  const next = /[，,；;。！!]\s*(稍后|待会儿?|等会儿?|过会儿|晚点再|之后再|以后再)([^，,；;。！!]*)$/u.exec(line)
  if (!next || next.index < 1) return -1
  const [, adverb, tail] = next
  if (tail && (!/^(?:我们?|大家|咱们)?(?:再|一起|来|继续|接着){0,3}(?:讲|聊|介绍|分享|看|讨论|谈|说|演示)/u.test(tail) ||
      unresolved(tail) || /确认|核对|核实|澄清|更改|调整|修正|复查|查证|为准|审核|验证|取消|待定/u.test(tail))) return -1
  const head = line.slice(0, next.index)
  const screened = line.slice(0, line.length - tail.length - adverb.length) + tail
  return liveSourceSafe(head) && liveSourceSafe(screened) && !suppressAccent(head) ? next.index : -1
}

function phraseStart(event) {
  if (!allowed(event)) return -1
  if (liveSourceSafe(event.text)) return suppressAccent(event.text) ? -1 : 0
  if (event.clipped || event.final) return -1
  if (transitionAt(event) >= 0) return 0
  // A full stop can bound an earlier complete condition even before it
  // scrolls out. Check the unmodified text, then index the rendered line.
  const stop = Math.max(...['。', '!', '！'].map((mark) => event.text.lastIndexOf(mark))) + 1
  if (!stop || !captionAfterCondition(event.text, stop) || suppressAccent(event.text.slice(stop))) return -1
  return clean(event.text.slice(0, stop)).length
}

function unresolved(text) {
  return dependency.test(text) || conditionalClause(text)
}

// When the source scrolls, the first punctuation in the retained window
// may be a comma governed by a qualifier that has already disappeared.
// Inspect the original locally. Only a positive result may cross windows.
// A complete stop or a later utterance naturally releases that scope.
export function permitsClippedPhrase(display, cut) {
  if (typeof display !== 'string' || !Number.isInteger(cut) || cut <= 0 || cut >= display.length) return false
  const omitted = display.slice(0, cut).replace(/\s+/gu, '')
  if (correction.test(omitted) || pending.test(omitted) || /[“”「」『』"']/u.test(omitted)) return false
  const open = omitted.split(/[。！!]/u).at(-1)
  if (!open) return true
  // Include the first visible fragment so a cut through a qualifier also
  // fails closed. Neither half on its own could detect that word.
  const sentence = open + display.slice(cut).split(/[。！!]/u, 1)[0].replace(/\s+/gu, '')
  return !suppressAccent(sentence) && !unresolved(sentence) && !sentence.split(/[，,；;]/u).some(part => qualifier.test(part))
}

// Word segmentation chooses a visual beat, not an assertion. In particular
// a partial ending in "仍需重新确认" must not underline "确认" by itself.
// Drafts retain the arrival and level response. Their only coloured ink
// comes from a separately validated, intact phrase.
export function captionTakesInk(event) {
  return !!event?.final && allowed(event) && liveSourceSafe(event.text) && !suppressAccent(event.text) && !correction.test(event.text) &&
    !pending.test(event.text) && !dependency.test(event.text) &&
    !event.text.split(/[，,。！!；;]/u).some((s) => qualifier.test(s.trim()))
}

function statement(raw, context) {
  if (length(raw) < 5 || length(raw) > 23 || reserved.test(raw) || piece.test(raw) || unresolved(context) ||
      assertedCause(raw.replace(/改造成/gu,'改建为')) || openFragment(raw) || /(?:叫|姓名|名为|取名|姓|名是)/u.test(raw)) return false
  if (openPredicate.test(raw) || /^(?:当|在.+(?:时|中)|[把给将]|因为|关于|直到|为了|同时|这时|就可以|才可以)/u.test(raw) ||
    /(?:什么|如何|怎么|哪[种个项]|多少|谁|吗|嘛|呢|么|吧|似乎|一份|一张|一件|一些|那样|这个|那个)$/u.test(raw)) return false
  const transformed = conversion.test(raw)
  if (/^[它他她]可以/u.test(raw) && !transformed) return false
  if (dangling.test(raw) && !/(?:成功|顺利|流畅|稳定|正常|完整|清晰)的$|了$/u.test(raw) &&
      !(transformed && /(?:电|热|光|动|势|风|声|化学|机械)能$/u.test(raw))) return false
  return standalone(raw, context) || completeAction.test(raw) || finishedPredicate.test(raw) || description.test(raw) ||
    transformed || explanation.test(raw)
}

// In continuous dictation the recognizer sometimes omits a comma. Only a
// complete, independent action followed by an explicit start of the next
// thought can use that boundary. No punctuation or words are inserted.
function units(text) {
  const parts = clauses(text)
  const out = []
  for (const part of parts) {
    let start = part.start
    for (const next of part.raw.matchAll(continuation)) {
      const end = part.start + next.index
      if (end - start < 5) continue
      out.push({ start, end, raw: text.slice(start, end), joined: true })
      start = end
    }
    out.push(start === part.start ? part : { ...part, start, raw: text.slice(start, part.end) })
  }
  return out
}

// A topic is already public and must occur on word boundaries on both
// sides. Do not speculate about proper names from an unfamiliar draft.
function matchingSubject(label, raw) {
  if (!label || dependency.test(raw) || reserved.test(raw) || piece.test(raw) || openPredicate.test(raw) ||
      dangling.test(raw) || openFragment(raw) ||
      !/^(?:(?:我们|现在|下面|接下来|然后|继续|回到|再|大家|来|想|先|看|要|还是|讲|谈|说|聊|讨论|介绍|回顾|提到|展示|看看|关于)){1,7}/u.test(raw)) return
  const approved = new Set([...headingTerms(label), ...publicTerms(label)])
  if (!approved.size) return
  const words = [...headingTerms(raw), ...publicTerms(raw)]
  return words.filter((s) => approved.has(s) && !/^(?:工具|内容|方面|会议|现在|目前|产品|进行)$/u.test(s))
    .sort((a, b) => b.length - a.length)[0]
}

// Quoting a named object is stronger than underlining a word. Require a
// complete authorized final and the same strict naming test as excerpts.
// A topic heard first is distinct from a claim and is never scored as one.
function introduction(text) {
  if (dependency.test(text) || /[“”「」『』"']|私下|先生|女士|同学|老师|姓名|人名|(?:叫作?|名叫|叫做|称作|称为).{0,8}(?:这个|那个|或者|就是|还有|然后|的|把|要|是|也|及|和|或)[。！!]?$/u.test(text)) return
  const excerpt = spokenExcerpt({ text, final: true }, 24)
  if (excerpt?.label && !reserved.test(excerpt.label)) {
    const at = text.lastIndexOf(excerpt.point)
    if (at >= 0 && !text.slice(at + excerpt.point.length).replace(/[。!！\s]/gu, '')) {
      const from = length(text.slice(0, at))
      return { from, until: from + length(excerpt.point), stable: length(text), kind: 'name' }
    }
  }
  const m = /(?:介绍|展示|演示|分享|讲解|探讨|讨论)(?:一下|的是)?\s*([^，。！？；,;!?]{4,14})[。！!]?$/u.exec(text)
  if (!m || openFragment(m[1]) || dependency.test(m[1]) || piece.test(m[1]) ||
      dangling.test(m[1]) || reserved.test(m[1].replace(/一个/gu, '')) ||
      /(?:大家|谢谢|各位|我们自己|我们团队|自己|这一点|这件事|一个问题|一些问题|这个话题|相关内容)$/u.test(m[1])) return
  const from = length(text.slice(0, text.lastIndexOf(m[1])))
  return { from, until: from + length(m[1]), stable: length(text), kind: 'topic' }
}

export function voicePhrase(prior, event, change, activeLabel) {
  const after = phraseStart(event)
  if (after < 0 || !Number.isSafeInteger(event.serial)) return
  const same = prior?.serial === event.serial && !prior?.final
  const text = clean(event.text)
  const stable = event.final ? length(text) : change?.from
  if (!event.final && (!same || phraseStart(prior) < 0 || !Number.isInteger(stable) || stable < 2 ||
    clean(prior.text) === text || (prior?.clipped && !event.clipped))) return
  if (correction.test(text) || pending.test(text)) return
  if (event.final && !event.clipped) {
    const topic = introduction(text)
    if (topic) return topic
  }
  const boundary = transitionAt(event)
  const parts = units(text)
  for (let i = parts.length - 1; i >= 0; i--) {
    const { raw, start, end, joined } = parts[i]
    if (boundary >= 0 && end > boundary) continue
    // Recheck the same exact words while they remain in the two lines.
    // Never re-light an old phrase after a prefix change or a new clause.
    const carrying = !event.final && prior?.phrase?.kind === 'clause' &&
      prior.phrase.from === length(text.slice(0, start)) && prior.phrase.until === length(text.slice(0, end)) &&
      !/[，,。!！；;]/u.test(text.slice(end + 1))
    if (text.length - end > 16 && !carrying) continue
    if (start < after || (event.clipped && !i)) continue // the left edge may bisect a clause
    if ((after || (event.clipped && !event.pictureSafe)) &&
        /^(?:这|那|它|他|她|其|该|此|上述|前述|原来|所以|因此|于是|则|才|就|便)/u.test(raw)) continue
    const context = text.slice(0, start).split(/[。!！；;]/u).at(-1) + raw
    if (unresolved(context) || /[“”「」『』"']/u.test(text)) continue
    const tail = text.slice(end).replace(/^[，,。!！；;\s]+/u, '')
    if (qualifier.test(tail)) continue
    const from = length(text.slice(0, start))
    const until = from + length(raw)
    if (from >= stable) continue
    // A comma may first be added in the packet immediately after the
    // clause. Its full body must already have been present in the last one.
    if (until <= stable && (event.final || joined || /[，,。!！；;]/u.test(text[end] || ''))) {
      if (!event.final && !joined && !unresolved(tail || raw)) {
        const topic = signpostedTopic(raw)
        if (topic) return { from: until - length(topic), until, stable, kind: 'topic', provisional: true }
      }
      if (statement(raw, context)) return { from, until, stable, kind: 'clause' }
    }
    const subject = matchingSubject(activeLabel, raw)
    if (subject) {
      const left = from + length(raw.slice(0, raw.indexOf(subject)))
      const right = left + length(subject)
      if (right <= stable && (event.final || right < length(text)))
        return { from: left, until: right, stable, kind: 'subject' }
    }
  }
}

// This uses one existing title slot while it still contains the generic
// waiting title. Show the complete utterance exactly once, with no invented
// wording, number, subject or connection to a preceding sentence.
export function openingQuote(text, phrase) {
  if (!phrase || phrase.provisional || phrase.kind === 'subject' || phrase.until - phrase.from > 15) return
  const s = Array.from(clean(text))
  const before = s.slice(0, phrase.from).join('')
  const body = s.slice(phrase.from).join('')
  if (length(before) > 22 || length(body) > 16 || /[^。!！\s]/u.test(s.slice(phrase.until).join(''))) return
  return { before, body }
}

// A fragment that has started to scroll out is not a complete thought.
// Skip the whole highlight rather than exposing its unqualified ending.
export function visiblePhrase(phrase, lines) {
  if (!phrase) return
  const glyphs = lines.flat()
  if (glyphs.some((g) => g.offset === phrase.from) &&
      glyphs.some((g) => g.offset + length(g.glyph) === phrase.until)) return phrase
}
