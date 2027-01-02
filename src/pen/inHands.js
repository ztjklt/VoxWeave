import { onePerson, confirmedAction, handRole } from './actionScope.js'
import { carriedProp, propExchange } from './handPhrase.js'
import { momentBlocked } from './momentInSpeech.js'
import { artWithheld, seriousPoint } from './intent.js'

// These are different poses of a known prop. A shelf keyword, a person's
// job, a nearby sentence or a filename never supplies the action.
const single = /^(?:[一这那]([台部个张本副支把只]))?\s*([\p{Script=Han}A-Za-zＡ-Ｚａ-ｚ]+)$/u
const person = word => word && !/(?:助手|机器人|们|大家|人群|团体|智能|团队|系统)/u.test(word) &&
  (onePerson(word) || handRole(word)===word)
const actor = /^([\p{Script=Han}]{1,7}?)(?:(?:刚刚?|已经|又|先|直接|随后|顺手|慢慢|双手|轻轻|接着)){0,2}(举起|拿起|端起|举着|合上|合起|合拢)(.+)$/u
const normalTime = /^(?:刚才|今天|早上|下午|晚上|上午|昨天|然后|后来|接着|当时|随后|最后|(?:演出|会议|课程|比赛|讲座|活动|排练|演讲|表演|训练|彩排|工作|采访|录制|讨论)(?:开始|结束)(?:以后|后|时)?)$/u
const closing = /^(?:合上|合起|合拢)$/u
const trim = text => text.trim().replace(/[。！!.]$/u,'')

// The pose changes, the original object word stays highlighted. Only
// physical, single-item units compatible with this drawing may intervene.
function addressedTransfer(label,source) {
  const pair=propExchange(label)
  if (!pair || !confirmedAction(label,pair) || (source!==label && !confirmedAction(source,pair))) return
  return {id:pair.subject,pose:pair.id,word:pair.noun}
}

export function visibleHandAction(node) {
  if (!node || typeof node.label !== 'string' || node.label.length>38 || node.paperProof || node.paperQuiet ||
      node.paperSober || node.reactions===false || node.speakerReactions===false || node.live || node.manual ||
      node.replyTo || node.tag || node.sceneLabel || node.visualLabel || node.artwork || node.image || node.private ||
      node.artSlot || node.generated || node.poster || node.dictatedName || node.paperBlank || node.feeling ||
      node.performance?.manual || node.performance?.live || node.performance?.cover || node.performance?.items?.length ||
      seriousPoint(node.label) || (node.detail && (typeof node.detail!=='string' || seriousPoint(node.detail)))) return
  const label = trim(node.label)
  const source = node.detail ? trim(node.detail) : label
  if (node.role!=='claim' || node.locked || node.actorId || momentBlocked(node) ||
      artWithheld(node) || (node.performance && artWithheld(node.performance)) ||
      (node.text && (typeof node.text!=='string' || trim(node.text)!==label))) return
  const gesture=addressedTransfer(label,source)
  if (gesture) return gesture
  const phrases = source.split(/[，,]/u)
  if (phrases.length>2 || (phrases.length===2 && !normalTime.test(phrases[0].trim()))) return
  const line = phrases.at(-1).trim()
  if (source!==label && line!==label) return
  const match = actor.exec(line)
  if (!match) return
  const [,who,verb,rest] = match
  if (!person(who) || who==='你') return
  const held = single.exec(rest.replace(/^了/u,'').trim())
  if (!held) return
  const [,measure,word] = held
  const prop = word==='电脑' ? {id:'laptop',units:'台'} : carriedProp(word)
  if (!prop || (measure && !prop.units.includes(measure))) return
  let pose
  if (closing.test(verb)) pose = prop.id==='laptop' && 'foldComputer'
  else if (prop.id==='microphone' && verb!=='端起') pose = 'upMic'
  else if (prop.id==='camera') pose = 'upCamera'
  // Never move emphasis into the actor's job title or a different noun.
  if (!pose || label.indexOf(word)!==label.lastIndexOf(word)) return
  return { id:prop.id, word, pose }
}
