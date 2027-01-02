import { elapsedHeld, elapsedResult } from './elapsedFrame.js'
import { namingOnly } from './namingOrigin.js'
import { artWithheld } from './pen/intent.js'
import { literalWordOffset, nonObjectUse } from './pen/catalog.js'
import { deniedIllustration, illustrationForLabel, illustrationLexicon, reserveText } from './illustrationLexicon.js'
import { commentary, compactSpeech, deniedMotion, outsideTitles, restrictedSpeech } from './motion/utterance.js'
import { disputed, isQuestion, unreliable } from './statementChecks.js'

// Work only from the public labels at this revision. A seat count and a
// room's total capacity stay distinct, even if the spoken units coincide.
const amountPattern =
  /^([\p{Script=Han}A-Za-z]{1,6}(?:馆|厅|教室|礼堂|会场|场地|会议室|剧院|剧场)) ?(总容量|容量|可容纳|可用座位数?|总座位数?|座位数?)? ?[为有:：]? ?([0０]|[1-9１-９][0-9０-９]{0,5}) ?([人座席个])[。.]?$/u
const uncertain = (s) =>
  isQuestion(s) ||
  disputed.test(s) ||
  unreliable.test(s) ||
  /[?？]|不|未|没|约|至少|至多|预计|待定|拟定|计划|预估|上下|左右|接近|以[上下]|范围|错误|多于|超过|低于|高于|作废|少于|变化|假定|或是/u.test(
    s,
  )
function capacity(node, context) {
  const match = node.label.match(amountPattern)
  if (!match || [node.label, node.detail || '', ...context].some(uncertain)) return
  const [, name, measure, number, unit] = match
  if (!measure && (unit === '个' || node.composition !== 'compare')) return
  if ((measure?.includes('座位') && unit === '人') || (!measure?.includes('座位') && unit === '个')) return
  return { name, measure, unit, number, value: Number(number.normalize('NFKC')) }
}

const date = /(?:周|星期|礼拜)[一二三四五六日天]|\d{1,2}月\d{1,2}[日号]|日程|日历|排期|开幕日|工作日|周末/u
// A receipt is an object, not a computed total. Keep every sign, quantifier
// and unit in the original sentence. Bare 块 can also count physical pieces.
const receipt =
  /账单|查账|对账|转账|报销|扣款|发票|流水单|收据|付款|收款|交易|支付|到账|消费记录|花费|售价|第[一二三四五六七八九十\d]+笔|块钱/u
const currency =
  /(?:\d+(?:\.\d+)?|[零〇一二两三四五六七八九十百千万亿]+)\s*(?:万?元(?!素|件|音|数据|旦|宇宙)|块钱?)/gu
// Prefer the thing being handled over a passing mention of a platform.
// Only inspect the public label. Do not look through to the speech draft.
const tools = [
  [/杠铃|哑铃|力量训练|举重|深蹲|卧推|硬拉|健身房|健身器械|负重训练|举铁/u, 'training'],
  [
    /心率|心跳|心电|脉搏|体检|血压|心脏|血氧|睡眠监测|健康(?:数据|指标|记录|监测|管理)|运动手表|智能手表|运动手环|智能手环/u,
    'pulse',
  ],
  [
    /电影|短片|影片|拍摄|摄像机|拍片|剪辑|分镜|纪录片|拍视频|视频(?:创作|素材|制作|录制|导出|播放)|(?:观看|看|录制|制作|发布|拍了|拍个|导出)了?.{0,5}视频/u,
    'film',
  ],
  [/手机(?!(?:的)?(?:壳|套|贴|膜|支架|号|卡|端|包|绳|链|挂件|保护|模型|配件))|移动终端|平板电脑(?!包|套|壳)|移动设备|智能机(?!器)|触摸屏|移动应用|移动端|安卓系统|触控屏/u, 'mobile'],
  [
    /齿轮|传动|机械臂|机器设备|自动化(?:工具|设备|流程)|工具链|开发工具|工具箱|驱动程序|系统设置|控制面板|自动执行/u,
    'mechanism',
  ],
  [
    /计时器|倒计时|耗时|用时|时长|闹钟|秒表|计时|截止时间|持续时间|时钟|计时表|(?:等待|等了|只用|花了|持续).{0,6}(?:分钟|秒钟|小时)|(?:分钟|小时|秒)之?后/u,
    'timer',
  ],
]
const access = /(?:文件夹|数据[库表]|源代码|插件|应用程序|软件|脚本|服务器|程序代码|\bapp\b)/iu
const operation =
  /读取|写入|导入|保存|调用|访问|存入|上传|下载|同步|修改|开发|更新|运行|复制|打开|部署|数据|代码/u
