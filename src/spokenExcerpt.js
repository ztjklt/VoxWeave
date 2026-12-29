import { openFragment, unfinishedName } from './engine/clauseCoverage.js'
import { disputed, isQuestion } from './statementChecks.js'
import { hiddenSpeech } from './speechRelations.js'
import { unframedAdvice } from './engine/evidence.js'

const size = (s) => Array.from(s).length
const sentenceBreak = /[。！!；;\n]|(?<=[？?])/u
// Keep thousands separators intact, including a full-width comma after a full-width digit.
const pause = /(?<![\d０-９])[，,]|[，,](?![\d０-９]{3}(?![\d０-９]))/u
const setup =
  /(?:取|想|起|琢磨|造|发明|创造|提出|定义|用).{0,8}(?:名字|名称|个名|个词|新词|术语|说法|概念)$|(?:名字|名称|术语|概念)(?:就)?是?$/u
const filler =
  /^(?:呃|嗯|啊|哎|好吧|好的|没错|对了|然后|那个|这个|就是|其实|所以|还有|接下来|话说回来|再比如|再来说说|那么|那|总之|反正|不过|最后|对吧|当然|大家好|欢迎回来|下次见|再见|谢谢大家|感谢观看|你看|比如|再?举(?:一)?个例子|怎么说呢|呢|吧)+$/u
const closing =
  /(?:下期(?:视频|节目|见|预告|我们|再)|下一期(?:节目|视频)|下个视频|下个节目)|(?:欢迎|记得|别忘了|麻烦|请|求|帮忙|给个|大家|喜欢).{0,16}(?:点个?赞|一键三连|点个?关注|关注我|订阅[我本]|留言|评论区|投币|转发|三连|收藏本期)|(?:下期|下次|我们|咱们)(?:再见|再会|见了?|下期见)$|^感谢.{0,8}(?:观看|收听|聆听)$/u
const incomplete =
  /(?:还有|再来|接下来|更不(?:用|要|必)说|更何况|比方说|换句话说|是因为|的是|一个可以|比如有|我想说|我说|他说|先说|想问|说到|刚才的|一方面|这个|那个|这样一个|的时候|之后|以前|之前|然后|而且|但是|那么|才能|就能|以及|例如|反而|至于|就像|叫做|也叫|叫作|[把将]|…|\.\.\.)$/u
const transition = /^(?:接下来|再来说|再看看|换个|换一|除此之外|说完|除了|回到|另外一|下一个|第二个|第三个)/u
const evidence =
  /(?:[\d０-９]+(?:[.．][\d０-９]+)?|[一二两三四五六七八九十百千万亿零]+)\s*(?:元|块|次|人|件|万元|公斤|[％%]|倍|毫秒|秒钟|分钟|小时|公里|千米)/u
const money =
  /(?:[\d０-９]+|[一二两三四五六七八九十百千万亿零]+)\s*(?:[万亿千百美欧日港]?元|块(?:钱)?(?![砖石地板田冰布]))/u
const ordinal = /第[一二三四五六七八九十\d]+(?:笔|项|单|份)/u
const qualified =
  /(?:没|不|未|无|估计|预计|大约|约为|大概|差不多|最多|最少|至少|至多|左右|以上|以下|将近|仅供参考|还在确认|或许|应该|以为|原先|计划|说是|疑似|似乎)/u
const action =
  /(?:决定|关键|核心|重点|结论|真正|答案|其实是|这就是|直接|完成|实现|解决|改变|改成|变成|结果|发现|保留|原因|做到|安排|支持|防止|阻止|导致|能够|可以|已经|必须|需要|成功|失败|下降|提升|发布|取消|没有|不能|不到|不了|反而|却|做了)/u
