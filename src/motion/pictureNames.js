import { elapsedHeld, elapsedResult } from '../elapsedFrame.js'
import { adjacentScope, evidenceScope } from '../engine/transcript.js'
import { disputed, isQuestion, unreliable } from '../statementChecks.js'

// The server needs the names, not the Canvas renderers. The contract test
// checks this vocabulary against the actual spread registry.
export const pictureNames = {
  camera: '拍照',
  cinema: '放映',
  filmShelf: '影库收藏',
  cut: '剪辑',
  subtitles: '核对字幕对白',
  sound: '声音录音',
  meal: '餐饮',
  delivery: '外卖送餐',
  cabinet: '药品补剂',
  vital: '体检健康',
  sport: '运动',
  squat: '深蹲',
  weights: '力量训练',
  book: '书籍文档',
  ledger: '收支账单',
  mail: '邮件通信',
  cloud: '存储服务器',
  safe: '安全',
  assistant: '助手',
  automaton: '机器人',
  workshop: '智能体工作流',
  module: '插件',
  neural: '算法模型',
  engine: '电脑软件',
  orbit: '数据网络星空',
  spark: '灵感',
  clock: '时间',
  river: '山水',
  garden: '花园',
  scroll: '命名',
}

// A clock drawing repeats the selected words as a standalone headline.
// A literal match alone does not make a modifier a subject. Keep this
// grammar independent of any particular activity, recording or service.
export const clockTerms =
  /时间线|时钟|时间|日程|历程|历史|时代|小时|分钟|秒钟|截止|期限|进度|安排|计划|速度|周期|倒计时|倒数|闹钟|手表|怀表|指南针|方向|节奏|路线|行程|未来|年代|过去几年/u
const calendar =
  /日历|年历|月历|挂历|台历|钟(?:表|面|摆|声)|(?:摆|挂|石英|原子)钟|[时分秒]针|表盘|计时|定时器|秒表|闹铃|年表|时刻|课表|班表|排(?:期|班)|作息|日期|约定|约好|预约|预订|约会|限时|时区|时差|时序|时段|时长|耗时|工时|用时|准时|准点|迟到|延时|延迟|超时|加班|班次|工期|假期|学期|到期|有效期|保质期|交付期|交期|档期|开放日|工作日|周末|清晨|凌晨|早晨|上午|下午|中午|正午|晚上|傍晚|午夜|黄昏|日出|日落|夜间/u
const dateOrSpan =
  /[上本下那这每隔]个?(?:星期|周|年|季度|月)|[今昨明前后当次每隔同来去](?:天|日|年|早|晨|晚)|(?:周|星期|礼拜)[一二三四五六日天]|(?:年|月|周|季)(?:初|末|底)|[上中下]旬/u