const payment =
  /数字钱包|电子钱包|手机支付|移动支付|银行卡|信用卡|借记卡|扫码(?:支付|付款|收款)|免密支付|自动续费|在线支付|支付平台|支付软件|支付应用|支付方[式法]|支付工具/u
const lookup = /搜索(?!引擎|热度|排名|量|广告|趋势|算法)|检索(?!算法)|查询(?!语言)|(?:搜|查|找)不到/u
const physical = /搜救|搜身|搜查|失踪|走失|钥匙|宠物|方向|出路|归属|意义|勇气|灵感|伴侣|工作机会|停车位/u
const develop =
  /(?:写|编写|开发|制作|搭建|设计|构建|编译|调试|改写|重写|改造|修改|创建|做出|做了|做个|改)(?:好|了|过|成)?[^，,。；]{0,8}(?:软件|代码|程序|应用(?:程序|软件)?(?!场景|价值|范围|前景|领域|案例)|\bapp\b)|(?:软件|应用程序|\bapp\b)(?:开发|编程|调试)/iu
const compute =
  /(?:使?用|调用|运行|训练|部署|借助|启用|交给|让|请|通过|交由|接入)(?:了|本地|这个|一个|该)?(?:\bAI\b|人工智能|智能体|大模型|语言模型|模型(?!玩具|飞机|汽车|展览))|(?:\bAI\b|人工智能|智能体|大模型|语言模型|模型)(?:自动|已经|正在|帮我|直接|可以|能|在|来|去|进行){0,3}(?:分析|推理|计算|处理|识别|检测|运行|生成|提取|总结|预测|回答|诊断|学习|训练|整理|判断|执行|调用|给出|推断|筛选|翻译|对比|比较)/iu
function deferred(text) {
  return (
    uncertain(text) ||
    /并非|否认|假想|假若|设想|传闻|随口|听说|打算|希望|考虑|是否|准备|未来|将要|想要|无需|别再|取消|待核|暂缓/u.test(
      text,
    )
  )
}
// A suggestion already collected is an observed object. A proposal to
// collect something is not. A dated cancellation is a calendar status only
// when that is the subject of the whole statement, not an introductory
// clause. Retain “尚未取消” as an unmarked calendar, never as a cancellation.
const received = (text) => text.replace(/(收到|征集|收集|汇总|整理|采纳)(了|过)?建议/gu, '$1$2意见')
const calendarEnd = /(?:已经?|尚未|还没|仍未|并未|没有|未)?取消了?[。.!]?$/u
function statusContext(text) {
  if (!calendarEnd.test(text) || /[,。!;:]/u.test(text.slice(0, -1)) ||
      receipt.test(text) || payment.test(text) || motif(text) !== 'calendar') return text
  const event = text.replace(calendarEnd, '')
  return /试展|会议|活动|演出|讲座|发布会|展会|书展|展览|论坛|比赛|课程|行程|开放日|排期|日程/u.test(event) ? event : text
}
// A work or slide can be named after an object without showing one.
// Test a title clause in the complete sentence, even for a short excerpt.
const naming = /(?:命名为|定名为|取名为|标题[是为叫：:]|题名[是为叫：]|题为|作品(?:名)?[叫是]|起名叫|名为[“「《])/u
function unsuitable(text) {
  if (restrictedSpeech(text)) return true
  // A condition inside a book title cannot govern the action outside.
  // Preserve the original text for withdrawals, risks and publication.
  const literal = outsideTitles(text)
  if (reserveText(text) || reserveText(literal) || naming.test(compactSpeech(literal))) return true
  const s = statusContext(compactSpeech(literal))
  return commentary(s, true) || deniedMotion(s) || deniedIllustration(s) || isQuestion(s) ||
    disputed.test(s) || unreliable.test(received(s)) ||
    /[?？]|若(?!干)|拟定|待定/u.test(s)
}

