import { elapsedLead, elapsedResult } from './elapsedFrame.js'
// The hinge is a place to take a breath within ONE sentence. This never
// asserts a graph edge, chooses a title, or looks in another record.
const outcome = /^(?:所以|因此|于是|因而|为此|从而|导致|造成|以至于?|结果(?!是|表明|显示)|(?:我|你|他|她|大家|他们|我们|你们|她们)?(?:只好|不得不))(?=.{2,})/u
const owner = /^(?:这次|接下来|今天|最后|现在|剩下的)?(?:就)?(?:由)?(?:你|我|他|她)们?(?:负责|承担|接手|来(?!自|过|到|了|的|时|看[看下]|说说|聊[聊一]|介绍|举[个一]|谈谈|分享))(?=.{2,})/u
const immediate = /^(?:(?:你|我|他|她)们?|大家)?一(?:到|进|走进|听到|看见|打开|上车|下车|回到|开门|坐下)/u
const soon = /^(?:(?:你|我|他|她)们?|大家)?就(?=.{2,})/u
const aside = /(?:^大家好|各位好|谢谢|下期|比如|举例|比方|举个|玩笑|转述|引述|听说|曾说|原话|问我|告诉|写道|提醒|[他她我你]说|[对跟向].{0,5}说|说过|说的|说完|说是|提到|看法|什么|怎么|[「“”『』《》"'：:？?])|(?:说|问|解释|宣布|要求|建议|表示|强调|喊道|回答)$/u

// A time clause can give a decision, a prohibition or a measured outcome
// its scope. Precision is more useful than treating every 前/后 as a time
// (门后, 眼前), or every 就 as a consequence (就这个话题).
const boundary = /(?:[以之][前后]|以来|的时候|时为止)$/u
const reached = /(?:完毕|投产|出厂|入库|完成|准备|出发|发生|启用|开通|开放|起飞|到达|生效|发布|安装|启程|启动|结束|开始|实施|执行|关门|入场|散场|开学|上课|下课|下班|[好完掉清齐定稳走停起下去来开出到过住换断满])[前后时]$/u
// In constructions like 交给...后 or 做完...以后 the object comes
// between the verb and the time marker. A spatial locative like 门后
// on its own must not introduce a time window.
const completed = /(?:[完好].{1,6}|(?:交给|转给|寄给|搬进|运到|送到|送达|发给).{1,6})[前后时]$/u
const joined = /^(?:(?:我|你|他|她|它)们?|大家|人们|[\p{Script=Han}]{2,6})?(?:才(?!能是|华|艺|料|智|子)|就(?!业|职|读|餐|医|近|此事|这个问题|这件事|这个话题|拿|只有))(?=.{2,})/u
const inTime = /^(?:自从|直到|等到|每当|正当|当.{2,20}时$)/u
const finished = /(?:一[开停响落出收改来去到走伸看听进退转按摸碰动关]|[好完了到]|[过完].{0,6}|到了.{1,4}|出来|起来|回去|下去|上来)$/u

export function timeClause(before, after) {
  if (before.length < 3 || aside.test(before) || aside.test(after) ||
      /(?:[前先]后|最后|以后再说)$/u.test(before)) return false
  if (elapsedLead(before) && elapsedResult(before + '，' + after)) return true
  if (boundary.test(before) || reached.test(before) || completed.test(before) || inTime.test(before)) return true
  return joined.test(after) && finished.test(before)
}

// Contrast needs both predicates. In particular the clause after a
// concessive can reverse the expectation set up in the first clause.
// Only retain a single continuous utterance. Do not derive a cause,
// borrow an actor from another row or turn a quotation into a claim.
function counterturn(before, after) {
  // Ordinal selections already have a dedicated numeric layout.
  if (/第[一二三四五六七八九十百0-9]+(?:笔|项|单|份)/u.test(before + after)) return false
  if (/^(?:毕竟|比如|举例|关于|接下来|再来|下面|首先|其次|另外|听说|据说|据称|也许|可能|假如|设想|如果)/u.test(before) ||
      /(?:转述|引用|代称|用法|假设|不确定|据说|改口|更正|[你我他她]们说|表示|声称|有人说|据介绍|援引|透露)/u.test(before + after)) return false
  if (/^(?:反而|反倒|没想到|偏偏|却|意外地)(?=.{2,})/u.test(after)) return true
  const negative = /(?:没[有能]?|未(?:能|曾|及|到|见)|不(?:能|曾|会|及|到|见)|毫无|并无)/u.test(before)
  if (negative && /^(?:[\p{Script=Han}]{1,6}反倒|[\p{Script=Han}]{0,6}倒是)(?=.{2,})/u.test(after)) return true
  // A repeated topic can sit before the adverb. 冷却 and 忘却 are verbs.
  return /^[\p{Script=Han}]{1,6}(?:反而|(?<![冷忘退推了失抛省谢拒脱除拂丢消]|望而)却(?!步))(?=.{2,})/u.test(after)
}

export function spokenPair(before, after) {
  if (before.length < 4 || after.length < 4 || aside.test(before) || aside.test(after)) return false
  return timeClause(before, after) || outcome.test(after) || owner.test(after) || counterturn(before, after) ||
    (immediate.test(before) && soon.test(after))
}

// Use a real segment boundary. Never re-segment a name, split a number,
// add an inferred relationship or make a cramped illustration taller.
export function pairBreak(parts, anchor, room) {
  if (anchor < 0 || room < 6) return
  const i = parts.findIndex(p => /[，,]$/u.test(p))
  if (i < 0 || i >= anchor) return
  const a = parts.slice(0, i+1).join('').slice(0,-1)
  const b = parts.slice(i+1).join('')
  if (!/^[\p{Script=Han}]+$/u.test(a+b) || !spokenPair(a,b)) return
  const capacity = Math.min(12, Math.floor(room/.84))
  if (a.length + 1 > capacity || b.length > Math.min(15, Math.floor(room*1.76))) return
  return i+1
}