const duration = /[\d０-９零〇一二两三四五六七八九十百千万半几数]+个?(星期|周|天|日|号|年|季度|月|点钟?|小时|时|分钟?|毫秒|秒钟?|刻钟)/gu
const sentenceBreak = /[。；;！？!?\n]/u
// An incidental join can occur even when the two characters are adjacent.
// Require a single reading for a short headline. Test the actual occurrence,
// not all uses of the word, so a later real clock is still eligible.
const tokens = typeof Intl.Segmenter === 'function' && new Intl.Segmenter('zh', { granularity:'word' })
const ambiguous = new Set(['小时','手表','时代','方向','时间','计划'])
function joinedClockWord(line, word, start) {
  const found = clockTerms.exec(word)
  // History can be the location of a search. Check the occurrence, so
  // another clock or a genuine historical period can still be the subject.
  if (found?.[0] === '历史') {
    const i = start + found.index
    const left = line.slice(0, i).trimEnd(), right = line.slice(i + 2).trimStart()
    return /^(?:的)?(?:(?:聊天|通话|搜索|浏览|交易|支付|消费|购买)?记录(?![了着过下])|流水|订单|账单|数据|消息|日志)/u.test(right) ||
      /(?:搜索|查询|浏览|访问|播放|聊天|通话|交易|支付)的?$/u.test(left)
  }
  if (!found || !ambiguous.has(found[0])) return false
  const key = found[0], i = start + found.index
  const left = line.slice(0,i), right = line.slice(i + key.length)
  // Counted hours may be followed immediately by waiting/travel verbs.
  if (key === '小时') {
    if (/(?:每|[0-9０-９零〇一二两三四五六七八九十百千万半几数]+)个?\s*$/u.test(left)) return false
    if (right.startsWith('候')) return true
  }
  // The segmenter alone cannot distinguish a time adverb followed by
  // 代, a party followed by 向, or a compound ending in 计 before 划.
  if (key === '时代' && /[临暂当按准实同一]$/u.test(left) &&
      /^(?:班|课|码|为|替|表|收|购|管|言|驾|理|办|入|签)/u.test(right)) return true
  if (key === '时代' && /同$/u.test(left) && /^(?:的|人|$)/u.test(right)) return false
  if (key === '方向' && /(?:双|甲|乙|对|买|卖|另一|各|两|单|东|西|南|北)$/u.test(left) &&
      /^(?:[你我他她它甲乙东南西北]|双方|对方|大家|买方|卖方)/u.test(right)) return true
  if (key === '计划' && /[统设会审合估]$/u.test(left) && /^(?:分|线|船|过|拨|开|桨|转)/u.test(right)) return true
  if (key === '手表' && /^(?:现|演|示|明|达|态|面|情|扬|露)/u.test(right) &&
      /(?:[选骑歌帮对投水助亲握拍]手|[左右]手)$/u.test(left+'手')) return true
  if (!tokens) return false
  const parts = tokens.segment(line)
  const first = parts.containing(i), last = parts.containing(i+1)
  if (!first || !last) return false
  // A larger whole word can contain the complete noun (e.g. 新时代).
  return first.index !== last.index
}
export function clockSubject(text, word, at) {
  const before = text.slice(0, at).split(sentenceBreak).at(-1)
  const [after, next = ''] = text.slice(at + word.length).split(sentenceBreak, 2)
  const line = before + word + after
  const ending = text[at + word.length + after.length] || ''
  const name = /(?:命名为|取名为?|起名为?|名叫|名为|称为|称作|叫做|名称是|名字是)[“「]?$/u.test(before) &&
    /^[”」]?\s*$/u.test(after)
  if (
    evidenceScope(name ? before.replace(/[“「]$/u, '') : line) ||
    isQuestion(line + ending) || unreliable.test(line) || disputed.test(line) ||
    /不(?:支持|看|做|拍|想|去|讲|谈|需要|允许|再|必|能)|没(?:看|做|拍|去)|禁止|无需|作废/u.test(line) ||
    adjacentScope(text, at, at + word.length) ||
    (/^\s*(?:这(?:句|是|个说法)|上(?:一|面那)[句条])/u.test(next) && evidenceScope(next))
  ) return false
  if (elapsedHeld(line) || !name && joinedClockWord(line,word,before.length)) return false
  const frame = elapsedResult(line)
  if (frame && before.length >= frame.start && before.length < frame.end) return false
  if (name || clockTerms.test(word) || calendar.test(word) || dateOrSpan.test(word)) return true
  // Digits may precede a unit, but the approved word itself is letter-only.
  // Require the matched unit, not another date elsewhere in this sentence.
  if (!/[年季月期周日天号点时分秒刻钟]/u.test(word)) return false
  return Array.from(line.matchAll(duration)).some((m) => {
    const end = m.index + m[0].length
    if (m.index > before.length || end < before.length + word.length) return false
    const left = line.slice(0, m.index)
    const right = line.slice(end)
    // Short units also mark scores, small quantities or serial numbers.
    if (m[1] === '年' && /^级/u.test(right)) return false
    if (!/^(?:点|分|时|号)$/u.test(m[1])) return true
    return /(?:[年月日号时点]|凌晨|[上中下]午|早上|晚上|清晨|傍晚|定在|约在|定于|截至|截止到)$/u.test(left) ||
      /^(?:整|半|左右|之前|之后|以后|以前|准时|开始|结束|集合|发车|开场|到期|截止)/u.test(right)
  })
}
