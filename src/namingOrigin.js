import { commentary, deniedMotion, unavailable } from './motion/utterance.js'
import { disputed, isQuestion, unreliable } from './statementChecks.js'

// A speaker correction, a new introduction or a private vocabulary entry
// cannot attest to a spelling. Only use the literal end of the same row.
const ending = /(?:[取起]名(?:就?叫[作做]?|为)?|就?叫[作做]?|称作|称为|命名为|名为|名字是|全称是|(?:名称|简称|代号)[是为])[，,：:\s]*([^，。！？；,!:：?;\n]{1,30})[。!！]?$/u

function term(text) {
  return typeof text === 'string' && text.trim().match(ending)?.[1]?.trim()
}

// Keep textarea offsets in the original UTF-16 text, including its prefix.
// Strip one terminal stop only. Never strip a question or an explanation.
export function nameSentence(text) {
  return typeof text === 'string' ? text.trimEnd().replace(/[。！!]$/u, '') : ''
}

export function nameSuffix(detail, point, title) {
  return !!title && typeof point === 'string' && point !== title && point.endsWith(title) &&
    nameSentence(detail).endsWith(point) && term(point) === title
}

// Prefer a break before the verb. When the introduction is very short
// keep it with the verb and give the new name the space that remains.
export function nameLineBreak(label, title) {
  if (!nameSuffix(label, label, title)) return null
  const start = label.match(ending).index
  return start >= 3 ? start : label.length - title.length
}

export function typedNameChange(original, replacement) {
  if (original?.recorded !== true || original.imported || original.text === replacement) return false
  const before = term(original.text)
  const after = term(replacement)
  // Supplying an absent name is an edit too. It must not acquire the
  // "dictated" badge even if the original row ended exactly at the verb.
  return !!after && before !== after
}

function spokenName(record, detail, point, title) {
  if (!record || record.recorded !== true || record.imported || record.typed || record.review ||
      unavailable(record) || record.hidden || record.redacted || record.noRecord ||
      record.public === false || record.visible === false || record.revoked || record.needsReview ||
      typeof detail !== 'string' || record.text !== detail) return false
  return nameSuffix(detail, point, title)
}

// This is a source label, never a claim that an unmarked name was verified.
export function dictatedLabel(record, detail, point, title) {
  return record?.nameEdited !== true && spokenName(record, detail, point, title) &&
    !commentary(detail, true) && !deniedMotion(detail) &&
    !unreliable.test(detail) && !disputed.test(detail) && !isQuestion(detail)
}

export function renamedHeading(topic, index, row, text) {
  if (!topic.spokenTopic || topic.from || !typedNameChange(row, text)) return
  const bound = topic.points.filter((p, n) =>
    topic.pointSources?.[n] === index && spokenName(row, row.text, p, topic.label))
  if (bound.length !== 1) return
  const after = term(text)
  const replacement = bound[0].slice(0, -topic.label.length) + after
  if (!spokenName({ ...row, text }, text, replacement, after)) return
  return { before: bound[0], after, replacement }
}

// A single channel can report only the second half of a definition.
// Decline the illustration, without assigning the preceding speaker or
// promoting a substring to a new heading. Objects of a command, a phone
// call or an order still describe actions, even at a sentence boundary.
const bareDefinition = /^(?:就?叫[作做]?|称[作为]|名[为叫])[，,：:\s]*[“「《]?([\p{L}][\p{L}\p{N}· .-]{1,29})[”」》]?$/u
const calledPerson = /^(?:[他她我你咱]|大家|人(?:来|去|走|过|帮|把|家|进|取|拿|送|接|再|等|回|$)|别|同事|同学|朋友|司机|经理|服务员|老师|学生|同桌|医生|家人|[爸妈爷哥姐叔姨姑弟妹]{2})/u
const order = /^(?:了|来|走|醒|住|停|好|[一二两三四五六七八九十几0-9]+[个份辆位杯张台碗瓶只]|外卖|快递|出租车|网约车|救护车)/u
const instruction = /(?:把|拿|帮|递|给|带|喊|开门|关灯|开灯|过来|出去|起来|回来|回家|来接|来拍|来取|打电话|看看|搬|等待|试试|走开|结账|报警|停下|放下|到了|不要|一起)/u
export function nameInFragment(text) {
  const phrase = nameSentence(text)
  const name = phrase.match(bareDefinition)?.[1].trim()
  if (!name || name.length < 2) return
  if (/^就?叫(?!作|做)/u.test(phrase) &&
      (calledPerson.test(name) || order.test(name) || instruction.test(name))) return
  return name
}
export const namingFragment = text => !!nameInFragment(text)

// The noun inside a proposed name does not establish a physical scene.
// This is only a veto for stock art. It cannot publish or verify a name.
// Use the spoken heading to distinguish “叫…” from an instruction or order.
const titleTail = /(?:[起取]了?(?:一?个)?名(?:字)?(?:就?叫[做作]?|为)|命名为|定名为|名叫|(?:名字|名称|全称|简称)(?:就)?[是为叫]|(?:概念|术语|名字|名称|个词|说法|产品|作品|方法|装置|软件|项目)[，,：:\s]*就?叫[作做]?)[，,：:\s]*(?!了|来|醒|住|人帮|他们|我们|你们|大家)[“「《]?([\p{L}\p{N}· -]{1,30})[”」》]?$/u
export function namingOnly(text, heading) {
  const phrase = nameSentence(text)
  if (!phrase) return false
  const match = titleTail.exec(phrase)
  if (match) {
    // Naming a particular animal or device still describes that subject.
    // The name of a field after a real action must not cancel the action.
    const prefix = phrase.slice(0, match.index)
    if (/[给为][这那]?(?:一)?[只台辆头匹棵条艘株把][\p{L}]{1,8}$/u.test(prefix) ||
        /的(?:表格|字段|表单|按钮|选项|资料|程序|应用|文件|菜单|目录)$/u.test(match[1])) return false
    return true
  }
  return namingFragment(phrase) || (!!heading && nameSuffix(phrase, phrase, heading))
}
