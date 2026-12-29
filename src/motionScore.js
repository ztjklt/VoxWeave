// Only material on the public map is eligible for a close-up. A close-up
// cannot infer a number, merge claims or bring back a removed topic.
import { disputed, isQuestion, unreliable } from './statementChecks.js'

const price =
  /(?:[0-9]+(?:\.[0-9]+)?|[零〇一二两三四五六七八九十百千万亿]+)\s*(?:万元|元(?!素|件|音|数据|旦|宇宙)|块钱|块(?![砖石地板田冰布糖蛋木]))/gu
const unsafe =
  /[?？±+−—~～-]|负|不|并非|没|未|估算|接近|超过|不足|差不多|大约|至少|约|几|至多|至多为|多块|多元|余元|半价|近\d|上下|不到|少于|以上|以下|左右|预计|最多|\d[,，]\d|(?:[\d一二三四五六七八九十百千万]|元|块钱?)\s*(?:到|至|或是?|和?介于|–|－|—)\s*[\d一二三四五六七八九十百千万]/u
const named = /^(?:原文)?片段\s*\d+$|·\d+$/u
const size = (text) => Array.from(text).reduce((n, ch) => n + (/[\x00-\x7f]/.test(ch) ? 0.58 : 1), 0)
// Keep signed values, clocks and mixed-script names together when making
// individual animated spans. All text and punctuation stay verbatim.
const unit = /\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[:：]\d{2}(?:[:：]\d{2})?|\d+点\d+分(?:\d+秒)?|负?[零〇一二两三四五六七八九十百千万亿]+(?:点[零〇一二三四五六七八九]+)?(?:摄氏度|小时|分钟|毫秒|秒|公里|千米|厘米|米|次|个|人|天|年|元|块钱?)|[负+＋±−－-]?[\d０-９]+(?:[,，.．][\d０-９]+)*(?:摄氏度|小时|分钟|毫秒|秒|公里|千米|厘米|米|次|个|人|天|年|%|％|元|块钱?|[a-zA-Z]+)?|[a-zA-Z][a-zA-Z\d]*(?:[-_.][a-zA-Z\d]+)*/gu
const wordBreak = typeof Intl.Segmenter === 'function' && new Intl.Segmenter('zh-CN', { granularity: 'word' })

export function motionFocus(world) {
  const node = world.byId.get(world.activeId)
  if (!node || world.bridge || world.previewFocus || world.stories?.has(node.id)) return null
  return motionPoint(node, world.byId.get(node.inside) || world.byId.get(node.owner))
}

export function motionPanel(node) {
  return !(
    !node ||
    node.kind !== 'note' ||
    !node.panel ||
    node.performance ||
    node.folio ||
    node.poster ||
    !node.label?.trim() ||
    node.formula ||
    node.mark ||
    node.variable ||
    node.listPart ||
    node.hasNotes ||
    (node.composition && !(node.narratedExcerpt && /^(?:single|pair)$/u.test(node.composition))) ||
    size(node.label) > 42
  )
}

export function literalNameLead(label, detail, title) {
  const intro =
    typeof label === 'string' &&
    !!title &&
    /^(?:就?叫[作做]?|称作|称为|命名为|名为|名称是|全称是|简称为)[，,：:\s]*$/u.test(label?.slice(0, -title.length)) &&
    label.endsWith(title) &&
    detail?.endsWith(label + '。') &&
    detail.slice(0, -label.length - 1).replace(/[，,：:\s]+$/u, '')
  const useIntro =
    intro &&
    size(intro) >= 4 &&
    size(intro) <= 22 &&
    /(?:名称|名字|个名|词|术语|说法|概念)$/u.test(intro) &&
    !/(?:暂定|暂时|据说|听说|提议|曾经?|假设|如果|改口|引用|建议|可能|或许)/u.test(intro) &&
    !named.test(title) && size(title) <= 15 &&
    !unsafe.test(intro) &&
    !disputed.test(intro) &&
    !unreliable.test(intro) &&
    !isQuestion(intro)
  return useIntro ? intro : ''
}

// The first named statement can stand alone when the only other mark
// would be an exact repeat of its heading. Never suppress a relationship,
// image, caption, annotation or a second point.
export function soloName(world) {
  if (!world?.simpleMotion || !world.narration || world.nodes?.length !== 2 ||
      world.wires?.length !== 1 || world.connections?.length || world.previewFocus || world.bridge)
    return false
  const point = world.byId.get(world.activeId)
  const parent = point && world.byId.get(point.owner)
  const [wire] = world.wires
  if (!parent || parent.kind !== 'core' || parent.count !== 1 ||
      wire.kind !== 'local' || wire.from !== parent.id || wire.to !== point.id ||
      wire.label || wire.caption || parent.detail || parent.performance || parent.collection ||
      [point, parent].some(n => n.image || n.artSlot || n.annotation || n.hasNotes ||
        n.poster || n.mark || n.folio || n.formula || n.listPart || n.actorId || n.sceneLabel)) return false
  const shot = motionFocus(world)
  return !!shot?.naming?.intro && shot.parent === parent && shot.naming.label === parent.label
}

