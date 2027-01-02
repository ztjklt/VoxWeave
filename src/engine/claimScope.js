import { aside, evidenceScope, reportedVoice, unprovenCause } from './transcript.js'
import { hiddenSpeech } from '../speechRelations.js'
import { denialLead, isQuestion, unreliable } from '../statementChecks.js'

// A reporting verb with an overt subject can introduce quoted speech even
// when ASR omitted quotation marks. Do not guess the person's identity.
// 讲 inside a compound noun cannot supply the report by itself. Skip the
// character during the match so a later speech verb still owns its clause.
const speech = /(?:^|[，,：:。；;！!\n])\s*([\p{L}]{1,16}?)(?:说(?:过|道)?(?!明|法|话|服|起|错|反|完|清)|讲(?!(?<=对讲)机|(?<=演讲)[稿厅者]|(?<=宣讲)会)(?:过|道)?(?!解|座|述|错|反|完|清)|声称|表示|告诉我(?:们)?|认为|写道|写着|提到|指出)(?=$|[，,：:。；;！!\s“「『"]|[\p{L}\d]{2})/gu
const discourse = /(?:比如|比方|举例来|换句话|也就是|只是|或者|所以|总的来|简单来|这么|怎么|先|接着|再|下面|接下来|一会儿|解|小|传|评)$/u
// A first-person invitation is easy to confuse with "[someone] said".
// Test the whole subject, then check that the topic itself does not supply
// a second speaker. Punctuation starts a fresh match for a later clause.
const invite = /^(?:接下来|下面|现在|今天|这次|这一节|然后)?(?:我们?|咱们)(?:今天|现在|接下来)?(?:一起|先|接着|又|再|就|想|要|来|差一?点儿?|不小心){0,3}(?:(?:给|跟|和|向)(?:大家|各位|你们)(?:一起|来)?)?$/u
function secondaryVoice(text, match) {
  const tail = text.slice(match.index + match[0].length).split(/[，,：:。；;！!\n]/u, 1)[0]
  const topic = tail.replace(match[0].endsWith('讲') ? /^(?:一?讲|一下)/u : /^(?:一?说|一下)/u, '')
    .replace(/对讲机|演讲[稿厅者]|宣讲会/gu, ' ')
  return /(?:[讲说](?!明|法|话|服|座|解)|声称|表示|告诉|认为|写道|写着|提到|指出|原话|跟我|对我)/u.test(topic)
}
// In first-person narration V着V着 describes an activity. An embedded
// "what to say" is the object of remembering or forgetting. Only consume
// a complete utterance, never the beginning of a quote or another clause.
const recall = /^(?:终于|刚刚|才|又|突然|忽然)?(?:想起(?:来)?|记起(?:来)?|忘记了?|忘了)(?:自己|我们?)?(?:本来|刚才|刚刚|原本|接下来)?(?:在|要|想要?|该|准备|打算)?[说讲](?:什么|到哪[里儿]?)了?$/u
// Accept only an unfinished repetition or one short completed action.
// Longer complements can themselves contain an unmarked report.
const outcome = /^(?:…+|\.{3,}|(?:突然|一下子)?\p{Script=Han}{1,3}(?:[起上下过回出][来去]了|了(?:[起上下过回出][来去])?)|\p{Script=Han}{1,2}到了\p{Script=Han}{1,3})?$/u
const otherVoice = /[说讲称问答喊念读听]|表示|告诉|认为|写道|写着|提到|指出|原话|转告|转达|传达|宣布|提醒|强调|跟我|对我/u
function describesSpeech(text) {
  const body = text.trim().replace(/^我们?/u, '').replace(/[。！!]+$/u, '')
  const rest = body.replace(/^([说讲])着\1着(?:(?:[，,]\s*)?(?:就|便|才))?/u, '')
  const action = rest !== body && outcome.test(rest) && !otherVoice.test(rest) &&
    !/[谁哪几]|怎么|什么|为何|如何|(\p{Script=Han})[不没]\1/u.test(rest)
  return (action || recall.test(rest)) &&
    !isQuestion(text) && !unreliable.test(text) && !hiddenSpeech(text)
}

function speakerCue(text) {
  for (const match of text.matchAll(speech)) {
    const subject = match[1]
    // In a spatial phrase 讲台 is one noun. Preserve the attribution in
    // “在讲台上说…” and the verb in “讲台风…”.
    const rest = text.slice(match.index + match[0].length)
    const spoke = /[讲说]$/u.test(match[0])
    if (spoke && match.index === 0 && subject.startsWith('我') && describesSpeech(text)) continue
    // "I spoke for a while" gives a duration, without a quoted claim.
    // Never apply this to another speaker, a following clause or a title.
    if (spoke && /^我(?:又|刚才|居然|竟然|还|一直|就|不小心|当时|一时|意外){0,3}(?:开着|开了|按了)?(?:静音|闭麦|忘开麦|没开麦)?$/u.test(subject) &&
        /^了(?:半天|一阵子?|一会儿?|好久|很久|好一会儿?|[一两三四五六七八九十几]+分钟)[。!！]?$/u.test(rest))
      continue
    const lectern = /(?:在|从|站上|走到|走上|靠近|离开)$/u.test(subject) &&
      match[0].endsWith('讲') && /^台(?:上|下|旁|边|前|后|走|[，,。])/u.test(rest)
    const paired = subject.endsWith('边') && /^一?边/u.test(rest)
    const giveFloor = /(?:换|轮到|请|让)[\p{L}]{1,9}(?:来|上台)$/u.test(subject) &&
      /^(?:[。！!？?]\s*)?$/u.test(rest)
    if (lectern || (spoke && (invite.test(subject) || paired || giveFloor))) {
      if (!secondaryVoice(text, match)) continue
      return match
    }
    if (discourse.test(subject) || deniedPredicate.test(match[0]) || unconfirmed.test(match[0]) ||
        /^(?:我(?:们)?|本人)(?:个人|自己|也|还|一直|只|就|想|要|明确|刚才|不这么)*$/u.test(subject)) continue
    return match
  }
}

export function oralReport(text) {
  if (/[‘"]/u.test(text)) return true
  if (reportedVoice(text) || evidenceScope(text) === 'reported') return true
  if (/(?:按照?|根据|据|照)[\p{L}]{1,14}的(?:说法|原话)|(?:跟|对|向)我(?:们)?(?:说|讲)|转引|引述|引用/u.test(text)) return true
  return !!speakerCue(text)
}

// A typographic boundary only. Never strip the invitation from the
// statement, change its source, or use this result to approve a claim.
export function topicAfterInvitation(text) {
  if (typeof text !== 'string' || text.length > 64) return
  const m = /^([^，,：:。；;！!?\s]{1,22}?)(?:([讲说谈聊看])一?\2|[讲说谈聊看]一下)([\p{Script=Han}]{2,})$/u.exec(text)
  if (!m || !invite.test(m[1]) || /差一?点儿?|不小心/u.test(m[1])) return
  const tail = m[3]
  const short = tail.length <= 8 && !oralReport(text) && !isQuestion(text) &&
    !/(?:如果|是否|怎么|什么|为何|为什么|据说|原话|指出|表示|声称|并非|[没不未别让要请能将想把被说讲]|会(?=去|来|做|是|把|到|有)|可能|应该|也许|已经|临时|暂定|[了吧吗呢的过]$)/u.test(tail)
  return { start: text.length-tail.length, accent: short ? tail : '' }
}

// A third party's words and a complete first-person objection can share
// one ASR sentence. Neither side can borrow the other side's voice.
export function reportAndReply(report, reply) {
  const who = reportedVoice(report) || speakerCue(report)
  if (!who || who.index !== 0 || !/^(?:我们|我)(?:却|并|都|也|坚决|完全)*(?:不相信|不同意|不赞同|不认同|反对|不这么认为)[，,：:].+/u.test(reply))
    return false
  const words = report.slice(who[0].length).replace(/^[，,：:\s]+/u, '')
  if (words.length < 2 || oralReport(words) || oralReport(reply)) return false
  return !/[“”「」『』"‘’？?]|假定|假设|假如|如果|倘若|要是|可能|或许|能否|是否|尚未|尚待|待核|未经证实|据说|听说|转述|反例/u.test(report + reply)
}

export function exchangeRole(point, text) {
  const parts = /^([^。；;！!?\n]+?)[，,。；;]\s*(?:但是|可是|然而)[，,\s]*([^。；;！!?\n]+)[。！!]?$/u.exec(text.trim())
  if (!parts) return
  const value = clean(point)
  if ((parts[1] === value || parts[2] === value) && reportAndReply(parts[1], parts[2]))
    return parts[1] === value ? 'reported' : 'reply'
}

// Check the governor of a proposition, not the mere presence of 不 or 没
// in either operand. "供应不足导致缺货" asserts a causal relationship.
const deniedPredicate = /(?:没(?:有)?|未(?:曾|能)?|不(?:能|会|敢|曾|足以|至于|一定|是)?|无法|难以|别)(?:就|直接|据此|由此|真的|再|随便)*(?:说|讲|认为|觉得|主张|认定|认同|赞同|推断|断言|证明|表明|说明|支持|证实|印证|代表|意味着|等于|导致|引发|造成|引起|使得|致使|促使|源于|缘于|因为|由于)/u
const unconfirmed = /不见得|说不准|说不清|尚无定论|没(?:有)?证据|(?:仍|还|有)?(?:待|需(?:要)?|要|得)(?:进一步|再)?(?:核实|确认|证实)|只是(?:个|一种)?(?:假设|推测|猜测)|否认/u
export function disclaimedRelation(text) {
  return deniedPredicate.test(text) || unconfirmed.test(text) || isQuestion(text)
}

// A clipped span can start several sentences into a quotation. Inspect
// delimiters at the real offset, never the first occurrence of its words.
export function quotedAt(text, start) {
  if (start <= 0) return false
  const before = text.slice(Math.max(0, start - 192), start).split(/[。；;！？!?\n]/u)
  before.pop()
  const lead = before.findLast(s => s.trim() && !aside.test(s.trim()))?.trim()
  if (lead && (denialLead(lead) || speakerCue(lead)?.[0] === lead)) return true
  if (!/[“‘「『"]/u.test(text)) return false
  const close = { '“': '”', '‘': '’', '「': '」', '『': '』', '"': '"' }
  const stack = []
  for (let i = 0; i < start; i++) {
    const c = text[i]
    if (c === stack.at(-1)) stack.pop()
    else if (close[c]) stack.push(close[c])
  }
  return stack.length > 0
}

const boundary = /[，,：:。；;！？!?\n]/u
export const beforeCue = text => text.replace(/[，,：:\s]+$/u, '').split(boundary).at(-1).trim()
export const afterCue = text => text.replace(/^[，,：:\s]+/u, '').split(boundary)[0].trim()
export const causal = /导致|引发|造成|引起|使得|致使|促使|原因是|源于|缘于|由于|因为|所以|因此|因而/u
// A writer can also insert a causative construction too ambiguous to
// authorize a new arrow. These require the speaker's actual words.
const causative = /因果关系|\p{L}{2}(?:让|使(?!用|命|者)|带来|引致)\p{L}{2}|的(?:主要|直接|根本)?(?:原因|起因)[。！!]?$/u
export const assertsCause = text => causal.test(text) || causative.test(text)
const predicates = new RegExp(causal, 'gu')
const clean = text => text.trim().replace(/[。！!\s]+$/u, '')

// Return grammatical operands in cause -> effect order. Do not let a
// previous event or a later aside lend its nouns to the real predicate.
export function causalPair(text, quote = text, previous = '') {
  const line = clean(text)
  if (/[。；;！？!?\n]/u.test(line)) return
  const hits = [...line.matchAll(predicates)]
  const [hit, next] = hits
  if (!hit || !quote.includes(hit[0])) return
  const word = hit[0]
  const prefix = line.slice(0, hit.index)
  const left = beforeCue(/^(?:因为|由于|源于|缘于)$/u.test(word) ? prefix.replace(/是\s*$/u, '') : prefix)
  const tail = line.slice(hit.index + word.length)
  if (hits.length === 2 && /^(?:由于|因为)$/u.test(word) && next[0] === '所以' &&
      /(?:由于|因为).+所以/u.test(quote)) {
    return [afterCue(line.slice(hit.index + word.length, next.index)), afterCue(line.slice(next.index + 2))]
  }
  if (next || /^(?:所以|因此|因而)$/u.test(word)) return
  if (/^(?:引起|造成|导致|引发)$/u.test(word) && /^的?$/u.test(tail.trim())) {
    const passive = /^(.+?)(?:是)?由(.+?)(?:所)?$/u.exec(left) ||
      (tail.trim() === '的' && /^(.+?)是(.+?)$/u.exec(left))
    if (passive) return [passive[2], passive[1]]
  }
  const right = afterCue(tail).replace(/^了/u, '')
  if (!left && !previous && /^(?:由于|因为)$/u.test(word)) {
    const parts = tail.split(/[，,]/u)
    if (parts.length === 2) return parts
  }
  const prior = left || beforeCue(clean(previous))
  if (!prior || !right) return
  if (/^(?:原因是|源于|缘于|因为|由于)$/u.test(word))
    return [right, word === '原因是' ? prior.replace(/的$/u, '') : prior]
  return [prior, right]
}

// Verbatim utterances can retain a denial or an attribution. A rewritten
// cause needs both arguments from one asserted sentence, in the same roles.
export function supportedAssertion(point, scope) {
  const p = clean(point), source = clean(scope)
  if (p === source) return true
  const reported = oralReport(source)
  if (reported || oralReport(p)) {
    // An independently sourced objection may follow the complete report
    // in the same final. A shortened speaker name is never equivalent.
    return reported && oralReport(p) && source.startsWith(p) &&
      /^[，,]\s*(?:但(?:是)?|可是|然而|不过)/u.test(source.slice(p.length))
  }
  if (disclaimedRelation(source) && !disclaimedRelation(p)) return false
  if (!assertsCause(p)) return true
  if (source.includes(p) && !disclaimedRelation(source) && !unprovenCause(source)) return true
  const proposed = causalPair(p)
  if (!proposed || unprovenCause(p) || disclaimedRelation(p)) return false
  return source.split(/[。；;！!\n]/u).some(sentence => {
    if (unprovenCause(sentence) || oralReport(sentence) || disclaimedRelation(sentence)) return false
    const pair = causalPair(sentence)
    return pair && pair.every((operand, i) => operand && operand === proposed[i])
  })
}