// Never turn one half of a contrast, condition, question or quotation into a fact.
const dependent =
  /(?:假如|如果|除非|只有|只要|假设|一旦|可能|不一定|不是|并非|并不|不代表|没有证据|要是|未必|是否|能否|据说|听说|尚未|也许|不确定|而是|否则|但是|然而|不然|[“”「」『』"？?])/u
const pair =
  /(?:既.{1,22}又|一边.{1,16}一边|不仅.{1,20}还|一方面.{1,16}另一方面|不是.{1,20}而是|虽然.{1,18}但)/u
const revision = /(?:撤回|收回刚才|更正|纠正|口误|说错|说反了|改口|不对[，,。]|待核)/u

// A name and its explanation often occupy one ASR final. Keep a literal
// continuous span. Never promote a person's name, a quoted suggestion,
// a previous name or one of two possible names to a topic of its own.
const qualifiedName =
  /[没否不未]|假设|假如|如果|可能|预备|也许|或许|提议|建议|暂(?:定|称|时|用)|打算|准备|考虑|有人说|听说|据说|[他她]们?说|引述|引用|转述|原名|原(?:来|先)|曾经?|过去|以前|之前|一度|改名|更名|或者|又叫|也叫|是否/u
// Strip grammatical scaffolding before classifying the noun whose name
// is being introduced. A name by itself is not proof of a concept.
const person =
  /(?:[你我他她]们?|同学|同事|朋友|姓名?|人名|员工|(?<!机器)人|经理|主任|学生|先生|女士|嘉宾|参会者|讲者|作者|客户|用户|队友|同伴|同僚|家人|孩子|女儿|儿子|男孩|女孩|患者|[\p{Script=Han}]师)$/u
const subject =
  /[这那](?:一)?(?:种|项|套|台|门|座|层|组|条|批|部|本|段|张|款|类)|(?:名字|名称|方法|技术|模式|现象|原理|方案|过程|系统|工具|产品|工艺|项目|操作|作品|算法|平台|装置|计划|服务|界面|页面|站点|材料|插件|功能|软件|课程|型号|概念|协议|设备|流程|程序|模型|机制|实验|应用|空间|结构|策略|这个|它)$/u
function explicitSubject(before, cue) {
  const base = before
    .replace(/(?:(?:取|起|想|造|琢磨)了?(?:一?个)?(?:新)?)?(?:名称|名字|名|术语|概念|词|说法)$/u, '')
    .replace(/(?:就|的)$/u, '')
  if (person.test(base) || person.test(before)) return false
  if (cue === '叫' && !setup.test(before) && !subject.test(base)) return false
  if (/^(?:名为|名叫|名字是)$/u.test(cue) && !subject.test(base)) return false
  return true
}
const explanation =
  /^(?:它|其|这(?:个|种|套|项)(?:方法|系统|模式|技术|工具|方案|工艺|功能))?(?:主要|还|就|既|也|通常|专门)?(?:用于|用来|能(?:够)?|可以|作用是|目的是|指的是|意味着)/u

const definition =
  /(?:就)?(叫作|叫做|叫|名叫|称作|称为|命名为|取名为?|起名为?|名字是|名称是|全称是|简称为|名为)[，,：:\s]*([“「]?)([\p{Script=Han}A-Za-z][\p{Script=Han}A-Za-z0-9 -]{1,11})([”」]?)$/u

// A split at a breath may deliver just the naming phrase in a second
// final. Recognise the shape only. This helper does not publish a title.
export function nameBoundary(line) {
  const match = line.match(definition)
  return match && { offset: match.index, label: match[3] }
}

function naming(line, prior, speaker, limit) {
  if (isQuestion(line) || qualifiedName.test(line)) return
  const parts = line.split(pause)
  // Only pull a name out before a clearly marked adjacent explanation.
  // A second noun after a comma may be another candidate or a correction.
  const detail = parts.length > 1 && explanation.test(parts.at(-1).trim())
  const main = detail ? line.slice(0, -parts.at(-1).length - 1).trim() : line
  const m = main.match(definition)
  if (!m) return
  const [, cue, quote, label, close] = m
  if ((quote === '“' ? '”' : quote === '「' ? '」' : '') !== close) return
  const before = main.slice(0, m.index + m[0].indexOf(cue)).replace(/[，,：:\s]+$/u, '') || prior
  if (
    qualifiedName.test(before) || /[“「”」『』"']/u.test(before) ||
    !explicitSubject(before, cue)
  ) return
  if (
    label === speaker ||
    /^(?:你|我|他|她|大家|我们|他们|一个|什么|这个|那个|出来|一下|起来|片段|记录|发言人|第[一二三四五六七八九十\d])|(?:呢|啊|吧|了|吗|的是|的话|就是|而已|也可以)$/u.test(label) ||
    /的|可以|能够|用来|用于|已经|正在|还是|又称|还有|分别|\s{2}/u.test(label) ||
    Object.hasOwn(Object.prototype, label)
  ) return
  const leading = main.slice(0, m.index)
  // Preserve separators inside the naming phrase ("叫，…" / "称为：…").
  const previousPause = Math.max(leading.lastIndexOf('，'), leading.lastIndexOf(','))
  const point = line.slice(previousPause + 1).trim()
  if (size(point) <= limit && !openFragment(point)) return { label, point }
}

function fragments(line, limit) {
  if (dependent.test(line) || isQuestion(line) || pair.test(line)) return [line]
  if (size(line) <= limit && (
    /(?:没有|并未|不曾|未曾).{1,22}[，,].{0,18}(?:没有|并未|不曾|未曾)/u.test(line) ||
    /^(?:至于|另外|回到|接下来).{1,16}[，,]我(?:们)?(?:认为|建议|决定|不同意)/u.test(line)
  )) return [line]
  // Do not orphan an attribute from its subject or the second step from
  // the first. Preserve the original wording when the whole passage fits.
  if (size(line) <= limit && (
    /(?:账单|帐单|小票|发票|收据).{0,10}[，,](?:上面|里面|其中|金额|合计|总额|总共)/u.test(line) ||
    /(?:先|第一步|第一层).{1,22}[，,].{0,12}(?:再|然后|第二步|第二层)/u.test(line) ||
    /翻(?:转|过来|过去|面|回).{0,5}[，,].{0,4}(?:正面|背面|反面)/u.test(line) ||
    /^(?:举个例子|举例来说|比如|譬如|例如).{1,14}(?:时|时候)[，,]/u.test(line)
  )) return [line]
  const amount = money.exec(line)
  if (amount) {
    // Never strip an approximation, a dispute or a negative from a figure.
    // For a list keep its wording and order; no inference of a shared total.
    const listed = ordinal.test(line) || money.test(line.slice(amount.index + amount[0].length))
    if (qualified.test(line) || (listed && size(line) <= limit)) return [line]
    if (size(line) > limit && ordinal.test(line)) {
      return line
        .split(/(?=第[一二三四五六七八九十\d]+(?:笔|项|单|份))/u)
        .map((s) => s.replace(/[，,]+$/u, ''))
    }
  }
  const parts = line.split(pause)
  if (parts.length > 1) return parts
  if (size(line) <= limit) return [line]
  // An unpunctuated failed lookup may run into the next topic. Keep a
  // complete, scoped negative and stop at an explicit narrative restart.
  const lookup = line.match(/^(.+?(?:查|找|搜)不到.*?)(?=当时我|后来我|接下来我|然后我|这时候我)/u)?.[1]
  if (lookup && size(lookup) <= limit && !/(?:当时|原来|以为|本来|听说|不一定|估计)/u.test(lookup))
    return [lookup]
  // ASR may return a long unpunctuated sentence. Use literal discourse
  // boundaries, never a fixed number of characters or a synthesized ending.
  return line.split(
    /(?<=了|来|去|后|完|下|住|到)(?=但|可(?!以|能)|于是|然后|接着|我又|所以|后来|结果|反而|这时|接下来)/u,
  )
}

// Each candidate must be a continuous span in this final. A missing or
// ambiguous continuation can stay in the transcript without becoming a point.
export function spokenExcerpt(record, limit, records, ref) {
  const { text, speaker } = record
  if (
    record.partial ||
    record.final === false ||
    record.speakerReview ||
    record.withdrawn ||
    record.private ||
    record.draft ||
    hiddenSpeech(text) ||
    disputed.test(text) ||
    revision.test(text)
  )
    return
  let best,
    prior = ''
  const trimmed = text.trim().replace(/[。！!]+$/u, '')
  const audiencePrompt = /评论区|弹幕里|留言区|下方留言/u.test(text)
  // A short two-sentence reversal needs both halves. The second one is
  // often the actual point. Use only the contiguous original, in order.
  if (size(trimmed) <= limit && /(?:原本|起初|本来|原来|原以为|起先).{2,23}[，,。！!](?:没想到|谁知|结果|反倒|反而|到头来|却)/u.test(trimmed) &&
    !closing.test(trimmed) && !isQuestion(trimmed) && !openFragment(trimmed))
    return unframedAdvice(record, trimmed, records, ref) ? undefined : { point: trimmed }
  for (const raw of text.split(sentenceBreak)) {
    const line = raw
      .trim()
      .replace(/[，,]+$/u, '')
      .trim()
    if (!line) continue
    if (unfinishedName(line)) {
      prior = ''
      continue
    }
    if (audiencePrompt && (isQuestion(line) || /评论区|弹幕里|留言区|下方留言/u.test(line))) continue
    if (/(?:下期|下次|之后|以后|后面|将来).{0,12}(?:单独|专门).{0,10}(?:视频|节目|再说|再聊|讲)/u.test(line)) continue
    if (closing.test(line) && !action.test(line) && !money.test(line)) continue
    const named = !closing.test(line) && naming(line, prior, speaker, limit)
    prior = line
    if (named && !unframedAdvice(record, named.point, records, ref)) return named
    for (const piece of fragments(line, limit)) {
      const point = piece.trim()
      const n = size(point)
      if (
        n < 2 ||
        n > limit ||
        !/[\p{L}\p{N}]/u.test(point) ||
        openFragment(point) ||
        incomplete.test(point) ||
        filler.test(point) ||
        /(?:告诉我|问我|提醒我|跟我说|我想说|我想问|我跟你说|我问他|他说的是|先说一下|下面我将|我才知道|才发现|给我看了个)$/u.test(point) ||
        closing.test(point) ||
        setup.test(point) ||
        unframedAdvice(record, point, records, ref)
      )
        continue
      const score =
        Math.min(n, 15) -
        Math.max(0, n - 25) / 2 +
        16 * Number(money.test(point)) +
        12 * Number(pair.test(point)) +
        8 * Number(evidence.test(point)) +
        6 * Number(action.test(point)) +
        4 * Number(/^(?:最后|总之|总结|结论是|最重要|关键在于|归根结底)/u.test(point)) -
        5 * Number(/^(?:例如|比如|举个例子|打个比方|我跟你说|你知道|那时候)/u.test(point))
      if (!best || score > best.score) best = { point, score, boundary: transition.test(line) }
    }
  }
  return best
}