// Every automatic fallback, including the calendar and cover, must pass
// the same veto *before* choosing a subject. Context can only veto. Blank
// titles in place so any surviving money offsets still index the label.
export function staticIllustrationLabel(label, detail) {
  if (elapsedHeld(label) || elapsedHeld(detail) || namingOnly(label) || unsuitable(label) ||
      (detail && detail !== label && (namingOnly(detail) || unsuitable(detail)))) return
  const literal = outsideTitles(label)
  if (!literal.trim()) return
  if (detail && detail !== label) {
    // A projected label may have gained a final stop. Check the same
    // underlying words without ever supplying text from the longer row.
    const key = label.replace(/[。.!！]+$/u, '')
    const at = detail.indexOf(key)
    if (at >= 0 && (at !== detail.lastIndexOf(key) ||
        !outsideTitles(detail).startsWith(literal.slice(0, key.length), at))) return
    if (at >= 0 && /(?:手机|平板电脑|电脑|计算机)$/u.test(key) &&
        /^(?:的)?(?:包|壳|套|贴|膜|支架|号|卡|端|绳|链|挂件|保护|模型|配件|桌|椅|城|系|科学|学院|专业|课程)/u.test(detail.slice(at+key.length))) return
  }
  return literal
}

function pending(n) {
  return artWithheld(n)
}
// A declined pen subject must not reappear as a smaller tool, place or
// lexicon mark. Recheck only a fallback's own match. The longer source
// may veto a clipped label, never contribute a second candidate.
const miniatureWords = new Map(illustrationLexicon.map(({kind,words})=>
  [kind,new RegExp([...words].sort((a,b)=>b.length-a.length).join('|'),'u')]))
function literalMatch(pattern,label,detail) {
  const match = pattern.exec(label)
  if (!match) return false
  const [word] = match, at = literalWordOffset(label,word,match.index)
  if (at<0) return false
  if (!detail || detail===label) return true
  const source = outsideTitles(detail)
  const offset = source.indexOf(label.replace(/[。.!！]+$/u,''))
  if (offset<0) return true
  return !nonObjectUse(source.slice(0,offset+at),word,source.slice(offset+at+word.length))
}

export function objectArt(n) {
  if (n.paperBlank || pending(n)) return
  const s = staticIllustrationLabel(n.label, n.detail)
  if (s) return objectFor(n, s)
}

function objectFor(n, s) {
  if (n.artSlot || (!n.panel && n.kind !== 'core') || n.listPart || s.length > 42 || s.includes('…')) return
  const compact = s.replace(/\s+/gu, '')
  // A failed lookup still concerns searching. Don't generalize that
  // exception to a refusal, a negated action, or a hypothetical result.
  if (lookup.test(compact) && !physical.test(s)) {
    const context = (compact + (n.detail || '')).replace(/(?:搜|查|找)不到/gu, '')
    if (deferred(context) || /(?:别|禁止|拒绝)(?:再)?(?:搜索|检索|查询|查找)/u.test(s)) return
    if (!/第.{1,3}笔/u.test(s) && !s.match(currency)) return { kind: 'search' }
  }
  if (payment.test(s) && !/账单|发票|收据|查账|对账|第.{1,3}笔/u.test(s) && !s.match(currency))
    return { kind: 'wallet' }
  if ((receipt.test(s) || (s.includes('成本') && s.match(currency))) &&
      !/元件|交易所|知识付费|交易规则/u.test(s)) {
    const matches = [...s.matchAll(currency)]
    const money =
      !uncertain(s) && !uncertain(n.detail || '') && !/负|[±+−-]|大约|差不多|接近|多块|左右/u.test(s)
        ? matches.filter((m) => !/^(?:钱以|以|多|左右|上下|至|钱到)/u.test(s.slice(m.index + m[0].length)))
        : []
    return {
      kind: 'receipt',
      ...(money.length &&
        !/\d[,，]\d|\d[到至]|[到至]\d/u.test(s) && {
          money: money.map((m) => ({ start: m.index, text: m[0] })),
        }),
    }
  }
  if (/取消/u.test(s) && date.test(s)) return
  if (!deferred(s)) {
    if (
      /(?:制作|导出|生成|转录|识别|检查|编辑|纠正|调整|导入|翻译|同步).{0,7}字幕|字幕(?:轨道|文件|编辑|翻译|同步|制作|时间轴)/u.test(
        s,
      )
    )
      return { kind: 'captions' }
    if (/(?:对话框|聊天框|聊天窗口|对话窗口|聊天界面|交互对话|聊天机器人|即时通讯)/u.test(s))
      return { kind: 'dialogue' }
    if (/网盘|云盘|云存储|硬盘|文件管理|资料库|数据备份|备份文件|存档文件|数据库文件/u.test(s))
      return { kind: 'workspace' }
  }
  const coding = develop.test(compact)
  if (coding || compute.test(compact)) {
    if (deferred(s) || deferred(n.detail || '') || /(?:禁止|拒绝|避免|别再|停用|暂停|放弃)/u.test(s)) return
    return { kind: coding ? 'program' : 'chip' }
  }
  if (access.test(s) && operation.test(s)) return { kind: 'workspace' }
  if (/不是|并非|没有|不再|取消|据说|不使用|不用|并未|未曾|从未|待核/u.test(s)) return
  const frame = elapsedResult(s)
  const kind = tools.find(([pattern,id]) => {
    const label = id === 'timer' && frame ? s.slice(frame.end) : s
    return literalMatch(pattern,label,n.detail)
  })?.[1]
  if (kind) return { kind }
  // A local sketch is the final fallback. Preserve measured scenes and their
  // quantity/colour logic. Never extract a subject from notes or future text.
  // In “收到建议”, the suggestion is the object of an observed action.
  // A recommendation *to* do something is still deferred. A specific
  // object takes precedence over the generic scenery of a place.
  if (n.mood || deferred(received(s)) || deferred(received(n.detail || '')) || motif(s,n.detail)) return
  const miniature = illustrationForLabel(s)
  if (miniature && literalMatch(miniatureWords.get(miniature),s,n.detail)) return { kind: miniature }
}
function motif(label,detail) {
  if (date.test(label) || /(?:试展|会议|活动|演出|讲座|发布会|展会|书展)(?:已(?:经)?)?取消/u.test(label))
    return 'calendar'
  if (literalMatch(/书展|书市|书店|读书|图书馆?|书籍|书刊|书香|阅读(?!(?:了|的)?(?:文章|消息|内容|网页|通知|短信|评论|邮件|屏幕|条款|量|次数|模式))|出版|教材|借阅|绘本/u,label,detail)) return 'book'
  if (literalMatch(/步道|换乘|行程|接驳|游览|公交线|(?:步行|入场|参观|返程)路线|路线图|地铁站|车站|候选场地/u,label,detail))
    return 'route'
  if (literalMatch(/入场口|入场通道|检票口|入口处|[东南西北正大]门(?:入场|进入|进场|入园|入口)/u,label,detail)) return 'gate'
  if (
    literalMatch(/展馆|场馆|会场|展厅|会展|展会|展览|试展|博物馆|美术馆|礼堂|剧院|会议室|选址|参展|馆总容量/u,label,detail)
  )
    return 'hall'
  if (literalMatch(/座位|座椅|坐席|观众席/u,label,detail)) return 'seat'
}

