import { uncertainAction } from '../spokenAction.js'
import { isQuestion } from '../statementChecks.js'
import { evidenceScope, quotedScope, reportedVoice, validRef } from './evidence.js'
import { compact } from './spokenValues.js'

// Classify an utterance only around the actual quoted words. One final can
// contain a question, an example and the answer in separate sentences.
const end = /[。！？!?；;\n]/u
const prefix = /^(?:(?:那么|下面|这里|首先|最后|接下来|再来|现在|然后|我们(?!的)|我(?!们|的))[，,\s]*){0,3}/u
const pastQuestion =
  /(?:^|[，,])(?:我|他|她|对方|有人|大家|他们|我们)?(?:就|接着|又|刚才|曾经|再|于是)*(?:问(?:了|过|道|他|她|我|大家)|追问|反问|发问)|(?:我|他|她|他们|我们)(?:就|接着|又|刚才|曾经|再|于是)+问|^[\p{Script=Han}]{2,8}(?<!请|想|要|能|再)问(?:他|她|我)(?:们)?(?:何|怎么|为什么|有没有|能不能|是否)/u
const example = /^(?:例如|比如说?|举(?:一|个|一个)?(?:例子|例|案例)|举例来说|以此为例)[，,：:\s]*/u
const counter =
  /^(?:(?:另有|再举|举|有)(?:一?个)?)?(?:反例|反面的?例子|反面案例|反证|相反的例子)(?:是|为)?[，,：:\s]*/u
const support =
  /^(?:证据|论据|依据|理由|佐证)(?:在于|是|为|包括|来自|如下)?[，,：:\s]|^(?:(?:调查|实验|观测|统计|测试|测量|检测|研究|访谈|抽查|抽样|跟踪|实测)(?:的)?(?:结果|报告|记录|数据)?|数据|记录)(?:显示|表明|发现|证实|证明|指出|可见)/u
const task =
  /^(?:待办(?:事项)?|行动项|任务清单|下一步(?:要做的(?:是)?|需要|请|要|是)|请.{1,10}(?:负责|跟进)|由.{1,10}(?:负责|跟进)|负责人[：:]?|分工是|安排.{1,10}负责)/u
const unresolved =
  /暂定|暂拟|尚未决定|仍未确定|还没(?:定|决定)|待定|待确认|有待确认|待核(?:实|对)?|留待讨论|有待讨论|尚无结论/u
const decision =
  /^(?:(?:最终|正式|一致|会议|经表决|本次|大家|已经|已|经讨论)[，,\s]*){0,3}(?:决定|决议|定下|确定采用|确认通过|表决通过|敲定|就这么定)/u
const claim =
  /^(?:主要|核心|基本|最终|我的|我们的)?(?:结论|观点|主张|判断|看法|重点)(?:就是|在于|是|为|有|如下)?[，,：:\s]|^(?:主要|核心|基本|最终|我的|我们的)?(?:结论|观点|主张|判断|看法|重点)(?:就是|在于|是|为)/u
const tentative = /^(?:预计|建议|拟定|提议|设想|也许|可能|假设|打算|计划是|准备考虑|或许)/u
const transition =
  /^(?:好(?:的|了)?|那么|接下来|接下来呢|而且|下面|再来|继续|然后|还有|最后|首先|其次|至于|另外|接着|大家好|欢迎回来|谢谢(?:大家|各位)?|感谢(?:大家|各位)?|今天就到这里|再见|下次见|这个|换句话说|也就是说|这一点|这里|请看|就是说|说到这里|第[一二三四五六七八九十\d]+(?:个|项|点|步|部分)?)$/u
const weak =
  /^(?:接下来|下面|我们|继续|再来|总之|最后|然后|这个|刚才|现在|首先|其次|后来|下一步|这一点|可以看到|所以|另外|接着|后面|回到|接下来是|先说说|主要是|这就是说|主持人|结论|说明|举例|例子|反例|证据|主张|待办|观点|决定|问题|摘要|概述|接下来讲|过渡)(?:是|就是|呢|继续|讨论|要讲的|说说|总结)?$/u
const farewell =
  /^(?:请|欢迎|记得|麻烦|喜欢的话|别忘了|大家|帮忙|感谢|谢谢).{0,24}(?:点赞|点个赞|关注我|点个关注|评论区|一键三连|订阅本|下期见|下次再见|观看|聆听|收听|转发本期)/u
const noPunctuation = (s) => s.trim().replace(/[。!！…，,、.：:\s]+$/u, '')
const body = (s) => noPunctuation(s).replace(prefix, '')

export function isTransition(text) {
  const s = noPunctuation(text)
  return !s || transition.test(s) || farewell.test(s)
}

