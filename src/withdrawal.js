import { displayContext } from './displayAdverb.js'
import { askAboutPoster, withdrawLastPoster } from './posterVeto.js'

// A request not to retain this turn also excludes it from every public
// output. ASR may insert spaces between Chinese characters.
const explicitNoRecord =
  /(?:别|不\s*要|请\s*勿)\s*记\s*录|\b(?:do\s+not|don['’]t)\s+record\b|\boff\s+the\s+record\b/iu

// In speech, 记 alone can mean either "take notes" or "remember". Require
// a command ending, a reference to speech, or a written destination. Do
// not accept arbitrary continuations such as 记得, 记错 or 记在心上.
const when = /(?:我们?)?(?:刚才|刚刚|前面|之前|接下来)(?:我们?)?(?:说的|讲的|的)?/u
const unit = /[这那上下本][一几两些]?(?:句话?|段(?:话|内容|发言)?|条(?:消息|记录)?|部分|点|件事|个|次|内容|发言|说法|数字|数据)?/u
const passage = '(?:' + when.source + '(?:' + unit.source + '|话|内容)?|' + unit.source + '|我们?(?:讲|说)的)'
const instruction = new RegExp(
  '(?:不要|别|请?勿|不用|不必|不需要|先不|暂时不)(?:再|继续)?(?:帮我|替我|给我)?' +
  '(?:(?:把|将)' + passage + ')?记' +
  '(?:下来?|进去|(?:进|到|入|在)(?:会议)?(?:纪要|记录|笔记|本子|文档)(?:里|中|上)?)?' +
  passage + '?(?:了|吧|啊|呀|哦|哈|啦|好吗|行吗|可以吗){0,2}$', 'u',
)
const quoted = /“[^“”]*”|‘[^‘’]*’|「[^「」]*」|『[^『』]*』|"[^"]*"|'[^']*'/gu
// Distinguish reporting somebody else's instruction from asking not to
// retain what that person said. In the latter, 说的 introduces the object.
const example = /(?:转述|复述|引用|引述)(?!的)|(?:原话|台词|例句)(?:是|如下)|例如|比如|举个?例|假设|假如|如果有人|据说|听说|谁说/u
const attribution = /(?:[他她你]们?|别人|有人|人家|对方|同事|老师|朋友)(?:刚才|刚刚|曾经|曾)?(?:说|讲|提到|表示|要求|让我|叫我|嘱咐|提醒|告诉|问)(?!的(?!是))/u
const reported = text => example.test(text) || attribution.test(text)
const denial = new RegExp('(?:不是|并非|并不|没有|没|从未|不曾)(?:说过?|要求|提醒|叫|请|让|要)?' +
  '(?:[你我]们?)?' + passage + '?(?:先|再|暂时)?$', 'u')
const citesNext = /(?:说过?|道|讲|问|提到|表示|要求|告诉|提醒|转述|复述|引述|举个?例子?|例如|比如|原话|台词|例句)(?:[你我]们?|是|如下)?$/u
function spokenNoRecord(text) {
  if (typeof text !== 'string' || !text.includes('记')) return false
  const parts = text.replace(quoted, '◇').replace(/[\s\p{Cf}]/gu, '').split(/[，,。.!！?？;；：:、…]+/u)
  return parts.some((part, i) => {
    const match = instruction.exec(part)
    if (!match) return false
    // A closed quotation does not cover a later instruction in the same clause.
    const lead = part.slice(0, match.index).split('◇').at(-1)
    if (match[0].startsWith('别') && /(?:(?<!部)分|特|识|辨|区|级)$/u.test(lead)) return false
    if (/要不要|用不用|需不需要/u.test(lead.slice(-1) + match[0])) return false
    if (denial.test(lead) || reported(lead)) return false
    // Attribution may end just before a comma or colon. Keep a separate
    // request following the quote or a correction in its own scope.
    const prior = parts[i - 1] || ''
    if (citesNext.test(prior) && (reported(prior) || denial.test(prior) || /^(?:原话|例句|台词)$/u.test(prior))) return false
    return !/^(?:这句|这|那|刚才)?(?:只是|是)(?:他|她|对方|别人)?的?(?:原话|转述|引述|台词|例句|例子)/u.test(parts[i + 1] || '')
  })
}

// Keep the same stateless .test interface for drafts, finals and reviews.
// A quoted example must not exempt an independent, explicit privacy cue.
export const noRecord = Object.freeze({
  // Some projection checks also strip quotes and spaces to catch disguised
  // full-length restrictions. Only the short form needs the original scope.
  test: (text, normalized = text) => explicitNoRecord.test(text) ||
    (normalized !== text && explicitNoRecord.test(normalized)) || spokenNoRecord(text),
})

// The recognizer may return two complete alternative readings separated
// by a newline. A later alternative must not extend a spoken command past
// its clause boundary. Keep the whole-string test for split instructions.
export function noRecordInReadings(text) {
  return noRecord.test(text || '') || (typeof text === 'string' && /[\r\n]/u.test(text) &&
    text.split(/[\r\n]+/u).some(line => noRecord.test(line)))
}

// A standalone instruction to retract speech. References to a withdrawal in
// ordinary discussion must not start a new excerpt group or suppress a row.
const verbFirst =
  /(?:我|我们|请|刚才我)?(?:撤回|收回|删掉|取消展示)(?:刚才|刚刚|上一|之前|前面|这)(?:的|说的|那|一|个|条|段|句|点|项|发言|说法|内容|数据|记录|话|提议|意见|数字|全部)*/u
// Topic-first speech still needs an unambiguous reference to an utterance,
// an explicit first person or request, and no surrounding question or quote.
const speechFirst =
  /(?:(?:刚才|刚刚|之前|前面)(?:我(?:们)?)?(?:讲的|说的|的)?[这那]?|[上这那])一?(?:句话?|段(?:话|内容|发言)?|条(?:发言|记录|提议|意见)?|[个项]?(?:数字|数据|提议|意见|发言|记录|说法|内容))[\s，,]*(?:我(?:们)?|请)(?:撤回|收回|删掉|取消展示)了?/u
// "Don't show the last sentence" refers to the immediately preceding
// turn. It must never skip a hidden turn, switch speakers, or be
// triggered by an example, question, future instruction, or quotation.
const previousSpeech =
  /(?:(?:我(?:们)?)?(?:刚才|刚刚)(?:我(?:们)?)?(?:说的|讲的|的)?[这那]?|[这上那])一?(?:句话?|条(?:数据|内容|消息|发言|记录)?|段(?:话|内容|发言)?|[个项组]?(?:数据|数字|说法|内容|发言|提议|意见))/u
const doNotShow =
  /(?:请)?(?:先|暂时)?(?:不要|别|勿)(?:再)?(?:公开|展示|上屏|投屏|外传|发出去|(?:给|让)(?:观众|大家|其他人|别人)看(?:到)?)/u
// An explicit request to withhold the screen also applies to the clause
// that follows it. Evaluate this before deriving titles or choosing media.
const withholdView = /(?:先不|不要再?|别再?|不给|不再|不许|不能|不想|请勿|暂不|禁止|不得|不要让|别让|不让)(?:再|继续)?(?:给|让)?(?:在场的?|现场的?)?(?:观众|同学们?|大家|听众|他人|别人|外人|所有人|台下的人|参会者)(?:看到|看见|看|展示|显示|分享|公开)|(?:请勿|禁止|别|不要|不许|不能|不想|不再)(?:把(?:这|那)(?:句|段|页|张|条)(?:话|内容|图片|图)?)?(?:放到|放在|投到|投在|显示在|画在|画到)(?:大?屏幕|投影|画布|大屏)/u
// Screen privacy and "do not record" are separate instructions. Support
// both word orders ("show on …", "on … show") throughout a full turn,
// but require an explicit standalone reference to retract another turn.
const surface =
  /(?:公开|现场|观众)?(?:投影(?:仪|屏幕?|幕布?|画面)?|大?屏幕|大屏|公屏|白板|画布|字幕(?:栏)?|观众(?:端|屏)|手机(?:端|屏幕)|直播画面)(?:上面?|里(?:面)?|中)?(?!前|后|旁|边|外|上方|下方)/u
const display =
  /(?:显示|展示|呈现|公开|放出|播放|播出|放映|写出|写上|画出|贴出|打出|挂出|出现|投放|发布)(?:来|出来)?/u
const veto =
  /(?:请)?(?:先|暂时)?(?:(?<!要)不要|(?<!分|特|识|辨|区|级|类|个|鉴|差|判|性)别|(?<=部分)别|勿|不得|不许|不想|(?<!能)不能|(?<!可)不可(?:以)?|不准|不允许|严禁|禁止|不再|先不|暂时?不)(?:再|继续)?/u
const onScreen = '(?:在' + surface.source + '[，,]?(?:再|继续|直接)?' + display.source +
  '|(?:显示|展示|出现|呈现|放|发|画|投|打|写|挂|贴)(?:在|到)' + surface.source + ')'
const screenOrder = new RegExp(veto.source + '(?:(?:把|将)[\\p{L}\\p{N}]{1,24}?)?' + onScreen +
  '|' + surface.source + '[，,]?' + veto.source + display.source, 'u')
const compact = text => text.replace(/[\s\p{Cf}]+/gu, '')
const directScreen = /(?:不要|别|请勿|禁止|不得|不许|不再|停止|暂停)(?:对外|继续)?(?:上屏|投屏|展示|公开)/u
// A bare 投 has other common meanings. Require an explicit sentence
// reference at the start and a pause or end, never 投票, 投入, 投资, etc.
// Keep the scope to exactly one utterance, never an unbounded session.
// Some providers omit 这 or add 的 when a speaker pauses.
const nextSpeech = '(?:(?:我的?|这)?下一?句话?|(?:我(?:们)?)?(?:接下来|[下后][面边])(?:(?:要)?[说讲])?的?这?一?句话?)'
// Keep literal commands independent from the no-record intent. Phrases
// such as 能不能公开 must not be read as a request to remove another turn.
// Only a complete previous/next reference can affect a different row.
const listeners = '(?:(?:其他的?|别的|在场的?|现场的?)?(?:观众|听众|同学们?|同事们?|参会者|学生们?)|台下的人|大家|别人|外人|他人|公众|其他人|所有人)'
const expose = '(?:(?:对外|向外|向公众|直接)?(?:公开|展示|上[大公]?屏|投屏|外传)|对外发布|发(?:出去|上去)|' +
  '(?:对|向)' + listeners + '(?:展示|公开|显示|分享)|(?:用于|拿去|用来)投影|' +
  '发布到' + surface.source + '|(?:发给|给|让)' + listeners + '(?:看见|看到|看|展示|显示))'
const publicVeto = '(?:' + veto.source + '|(?:请)?(?:暂时|先)?不(?=公开|外传))'
const directOrder = new RegExp(publicVeto + '(?:[把将](?:' + previousSpeech.source + '|' +
  nextSpeech + '|[这那]一?(?:句话?|段(?:话|内容)?|条(?:消息|记录)?)))?' + expose, 'u')
const scopedVeto = ref => [
  ref + '[，,]?' + publicVeto + expose,
  publicVeto + expose + '[，,]?' + ref,
  publicVeto + '[把将]' + ref + expose,
]
// In a presentation “别放出来” can withhold a spoken passage. It
// can also be about releasing an animal. Require a speech reference or
// the bare command at a clause boundary. Never infer a neighbouring
// target from an explanation, a partial phrase or a quoted example.
const releaseRef = '(?:' + previousSpeech.source + '|' + nextSpeech +
  '|我上一?句话?|(?:我们?[说讲]的|我的)?这一?(?:句话?|部分|点)|本句)'
const releaseVerb = '(?:直接|对外|给)?(?:(?:放|投)出[来去]|播出[来去]?|显示出来|投放)(?:了|吧|啊|呀|哈|哦|啦)?'
const releaseVeto = '(?:(?:你|就|还是)?' + veto.source + '|不必|不需要|不用|请勿)'
// A bare 不 is a request only when an utterance is the subject and
// a complete display predicate ends there. “不显示税号” and questions
// do not change the status of the following sentence.
const shortDisplay = '[，,]?(?:请)?(?:先|暂时)?不(?:上[大公]?屏|投屏|展示|显示(?:出来)?|放出[来去]|发出去|往外发)' +
  '(?:了|吧|啊|呀|啦|哦)?(?=$|[，,。.!！：:；;…])'
const releaseForms = ref => [
  ref + '[，,]?' + releaseVeto + '(?:[把将]它)?' + releaseVerb,
  releaseVeto + '[把将]' + ref + releaseVerb,
  '请?[把将]' + ref + releaseVeto + releaseVerb,
  releaseVeto + releaseVerb + '[，,]?' + ref,
  ref + '[，,]?(?:请)?(?:先|暂时)?保密',
  ref + shortDisplay,
]
const referencedRelease = new RegExp('^(?:' + releaseForms(releaseRef).join('|') + ')', 'u')
const bareRelease = new RegExp('^' + releaseVeto +
  '(?:直接|对外)?(?:放出[来去]|投出来|播出[来去]|显示出来)(?:了|吧|啊|呀|哈|哦|啦)?', 'u')
const questionEnd = /^(?:[吗么呢]?[?？]|[吗么呢][。！!.]*$|(?:是什么意思|怎么说)[?？。！!.]*$|还是[^。！!？?]{1,16}[?？]$)/u
// In a bare command an explicit animal or outdoor activity is a physical
// release. Do not extend this exception to mentions of speech or data.
const physicalRelease = /^(?:的是.{0,6})?(?:(?:这|那)(?:只|些|个|条)(?:小|大)?(?:猫|狗|鸟|兔子?|鱼|玩具)|(?:让它|给它)?(?:散步|溜达?|跑步?))[。！!.]*$/u
function withheldRelease(value) {
  if (!/[放播投屏发]|显示|展示|保密/u.test(value)) return false
  const parts = value.replace(quoted, '◇').split(/(?<=[。！!？?；;：:，,])/u)
  for (let i = 0; i < parts.length; i++) {
    const prior = (parts[i - 1] || '').slice(0, -1)
    if ((citesNext.test(prior) && (reported(prior) || denial.test(prior))) ||
        /(?:举个?例子?|(?:案例|例子)(?:中|里)?说)$/u.test(prior)) continue
    // A pause may separate the spoken reference from the command.
    const source = parts[i] + (parts[i + 1] || '')
    const explicit = referencedRelease.exec(source)
    const hit = explicit || bareRelease.exec(source)
    if (!hit) continue
    const tail = source.slice(hit[0].length)
    if (!questionEnd.test(tail) && (explicit || !physicalRelease.test(tail))) return true
  }
  return false
}
// "Don't tell anyone" is a request to keep speech off the projector.
// A recipient or an explicit outward direction is required. In particular
// "tell me", "don't tell jokes" and sound checks are not restrictions.
const tell = '(?:给' + listeners + '听|(?:讲|说)给' + listeners + '听|(?:告知|告诉|转告)' + listeners +
  '|(?:透露|转述|转发|发送|发|分享|说|讲)给' + listeners + '|(?:跟|和|对|向)' + listeners +
  '(?:讲|说|透露|转述)|让' + listeners + '(?:知道|听到|听见)|(?:对外|往外)(?:说|讲|透露|转发)|(?:讲|说)出去)'
const speakingVeto = '(?:你|你们|我们|咱们|我)?(?:就|千万|可)?' + veto.source
const tellForms = ref => [
  ref + '[，,]?' + speakingVeto + tell,
  speakingVeto + '(?:把|将)' + ref + tell,
  speakingVeto + tell + ref,
].map(pattern => pattern + '(?:了|吧|啊|哦|啦)?')
const tellRef = '(?:' + releaseRef + '|[这那](?:件事|件事情|个|个数字|条信息|件事儿)|本段)'
const restrictTelling = new RegExp('^(?:' + [
  ...tellForms(tellRef),
  speakingVeto + tell + '(?:了|吧|啊|哦|啦)?',
].join('|') + ')$', 'u')
function withheldTelling(value) {
  if (!/[说讲告听知透露转发享]/u.test(value)) return false
  const parts = value.replace(quoted, '◇').split(/(?<=[，,。.!！?？;；：:…])/u)
  for (let i = 0; i < parts.length; i++) {
    const prior = (parts[i - 1] || '').slice(0, -1)
    if ((citesNext.test(prior) && (reported(prior) || denial.test(prior) ||
        /^(?:[他她你]们?|老师|同学|主持人|同事|朋友).{0,10}(?:说|表示|告诉我|提醒|讲)$/u.test(prior))) ||
        /(?:例如|比如|台词|举个?例子?|例句|原话)$/u.test(prior)) continue
    const clause = parts[i].replace(/[，,。.!！;；：:…]$/u, '')
    if (restrictTelling.test(clause)) return true
    if (/[，,]$/u.test(parts[i]) && parts[i + 1] &&
        restrictTelling.test(parts[i] + parts[i + 1].replace(/[，,。.!！;；：:…]$/u, ''))) return true
  }
  return false
}
const shortVeto = '[，,]?请?(?:先|暂时)?(?:别|不要|不)投'
const shortFinal = shortVeto + '[.：:；;…]*'
const shortOrder = new RegExp('^(?:' + nextSpeech + '|[这上]一?句话?)' + shortVeto + '(?=$|[，,。.!！：:；;…])', 'u')
// "显示" can also describe equipment. Require a concrete picture or
// speech reference, or a standalone prohibition. Extra clauses in the
// same final stay private, but never turn it into a cross-turn command.
const pictureRef = '(?:[这那]一?[张幅](?:原图|图片|照片|截图|图表|图)?|[这那]一?页(?:原图|图片|图)?|它)'
const namedPicture = '[\\p{L}\\p{N}]{1,24}(?:图|图表|照片|图片|原件|截图|幻灯片)'
const screenRef = '(?:' + pictureRef + '|' + nextSpeech + '|[这上]一?句话?|这段话?)'
const screenBan = '(?:请|麻烦)?(?:先|暂时|现在)?(?:不要|别|不许|请勿|不必|不用|不准|不得|禁止|不允许|暂不)(?:再|继续|直接)?'
const showAction = '(?:显示|展示)(?:出来)?'
const displayForms = ref => [
  ref + '[，,]?' + screenBan + showAction,
  screenBan + '(?:[把将]' + ref + showAction + '|' + showAction + '[，,]?' + ref + ')',
]
const displayEnd = '(?:给' + listeners + ')?(?:了|吧)?(?=$|[，,。.!！;；:：…]|[的上里中])'
// A display modifier can follow the picture in a 把/将 construction.
// A named object, audience or explanation can only hide this utterance.
const modifiedPicture = new RegExp('^(?:(?:请|麻烦)?你)?' + screenBan + '[把将]' + namedPicture +
  '(?:再|继续|直接|对外)(?:' + showAction + '|' + expose + '|' + releaseVerb +
  '|播放|放映|放上去|投上去)' + displayEnd, 'u')
const protectedDisplay = new RegExp('^(?:(?:请|麻烦)?你)?(?:' + displayForms(screenRef).join('|') +
  '|' + screenBan + '(?:[把将]' + namedPicture + showAction + '|' + showAction + namedPicture + ')' +
  '|' + screenBan + showAction + ')' + displayEnd, 'u')
const pictureFirst = new RegExp('^(' + namedPicture + ')[，,]?' + screenBan + showAction + displayEnd, 'u')
function restrictedDisplay(value) {
  if (!/(?:显示|展示)/u.test(value)) return false
  const parts = value.replace(quoted, '◇').split(/(?<=[，,。.!！?？;；:：…])/u)
  for (const [i, part] of parts.entries()) {
    const prior = (parts[i - 1] || '').slice(0, -1)
    if (citesNext.test(prior) && (reported(prior) || denial.test(prior) ||
        /(?:例句|台词|原话|举例|例如|比如)$/u.test(prior))) continue
    const line = part + (parts[i + 1] || '')
    if (protectedDisplay.test(line)) return true
    const title = pictureFirst.exec(line)?.[1]
    if (title && !reported(title) && !/(?:如果|假如|要是|假设|没说|没有|并非|不是|不曾|从未|谁说|据说|让你|告诉你)/u.test(title))
      return true
  }
  return false
}
export function withholdScreen(text) {
  if (typeof text !== 'string') return false
  if (/[撤收删取]/u.test(text) && cancelPrevious.test(compact(text))) return true
  if (!/[不别勿禁停密]/u.test(text)) return false
  const value = compact(text)
  // A standalone request about a named picture is private even if a
  // 把/将 construction separates the prohibition from its verb.
  if (/(?:别|不要|不用|不得|不许|不允许|禁止|不能|请勿|不准)/u.test(value) &&
      (withdrawLastPoster(text) || askAboutPoster(text))) return true
  if (modifiedPicture.test(value)) return true
  return restrictedDisplay(value) || withheldRelease(value) || withheldTelling(value) || withholdView.test(value) || screenOrder.test(value) || directScreen.test(value.includes('别展示') ? displayContext(value) : value) || directOrder.test(value) ||
    shortOrder.test(value) || (/[\r\n]/u.test(text) && text.split(/[\r\n]+/u).some(line => shortOrder.test(compact(line))))
}
// "This item" can mean a slide, not the last utterance. Only an explicit
// past/previous marker may reach backwards through the new screen forms.
const priorSpeech = '(?:我上一?句话?|(?=上|(?:我(?:们)?)?刚[才刚])(?:' + previousSpeech.source +
  '|(?:我(?:们)?)?刚[才刚](?:我(?:们)?)?(?:说|讲)的话))'
const standalone = (sources) => new RegExp(
  '^(?:' + sources.join('|') + ')[。！!，,\\s]*$', 'u',
)
// A clause following the instruction in this same final is already protected.
// Only an entire, unquoted one-sentence instruction can reach a second turn.
const nextOrder = standalone([
  ...displayForms(nextSpeech),
  ...scopedVeto(nextSpeech),
  ...tellForms(nextSpeech),
  ...releaseForms(nextSpeech),
  nextSpeech + shortFinal,
  nextSpeech + '[，,]?(?:' + veto.source + onScreen + '|' + doNotShow.source + ')',
  '(?:' + veto.source + onScreen + '|' + doNotShow.source + ')[，,]?' + nextSpeech,
  veto.source + '(?:把|将)' + nextSpeech + onScreen,
  nextSpeech + '[，,]?在?' + surface.source + '[，,]?' + veto.source + display.source,
])
export function withholdNextScreen(text) {
  return typeof text === 'string' && /[下后]/u.test(text) && withholdScreen(text) && nextOrder.test(compact(text))
}
// An unqualified imperative tied to the last utterance never searches
// earlier history. The source journal separately verifies the speaker
// and the immediately adjacent, non-imported recording.
const spokenLine = '(?:(?:我的?)?上一?句话?|(?:我?刚[才刚])(?:我?(?:说|讲)的|的)?[这那]一?句话?)'
const retract = '(?:请|麻烦)?(?:先|帮我)?(?:撤回|收回|删掉|撤下|取消展示)(?:一下)?吧?'
const adjacentCancellation = [
  spokenLine + '[，,]?' + retract,
  '(?:请|麻烦)?(?:把|将)' + spokenLine + retract,
  '(?:请|麻烦)(?:帮我)?(?:撤回|收回|删掉|撤下|取消展示)' + spokenLine,
]
const cancelPrevious = standalone(adjacentCancellation)
export const privacyRemoval = standalone([
  ...displayForms(priorSpeech),
  ...adjacentCancellation,
  ...scopedVeto(priorSpeech),
  ...tellForms(priorSpeech),
  ...releaseForms(priorSpeech),
  '上一?句话?' + shortFinal,
  previousSpeech.source + '[，,\\s]*' + doNotShow.source,
  doNotShow.source + '[，,\\s]*' + previousSpeech.source,
  priorSpeech + '[，,\\s]*' + veto.source + onScreen,
  veto.source + onScreen + '[，,\\s]*' + priorSpeech,
  veto.source + '(?:把|将)' + priorSpeech + onScreen,
])
export const explicitRemoval = standalone([verbFirst.source, speechFirst.source, privacyRemoval.source])

// Privacy flags can leave the corresponding public journal entry empty.
// Check only an unambiguous final instruction in the original transcript.
export function privateWithdrawal(record) {
  if (!record || typeof record.text !== 'string' || record.speakerReview || record.partial ||
      record.draft || record.checking || record.provisional || record.final === false ||
      record.review || record.captionCheck || record.gapReview || record.repair || record.imported) return false
  const text = record.text.trim()
  if (privacyRemoval.test(text) || (withholdScreen(text) && privacyRemoval.test(compact(text)))) return true
  const command = text.replace(/[，,。！!\s]*(?:请)?(?:不要|别|勿)(?:公开|上屏|展示|投屏|记录|记(?:下来?)?)[。！!\s]*$/u, '')
  return !!(record.private || record.withdrawn || command !== text) && explicitRemoval.test(command)
}
