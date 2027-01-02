import { actionPair, uncertainAction } from './spokenAction.js'
import { previousNamingPhrase } from './namingBreath.js'
import { foreignSpelling } from './namedPhrases.js'
import { disputedName } from './nameReading.js'
import { spokenPair, timeClause } from './spokenPair.js'
import { elapsedHeld, elapsedLead, elapsedPace, elapsedResult } from './elapsedFrame.js'
import { parallelTimes } from './parallelTimes.js'
import { pairedQuantities, quantity } from './quantityPhrase.js'
import { documentCaption } from './engine/documentTotal.js'
import { openFragment, unfinishedName } from './engine/clauseCoverage.js'
import { denialLead, denialReply, disputed, isQuestion, unreliable } from './statementChecks.js'
import { observedOutcome } from './speechOutcome.js'
import { hiddenSpeech, sharedTerm } from './speechRelations.js'
import { aside, evidenceScope, reportedVoice, unframedAdvice } from './engine/evidence.js'

const size = (s) => Array.from(s).length
const sentenceBreak = /([。！!；;\n]|(?<=[？?]))/u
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
// A request or a future intention does not introduce an existing name.
// Check the predicate in the lead-in, not a noun in the proposed name.
const requestedName =
  /(?:^|[，,\s])(?:请|麻烦|恳请)(?:你们?|您|大家|各位|帮忙)?(?:给|为|把|将|替|帮|让|$)|(?:计划|希望|想要|拟)(?:给|为|把|将|让|这|那)/u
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
  // ‘我造了一个新词’ introduces the term itself. It does not name
  // the speaker. A bare ‘我叫…’ still stays in the transcript.
  if (/^(?:我们?|咱们)(?:造|创造|发明|提出)了(?:一?个)?新?(?:词|术语|概念|说法)$/u.test(before)) return true
  if (person.test(base) || person.test(before)) return false
  if (cue === '叫' && !setup.test(before) && !subject.test(base)) return false
  // A full possessive clause can introduce an artwork or an organization.
  // It does not make a bare 叫 into evidence of a name.
  if (cue === '名字是' && before.endsWith('的') &&
      /(?:组织|画作|展览|[这那]一?幅画|[这那]一?艘船|[这那]一?栋楼|[这那]一?辆车)$/u.test(base)) return true
  if (/^(?:名为|名叫|名字是)$/u.test(cue) && !subject.test(base)) return false
  return true
}
const explanation =
  /^(?:它|其|这(?:个|种|套|项)(?:方法|系统|模式|技术|工具|方案|工艺|功能))?(?:主要|还|就|既|也|通常|专门)?(?:用于|用来|能(?:够)?|可以|作用是|目的是|指的是|意味着)/u

// Keep the entire verb outside the name. If the remaining name is too
// short, do not backtrack and borrow 叫、做 or 为 as a second character.
const definition =
  /(?:就)?((?:[取起]名就?|名)?叫(?:[作做]|(?![作做]))|称作|称为|命名为|[取起]名(?:为|(?!就?叫|为))|名字是|全称是|(?:名称|简称|代号)[是为]|名为)[，,：:\s]*([“「]?)([\p{Script=Han}A-Za-z][\p{Script=Han}A-Za-z0-9 .-]{1,11})([”」]?)$/u

// New code/abbreviation cues and decimal versions must be complete
// designations of a product in this very clause. Keep the 12-character
// heading limit. Longer names stay intact in the excerpt, never clipped.
function definitionOf(line) {
  const match = line.match(definition)
  if (!match) return
  const [, cue, , label] = match
  if (!/^(?:简称是|代号[是为]|名称为)$/u.test(cue) && !label.includes('.')) return match
  if (!/(?:工具|项目|平台|系统|软件|产品|应用|装置|设备|仪器|程序|模型|品牌)的?$/u.test(line.slice(0, match.index)) ||
      disputedName(line) || /[或与和]|(?:\d{4}|\b(?:and|or|vs|[A-Z] [A-Z])\b)/iu.test(label)) return
  if (/^[\p{Script=Han}]{2,8}$/u.test(label) ||
      (/^[A-Z]/u.test(label) && foreignSpelling(label))) return match
}

// A split at a breath may deliver just the naming phrase in a second
// final. Recognise the shape only. This helper does not publish a title.
export function nameBoundary(line) {
  const match = definitionOf(line)
  return match ? { offset: match.index, label: match[3] } : null
}