// A short book title fits the original one-line cover alongside the art.
// Longer titles and user covers retain the full measured text column.
export function bookOpening(node) {
  return !!(
    node.opening &&
    !pending(node) &&
    !node.image &&
    node.label &&
    Array.from(node.label).length <= 9 &&
    motif(staticIllustrationLabel(node.label, node.detail) || '',node.detail) === 'book'
  )
}

// Illustrate a concrete subject mentioned in a published point. Never put
// an invented map, head count or chart in the slot for a measurement.
const publicDiscussion = /座谈会|听证会|公众参与|居民讨论|社区协商/u
const landscapes = [
  [/红树林|滨海|湿地|海岸|河流|湖泊|水鸟|河涌|河冲/u, 'shore'],
  [/森林|林地|林木|树林|绿道|山林|自然保护区/u, 'green'],
  [/地铁|轻轨|列车|轨道交通|公交车/u, 'travel'],
  [/老城区|老建筑|历史街区|老街|古城|旧城|老城/u, 'city'],
  [publicDiscussion, 'meeting'],
  [/制造厂|工业园|工厂/u, 'work'],
  [/课堂|教室|教学|校园/u, 'study'],
  [/计算机(?!系|科学|学院|专业|课程)|编程|电脑(?!(?:的)?(?:包|桌|椅|支架|贴纸|配件|城))/u, 'desktop'],
]

function cancellationStatus(label) {
  // Do not stamp a cancellation that is a proposal, negation or question.
  const cancellation = label.match(/(?:已经?取消了?|取消了)[。！!]?$/u)
  if (!cancellation) return ''
  const prefix = label.slice(0, cancellation.index)
  if (
    uncertain(prefix) ||
    /能否|是否|并非|否认|考虑|有人说|以为|传闻|听说|或|疑问|请问|暂缓|避免/u.test(prefix)
  )
    return ''
  return cancellation[0]
}

