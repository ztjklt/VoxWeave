import { disputed, isQuestion, unreliable } from './statementChecks.js'

// A lead and its result must be spoken together. Offsets always refer
// to the original text, never a summary or the preceding transcript.
const count = '[\\d０-９零〇一二两三四五六七八九十百千万几数半]{1,6}'
const span = '(?:' + count + '[ \\t]*(?:个半?)?(?:小时|钟头|分钟|秒钟?|刻钟|天|星期|礼拜|周|月|年)半?|一段时间)'
const waited = '(?:(?:[你我他她]们?|大家)?又?(?:过了|隔了|经历了|经过了?|等了|等待了|等上了|等候了))'
const later = '(?:以后|之后|后(?!果|勤|台|续)|过去了)'
const lead = new RegExp('^(?:' + waited + '[ \\t]*' + span + later + '?|' + span + later + ')', 'u')
const future = new RegExp('^(?:再过|再等|还得等)' + span, 'u')

export function elapsedLead(text) {
  return !!text && lead.exec(text)?.[0] === text
}

// An order can contain a completed verb ("拿到了就告诉我"). Do not
// promote its noun, including when the pause before it disappears.
const request = /请|立即|赶紧|赶快|麻烦|记得|提醒|务必|禁止|帮(?:我|忙)|(?:就|再)(?:通知|联系|给我|打电话|发给|按下|告诉|把)|^(?:先|再|把|让|要|别|去|给|查看|检查|确认一下|等到)|(?:吧|吗|么|呢)[。！!.,，]?$/u
const unconfirmed = /[“”「」『』《》"'‘’？?：:]|不(?!及)|没|未|拒绝|别(?:再|把|给|去|让|拿|开|画|动|碰|发|放|将)|撤|作废|放弃|据称|听说|转述|(?:说|写)道|(?:我|你|他|她)们?说|只要|要是|疑似|好像|仿佛|比如|举例|标题/u
const dependent = /(?:见|到|好|完)了?[^，,。；;]{0,10}(?:就|再)(?!.*了)[\p{Script=Han}]{1,}/u
const imperative = /^(?:你们?|您)?(?:取|拿|搬|打开|关上|递|放|寄|发|拍|找|通知|交|带|推|抬|签|确认|提交|展示|放置|上交)/u
function held(text, tail) {
  return isQuestion(text) || disputed.test(text) || unreliable.test(text) ||
    request.test(tail) || unconfirmed.test(tail) || dependent.test(tail) ||
    (imperative.test(tail) && !completed.test(tail))
}
export function elapsedHeld(text) {
  if (typeof text !== 'string') return false
  const prefix = (lead.exec(text) || future.exec(text))?.[0]
  return !!prefix && held(text, text.slice(prefix.length).replace(/^[，, \t]+/u, ''))
}

// Duration, speed and deadlines can be the point in their own right.
// A bare time or a future event is not a completed result.
const timed = /用时|用掉|用了|花费|花了|耗时|费时|时长|时限|限时|超时|倒计时|到期|截止|期限|截至|按时|准时|提前|延期|延误|延迟|迟到|效率|提速|速度|缩短|延长|节省|节约|超过|来得及|来不及|时间|太[长久慢快短]|[快慢晚早]了|只剩|剩余|结束了?$/u
const planned = /计划|准备|打算|希望|应该|必须|可以|就要|将会|将要|就会|可能|也许|能否|是否|如果|假设|才会|才能|预[计定]|即将|^的/u
const completed = /了(?!解|结|断|却|然|不起|吗|呢|吧)|(?:收|取|看|等|拿|送|买|找|遇|见|听|读|捡|拍|接)到|(?:飘|飞|走|寄|传|送|等|迎)来|(?:端|拿|搬|开|推|拎|取|掏|挖|跑|走)出|看见|出现|传回|抵达|到达|送达|靠岸|归来|回到|[响亮升]起|开花|发芽|落地|恢复|停在|才有/u

// Only an explicit evaluation of waiting time or speed, never a free
// adjective about the thing itself (e.g. price, height or length).
const degree = '(?:还是|确实|实在|真的|真是|感觉|仍然)?(?:太|很|真|挺|有点)'
const pace = new RegExp('[，,]\\s*(?:这次|这回)?(?:' + degree + '[快慢久早晚]|' +
  '(?:等候|等待)?(?:时间|时长)' + degree + '[长短久]|效率' + degree +
  '[高低]|速度' + degree + '[快慢])了?[。！!.]?$', 'u')

export function elapsedPace(text) {
  if (typeof text !== 'string' || text.length > 64 || !lead.test(text)) return
  const comment = pace.exec(text)
  if (!comment || elapsedHeld(text)) return
  const event = text.slice(0, comment.index)
  if (!/^[^，,]+[，,]?[^，,]+$/u.test(event)) return
  return elapsedResult(event)
}

export function elapsedResult(text) {
  if (typeof text !== 'string' || text.length > 150) return
  const prefix = lead.exec(text)?.[0]
  if (!prefix) return
  const tail = text.slice(prefix.length).replace(/^[，, \t]+/u, '').replace(/[。！!.]+$/u, '')
  if (tail.length < 2 || /[。；;！!\n]/u.test(tail) || timed.test(tail) || pace.test(tail) ||
      planned.test(tail) || held(text, tail) || !completed.test(tail)) return
  return { start: 0, end: prefix.length }
}
