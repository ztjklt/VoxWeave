import { openFragment } from './engine/clauseCoverage.js'
import { disputed, isQuestion } from './statementChecks.js'
import { hiddenSpeech } from './speechRelations.js'

const size = (s) => Array.from(s).length
const sentenceBreak = /[。！!；;\n]|(?<=[？?])/u
// Keep thousands separators intact, including a full-width comma after a full-width digit.
const pause = /(?<![\d０-９])[，,]|[，,](?![\d０-９]{3}(?![\d０-９]))/u
const setup =
  /(?:取|想|起|琢磨|造|发明|创造|提出|定义|用).{0,8}(?:名字|名称|个词|新词|术语|说法|概念)$|(?:名字|名称|术语|概念)(?:就)?是?$/u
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

function naming(line, prior, speaker) {
  if (
    isQuestion(line) ||
    /[没否不]|未|假设|假如|如果|可能|预备|也许|暂定|有人说|听说|打算|建议|准备|考虑|据说|或者|是否/u.test(
      line,
    )
  )
    return
  const m = line.match(
    /(?:就)?(叫作|叫做|叫|名叫|称作|称为|命名为|取名为?|起名为?)\s*[“「]?([\p{Script=Han}A-Za-z][\p{Script=Han}A-Za-z0-9 -]{1,11})[”」]?$/u,
  )
  if (!m) return
  const [, cue, label] = m
  const before = line.slice(0, m.index + m[0].indexOf(cue)).replace(/[，,：:\s]+$/u, '') || prior
  if (
    cue === '叫' &&
    !setup.test(before) &&
    !/(?:名字|名称|方法|技术|模式|现象|原理|方案|过程|系统|工具|项目|这个|它)(?:就)?$/u.test(before)
  )
    return
  if (
    label === speaker ||
    /^(?:你|我|他|她|大家|我们|他们|一个|什么|这个|那个|出来|一下|起来|片段|记录|发言人)|(?:呢|啊|吧|了|吗|的是|的话|就是|而已|也可以)$/u.test(
      label,
    ) ||
    /(?:我|他|她|老师|同学|朋友|姓名|人名|员工|先生|女士)(?:就)?$/u.test(before) ||
    Object.hasOwn(Object.prototype, label)
  )
    return
  return label
}

function fragments(line, limit) {
  if (dependent.test(line) || isQuestion(line) || pair.test(line)) return [line]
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
export function spokenExcerpt(record, limit) {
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
    return { point: trimmed }
  for (const raw of text.split(sentenceBreak)) {
    const line = raw
      .trim()
      .replace(/[，,]+$/u, '')
      .trim()
    if (!line) continue
    if (audiencePrompt && (isQuestion(line) || /评论区|弹幕里|留言区|下方留言/u.test(line))) continue
    if (/(?:下期|下次|之后|以后|后面|将来).{0,12}(?:单独|专门).{0,10}(?:视频|节目|再说|再聊|讲)/u.test(line)) continue
    if (closing.test(line) && !action.test(line) && !money.test(line)) continue
    const label = !closing.test(line) && naming(line, prior, speaker)
    prior = line
    if (label) {
      const point = line.split(pause).at(-1).trim()
      if (size(point) <= limit && !openFragment(point)) return { label, point }
    }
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
        setup.test(point)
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