function naming(line, prior, speaker, limit) {
  if (isQuestion(line) || qualifiedName.test(line)) return
  const parts = line.split(pause)
  // Only pull a name out before a clearly marked adjacent explanation.
  // A second noun after a comma may be another candidate or a correction.
  const detail = parts.length > 1 && explanation.test(parts.at(-1).trim())
  const main = detail ? line.slice(0, -parts.at(-1).length - 1).trim() : line
  const m = definitionOf(main)
  if (!m) return
  const [, cue, quote, label, close] = m
  if ((quote === '“' ? '”' : quote === '「' ? '」' : '') !== close) return
  // The optional 就 already belongs to the verb. Leaving it on the
  // subject would hide a preceding pause and the person/thing boundary.
  const before = main.slice(0, m.index).replace(/[，,：:\s]+$/u, '') || prior
  if (
    qualifiedName.test(before) || requestedName.test(before) || /[“「”」『』"']/u.test(before) ||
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

// When one action supplies the missing subject of the next, scoring
// the clauses separately can turn a sentence into an orphaned instruction.
// Keep a single contiguous utterance. Never pull words out of a previous
// final, lengthen a list of prices or reinstate discarded speech.
function connectedActions(line) {
  const parts = line.split(pause)
  if (parts.length !== 2 || money.test(line) || closing.test(line) || ordinal.test(line)) return false
  const [lead, next] = parts.map(word => word.trim())
  if (size(lead) < 4 || size(next) < 3 || [lead,next].some(text =>
    setup.test(text) || filler.test(text) || transition.test(text) || incomplete.test(text) ||
    unfinishedName(text) || isQuestion(text) || /(?:据说|告诉|提醒|他说|她说|我说|建议|要求|表示|提到|认为|喊道|比如|其实|具体来说|例如|但是|不过|然而|而是|反而|刚才|原本|改[为成]|另一个|下一步|可能|好像|[：:「“])/u.test(text))) return false
  const action = /(?:把|将|拿[出起来]|取出|摆[好在上]|放[在好入下上进到]|开[了着到]|打开|关上|坐[下在上]|走[到进出上]|来到|走到|抵达|跑到|骑[上到着]|带[着上来]|拉[起开]|抬起|翻[到开]|装[上好]|放下|戴[上好]|系[上好]|摆[上开]|铺[开好在上]|到达|捧着|握着|站在|走进|站到|展开|推开|收起|拆开|架[好起])/u
  return action.test(lead) &&
    /^(?:并(?:且|用|把|将|在|为|向|从|开始)|然后|接着|再|随即|一边|开始|用[它这]|就[在把用从]|和|与|同|跟|从|一[起同]|顺手|准备|沿着|对着|转身|向|用来|继续|借此|在[里外旁]|往里面)/u.test(next)
}

// Keep the reason next to its consequence, and the assignment next
// to its owner. Do not promote an incomplete phrase or rejoin a list.
// All normal review, privacy and attribution checks still apply afterwards.
function pairedSpeech(line, standalone) {
  const pieces = line.split(pause).map(x => x.trim())
  // A single amount or count may be part of the outcome. Keep its full
  // scope and units. Leave lists of figures to the quantity selector.
  const amount = money.exec(line)
  if (amount && money.test(line.slice(amount.index + amount[0].length))) return false
  return pieces.length === 2 && !ordinal.test(line) &&
    (spokenPair(...pieces) || (standalone && repeatedContext(...pieces))) &&
    pieces.every(x => !setup.test(x) && !filler.test(x) &&
      !transition.test(x) && !incomplete.test(x) && !openFragment(x) &&
      !isQuestion(x) && !closing.test(x))
}

// A recognizer can lose the connective while retaining both predicates.
// Keep one literal span only. Repetition cannot identify a speaker, repair a
// word, establish a relation or join two transcript rows.
function repeatedContext(before, after) {
  if (before.length < 4 || after.length < 4 || before === after ||
      !/^[\p{Script=Han}A-Za-z]+$/u.test(before + after) ||
      nameBoundary(before) || nameBoundary(after)) return false
  const line = before + '，' + after
  if (quantity.test(line) || unreliable.test(line) || /说|转述|引述|认为|请勿|别再|仅供/u.test(line) ||
      ['reported', 'example', 'rhetorical'].includes(evidenceScope(line))) return false

  // Require a predicate marker immediately after the same subject on
  // both sides. A shared prefix alone could be an institution and its staff.
  const topic = /^(.{2,12}?)(?:之前|此前|原先|起初|原来|曾经|刚刚|还在|正在|还没|没有)(?=.{2,})/u.exec(before)?.[1]
  if (topic && after.startsWith(topic) && sharedTerm(topic, topic) === topic &&
      /^(?:现在|如今|随后|同时|后来|已经|仍在|接着|终于)(?=.{2,})/u.test(after.slice(topic.length))) return true

  // For a negative followed by a completed action, look for a repeated
  // verb or object, excluding any shared subject or introductory adverb.
  const denied = /^.{2,12}?(?:没(?:有|能)?|仍未|未能|未曾|不曾)(.{2,})$/u.exec(before)?.[1]
  const completed = denied && /^.{0,3}(?:先|才|就|已经|又)(.+了.*)$/u.exec(after)?.[1]
  if (!completed) return false
  const word = sharedTerm(denied, completed)
  if (!word || !(denied.startsWith(word) || denied.endsWith(word))) return false
  // A common modifier at the beginning of two unrelated actions is weak
  // evidence. Look for an ending or a grammatical boundary on the right.
  return completed.endsWith(word) || /^[了的过着]/u.test(completed.slice(completed.indexOf(word) + word.length))
}

// Topic–comment speech often has a pause where written Chinese would
// have none. Dropping the short predicate leaves only a noun on stage.
// Keep the *whole* sentence (including an earlier qualifier) or abstain.
// This never promotes a new subject or appends a word from another turn.
const description = /[的这那](?:第?[一二两三四五六七八九十百0-9]+)?[\p{Script=Han}]{1,7}$/u
const evaluation =
  /^(?:(?:倒|可|还|也|却|倒也|其实)?(?:确实|真的?|实在|相当|十分|非常|格外|相对|挺|还是|很|有点|有些|依旧|尤其|特别|原来|如此)|[\p{Script=Han}]{1,4}却(?:还|很|相当|十分|并|不|更|没))(?=.{2,})/u
function describedTopic(parts) {
  if (parts.length < 2 || parts.length > 3) return false
  const topic = parts.at(-2).trim(), comment = parts.at(-1).trim()
  return topic.length >= 4 && description.test(topic) && evaluation.test(comment) &&
    !incomplete.test(comment) && !filler.test(comment) && !closing.test(comment) &&
    !/(?:说到|聊到|提到|再说|比如|举个例子|下面|下一个|另外|先说|前面|刚才说|还是说)/u.test(topic) &&
    !/^(?:原来|真的?|特别)是[谁哪什]/u.test(comment)
}

// A final boundary after a linking verb is not a complete statement.
// Restrict the check to a pronoun/subject or an explicit complement slot;
// affirmative replies and lexical endings such as 实事求是 stay intact.
const pendingPredicate =
  /(?:[我你他她它咱]们?(?:俩|两位|两个(?:人)?)?|大家|[上下左右][面边]|原因|目标|目的|安排|任务|工作|问题|数字|结果|选项|时间|日期|地点|方法|材料|主角|答案|重点|结论|区别|计划|选择|内容|决定|方式|方案)(?:一直|当时|目前|今天|现在)?(?:都|也|究竟|到底|其实|本来|原来|应该|仍然|还|才|就)?是$/u

// A breath before a short speed judgement cannot discard the result
// it qualifies. Keep only one event and contiguous original words.
function elapsedAccount(parts, line) {
  if (parts.length !== 3 || !elapsedLead(parts[0]) || size(line) > 29 || money.test(line) ||
      evidenceScope(line) || elapsedHeld(line) || hiddenSpeech(line) ||
      parts.some(s => !s || incomplete.test(s) || pendingPredicate.test(s) || openFragment(s))) return false
  return !!elapsedPace(line) ||
    /^(?:终于|结果|果然|这时候|这时|就在这时)$/u.test(parts[1]) && !!elapsedResult(line)
}

// Do not score the two halves independently when the first one only sets
// a time window. Preserve the original punctuation, never a generated link.
// A trailing time clause with no outcome stays in the transcript.
function scopedTime(line) {
  const parts = line.split(pause).map(s => s.trim())
  if (parts.length === 1) return /(?:[好完了成走开去来关起发到]|[好完].{1,5}|完毕|结束|生效|开放|干净)以后$/u.test(line) ? [] : null
  if (parts.length > 3 || ordinal.test(line)) return null
  if (elapsedAccount(parts, line)) return [line]
  const lead = parts.at(-2), end = parts.at(-1)
  if (setup.test(lead) || filler.test(lead) || transition.test(end) || closing.test(end) ||
      !timeClause(lead, end)) return null
  if (filler.test(end) || incomplete.test(end) || openFragment(end) || pendingPredicate.test(end) ||
      /^(?:就|才|才会|这才|这就|还|会|也|又|再|将|还是|才有|再来)$/u.test(end)) return []
  if (parts.length === 3 && (filler.test(parts[0]) || setup.test(parts[0]) ||
      isQuestion(parts[0]) || parts[0].length > 10)) return null
  return [line]
}

// One short, completed account may have a breath before its point.
// Keep both spans verbatim, without inferring a cause, an actor or a
// connection between different finals. The normal vetoes still run.
function shortAccount(line) {
  const parts = line.split(pause).map(s => s.trim())
  if (parts.length !== 2 || size(line) > 29 || money.test(line) || ordinal.test(line) ||
      closing.test(line) || /[：:；;《》]|下一个|另一个|举例|建议|打算|计划|暂时|据说|传言|报道|演示稿|要求|标题|回到|更正|麻烦|请你/u.test(line) ||
      parts.some(s => size(s) < 3 || setup.test(s) || incomplete.test(s) || transition.test(s) ||
        filler.test(s) || openFragment(s) || pendingPredicate.test(s) || isQuestion(s) || unfinishedName(s))) return false
  const [before,after] = parts
  if (observedOutcome(before,after)) return true
  if (/^为了.{2,}$/u.test(before)) {
    // An aim alone cannot assert completion. An expressed action can
    // keep its original aim, including an untranslated product word.
    return /[\p{Script=Han}]了(?!解|结|断|却|然|不起|吗|呢|吧)/u.test(after) ||
      /^(?:我们?|他们?|她们?|大家)(?:又|先|就|把|随后|已经)?(?:打开|关上|转身|开始|举起|拿起|放下|走到|搬来|加装|换用|戴上|试用|拆开|找来)/u.test(after)
  }
  const duration = /(?:了(?:一?整|半|几|两|[一二三四五六七八九十数]+)(?:个)?(?:年|个月|月|周|天|日|晚上?|夜|上午|下午|早上|小时|钟头)(?:的?[\p{Script=Han}]{1,4})?|到(?:天亮|清晨|早上|中午|夜里|晚上|半夜|深夜|凌晨|傍晚))$/u
  if (duration.test(before) && !/^(?:下面|另外|然后再说|再说说|第一|第二|第三)/u.test(after)) return true
  return /^(?:其实|实际上|内心|心里|心中|结果|到头来|下一秒|做起来|听起来|用起来)/u.test(after) ||
    /^(?:我|你|他|她)?(?:表面|嘴上|看起来|看上去|听上去|原以为|明明)/u.test(before) ||
    /^.{1,8}(?:却|反而|竟然)/u.test(after)
}

// Drop only a complete turn marker. Finding “我” somewhere in the middle
// would also cut away attribution, dates, denials or an example's scope.
const restart =
  /^(?:然后|接着|接下来|说到这(?:里|儿)|讲到这(?:里|儿)|回过头来|(?:做|忙|说|讲|处理)完(?:这个|这些|这件事)(?:之后|以后)?)(?:呢|啊)?/u
function actionAfterLead(line, limit) {
  const head = restart.exec(line)
  if (!head || /[“”「」『』"；;。！？?!：:\n]/u.test(line) || qualified.test(line) ||
      disputed.test(line) || unreliable.test(line) || money.test(line) || evidenceScope(line)) return
  const body = line.slice(head[0].length)
  if (size(body) > limit || openFragment(body) || incomplete.test(body) ||
      !/^(?:我们?|大家|咱们|团队|同事们?|老师们?|学生们?)(?:随即|开始|马上|就|也|又|决定|直接|已经|一起|重新|终于|立刻|赶紧|先|都){0,3}(?:把|将|完成|整理|制作|安排|发现|打开|收集|解决|推出|发布|实施|启动|组织|采用|建立|恢复|增加).{5,}$/u.test(body)) return
  if (/[把将]/u.test(body) &&
      !/(?:都|一起|分别|统一|全部|逐一|给|一并|重新|依次).{2,}|(?:成|了|好|进|到|回|上|下|入|在).{0,9}$/u.test(body)) return
  return body
}

function fragments(line, limit, standalone) {
  if (dependent.test(line) || isQuestion(line) || pair.test(line)) return [line]
  const timed = scopedTime(line)
  if (timed) return timed
  if (size(line) <= limit && (
    /(?:没有|并未|不曾|未曾).{1,22}[，,].{0,18}(?:没有|并未|不曾|未曾)/u.test(line) ||
    /^(?:至于|另外|回到|接下来).{1,16}[，,]我(?:们)?(?:认为|建议|决定|不同意)/u.test(line)
  )) return [line]
  // Do not orphan an attribute from its subject or the second step from
  // the first. Preserve the original wording when the whole passage fits.
  if (size(line) <= limit && (
    (standalone && shortAccount(line)) || documentCaption.test(line) || pairedQuantities(line) || connectedActions(line) || pairedSpeech(line, standalone) ||
    /^因为.{1,18}[，,]所以.+/u.test(line) ||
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
  if (describedTopic(parts)) return [line]
  if (parts.length > 1) return parts
  if (size(line) <= limit) return [line]
  const restarted = actionAfterLead(line, limit)
  if (restarted) return [restarted]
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

// The denial and its object have to compete as a single literal span.
// An ASR stop can take the place of a comma, so retain the actual separator.
// Never cross a question, line break or final to supply missing words.
function denialEnd(parts, i) {
  const first = parts[i].trim()
  if (!first || !parts[i + 1] || parts[i + 1] === '\n' || isQuestion(first)) return i
  let end = i + 2
  if (aside.test(parts[end].trim()) && parts[end + 1] && parts[end + 1] !== '\n') end += 2
  const next = parts[end].trim()
  if (!next || isQuestion(next) || transition.test(next)) return i
  return denialLead(first) || denialReply(next) ? end : i
}

// A reporting or perception verb can take the whole next clause as its
// object. Scoring either side of this pause alone can drop the observation
// or turn a speaker's suspicion (even a quoted name) into an assertion.
const observation =
  /(?:发现|发觉|察觉到?|意识到|注意到|观察到|看(?:到|见|出(?:来)?|清楚?)|听(?:到|见|出(?:来)?)|得知|知道|明白|了解到|查明|认为|觉得|猜测|推断|估计|预计|推测|怀疑|担心|以为|判断|显示|表明|证实|证明|意味着)(?:了|的是)?$/u
const reporting =
  /(?:指出|提到|写道|表示|解释|答复|回答|回应|强调|声称|(?:告诉|提醒)[你我他她]们?)(?:了|的是)?$/u
function introducesClause(value) {
  const head = value.trim()
  if (/(?:复述|转述|引述|引用)(?:说|道)?$/u.test(head)) return true
  const voice = reportedVoice(head)
  if (voice && voice.index + voice[0].length === head.length) return true
  // Unfamiliar speaker descriptions are allowed, without turning
  // discourse markers such as "in other words" into attributions.
  if (/(?:[\p{L}]{2}|[你我他她])说$/u.test(head))
    return !/(?:来|换句话|就是|比如|比方|先|再|怎么|这么|简单|继续|可以)说$/u.test(head)
  if (/(?:的|重大|一个|新|这项|这些)发现$/u.test(head)) return false
  return observation.test(head) || reporting.test(head)
}

// For a verb that explicitly introduces a clause, carry the attribution
// on screen but do not put a word accent on the introductory verb.
// No new sentence, assertion, or chapter follows from this offset.
export function spokenFocusStart(text) {
  const parts = text.split(pause)
  if ((describedTopic(parts) || (parts.length===2 && shortAccount(text))) &&
      !sentenceBreak.test(text.slice(0,-1)))
    return text.length - parts.at(-1).trimStart().length
  const match = /^([^。！？!?；;，,：:\n]{1,32})[，,：:](?=\s*\p{L})/u.exec(text)
  if (!match || !introducesClause(match[1])) return 0
  return match[0].length
}

// A stop just inside a closing quote belongs to the literal span. Never
// complete an open quotation from another line, speaker or final.
const quoteEnd = { '“': '”', '「': '」', '『': '』', '"': '"' }
function quotedEnd(parts, i) {
  const raw = parts[i]
  const start = /[“「『"]/u.exec(raw)
  if (!start || !introducesClause(raw.slice(0, start.index).replace(/[，,：:\s]+$/u, ''))) return i
  const close = quoteEnd[start[0]]
  if (raw.slice(start.index + start[0].length).includes(close)) return i
  for (let j = i + 2; j < parts.length && parts[j - 1] !== '\n'; j += 2)
    if (parts[j].includes(close)) return j
  return -1
}

function* scopedLines(text) {
  const parts = text.split(sentenceBreak)
  for (let i = 0; i < parts.length; i += 2) {
    const quote = quotedEnd(parts, i)
    if (quote < 0) return
    const end = quote === i ? denialEnd(parts, i) : quote
    const paired = end !== i
    const raw = paired ? parts.slice(i, end + 1).join('') : parts[i]
    i = end
    const rawLine = raw.trim()
    const line = rawLine.replace(/[，,]+$/u, '').trim()
    if (!line) continue
    if (/[，,：:]$/u.test(rawLine) && introducesClause(rawLine.replace(/[，,：:]+$/u, ''))) continue
    const pieces = line.split(/[，,：:]/u)
    const last = pieces.at(-1).trim()
    const introduced = pieces.some((p, n) => n < pieces.length - 1 && introducesClause(p))
    if (introduced && (!last || filler.test(last))) continue
    const whole = paired || introduced || pieces.some((p, n) =>
      (n < pieces.length - 1 && denialLead(p)) || (n > 0 && denialReply(p, { attached: true })))
    yield { line, whole }
  }
}

// Keep a stated scope and its short consequence in the speaker's own
// words. In particular an ASR full stop need not promote an example to
// the only point. Never add a relationship, a source or another value.
const measuredScope =
  /(?:[0-9０-９]+|[一二三四五六七八九十百千万两]+)\s*(?:分钟|小时|公里|千米|米|次|个|台|间|箱|份|户|轮|场|组|座|种|条|家|趟|张|遍|辆|道|件|人|站|处|项|页|级|班|层)/u
const outcomeLead = /^(?:于是|所以|结果|这样|这下|其中|比如|例如|就?连.{1,16}(?:也|都)|哪怕.{1,16}也)/u
const occurrence = /(?:每天|每周|每月|每年|每晚|每隔|每季度|每小时|每.{1,3}天|每次|一共|总共)/u
const inclusive = /^(?=.{2,24}$).{1,14}(?:也能|都能|也可以|都可以|终于能|都.{1,8}了$)/u
function scopedOutcome(record, text, records, ref) {
  if (!record.recorded || record.imported || record.replayed || record.provisional || record.repair ||
      record.gapReview || record.captionCheck || record.checking || record.review ||
      !text.includes('。') || !/[。！？!]$/u.test(record.text.trim()) ||
      /[\n;；:：?!！？￥¥$%％“”‘’「」『』"]|(?:价格|金额|费用|工资|折扣|版本|型号|别名|名字|代号|编号)/u.test(text) ||
      money.test(text) || unreliable.test(text) || isQuestion(text)) return false
  const both = text.split('。').map(part => part.trim())
  if (both.length !== 2) return false
  const [scope, result] = both
  // A two-part "even if … also …" remains conditional as a whole.
  const example = /^哪怕只有.{1,10}也.{2}/u.test(result) ? result.slice(4) : result
  if (dependent.test(scope) || dependent.test(example) ||
      /(?:也|都|还|就|才|又|会|能|要|正在|已经?|可以|因为|所以|之后|之前|比如|连同|也能|都能|的)$/u.test(result) ||
      !measuredScope.test(scope) || scope.length < 5 || result.length < 5 ||
      /[０-９\d]|另一个|换个|另外|接下来|回到|说错|并非|就算|不是|没说|错误|否认|好像|传闻|据称/u.test(result) ||
      !(outcomeLead.test(result) || (inclusive.test(result) && (occurrence.test(scope) || /(?:也能|终于能)/u.test(result)))))
    return false
  for (const phrase of both) {
    const frame = evidenceScope(phrase)
    if (frame && !(frame === 'example' && phrase === result && /^(?:例如|比如)/u.test(phrase))) return false
    if (openFragment(phrase) || pendingPredicate.test(phrase) || incomplete.test(phrase) ||
        closing.test(phrase) || filler.test(phrase) || setup.test(phrase) || unfinishedName(phrase) ||
        unframedAdvice(record, phrase, records, ref)) return false
  }
  return !unframedAdvice(record, text, records, ref)
}

// A denied clause can win on length and on the ordinary score of “没有”.
// Keep a useful existing excerpt. If it lost the affirmative action or the
// framing of a report, use the whole, bounded final, never a rewritten gist.
function lostAction(record, line, point) {
  if (line === point || !record.recorded || record.imported || record.replayed || record.provisional ||
      record.repair || record.gapReview || record.captionCheck || record.review || record.checking ||
      !/[，,]/u.test(line) || /[。！？!?；;\n]/u.test(line) || money.test(line) || ordinal.test(line) ||
      openFragment(line) || incomplete.test(line) || pendingPredicate.test(line) ||
      unfinishedName(line) || isQuestion(line) || closing.test(line)) return false
  const turn = actionPair(line)
  if (turn) return point !== turn.main.text
  if (uncertainAction(line)) return true
  return /[没未]/u.test(line) && /举起|拿起|拿出|取出|端起|捧起|打开|合上|推开|掀开/u.test(line) &&
    (reportedVoice(line) || evidenceScope(line) === 'reported' || /^(?:比如|例如|举个例子)/u.test(line))
}

// Each candidate must be a continuous span in this final. A missing or
// ambiguous continuation can stay in the transcript without becoming a point.
export function spokenExcerpt(record, limit, records, ref) {
  const { text, speaker } = record
  if (
    record.partial ||
    record.final === false ||
    record.speakerReview ||
    // Keep a discarded ASR restart in its own transcript row. Attaching
    // its pending source to an earlier public paragraph masks that group.
    record.repair?.falseStart === true ||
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
  // A turn ending on an open denial has no independent object yet.
  // Leave it in the transcript until the next final supplies context.
  if (/[，,：:]$/u.test(trimmed) && denialLead(trimmed)) return
  const audiencePrompt = /评论区|弹幕里|留言区|下方留言/u.test(text)
  // A short two-sentence reversal needs both halves. The second one is
  // often the actual point. Use only the contiguous original, in order.
  if (size(trimmed) <= limit && /(?:原本|起初|本来|原来|原以为|起先).{2,23}[，,。！!](?:没想到|谁知|结果|反倒|反而|到头来|却)/u.test(trimmed) &&
    !closing.test(trimmed) && !isQuestion(trimmed) && !openFragment(trimmed))
    return unframedAdvice(record, trimmed, records, ref) ? undefined : { point: trimmed }
  for (const { line, whole } of scopedLines(text)) {
    if (unfinishedName(line) || pendingPredicate.test(line)) {
      prior = ''
      continue
    }
    if (audiencePrompt && (isQuestion(line) || /评论区|弹幕里|留言区|下方留言/u.test(line))) continue
    if (/(?:下期|下次|之后|以后|后面|将来).{0,12}(?:单独|专门).{0,10}(?:视频|节目|再说|再聊|讲)/u.test(line)) continue
    if (closing.test(line) && !action.test(line) && !money.test(line)) continue
    const nextName = !prior && !whole && line === trimmed && /^(?:就)?叫/u.test(line)
      ? previousNamingPhrase(records, ref, record, nameBoundary(line)?.label)
      : undefined
    const named = !whole && !closing.test(line) && naming(line, nextName || prior, speaker, limit)
    prior = whole ? '' : line
    if (named && !unframedAdvice(record, named.point, records, ref)) return named
    const timetable = line === trimmed && line.length <= limit && parallelTimes(line, record, records, ref)
    for (const piece of whole || timetable ? [line] : fragments(line, limit, line === trimmed)) {
      const point = piece.trim()
      const n = size(point)
      // A short reduplicated aside (AABB) is fine on its own. It should
      // never be the only line left just because a full account overflowed.
      if (n === 4 && size(trimmed) > limit && line === point && line !== trimmed &&
          /^(\p{Script=Han})\1(\p{Script=Han})\2$/u.test(point) &&
          !/[“”「」『』"]|名称|名字|名为|题目|标题/u.test(trimmed)) continue
      if (
        n < 2 ||
        n > limit ||
        !/[\p{L}\p{N}]/u.test(point) ||
        openFragment(point) || pendingPredicate.test(point) ||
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
  if (best && size(trimmed) <= limit && (scopedOutcome(record, trimmed, records, ref) ||
      (lostAction(record, trimmed, best.point) && !unframedAdvice(record, trimmed, records, ref))))
    return { ...best, point: trimmed }
  return best
}
