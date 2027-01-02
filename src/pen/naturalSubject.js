import { conditionalClause } from '../captionScope.js'
import { deniedIllustration, reserveText } from '../illustrationLexicon.js'
import { commentary, compactSpeech, deniedMotion, restrictedSpeech } from '../motion/utterance.js'
import { disputed, unreliable } from '../statementChecks.js'
import { momentBlocked } from './momentInSpeech.js'
import { artWithheld, numericPoint, seriousPoint, sourceOnly } from './intent.js'

// Neither a former drawing nor a neighbour can supply a subject. An
// adjacent public correction can veto this extra choice in this layout.
const reversal = /改口|更正|说反|说错|纠正|口误|有误|作废|撤回|撤销|收回|删掉|刚才.{0,8}错|不对|不是|只是举例|转述|原话|引述|[别勿].{0,8}(?:配图|演示|展示|放图|画)|(?:他说|她说|有人说|听说)[，,：:。]?$/u
const qualification = /说的是|我是说|其实是|是假的|开玩笑的|(?:别人|有人|[他她]们?)(?:说|讲|写)的/u
export function subjectCandidate(item) {
  if (artWithheld(item) || item.manual || item.manualPhoto || item.locked || item.actorId ||
      item.artSlot || (item.image && !item.autoPhoto) || !['claim','question'].includes(item.role)) return false
  const shot = item.performance
  return /[?？]/u.test(item.detail || item.text) || (shot?.kind === 'spread' &&
    (!!shot.word || (shot.picture === 'verse' && shot.quotation === true && !!presentedObject(item))) &&
    shot.action === 'introduce' && !shot.manual && !shot.cover && !shot.live && !shot.items?.length)
}

export function conflicts(item) {
  if (!item || artWithheld(item)) return false
  if (item.role === 'reported' || item.edited) return true
  return [item.text, item.detail].some(s => {
    if (typeof s !== 'string' || !s.trim()) return false
    const key = compactSpeech(s)
    return reversal.test(key) || qualification.test(key) || conditionalClause(s) ||
      restrictedSpeech(s) || commentary(s, true) || deniedMotion(s) ||
      disputed.test(s) || unreliable.test(s) || sourceOnly(s)
  })
}

const stop = s => s.replace(/[。！.!]$/u, '')
function guarded(s) {
  return restrictedSpeech(s) || conditionalClause(s) || commentary(s, true) || deniedMotion(s) ||
    disputed.test(s) || unreliable.test(s) || deniedIllustration(s) || reserveText(s) ||
    sourceOnly(s) || seriousPoint(s) || numericPoint(s) || reversal.test(s)
}

// Compare two already validated, unique literal spans. The setting must
// be the complement of a location predicate, never a second clause.
const opener = /^(?:[你您]们?|大家)?([看瞧])(?:\1|一眼)?[，,]/u
const article = /^(?:(?:我|他|她)的)?(?:[这那]?一?[台架件把张副双条部辆套座支只盏本块个枚幅朵棵根艘匹面]|[这那])?$/u
const locative = /^(?:[里内中外上下边旁]|旁边|边上|[里外上下前后]面|附近|底下|中间)$/u
const position = /^(?:正|就|还|已经)?[站坐趴卧停摆放挂落蹲悬躺栖藏搁留掉靠]?在$/u
const presence = /^(?:还|只|又|就)?(?:有|[摆放挂停立站坐趴卧落蹲悬躺栖靠][着了])/u
// Movement is evidence of a location only for an animal that the
// illustration already knows how to place there. Keep other objects still.
const arrives = /^(?:正|就|还|已经)?(?:[落飞游漂浮][在到]|[停落飞游]在了|[落飞游]到了)$/u
const moving = /^(?:还|只|又|就)?[飞游漂浮][着了]/u
export function settingOnly(point, subject, setting, ending) {
  if (point.role !== 'claim' || !subject || !setting || subject === setting) return false
  const text = stop(point.text).replace(opener, '')
  if (point.detail && stop(point.detail).replace(opener, '') !== text) return false
  const at = text.indexOf(subject), place = text.indexOf(setting)
  if (at < 0 || place < 0 || at !== text.lastIndexOf(subject) || place !== text.lastIndexOf(setting) ||
      guarded(point.detail || point.text)) return false
  if (at < place) {
    const left = text.slice(0, at).replace(/^我(?:们)?(?:刚刚?|已经)?(?:看[见到]了?|把)/u, '')
    const tail = text.slice(place + setting.length).replace(/了$/u, '')
    const endingAt = ending ? tail.search(ending) : -1
    const between = text.slice(at + subject.length, place)
    return (article.test(left) || (ending && left.endsWith('小') && article.test(left.slice(0, -1)))) &&
      (position.test(between) || (ending && arrives.test(between))) &&
      (locative.test(tail) || (endingAt >= 0 && (!endingAt || locative.test(tail.slice(0, endingAt)))))
  }
  if (!/^在?$/u.test(text.slice(0, place)) || at + subject.length !== text.length) return false
  const middle = text.slice(place + setting.length, at)
  for (const width of [1, 2]) {
    if (!locative.test(middle.slice(0, width))) continue
    const rest = middle.slice(width), verb = presence.exec(rest) || (ending && moving.exec(rest))
    if (verb && article.test(rest.slice(verb[0].length))) return true
  }
  return false
}

