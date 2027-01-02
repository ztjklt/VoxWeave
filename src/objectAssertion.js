import { actionClause, actionPair, negativeState, uncertainAction } from './spokenAction.js'
import { denialLead, denialReply, isQuestion } from './statementChecks.js'

// Check a plate already selected by the projector. An alias of its own
// object is not a contrast. Never choose a picture from this vocabulary.
const objects = [
  ['book', '书 书本 图书 书籍'], ['camera', '相机 照相机'], ['engine', '电脑 笔记本电脑'],
  ['sound', '话筒 麦克风'], ['sound', '录音笔'], ['cloud', '硬盘'],
]
const props = new Map(objects.flatMap(row => row[1].split(' ').map(noun => [noun, row])))
const alternative = /^(?:手机|耳机|键盘|地图|报纸|报刊|杂志|画报|画册|杯子|水杯|雨伞)$/u
const otherActor = /^(?:我?(?:旁边|身边|对面)的)?(?:他|她|你|同事|老师|同学|朋友|主持人|记者|助手)$/u
const action = /^(我(?:手[里中]|双手)?)?(?:直接|立刻|马上|随即|接着|随后|就|便|只)?(举起|拿起|拿出|取出|端起|捧起|举着)(?:了|的是)?(?:[一这那][台部张本支把个只])?([\p{Script=Han}]{1,6}?)(的是我)?$/u
const negated = /^我?并?(?:没(?:有)?|未|不)([举拿取端捧])(?:起|出|着)?(?:[一这那][台部张本支把个只])?(.*)$/u
const trim = text => text.trim().replace(/[。！!.]$/u, '')
const objectOf = phrase => action.exec(phrase)?.[3] || phrase.replace(/^要?[举拿取端捧](?:起|出|着)?/u, '')
const sameObject = (a, b) => a === b || (props.has(a) && props.get(a) === props.get(b))

export function localObjectAssertion(label, detail, { word, picture }) {
  const source = trim(detail || label)
  if (source.length > 38 || !picture || props.get(word)?.[0] !== picture) return false
  const pair = actionPair(source)
  if (pair) {
    const { main, other } = pair
    if (trim(label) !== source && trim(label) !== main.text) return false
    if (pair.contextOnly || main.word !== word || (!main.link && !main.actor && !pair.repeatedFocus)) return false
    return pair.setup || (!sameObject(word, other) && (props.has(other) || alternative.test(other)))
  }
  const parts = source.split(/[，,]/u).map(s => s.trim())
  if (parts.length !== 2) return false
  const [first, second] = parts
  const setup = negativeState.test(first)
  const main = setup ? second : first
  // The caption must still contain the complete predicate and object.
  if (trim(label) !== source && trim(label) !== main) return false
  const match = action.exec(main)
  if (!match) return false
  const [, actor, verb, noun, owner] = match
  if (noun !== word || (actor && owner)) return false
  if (setup) return true
  if (!actor && !owner) return false
  const contrast = /^(?:并非|不是)(.+)$/u.exec(second)?.[1]
  if (!contrast) return false
  if (otherActor.test(contrast) || (contrast.endsWith(verb + '的') &&
      otherActor.test(contrast.slice(0, -verb.length - 1)))) return true
  const other = objectOf(contrast)
  return !owner && !sameObject(noun, other) && (props.has(other) || alternative.test(other))
}

// A full source may disown an otherwise positive excerpt. Reuse the speech
// edge checks, then check the subject and object of a repeated predicate.
export function disavowedHandling(text) {
  if (/[举拿端捧]不起/u.test(text)) return true
  if (!/[举拿取端捧把戴开合收放翻展递]/u.test(text)) return false
  const line = trim(text)
  if (uncertainAction(line)) return true
  const pair = actionPair(line)
  if (pair?.contextOnly || (pair?.other && sameObject(pair.main.word, pair.other))) return true
  const [first, reply, correction] = line.split(/[，,]/u)
  if (!reply && props.has(negated.exec(first)?.[2])) return true
  // Moving the object before the verb must not remove a denial at either edge.
  const handled = reply && actionClause(first)
  if (!handled && !/(?:举起|拿起|拿出|取出|端起|捧起|举着)/u.test(text) &&
      !(reply && actionClause(reply))) return false
  if (isQuestion(first) || /的不是我$|(?:想象|假装|模拟)自己/u.test(first)) return true
  if (!reply) return false
  if (denialLead(first) || denialReply(reply, { attached:true })) return true
  const match = !handled && action.exec(first)
  if (!handled && !match) return false
  const noun = handled ? handled.word : match[3]
  const verb = handled ? handled.verb : match[2]
  if (reply === '不是' && correction) return true
  const tail = reply.replace(/^(?:其实|实际上)/u, '')
  if (/^(?:不|这?不是(?:事实|真的?)|是假的|我?没(?:有)?(?:这么|这样)说过?)$/u.test(tail)) return true
  if (/^(?:不是我|是[他她])(?:[举拿取端捧](?:起|出|着)?的)?$/u.test(tail)) return true
  const denied = /^(?:不是|并非)(.+)$/u.exec(tail)?.[1]
  if (denied && sameObject(noun, objectOf(denied))) return true
  const repeat = negated.exec(tail)
  return !!repeat && repeat[1] === verb[0] && (!repeat[2] || sameObject(noun, repeat[2]))
}
