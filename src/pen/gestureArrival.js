import { handoffCue } from './actionScope.js'
import { artWithheld, seriousPoint } from './intent.js'
import drawings from './library/gestureLandings.js'

// A second view belongs to a published action. It is not a new topic,
// shelf entry, object alias or reason to animate a previously drawn card.
const poses = new Map([
  ['keyLoopPass', 'keyInPalm'], ['teaRefill', 'teaToRim'],
  ['kittenTransfer', 'kittenCradle'], ['bouncePartner', 'bounceSecured'],
])
export const landingDrawing = id => drawings.find(([pose])=>pose===poses.get(id))
export const landing = Symbol('gesture outcome')
export const possibleHandoff = item => typeof item?.text === 'string' && !artWithheld(item) && poses.has(handoffCue(item.text)?.id)
const plain = text => text.replace(/[。！.!]$/u,'')
const keyName = /(?:房门|门|车)?钥匙/u
const sameVoice = (prior,item) => prior && prior.speakerId===item.speakerId &&
  prior.speaker===item.speaker && prior.who===item.who

// The normal illustration gate still runs on both public points. A saved
// drawing, an assistant, a quote or an omitted qualification breaks the link.
function direct(item,text) {
  const shot=item.performance
  return item[landing]!==false && item.role==='claim' && !item.manual && !item.live && !item.replyTo && !item.actorId &&
    !item.sceneLabel && !item.visualLabel && !item.tag && !item.artwork && !item.paperQuiet &&
    !item.paperSober && !item.paperProof && item.reactions!==false && item.speakerReactions!==false &&
    (!item.detail || (typeof item.detail==='string' && plain(item.detail)===plain(text))) &&
    (!shot || (shot.kind==='spread' && shot.action==='introduce' && shot.id===item.id &&
      shot.owner===item.id && shot.phrase===text && shot.source===text && !shot.manual && !shot.live &&
      !shot.image && !shot.artSlot && !shot.cover && !shot.items?.length && !artWithheld(shot))) &&
    !seriousPoint(text)
}

// Only a cue already accepted for the immediately preceding point can
// begin a handoff. An already stated destination is not another event.
export function afterGesture(prior,item,cue) {
  if (cue.landed) return {...prior,done:true}
  if (!poses.has(cue.id) || item.penKey || !direct(item,item.text) ||
      (prior?.id===cue.id && sameVoice(prior,item))) return
  const pair=handoffCue(item.text)
  if (pair?.id!==cue.id || pair.word!==cue.word || /^[你他她]$/u.test(pair.to) ||
      /(?:手[心中里上]|掌[心中]|接[住到]了)$/u.test(pair.word)) return
  const object = /击地把篮球|把篮球击地/u.test(pair.word) ? '篮球' : keyName.exec(pair.word)?.[0]
  return {id:pair.id, to:pair.to, object, point:item.id, opening:plain(item.text),
    speakerId:item.speakerId,speaker:item.speaker,who:item.who}
}

// A verbatim restatement after the result cannot make the same two
// drawings eligible again. This comparison lives only in the layout pass.
export function sameOpening(prior,item) {
  return prior?.done && prior.opening===plain(item.text) && sameVoice(prior,item) && direct(item,item.text)
}

// # stands for the *same literal recipient* in two independent complete
// clauses. Neither an unqualified "接住了" nor a new person's turn supplies
// the missing object. No terminal adjectives, numbers or titles are elided.
const caught = /^(?:#(?:已经|刚刚|终于)?(?:用?双手)?(?:稳稳地?)?(接[住稳])了@|#(?:已经|刚刚|终于)?把@(?:用?双手)?(?:稳稳地?)?(接[住稳])了)$/u
const keys = /(?:[这那]一?[把串])?(?:房门|门|车)?钥匙/u
const ball = /(?:[这那]一?[个颗])?(?:(?:从地[面上])?(?:弹起(?:来)?|反弹(?:起来)?)的篮?球|篮球)/u
function outcome({id,to,object},text) {
  if (!/^\p{Script=Han}{3,31}[。.!！]?$/u.test(text) || !text.includes(to)) return
  const line=plain(text).replace(to,'#')
  if (id==='keyLoopPass' || id==='bouncePartner') {
    const key=id==='keyLoopPass'
    if (key && keyName.exec(line)?.[0]!==object) return
    if (!key && object!=='篮球' && !line.includes('篮球')) return
    const clause=line.replace(key?keys:ball,'@')
    const result=caught.exec(clause)
    if (result) return result[1] || result[2]
    if (key) return /^@(?:已经|刚刚)?(?:稳稳地?)?(落[在进到])了?#的?(?:掌心里?|手心里?|手[中里上])了?$/u.exec(clause)?.[1]
  }
  if (id==='teaRefill') {
    const cup=line.replace(/^#(?:的(?:(?:这只)?茶杯|这杯热?茶)|的?杯[里中]的热?茶水?)/u,'@')
    return /^@(?:已经|刚刚)?((?:续|斟)?满了|满?到了?杯[沿口]了?)$/u.exec(cup)?.[1]
  }
  if (id==='kittenTransfer') {
    const cat=line.replace(/(?:[这那]一?只)?(?:小猫咪?|猫咪)/u,'@')
      .replace(/#的?(?:怀[中里]|臂弯里?)/u,'%')
    const settled=/^@(?:已经)?(?:(?:(?:安静|安稳|乖乖|舒服)地?)?(窝在|趴在|躺在)%了?|在%(?:(?:安稳|安静)地?)?(睡着|睡熟)了)$/u.exec(cat)
    if (settled) return settled[1] || settled[2]
  }
}

export function landingEvidence(prior,item) {
  if (!sameVoice(prior,item) || prior.point===item.id || item.penKey || !direct(item,item.text)) return
  const word=outcome(prior,item.text)
  if (word) return {id:prior.id,word,owner:item.id,label:item.text}
}

// Only this projection holds the symbol, and it carries no prior sentence
// or speaker. Re-check the current card when the SVG is actually requested.
export function landingCue(item) {
  const proof=item[landing]
  if (!proof || proof.owner!==item.id || proof.label!==item.label ||
      (item.compact && !item.penKey) || (item.text && item.text!==item.label) || !direct(item,item.label) ||
      (item.penKey && (item.penKey!==proof.id || item.penWord!==proof.word))) return
  return {id:proof.id,word:proof.word,score:proof.word.length*1.5,landed:true,[landing]:proof}
}