// Topic labels are navigation. Once a narrated topic has points, choose its
// artwork from those points without consuming a subject on the heading first.
// Explicit pictures, stand-alone covers and verified endpoints stay in place.
export function plainHeadings(world) {
  const labels = new Set()
  if (!world.narration) return labels
  for (const n of world.nodes) {
    if (n.kind !== 'note') continue
    if (n.owner) labels.add(n.owner)
    if (n.inside) labels.add(n.inside)
  }
  for (const id of labels) {
    const n = world.byId.get(id)
    if (!n || n.kind === 'note' || n.opening || n.image || n.artSlot || n.performance) labels.delete(id)
  }
  for (const edge of world.connections || []) {
    if (!edge?.verified || edge.kind === 'reference') continue
    if (edge.fromTitle) labels.delete(edge.from)
    if (edge.toTitle) labels.delete(edge.to)
  }
  if (world.bridge?.verified) {
    labels.delete(world.bridge.from)
    labels.delete(world.bridge.to)
  }
  return labels
}

export function fieldIllustrations(nodes, labels) {
  const art = new Map()
  const scales = new Map()
  const illustrated = new Set()
  const objects = new Map()
  const titles = new Map(nodes.filter((n) => n.kind !== 'note').map((n) => [n.id, n.label]))
  for (const n of nodes) {
    // A panel has a reserved illustration column. Old-style notes, formula
    // variables, confirmed charts, and supplied media keep their full slot.
    if (
      labels?.has(n.id) ||
      !n.label ||
      n.image ||
      n.artSlot ||
      n.paperBlank || pending(n) ||
      n.opening ||
      (n.compact && !(n.panel && n.treeAxis)) ||
      n.formula ||
      n.variable ||
      n.mark ||
      n.role === 'question' ||
      n.visualLabel === '问题' ||
      isQuestion(n.label) ||
      !(n.kind === 'core' || (n.kind === 'group' && n.arc) || (n.panel && n.w >= 480))
    )
      continue
    // Excerpts share a time slot, not necessarily a topic. Their measured
    // panels have room for artwork, but cannot establish a numeric comparison.
    const literal = staticIllustrationLabel(n.label, n.detail)
    if (!literal) continue
    const object = objectFor(n, literal)
    // A general discussion symbol and an explicit public forum are
    // competing drawings of the same subject. Prefer the full scene when
    // it fits. A concrete object (such as a route) still takes precedence.
    const forum = object?.kind === 'circle' && publicDiscussion.test(literal) &&
      n.kind === 'note' && n.panel && n.label.length <= 32 && !/[\d０-９%％]/u.test(n.label)
    if (object && !forum) {
      // Adjacent cards need not stamp out the same object repeatedly.
      // A distinct quoted amount always keeps its own receipt and emphasis.
      const section = n.inside || n.owner || n.id
      if (!objects.has(section)) objects.set(section, new Set())
      const used = objects.get(section)
      if (!used.has(object.kind) || object.money) art.set(n.id, object)
      used.add(object.kind)
      continue
    }
    const amount =
      n.panel && !n.compact && capacity(n, [titles.get(n.owner) || '', titles.get(n.inside) || ''])
    const kind = amount ? (amount.measure?.includes('座位') ? 'seat' : 'hall') : motif(literal,n.detail)
    if (!kind) {
      if (
        n.kind !== 'note' ||
        !n.panel ||
        n.listPart ||
        n.mood ||
        n.label.length > 32 ||
        /[\d０-９%％]/u.test(n.label) ||
        uncertain(n.label)
      )
        continue
      const landscape = forum ? 'meeting' : landscapes.find(([re]) => literalMatch(re,literal,n.detail))?.[1]
      const section = n.inside || n.owner
      if (landscape && !illustrated.has(section)) {
        art.set(n.id, { landscape })
        illustrated.add(section)
      }
      continue
    }
    const illustration = { kind }
    // Keep the roof colour of a named venue stable when its capacity changes.
    if (kind === 'hall') illustration.cool = n.label.codePointAt(0) % 2 === 1
    if (kind === 'calendar') illustration.cancelled = cancellationStatus(literal)
    if (amount) {
      illustration.amount = amount
      const key = JSON.stringify([n.owner, n.inside, amount.measure, amount.unit])
      if (!scales.has(key)) scales.set(key, [])
      scales.get(key).push(illustration)
    }
    art.set(n.id, illustration)
  }
  // One zero baseline per sibling measure. Never invent a comparison
  // relationship, derive percentages, or interpolate the printed value.
  for (const entries of scales.values()) {
    if (entries.length < 2 || new Set(entries.map(({ amount }) => amount.name)).size !== entries.length)
      continue
    const max = Math.max(...entries.map(({ amount }) => amount.value))
    if (max) for (const entry of entries) entry.ratio = entry.amount.value / max
  }
  return art
}
