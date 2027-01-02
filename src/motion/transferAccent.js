import { confirmedAction, gesturePerson, handRole, onePerson } from '../pen/actionScope.js'
import { propExchange, sceneExchange } from '../pen/handPhrase.js'
import { artWithheld, numericPoint, seriousPoint, sourceOnly } from '../pen/intent.js'
import { momentBlocked, sharedMoment } from '../pen/momentInSpeech.js'

// A literal span for the current score only. This cannot qualify a drawing,
// assign an identity or establish a link between cards.
const hand = /[接拿](?:了?过来|过)|(?:转交|递交|交|递|送)(?:了?[过回][来去]|过|回|来)?(?:给|到)|归还|送还|交还|还给|递了|接送/u
const person = s => s && !/助手|机器人|智能|自己/u.test(s) && (onePerson(s) || handRole(s) === s || s === '对方')
const trim = text => text.replace(/[。！.!]$/u, '')

function illustrated(node, text) {
  const { penKey, penWord } = node
  // A hand pose stores its original prop. Other gestures store the full
  // phrase and already have their own accent if it fits the short slot.
  const prop = propExchange(text)
  const pair = prop || (penWord?.length > 8 && (sceneExchange(text) || sharedMoment(text)))
  if (!person(pair?.to) || (prop ? prop.subject !== penKey || prop.noun !== penWord
    : pair.id !== penKey || pair.word !== penWord) || !confirmedAction(text, pair)) return
  const at = text.indexOf(pair.word)
  const lead = text.slice(0, at)
  if (gesturePerson(lead) && !person(lead)) return
  // In the verified receiving forms the second verb belongs to the giver.
  const match = hand.exec(pair.word)
  if (match) return { start: at + match.index, accent: match[0] }
}

// Text without a stamp needs a complete, affirmative frame with separate
// participants. Do not guess the boundary between two unmarked nouns.
const incoming = /^(?:从(?<from>\p{Script=Han}{1,7}?)的?手[中里上])?(?<act>[接拿]过(?:来)?)了?(?<object>.+)$/du
const outgoing = /^[把将](?<object>.+?)(?<act>转交给|递交给|[递送交还]给|[归送交]还|[递交送]到)(?:(?<=还)给)?了?(?<to>[^给]{1,7}?)了?$/du
const article = /^[这那一][本张支把份枚个件台副条只部盒袋套根串块卷片]/u
const direct = /^(?<act>转交给|递交给|[递送交还]给|[归送交]还)(?:(?<=还)给)?了?(?<to>\p{Script=Han}{1,7}?)(?<object>[这那一].+)$/du
const returned = /^(?<act>归还|送还|交还)了?(?<to>\p{Script=Han}{1,7})的(?<object>.+)$/du
const modifier = /^(?<giver>\p{Script=Han}{1,7}?)(?:的?手[里中上]|(?:转交|递|交|送|还)(?:过?来|给(?<receiver>[我你他她])))的/u

function clause(text, risky) {
  const lead = /^(\p{Script=Han}{1,7}?)(?:刚才|刚刚?|已经|先|伸手|双手|轻轻地?)?(?=从|[接拿]过|把|将|接送|[转递]交|[递交送还]给|[归送交]还)/u.exec(text)
  if (!lead || !person(lead[1]) || lead[1] === '你') return
  const actor = lead[1], body = text.slice(lead[0].length)
  // 上下 usually qualifies a number. Permit only the complete commuting
  // phrase here, after the separate quantity and speech vetoes.
  const commute = /^接送(\p{Script=Han}{1,7})上下[班学]$/u.exec(body)
  if (commute && person(commute[1]) && commute[1] !== actor) return { start: lead[0].length, accent: '接送' }
  if (risky) return
  const match = incoming.exec(body) || outgoing.exec(body) || returned.exec(body) || direct.exec(body)
  if (!match) return
  const { from, to, object, act } = match.groups
  const relative = modifier.exec(object)
  const { giver, receiver } = relative?.groups || {}
  if ((receiver && receiver !== actor) || (giver && (from || !person(giver) || giver === actor))) return
  const other = act.endsWith('到') ? /^(.*?)的?手[里中上]$/u.exec(to)?.[1] : to || from || giver
  if (!person(other) || other === actor) return
  const item = object.slice(relative?.[0].length || 0).replace(article, '')
  if (!/^\p{Script=Han}{1,7}$/u.test(item) || person(item) || hand.test(item) ||
      /[的了把将给又再并才就或]|然后|随后|接着|之后|准备|名称|叫做|编号|型号|版本|系统|程序/u.test(item)) return
  return { start: lead[0].length + match.indices.groups.act[0], accent: act }
}

export function transferAccent(node, text, chapter, risky) {
  if (!hand.test(text) || node.role !== 'claim' || node.live || node.manual || node.locked ||
      node.image || node.artSlot || node.generated || node.actorId || node.annotation || node.paired ||
      node.sceneLabel || node.dictatedName || node.paperBlank || node.paperQuiet || node.paperSober ||
      node.paperProof || node.feeling || node.reactions === false || node.speakerReactions === false ||
      node.accent || node.performance?.accent || (chapter && text.includes(chapter)) ||
      (node.text && node.text !== text) || (node.detail && trim(node.detail) !== trim(text)) ||
      /[^\p{Script=Han}，,。！!.]|[零〇二两三四五六七八九十百千万亿没不未]|第一|一号|名叫|名为|叫做|代号/u.test(text) ||
      artWithheld(node) || (node.performance && artWithheld(node.performance)) || momentBlocked(node) ||
      numericPoint(text) || seriousPoint(text) || sourceOnly(text)) return
  if (!node.penKey && !node.penWord) return clause(trim(text), risky)
  if (!risky) return illustrated(node, text)
}