export function containedExample(point, scope) {
  const sentence = body(scope)
  if (!example.test(sentence)) return false
  const rest = sentence.replace(example, '')
  return !!rest && !evidenceScope(rest) && compact(rest) === compact(point)
}

export function scopedWords(text, point) {
  const at = text.indexOf(point)
  if (at < 0 || at !== text.lastIndexOf(point)) return point
  const before = text.slice(0, at).split(end).at(-1)
  const tail = text.slice(at + point.length).split(end)[0]
  return before + point + (end.test(point.at(-1)) ? '' : tail)
}

// ASR can use a comma or full stop between a report and an objection.
// Only a complete, verbatim first-person objection with its own reason
// can take the floor back. Quoted or nested speech stays with its source.
export function directReply(point, source) {
  if (!reportedVoice(source) || /[“”「」『』"‘’？?]/u.test(source)) return false
  const parts = source.trim().match(
    /^([^。！!；;\n]+?)[。；;，,]\s*(?:可是|但是|然而)[，,\s]*((?:我们|我)(?:却|并|都|也|坚决|完全)*(?:不相信|不同意|不赞同|不认同|反对|不这么认为)[，,：:][^。！!；;\n]+)[。！!]?$/u,
  )
  if (!parts || parts[2] !== point.replace(/[。！!]$/u, '')) return false
  return clearReply(parts[1], parts[2])
}

function clearReply(report, reply) {
  const who = reportedVoice(report)
  if (who?.index !== 0 || reportedVoice(reply)) return false
  const claim = report.slice(who[0].length)
  if (compact(claim).length < 2 || reportedVoice(claim)) return false
  return evidenceScope(report) === 'reported' &&
    !/据说|听说|如果|要是|假如|假设|假定|可能|或许|是否|能否|尚未|待核|传闻|转述|反例/u.test(report + reply)
}

// An older outline may spell out the object of "I disagree" after a
// pause. Require one explicit report and the speaker's whole objection,
// including their reason. A neighbouring statement is checked separately.
export function savedReply(point, source) {
  if (!/^我(?:们)?/u.test(point) || /[“”「」『』"‘’]/u.test(source)) return false
  const match = point.match(/^(我(?:们)?(?:却|并|都|也|坚决|完全)*(?:不相信|不同意|不赞同|不认同|反对|不这么认为))(?:上述说法|这种说法)([，,：:][^。！？!?；;\n]+)[。！!]?$/u)
  if (!match) return false
  const reply = match[1] + match[2]
  const parts = source.trim().match(
    /^([^。！？!?；;\n]+)[。；;]\s*(?:可是|但是|然而|不过)[，,\s]*([^。！？!?；;\n]+)(?:[。！!；;\n]|$)/u,
  )
  if (!parts || parts[2] !== reply || source.indexOf(reply) !== source.lastIndexOf(reply) ||
      quotedScope(source, reply)) return false
  const report = parts[1].replace(/^(?:回到|说回|接着|再说|谈到)[\p{L}]{2,14}[，,]\s*/u, '')
  return evidenceScope(parts[1]) === 'reported' &&
    !/(?:否认|原话|复述|引述|转述|例如|比如|假设|如果|可能|据说|听说|传闻|反例)/u.test(parts[1]) &&
    !evidenceScope(parts[1].slice(0, parts[1].length - report.length)) &&
    clearReply(report, reply)
}

// A full stop inside quotation marks cannot promote the next sentence
// to the presenter's own claim. Matched quotes before it are harmless.
function insideQuotation(text, at) {
  const closing = { '“': '”', '‘': '’', '「': '」', '『': '』', '"': '"' }
  const stack = []
  for (let i = 0; i < at; i++) {
    const c = text[i]
    if (c === stack.at(-1)) stack.pop()
    else if (closing[c]) stack.push(closing[c])
  }
  return !!stack.length
}

// A different speaker can also be classified as "reported". Compare the
// actual attribution, including any qualifier in front of a role name.
// Do this for old outlines as well as new provider spans.
export function alteredAttribution(point, source) {
  if (!source || !point || point === source) return false
  const at = source.indexOf(point)
  if (at > 0 && /[“‘「『"]/u.test(source) && insideQuotation(source, at)) return true
  if (!reportedVoice(source) && !reportedVoice(point)) return false
  const local = at >= 0 && at === source.lastIndexOf(point) ? scopedWords(source, point) : source
  const before = reportedVoice(local), after = reportedVoice(point)
  if (!before && !after) {
    const scope = evidenceScope(local)
    return !!quotedScope(source, point) || (scope === 'denial' && evidenceScope(point) !== scope)
  }
  if (directReply(point, source)) return false
  if (!before || !after) return true
  const owner = (s, match) =>
    s.slice(0, match.index + match[0].length).split(/[，,。；;！!：:\n]/u).at(-1).trim()
  if (owner(local, before) !== owner(point, after)) return true
  // Matching the actor alone cannot justify changing what they said.
  // Require a literal source. Punctuation can change, polarity cannot.
  return !compact(local).includes(compact(point))
}

export function contentRole(point, source = point) {
  if (point !== source && directReply(point, source)) return
  const scope = scopedWords(source, point)
  const words = body(scope)
  if (pastQuestion.test(scope) || reportedVoice(scope) ||
      (point !== source && quotedScope(source, point) === 'reported')) return 'reported'
  if (isQuestion(scope)) return 'question'
  const framing = evidenceScope(scope)
  if (framing === 'reported') return 'reported'
  if (counter.test(words)) return 'counterexample'
  if (unresolved.test(words) || tentative.test(words) || uncertainAction(scope)) return 'tentative'
  if (example.test(words)) return 'example'
  if (support.test(words)) return 'evidence'
  if (decision.test(words) && (!framing || framing === 'denial')) return 'decision'
  if (framing) return
  if (task.test(words)) return 'action'
  if (claim.test(words)) return 'claim'
}

export function qualifiedClaim(point, scope) {
  // A clipped estimate cannot become a commitment. A task or decision
  // cannot acquire an assignee, a deadline or a vote through paraphrase.
  const exact = scope.includes(point)
  if (unresolved.test(scope) && !unresolved.test(point)) return false
  const role = contentRole(point, scope)
  if ((task.test(body(point)) || decision.test(body(point))) && !exact) return false
  if ((role === 'decision' || role === 'action' || task.test(body(scope))) && !exact) return false
  if (counter.test(body(scope)) && !counter.test(body(point))) return false
  return true
}

// Only a declared role followed by one complete statement may
// distinguish its opening subject from the framing words. A clipped
// counterexample loses its role and cannot establish that subject.
export function declaredBody(point, source) {
  const role = contentRole(point, source)
  const lead = role === 'claim' ? claim : role === 'example' ? example : role === 'counterexample' ? counter : null
  const marker = lead?.exec(source)?.[0]
  if (!marker || !/[，,：:]\s*$/u.test(marker)) return
  const sentence = source.replace(/[。！!]$/u, '')
  const rest = sentence.slice(marker.length).trim()
  if (!rest || /[\p{P}\p{S}]/u.test(rest)) return
  const literal = point.replace(/[。！!]$/u, '')
  if (literal !== sentence && (role === 'counterexample' || literal !== rest)) return
  const scope = evidenceScope(rest)
  if (!scope || (role === 'counterexample' && (scope === 'denial' || scope === 'example'))) return rest
}

// A generic label is disposable. Recovery needs a single, literal,
// previously public subject in both the admitted point and its utterance.
// Never transfer a note merely because the previous topic had focus.
export function qualifiedHeading(live, heading, point, text, blocked) {
  if (!weak.test(noPunctuation(heading))) return heading
  const role = contentRole(point, text)
  const hits = live.outline.filter(
    (topic) =>
      !topic.from &&
      topic.label?.length >= 2 &&
      !weak.test(topic.label) &&
      point.includes(topic.label) &&
      text.includes(topic.label) &&
      live.sources?.[topic.label]?.length &&
      !live.sources[topic.label].some((i) => blocked?.has(i)),
  )
  if (hits.length === 1) return hits[0].label
  if (hits.length > 1 || !role || !text.includes(point)) return heading
  const item = noPunctuation(point)
  if (role === 'claim' && item.length >= 4 && item.length <= 14 && !evidenceScope(item)) return item
  return heading
}

export function chapterTitle(topic, points, index) {
  const label = topic.label
  if (topic.names || topic.generated || !points?.length) return label
  const titles = new Set()
  for (const p of points) {
    if (
      p.role !== 'claim' ||
      p.names ||
      p.refs.length !== 1 ||
      !p.label.includes(label) ||
      p.label.length <= label.length ||
      p.label.length > 18 ||
      !validRef(p.refs[0], index)
    )
      continue
    const row = index.get(p.refs[0].sourceId)
    const raw = scopedWords(row.text, p.label)
    if (
      !claim.test(body(raw)) ||
      evidenceScope(raw) ||
      !raw.includes(p.label) ||
      /[?？!！。；;…\d]/u.test(p.label)
    )
      continue
    titles.add(p.label)
  }
  return titles.size === 1 ? [...titles][0] : label
}