// Without a catalogue hit the object needs independent boundaries.
// Use a specific classifier and a single complete word in the spoken
// sentence. Never guess where an unsegmented noun or modifier ends.
let segmenter
export function countedForeground(point, setting) {
  const { text, detail } = point
  if (!setting || !text.includes('一') || typeof detail !== 'string' ||
      stop(detail) !== stop(text) || typeof Intl === 'undefined' || typeof Intl.Segmenter !== 'function') return
  segmenter ??= new Intl.Segmenter('zh-CN', {granularity:'word'})
  let focus
  for (const {segment, index, isWordLike} of segmenter.segment(text)) {
    // A generic count alone need not introduce a concrete noun.
    // A 把 construction also marks the exact object of placement.
    if (!isWordLike || index < 2 || text[index - 2] !== '一' ||
        (/[个件]/u.test(text[index - 1]) && !text.slice(0,index - 2).endsWith('把')) ||
        !/^\p{Script=Han}{2,6}$/u.test(segment) || !settingOnly(point, segment, setting)) continue
    if (focus) return
    focus = segment
  }
  return focus
}

// One short open question and one complete, firsthand assertion. A
// confirmatory question, a proposal, a quotation or a bare noun cannot
// satisfy this frame. Never assemble fragments across different finals.
const action = /(?:拿[出来起到]?|带[来回上]?|取出|举起|买[到回]?|收[到下]|选[中择]?|捡[到起]|找到|发现|看[到见]|拍到)/u
const ask = new RegExp('^(?:刚才|刚刚?|今天|现在)?(?:(?:(?:[你您]问我|[我你您])们?)?(?:刚才|刚刚?|今天|现在)?' +
  '(?:手[里中上](?:有|拿着)|' + action.source + '[了着]?)|[这那]个?是|[这那]里有|刚才的是)什么(?:东西)?了?[？?]$', 'u')
const tell = new RegExp('^(?:我(?:们)?(?:刚才|刚刚?|今天|已经|现在)?(?:' + action.source +
  '[了着]|看[见到]|手[里中上](?:有|拿着))|[这那]个?是|[这那]里有)', 'u')
export function answerLine(node) {
  const { label, text, role, detail } = node
  if (node.holdPenSubject || node.performance || momentBlocked(node) || node.sceneLabel || node.dictatedName ||
      node.manual || node.manualPhoto || node.live || node.locked || node.edited || node.cover ||
      node.automatic === false || node.textOnly || node.candidate || node.approved || node.reviewed ||
      node.visuallyChecked || node.credit || node.license || node.author || node.provider ||
      node.paperQuiet || node.paperProof || node.paperSober || node.reactions === false ||
      node.speakerReactions === false) return
  const source = detail || label
  const pair = /^(\p{Script=Han}{2,16}[？?])[ 　]?(\p{Script=Han}{3,18})[。！.!]?$/u.exec(source)
  if (!pair || !ask.test(pair[1]) || guarded(source)) return
  const answer = pair[2]
  // The whole answer must already be visible. A question-only excerpt
  // cannot borrow a hidden noun. Its original role stays unchanged.
  if (role === 'question') {
    if (text !== pair[1] || label !== detail) return
  } else if (role !== 'claim' || (text && text !== label) ||
      (stop(label) !== stop(source) && stop(label) !== answer)) return
  const predicate = tell.exec(answer)
  if (!predicate) return
  return { answer, object: answer.slice(predicate[0].length) }
}
export function wholeObject(object, word) {
  return object.endsWith(word) && article.test(object.slice(0, -word.length))
}

// Bind the whole complement in one public quotation. A location may
// precede the speaker or follow the pronoun, never supply another actor.
export const objectSlot = Symbol('quoted object')
const reporter = /^(?:今天|现在|接下来|刚才)?我(?:们)?(?:今天|现在|刚才)?/u
const sitePhrase = /^在?(\p{Script=Han}{2,6}?)(?:里|内|上|旁边)(.+)$/u
const presentation = /^(?:(?:给大家)?来?(?:介绍|展示|演示|说说)(?:一下|的是)?|带来(?:了|的是)?|发现了?|观察到了?|看[见到]了?)(.{2,18})$/u
export function presentedObject({role, text, detail}) {
  if (role !== 'claim' || typeof text !== 'string' || text.length > 31 ||
      typeof detail !== 'string' || detail.length > 44) return
  const line = stop(text), source = stop(detail)
  // A clipped second noun may only veto the first. Never paint from it.
  if (source !== line) {
    const parts = source.split(/[，,、]/u)
    const head = reporter.test(line) && presentation.exec(line.replace(reporter, ''))
    if (head && parts.length === 2 && parts[0] === line &&
        countedObject(head[1]) && countedObject(parts[1])) return { conflict:true }
    return
  }
  if (!/^[\p{Script=Han}、]+$/u.test(line)) return
  const who = reporter.exec(line)
  const rest = who ? line.slice(who[0].length) : line
  const place = !who || rest.startsWith('在') ? sitePhrase.exec(rest) : null
  const predicate = place ? place[2] : rest
  const verb = !who && place && presence.exec(predicate)
  if (verb) return {site:place[1], object:predicate.slice(verb[0].length)}
  if (!who && (!place || !reporter.test(predicate))) return
  const match = presentation.exec(who ? predicate : predicate.replace(reporter, ''))
  if (match) return {site:place?.[1], object:match[1]}
  const put = /^把(.+?)(.在)(.{2,6}?)(?:里|内|上|旁边)$/u.exec(rest)
  if (put && position.test(put[2])) return {site:put[3], object:put[1]}
}

// A measured phrase can veto an incidental drawing even without a
// catalog hit. It never establishes a drawable word by itself.
export function countedObject(phrase) {
  const prefix = /^(?:[这那]一?|一).(?=\p{Script=Han}{2,6}$)/u.exec(phrase)
  return !!prefix && article.test(prefix[0])
}