export function motionPoint(node, parent) {
  if (node.opening && !node.image) return { node, opening: true }
  if (!parent) return null
  // Keep the literal lead-in for the subtitle. A close-up may put its
  // parent outside the viewport, so the child must carry the name too.
  const intro = node.composition === 'single' && !node.image && !node.sceneLabel
    ? literalNameLead(node.label, node.detail, parent.label) : ''
  const useIntro = !!intro
  if (!motionPanel(useIntro ? { ...node, composition: null } : node)) return null
  const chapter = named.test(parent.label) ? '' : parent.label
  const title = useIntro ? chapter : ''
  const detail = node.detail?.includes(node.label) ? node.detail : ''
  const long = !useIntro && (detail.match(price) || []).length > 1 && size(detail) <= 37
  const text = useIntro ? intro : long ? detail : node.label
  // Never pull a numeral from a paraphrase when the speaker qualifies
  // it, retracts it or gives a range anywhere in the source sentence.
  const context = node.detail ? node.detail + '。' + node.label : text
  const risky =
    unsafe.test(context) ||
    unreliable.test(context) ||
    disputed.test(context) ||
    isQuestion(text) ||
    isQuestion(node.detail || '') ||
    (!!node.detail && !detail)
  const prices =
    !risky &&
    /(?:账单|支付|消费|交易|购买|块钱|第.{1,3}笔|价格|收费|元|付款|付了|单价|总价|花了)/u.test(context)
  const amounts =
    prices && !/[万亿美英港日欧]元|[\d.]万|(?:一|两|\d)块的?(?:面|砖|布|板|地|肉|饼|巧克力)/u.test(context)
      ? [...text.matchAll(price)].filter((m) => m[0].length <= 9).map((m) => m[0])
      : []
  const featured = amounts.length === 1 && !/第.{1,4}笔.+第.{1,4}笔/u.test(text) ? amounts[0] : null
  // Preserve number-unit runs, English words and punctuation through the
  // same character animation; the displayed sequence is always verbatim.
  const parts = []
  const push = (s) => {
    if (!s) return
    for (const word of wordBreak ? Array.from(wordBreak.segment(s), (item) => item.segment) : Array.from(s)) {
      if (/^[，,。!！？?、；;：:]/u.test(word) && parts.length) parts[parts.length - 1] += word
      else parts.push(word)
    }
  }
  let last = 0
  for (const m of text.matchAll(unit)) {
    push(text.slice(last, m.index))
    parts.push(m[0])
    last = m.index + m[0].length
  }
  push(text.slice(last))
  const change = text.match(
    /(?:原本|原先|起初|本来|原来|原以为|起先|以为).{2,24}[，,。！!](?=没想到|谁知|结果|反倒|反而|到头来|却)/u,
  )
  const boundary = change && change.index + change[0].length
  const turn =
    change && !isQuestion(text) && !disputed.test(context) && !unreliable.test(context)
      ? parts.findIndex((_, i) => parts.slice(0, i).join('').length === boundary)
      : -1
  const anchor = parts.reduce(
    (pick, word, i) => {
      if (turn > 0 && i < turn) return pick
      const token = word.replace(/[，,。!！？?、；;：:]/gu, '')
      if (
        /^(?:这个|那个|我[们的]|他们|你们|因为|所以|就是|还有|一个|已经|那么|这样|这些|那些|当时|可以|今天|如果|自己|不过|之前|但是|然后|其实|现在|大家|所有|这次|一下|东西|里面|完全|直接|出来|事情|只是|原本|本来|怎么|终于|好像|而且|后来|结果|知道|有个|给我|都是|这套|没想到|谁知|到头来|竟然|居然|还真|还是|一下子|起来|下来|里面|上面|这种|其实|所有人|因为|有什么|怎么说|刚才|另外|说到|一会儿|之后|时候|非常|已经|可能|接着|其他|真的|这个时候|要是|正在|包括|感觉|特别|后来|所以说|突然|反而|一个人|一样|东西|基本|继续|之前|开始|比较|加了|做了|用了|到了|听了|看了)$/u.test(
          token,
        ) ||
        (/[0-9]/u.test(token) && risky)
      )
        return pick
      const score =
        size(token) +
        Number(
          /(?:金额|账单|费用|数据|代码|改进|调整|锻炼|方案|计划|同步|订阅|插件|工具|系统|模型|功能|项目|健康|电影|报告|证据|方法|结构|问题|结论|应用|目标)$/u.test(
            token,
          ),
        ) *
          1.2 +
        Number(!!chapter && word.length > 1 && chapter.includes(word)) * 3 +
        Number(parts[i - 1] === '的' && token.length >= 2) * 0.65 +
        Number(i === parts.length - 1 && token.length >= 2) * 0.1 +
        Number(/\d/u.test(word) && !risky) * 1.3
      return score > pick.score ? { i, score } : pick
    },
    { score: 1.5, i: -1 },
  ).i
  return { node, parent, chapter, parts, anchor, turn, text, featured, amounts, width: size(text),
    ...(title && { naming: namePlate(title, text, node.w, node.h) }) }
}

// Measure conservatively before selecting a one- or two-line heading.
// The context line is optional. The name is always present in full.
function namePlate(label, intro, width = 400, height = 150) {
  const room = Math.max(1, width - 60)
  const units = Array.from(label).reduce((n, c) => n + (/[a-z0-9]/u.test(c) ? 0.7 : 1.05), 0)
  const single = Math.floor(room / units)
  const lines = single >= 29 || height < 118 ? 1 : 2
  const font = Math.min(46, Math.floor((height - 30) / (1.27 * lines)),
    lines === 1 ? single : Math.floor(room / Math.ceil(units / 2)))
  const lead = Math.min(23, Math.floor(room / (Array.from(intro).length * 1.04)))
  const show = lead >= 18 && 38 + 1.27 * lines * font + 1.35 * lead <= height
  return { label, font, ...(show && { intro, lead }) }
}
