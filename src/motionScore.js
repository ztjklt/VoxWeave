import { elapsedResult } from './elapsedFrame.js'
import { breathAccent, lightCountLead } from './motion/breathAccent.js'
import { asideAccent } from './motion/asideAccent.js'
import { negativePhrase } from './motion/negativePhrase.js'
import { outcomeAccent } from './speechOutcome.js'
import { spokenTool } from './pen/spokenCue.js'
// Only material on the public map is eligible for a close-up. A close-up
// cannot infer a number, merge claims or bring back a removed topic.
import { spokenFocusStart } from './spokenExcerpt.js'
import { topicAfterInvitation } from './engine/claimScope.js'
import { nameInFragment, nameSentence, nameSuffix } from './namingOrigin.js'
import { handoffCue, isMotionAction, literalAction, longHandoff, occupationSuffix } from './pen/actionScope.js'
import { literalWordOffset } from './pen/catalog.js'
import { signalPurpose } from './pen/gestureSpeech.js'
import { transferAccent } from './motion/transferAccent.js'
import { bindNames } from './motion/nameRuns.js'
import { amountContext, rangeEndpoint } from './motion/amountContext.js'
import { measurePair, spokenMeasure } from './motion/measurePair.js'
import { disputed, isQuestion, unreliable } from './statementChecks.js'
import { commentary, deniedMotion, restrictedSpeech, unavailable, outsideTitles } from './motion/utterance.js'
import { negationSignal, suppressAccent } from './motion/visualAccent.js'
import { identifierFigures, pendingFigure } from './quantityPhrase.js'

// A close-up must include the complete spoken decimal. Do not start a
// match inside a number, after a sign, a decimal point or another currency.
const price =
  /(?<![\d０-９零〇一二两三四五六七八九十百千万亿.．点正负+＋−－±¥￥$€£-])(?:[0-9]+(?:\.[0-9]+)?|[零〇一二两三四五六七八九十百千万亿]+(?:点[零〇一二三四五六七八九]+)?)\s*(?:万元|元(?!素|件|音|数据|旦|宇宙)|块钱|块(?![砖石地板田冰布糖蛋木]))/gu
const unsafe =
  /[?？±+−—~～-]|负|不|并非|没|未|估算|接近|超过|不足|差不多|大约|至少|约|几|至多|至多为|多块|多元|余元|半价|近\d|上下|不到|少于|以上|以下|左右|预计|最多|\d[,，]\d|(?:[\d一二三四五六七八九十百千万]|元|块钱?)\s*(?:到|至|或是?|和?介于|–|－|—)\s*[\d一二三四五六七八九十百千万]/u
const named = /^(?:原文)?片段\s*\d+$|·\d+$/u
const size = (text) => Array.from(text).reduce((n, ch) => n + (/[\x00-\x7f]/.test(ch) ? 0.58 : 1), 0)
// Keep signed values, clocks and mixed-script names together when making
// individual animated spans. All text and punctuation stay verbatim.
const suffix = /摄氏度|°[cCfF]|[℃℉°%％‰]|个百分点|个?小时|分钟|毫秒|秒钟?|平方公里|平方米|立方米|公里|千米|厘米|毫米|米(?!饭|粉)|千克|公斤|克(?!服|制)|吨|毫升|升(?!级|温)|次|个|万人次?|人次?|天|年|张|页|条|辆|座|套|件|份|亿元|万元|美元|欧元|港元|元(?!素|组|件|音|数据)|块钱?|(?:[kmgtKMGT]i?[bB]|[kmgtKMGT]?[hH][zZ]|[mMkK][mM]|kg|ml|ms|fps)(?![a-zA-Z])/u
const stamp = /\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[:：]\d{2}(?:[:：]\d{2})?|\d+点\d+分(?:\d+秒)?/u
const sign = /(?:(?:零[上下]|[负正+＋±−－-])[ \u00a0]{0,2})?(?:\p{Sc}[ \u00a0]{0,2})?/u
// Preserve the original glyphs through the reveal, including mixed
// Chinese/Arabic decimals and cents. Never recalculate a colloquial price.
const cash = /[\d０-９零〇一二两三四五六七八九十百千万亿]+(?:[点.．][\d０-９零〇一二三四五六七八九]+)?\s*(?:元(?!素|组|件|音|数据|旦|宇宙)|块钱?(?![砖石地板田冰布糖蛋木]))/u
const remainder = /\s*(?:[零〇0]?[零〇一二两三四五六七八九\d０-９]\s*(?:[角毛](?:\s*[零〇一二两三四五六七八九\d０-９]\s*分)?|分)|[／/]\s*(?:小时|分钟|公里|人次|人|份|次|件|天|月|年)|(?<=块)[零〇一二两三四五六七八九\d０-９](?=[，,。！!；;、]|$))/u
const hanNumber = /[零〇一二两三四五六七八九十百千万亿]+(?:点[零〇一二三四五六七八九]+)?/u
const decimal = /[\d０-９]+(?:[,，.．][\d０-９]+)*/u
const name = /[a-zA-Z][a-zA-Z\d]*(?:[-_.][a-zA-Z\d]+)*/u
const measured = '[ \\u00a0]{0,2}(?:' + suffix.source + ')'
const relativeMonth = /[上下这那]个(?:月|星期)/u
const unit = new RegExp([stamp.source, relativeMonth.source, sign.source + cash.source + '(?:' + remainder.source + ')?',
  sign.source + hanNumber.source + measured,
  sign.source + decimal.source + '(?:' + measured + '|[a-zA-Z]+)?', name.source].join('|'), 'gu')

// A calendar opener can be important on its own. Let it yield to a later
// change only when it introduces a clause, never when it supplies a date
// the speaker compared, corrected, requested or explicitly titled.
const calendar = /^(?:[今明后昨前那这]天|[本今去明当]年|本[月周]|[上下这那](?:个?月|一?周|个?星期)|周末|最近|近期|刚刚|前几天)$/u
function passingTime(text, at, word, chapter) {
  if (!calendar.test(word) || chapter.includes(word)) return false
  const lead=text.slice(0,at)
  const tail=text.slice(at+word.length).replace(/^[，,\s]+|[。！!\s]+$/gu,'')
  return /^(?:(?:我们?|大家|他们|她们|然后|接着)[，,\s]*)?$/u.test(lead) &&
    tail.length >= 3 && !/^(?:和|或|与|到|至|还是|才是|就是|为止|改|开始到|以前|以后|之前|之后|末)/u.test(tail)
}

// ICU sometimes joins a subject or adverb and a particle into one
// word. Its two characters do not make it a better visual accent.
// Match whole segments only. Keep object names, amounts and printed
// illustration labels intact and never rewrite or split the utterance.
const lightPhrase = /^(?:为了|为的是|以便|为此|因此|于是|从而|随后|其中|同时|[你我他她它][就先只也又都还再想要会能]|(?:[你我他她它就先只也又都还再才便]|准备|打算|可以)?(?:把|将|被)|这[里边儿]|那[里边儿])$/u
const adverbVerb = /^(?:还|倒|可|也|又|确实|一直|似乎|真的|好像|原来|应该|竟然|果然|可能)(?:真|都|是)?(?:有|是|在|会|能|想|要|得|可以)$/u
const objectLead = /^(?:[你我他她它就先只也又都还再才便]|准备|打算|可以)?把$/u
function literalObject(parts, i, word) {
  if (!objectLead.test(parts[i - 1] || '') || !/^\p{Script=Han}{1,4}$/u.test(word) ||
      /^(?:它|你|我|他|她|这|那|各|某|每|一|二|两|几|所有|全部|这个|那个|这些|那些|事情|东西|自己)$/u.test(word)) return false
  // Require a visible following predicate for a short object. Conjoin
  // neither speaker turns nor adjacent punctuation-separated clauses.
  return word.length > 1 || /^(?:放|装|盛|倒|收|送|捡|移|搬|带|拿|拆|包|切|推|拉|加|挂|藏|借|递|洗|取|寄|传|摊|叠|磨|折|卷)/u.test(parts[i + 1] || '')
}

const wordBreak = typeof Intl.Segmenter === 'function' && new Intl.Segmenter('zh-CN', { granularity: 'word' })

// A job ending can be its own token or two complete tokens. Never fuse
// across punctuation or detach a character from a longer word.
function bindOccupations(parts) {
  for (let i=parts.length-2;i>=0;i--) {
    const suffix = occupationSuffix(parts[i],parts[i+1]+(parts[i+2] || ''))
    if (!suffix) continue
    const count = parts[i+1].length>=suffix.length ? 1 : 2
    const end = parts.slice(i+1,i+1+count).join('')
    if (end.replace(/[，,。!！？?、；;：:]$/u,'')===suffix)
      parts.splice(i,count+1,parts[i]+end)
  }
}

// A segmenter may split a place before a locative or two final syllables
// after an existential verb. Keep those brief units together, only at a
// complete boundary. Never cross an amount, a name, or a correction.
function bindSpokenNouns(parts) {
  for (let i = parts.length - 2; i >= 0; i--) {
    const next = parts[i + 1]
    if (/^\p{Script=Han}{2,3}$/u.test(parts[i]) && /^[馆厅室园站场院店厂楼校社]$/u.test(next) &&
        /^(?:里|内|旁|附近|门口|里面|外面)(?:[。！!，,]|$)/u.test(parts[i+2] || '')) {
      parts.splice(i, 2, parts[i] + next)
    } else if (i === parts.length - 2 && (parts[i - 1] === '有' || (adverbVerb.test(parts[i - 1]) && parts[i - 1].endsWith('有'))) &&
        /^\p{Script=Han}$/u.test(parts[i]) && /^\p{Script=Han}[。！!]?$/u.test(next) &&
        !/[你我他她它这那谁几没一二两三上下里多少的着了]/u.test(parts[i] + next))
      parts.splice(i, 2, parts[i] + next)
  }
}

// A passing reference to a setting can coexist with a specific object.
// Never supersede a change to a site, its route or a protection decision.
export function keepStory(world, node) {
  if (!world.stories?.has(node.id)) return false
  const story = world.stories.get(node.id)
  return !(world.simpleMotion && (node.penKey || node.paired) && story?.signal === 'mention' &&
    story.phase === 'intact' && !story.route && !story.protection && !story.plan && !story.rows)
}

export function motionFocus(world) {
  const node = world.byId.get(world.activeId)
  if (!node || world.bridge || world.previewFocus || keepStory(world,node)) return null
  const previous = Array.isArray(world.nodes) && world.nodes[world.nodes.indexOf(node) - 1]
  return motionPoint(node, world.byId.get(node.inside) || world.byId.get(node.owner), inlinePriceDetail(world, node, previous))
}

export function ownedQuotation(shot, id, text) {
  return shot?.kind === 'spread' && shot.picture === 'verse' && shot.action === 'introduce' &&
    shot.quotation === true && Array.isArray(shot.items) && !shot.items.length &&
    shot.id === id && shot.owner === id && !!text?.trim() &&
    shot.phrase === text && shot.source === text
}

export function textQuotation(node) {
  const shot = node?.performance
  return shot?.layout === 'map' && ownedQuotation(shot, node.id, node.label)
}

// The world retains the action. The existing text renderer consumes its
// public phrase and still handles numbers and negation.
export function mapTextPanel(node) {
  if (!textQuotation(node)) return node
  const { performance, ...panel } = node
  return { ...panel, label: performance.phrase }
}

export function motionPanel(node) {
  return !(
    !node ||
    node.kind !== 'note' ||
    !node.panel ||
    (node.performance && !textQuotation(node)) ||
    node.folio ||
    node.poster ||
    !node.label?.trim() ||
    node.formula ||
    node.mark ||
    node.variable ||
    node.listPart ||
    node.hasNotes ||
    (node.composition && !(node.narratedExcerpt && /^(?:single|pair)$/u.test(node.composition))) ||
    size(node.label) > 42
  )
}

export function literalNameLead(label, detail, title, dictated = false) {
  const source = dictated ? nameSentence(detail || label) : detail?.endsWith('。') ? detail.slice(0, -1) : ''
  const intro =
    typeof label === 'string' &&
    !!title &&
    /^(?:就?叫[作做]?|称作|称为|命名为|名为|名称是|全称是|简称为)[，,：:\s]*$/u.test(label?.slice(0, -title.length)) &&
    label.endsWith(title) &&
    source.endsWith(label) &&
    source.slice(0, -label.length).replace(/[，,：:\s]+$/u, '')
  // A complete sentence can be its own point. Only a public, source-bound
  // spelling may use that sentence instead of a separate introductory line.
  const whole = dictated && nameSuffix(source, label, title) && !/[。！!；;\n]/u.test(source) &&
    !commentary(source, true) && !deniedMotion(source) && !restrictedSpeech(source)
  const lead = intro && /(?:名称|名字|个名|词|术语|说法|概念)$/u.test(intro) ? intro : whole && source
  const useIntro =
    lead &&
    (size(lead) >= 4 || (whole && lead === '叫' + title && size(title) === 2)) &&
    size(lead) <= 22 &&
    !/(?:暂定|暂时|据说|听说|提议|曾经?|假设|如果|改口|引用|建议|可能|或许)/u.test(lead) &&
    !named.test(title) && size(title) <= 15 &&
    !unsafe.test(lead) &&
    !disputed.test(lead) &&
    !unreliable.test(lead) &&
    !isQuestion(lead)
  return useIntro ? lead : ''
}

// Only an automatic illustration can yield to the spoken sentence.
// An assigned picture, an art slot and a presenter's choice keep their layout.
export function panelNameLead(item, label, title) {
  const direct = item.dictatedName === true && !item.image && !item.artSlot && !item.poster &&
    !item.generated && !item.manual && !item.manualPhoto && !item.hasNotes &&
    !item.performance?.manual && !item.performance?.live && !item.performance?.cover
  return literalNameLead(label, item.detail, title, direct)
}

// A newly introduced name need only appear once in the follow camera.
// A preceding, independent chapter does not make the repeated name more
// useful. Keep the graph intact for panning, the overview and the next fact.
export function soloName(world) {
  if (!world?.simpleMotion || !world.narration || !world.nodes?.length ||
      !world.wires?.length || world.connections?.length || world.previewFocus || world.bridge)
    return false
  const point = world.byId.get(world.activeId)
  const parent = point && world.byId.get(point.owner)
  if (!parent || parent.kind !== 'core' || parent.count !== 1 ||
      [point,parent].some(n => n.public === false || n.visible === false || n.allowed === false ||
        n.revoked || n.removed || n.redacted || n.masked || n.hidden || n.noRecord ||
        n.suppressed || n.review || n.needsReview || n.checking || unavailable({ ...n, text:n.label }))) return false
  // Only an independent final chapter may get this treatment. In particular,
  // absence of a second child is not sufficient if an older point links here.
  if (world.nodes.length !== 2 && (world.nodes.at(-1) !== point ||
      world.nodes.at(-2) !== parent || !world.nodes.some(n => n !== parent && n.kind === 'core')))
    return false
  const shot = motionFocus(world)
  if (!(shot?.naming?.intro || shot?.naming?.heard) || shot.parent !== parent || shot.naming.label !== parent.label) return false
  const pair = id => id === parent.id || id === point.id
  if (world.nodes.some(n => n !== parent && n !== point && (pair(n.id) || pair(n.owner) || pair(n.inside) || pair(n.linkTo))))
    return false
  const links = world.wires.filter(e => pair(e.from) || pair(e.to))
  if (links.length !== 1 || (world.nodes.length === 2 && world.wires.length !== 1)) return false
  const [wire] = links
  if (wire.kind !== 'local' || wire.from !== parent.id || wire.to !== point.id ||
      wire.label || wire.caption || parent.detail || parent.performance || parent.collection ||
      [point, parent].some(n => n.image || n.artSlot || n.annotation || n.hasNotes ||
        n.poster || n.mark || n.folio || n.formula || n.listPart || n.actorId || n.sceneLabel)) return false
  return true
}

// A receiver can end the utterance. Only shorten a long accent if the
// same drawing explicitly supplies a physical object at the very end.
export function handoffAccent({penKey,penWord}, delivery = handoffCue(penWord)) {
  const item = delivery?.item
  return typeof item === 'string' && item.length > 0 && typeof penWord === 'string' &&
    penWord.length > 5 && delivery.id === penKey && delivery.word === penWord && penWord.endsWith(item)
    ? item : penWord
}

// The stamp needs the complete action to prove who did what. Underline
// its shorter object in place, without turning the location or cargo
// between a verb and its object into a subject of its own.
function picturedActionRun(node, text) {
  const { penKey: id, penWord: word } = node
  if (!isMotionAction(id) || !word || word.length <= 5 || node.role !== 'claim' ||
      node.manual || node.live || node.image || node.artSlot || node.hasNotes || node.replyTo ||
      node.paperQuiet || node.paperProof || node.paperSober || node.sceneLabel || node.visualLabel) return
  const at = literalWordOffset(outsideTitles(text), word)
  if (at < 0 || !literalAction(id, text, word, at)) return
  if (node.detail && node.detail !== text &&
      !literalAction(id, node.detail, word, literalWordOffset(outsideTitles(node.detail), word))) return
  const purpose = signalPurpose(id, word)
  if (purpose) return { start: at + word.length - purpose.length, accent: purpose }
  const object = /纸飞机|[手小]推车|平板车|小板车|推车|[小大木书方餐]桌子?|桌子|雨伞|皮球|接[稳住]了?(?:一?[颗只个])?球|小?螺丝钉?|螺钉|衣服|衬衫|上衣|积木塔?/gu
  const found = [...word.matchAll(object)]
  if (found.length !== 1 || found[0][0].length > 6) return
  return { start: at + found[0].index, accent: found[0][0] }
}

function handoffRun(node,text) {
  if (node.role!=='claim' || node.live || node.manual || node.image || node.artSlot || node.paperQuiet ||
      node.paperProof || node.paperSober || node.sceneLabel || node.replyTo || node.hasNotes) return
  const span = longHandoff(text,node.penKey,node.penWord)
  if (!span || literalWordOffset(outsideTitles(text),span.word)!==span.at) return
  if (node.detail && node.detail!==text && !longHandoff(node.detail,span.id,span.word)) return
  return span
}

// A mixed-language object can be physically shorter than a Chinese
// connective. Its ink and accent must agree, including a nonbreaking
// hyphen or an adjective. Do not promote unrecognized English words.
function spokenObjectRun(node, text, context, risky) {
  if (!/[a-zA-ZＡ-Ｚａ-ｚ]/u.test(text) || node.role!=='claim' || node.live || node.manual ||
      node.image || node.artSlot || node.paperQuiet || node.paperProof || node.paperSober ||
      node.sceneLabel || node.replyTo || node.hasNotes || node.visualLabel || node.dictatedName) return
  const prop = spokenTool(text,node.detail)
  if (!prop || (node.penKey ? node.penKey!==prop.id || node.penWord!==prop.word : !prop.operated)) return
  const {word} = prop
  // Only the accepted word may own a hyphen. All other risk marks,
  // uncertain figures, and competing readings retain the normal veto.
  if (risky && (!word.includes('-') || unsafe.test(context.replaceAll(word, '')))) return
  const start = literalWordOffset(outsideTitles(text),word)
  if (start<0 || (node.detail && (node.detail.indexOf(text)<0 ||
      node.detail.indexOf(word)!==node.detail.lastIndexOf(word)))) return
  return { start, accent:word }
}

// Preserve both statements and their source identities. Only a following
// price explanation can use inline emphasis instead of a second title.
function visiblePanel(n) {
  return n?.kind === 'note' && !!n.label && !!n.panel && !!n.owner && !!n.id &&
    !n.hidden && n.public !== false && n.visible !== false && n.allowed !== false &&
    !n.redacted && !n.masked && !n.noRecord && !n.suppressed && !n.review &&
    !n.needsReview && !n.checking && !n.covered && !n.unverified && !n.revoked &&
    !n.removed && !n.poster && !n.listPart && !n.variable && !n.mark && !n.formula &&
    !n.artSlot && !n.manual && !n.manualPhoto && !n.hasNotes && !unavailable(n)
}

function visiblePrice(node) {
  if (!visiblePanel(node) || node.role === 'question') return
  const text = node.label
  if (amountContext(text) || unsafe.test(text) || isQuestion(text) || disputed.test(text) ||
      (node.detail && (isQuestion(node.detail) || disputed.test(node.detail)))) return
  const values = text.match(price)
  if (values?.length === 1) return values[0]
}

// A receipt can own a separate, verbatim annotation. Require its current
// title to come from this exact annotation, never a sum or an earlier item.
function receiptTitle(world, prior, amount) {
  const owner = world.byId.get(prior.actorId)
  const shot = owner?.performance
  return visiblePanel(owner) && owner.owner === prior.owner && !keepStory(world, owner) &&
    shot?.kind === 'receipt' && shot.action === 'focus' && shot.owner === owner.id &&
    shot.id === prior.id && shot.phrase === prior.label && shot.source === owner.label &&
    shot.main + shot.unit === amount && shot.accent === amount && !shot.items?.length &&
    !shot.expected && !shot.statedTotal && !shot.manual && !shot.live
}

export function inlinePriceDetail(world, node, prior) {
  if (!(node?.compact || node?.narratedExcerpt) || !/[元块]/u.test(node.label)) return false
  if (!world.narration || world.bridge || !prior || prior.id === node.id || prior.owner !== node.owner ||
      prior.inside !== node.inside || prior.speaker !== node.speaker || node.image || node.paired ||
      node.annotation || node.actorId) return false
  const amount = visiblePrice(node)
  if (!amount || amount !== visiblePrice(prior) || keepStory(world, prior)) return false
  const start = node.label.indexOf(amount)
  const before = node.label.slice(0, start).trim()
  const after = node.label.slice(start + amount.length).trim()
  // A new payment keeps its own heading even at the same price.
  if (/另|又(?:一|付|买)|再(?:付|买)|[多两每几各]笔|各付|第[一二三四五六七八九十\d]+[笔项次单份]|订单|一笔/u.test(after)) return false
  const reference = /^[这那](?:一?[笔项次份])?$/u.test(before) && /^(?:是|用来|用于|里面|指的?是).{2,}/u.test(after)
  const adjective = /^(?:[这那]?一|这|那)[张份个件箱套盒本把支双袋台瓶包辆顶只部杯条碗面]$/u.test(before) &&
    /^的\p{L}{1,14}[。！!]?$/u.test(after)
  if (!reference && !adjective) return false
  if (prior.annotation && prior.actorId) return receiptTitle(world, prior, amount)
  if (prior.annotation || prior.actorId || !motionPanel(prior)) return false
  const parent = world.byId.get(prior.inside) || world.byId.get(prior.owner)
  return motionPoint(prior, parent)?.featured === amount
}

// The adjacent title already supplied this exact price. Keep the number
// and unit in the sentence, then mark the item or use in the speaker's words.
// Do not infer a missing name, or underline the amount again as a fallback.
function detailUnderline(parts, text) {
  const match = text.matchAll(price).next().value
  if (!match) return -1
  const at = parts.findIndex(s => s === match[0])
  if (at < 0 || parts.slice(0, at).join('').length !== match.index) return -1
  const tail = text.slice(match.index + match[0].length)
  // In an adjective the noun may itself begin with 买. Only split
  // that verb when the wording actually introduces a purpose.
  const phrase = /^(的|用来买|用于买|是买(?=.{2,6}用的[。！!]?$)|(?:指的?)?是|用于|用来|里面)(\p{Script=Han}{2,6}?)((?:用的|的钱)?[。！!]?)$/u.exec(tail)
  if (!phrase || /第|又|另|也|还|或|分别|不是|没|可能|差不多|以前|之后|其他/u.test(phrase[2])) return -1
  const [, prefix, label, suffix] = phrase
  parts.splice(at + 1, parts.length, prefix, label, ...(suffix ? [suffix] : []))
  return at + 2
}

export function motionPoint(node, parent, inlinePrice = false) {
  if (node.opening && !node.image) return { node, opening: true }
  if (!parent || node.kind !== 'note' || !node.panel) return null
  const blocked = unavailable({ ...node, text: node.label })
  // An explicit book title can contain a conditional. Only ignore that
  // conditional for a literal subject outside the title. Keep the original
  // sentence for privacy, rejection, punctuation, amounts and playback.
  const painted = node.penKey && node.penWord && literalWordOffset(outsideTitles(node.label), node.penWord) >= 0 &&
    !/[0-9０-９¥￥$%％元角分块]/u.test(node.label + (node.detail || ''))
  const forArt = s => painted && s?.includes('《') ?
    s.replace(/《[^《》\n]{1,60}》/gu, t=>t.replace(/假如|如果|假设/gu,'□□')) : s
  const plain = blocked || node.role === 'question' ||
    suppressAccent(forArt(node.label)) || (!!node.detail && node.detail !== node.label && suppressAccent(forArt(node.detail)))
  // Keep the literal lead-in for the subtitle. A close-up may put its
  // parent outside the viewport, so the child must carry the name too.
  const intro = !plain && node.composition === 'single' && !node.image && !node.sceneLabel && !node.artSlot
    ? panelNameLead(node, node.label, parent.label) : ''
  const naming = intro && namePlate(parent.label, intro, node.w, node.h,
    node.dictatedName === true ? node.label : '', nameSentence(node.detail || node.label))
  const useIntro = !!naming
  if (!motionPanel(useIntro ? { ...node, composition: null } : node)) return null
  const measures = node.paired && (node.compact || node.narratedExcerpt) && !node.image && !node.performance &&
    measurePair({ ...node, text: node.label, ordinal: node.narratedExcerpt ? undefined : node.ordinal })
  const chapter = named.test(parent.label) ? '' : parent.label
  const detail = node.detail?.includes(node.label) ? node.detail : ''
  const long = !useIntro && (detail.match(price) || []).length > 1 && size(detail) <= 37
  const text = useIntro ? intro : long ? detail : node.label
  // Never pull a numeral from a paraphrase when the speaker qualifies
  // it, retracts it or gives a range anywhere in the source sentence.
  const context = node.detail ? node.detail + '。' + node.label : text
  const withheld = restrictedSpeech(context) || commentary(context, true) || deniedMotion(context)
  const uncertain = blocked || withheld || unreliable.test(forArt(context)) || disputed.test(context) ||
    isQuestion(text) || isQuestion(node.detail || '') || (!!node.detail && !detail)
  // Word selection can abstain without cancelling an independent illustration.
  const scope = amountContext(text) || (node.detail && node.detail !== text &&
    /[元块]/u.test(text) && amountContext(node.detail))
  const quiet = plain || uncertain || negationSignal.test(context) || pendingFigure(node) || scope === 'qualified'
  const risky = quiet || unsafe.test(context)
  const identifier = identifierFigures(text, detail)
  const prices =
    !risky && !scope && !/[＋－\p{Sc}]|正\s*(?:\d|[零一二两三四五六七八九十百千万亿])/u.test(context) &&
    /(?:账单|支付|消费|交易|购买|块钱|第.{1,3}笔|价格|收费|元|付款|付了|单价|总价|花了)/u.test(context)
  const amounts =
    prices && !/[万亿美英港日欧]元|[\d.]万|(?:一|两|\d)块的?(?:面|砖|布|板|地|肉|饼|巧克力)/u.test(context)
      ? [...text.matchAll(price)].filter((m) => m[0].length <= 9 && !identifier?.(m.index, m[0])).map((m) => m[0])
      : []
  const featured = !(inlinePrice && text === node.label) && amounts.length === 1 && !/第.{1,4}笔.+第.{1,4}笔/u.test(text) ? amounts[0] : null
  // Preserve number-unit runs, English words and punctuation through the
  // same character animation; the displayed sequence is always verbatim.
  const parts = []
  const push = (s, from = 0) => {
    if (!s) return
    for (const word of wordBreak ? Array.from(wordBreak.segment(s), (item) => item.segment) : Array.from(s)) {
      if (/^[，,。!！？?、；;：:]/u.test(word) && parts.length > from) parts[parts.length - 1] += word
      else parts.push(word)
    }
  }
  // A clean literal hand cue owns its own word boundaries. A possible
  // reversal still needs the original whole sentence to locate the turn.
  const localWord = (node.compact || node.narratedExcerpt) &&
    text === node.label && !/[0-9０-９¥￥$+−]/u.test(text)
  const eligible = !risky && localWord
  const invitation = !useIntro && !amounts.length && !identifier && text === node.label && topicAfterInvitation(text)
  const aside = !quiet && localWord && !amounts.length && !identifier && !useIntro && !inlinePrice &&
    !scope && asideAccent(node,text)
  const outcome = !quiet && localWord && !amounts.length && !identifier && !useIntro && !inlinePrice &&
    !scope && !node.image && !node.artSlot && (!node.detail || node.detail.replace(/[。！.!]$/u,'') === text) &&
    outcomeAccent(text)
  const span = outcome || (aside && (!risky || aside.accent.includes('不') ||
    /^没忍住就?笑$/u.test(aside.accent)) ? aside : undefined) ||
    (eligible ? handoffRun(node,text) || picturedActionRun(node,text) : undefined) ||
    (!quiet && localWord && !amounts.length && !identifier && !useIntro
      ? spokenObjectRun(node,text,context,risky) : undefined) ||
    (!quiet && localWord && !useIntro && !inlinePrice && !amounts.length && !identifier && !invitation &&
      !text.match(unit) ? transferAccent(node, text, chapter, risky) : undefined) ||
    (!risky && invitation?.accent && !node.penKey && !node.image && !node.artSlot &&
      size(invitation.accent) * 28 <= node.w - 76 ? invitation : undefined)
  const start = span?.start ?? (eligible && node.penKey && node.penWord && /^\p{Script=Han}{2,8}$/u.test(node.penWord)
    ? literalWordOffset(outsideTitles(text), node.penWord) : -1)
  const change = text.match(
    /(?:原本|原先|起初|本来|原来|原以为|起先|以为).{2,24}[，,。！!](?=没想到|谁知|结果|反倒|反而|到头来|却)/u,
  )
  if (start < 0 || change) {
    let last = 0
    for (const m of text.matchAll(unit)) {
      push(text.slice(last, m.index))
      parts.push(m[0])
      last = m.index + m[0].length
    }
    push(text.slice(last))
    bindNames(parts)
    bindOccupations(parts)
    if (!risky && !change && !amounts.length) bindSpokenNouns(parts)
  }
  const boundary = change && change.index + change[0].length
  const turn =
    change && !quiet
      ? parts.findIndex((_, i) => parts.slice(0, i).join('').length === boundary)
      : -1
  const anchored = start >= 0 && turn < 0
  const plainJudgment = !quiet && /^[\p{Script=Han}，,！!。]+$/u.test(text) &&
    /[，,][^，,]*不(?:太|够)?\p{Script=Han}{1,4}[。！!]?$/u.test(text)
  // A completed result may follow a duration in the same utterance.
  // The duration stays in the sentence. Give emphasis to the outcome.
  const elapsed = !quiet && !anchored && !amounts.length && !useIntro && turn < 0 &&
    (!detail || detail === text) && elapsedResult(text)
  const focusStart = elapsed ? elapsed.end : (!risky || plainJudgment) && !anchored && turn < 0 && !amounts.length && !useIntro
    ? spokenFocusStart(text) : 0
  let offset = 0
  let anchor = anchored ? -1 : parts.reduce(
    (pick, word, i) => {
      const at = offset
      offset += word.length
      if (quiet || at < focusStart || at < invitation?.start || (turn > 0 && i < turn) || identifier?.(at, word) ||
          (scope === 'range' && rangeEndpoint(text, at, word))) return pick
      const token = word.replace(/[，,。!！？?、；;：:]/gu, '')
      if (token === word && lightCountLead(token, parts[i + 1])) return pick
      // Segmenters may combine a pronoun with a discourse marker. Its
      // length does not make it the subject of emphasis. Keep the words
      // and their offsets. A named subject or a directed prop still wins.
      if (at + word.length < text.length && !chapter?.includes(token) &&
          (/^(?:[你我他她它]们?)?(?:还是|一直|只是|也就|一直都|仍然|依然|原来|已经|仍旧|常常|有时|一般都|果然|后来|往往|其实|总是|终于|才会|也会|确实|接着|居然|当时)$/u.test(token) ||
            /^(?:等到|直到|等着|等来|等了)$/u.test(token) && /^\p{Script=Han}{2,}/u.test(parts[i+1] || '')))
        return pick
      // A reduplicated adjective before a noun describes the subject.
      if (/^(\p{Script=Han})\1的$/u.test(token) && /^\p{Script=Han}{2,}/u.test(parts[i+1] || '')) return pick
      if (lightPhrase.test(token) || adverbVerb.test(token) || /^(?:留|放|搁|排|站|住|坐|藏|摆|挂|写|带)在$/u.test(token) &&
          /^[这那][边里儿]/u.test(parts[i + 1] || '')) return pick
      if (
        /^(?:这个|那个|我[们的]|他们|你们|因为|所以|就是|还有|一个|已经|那么|这样|这些|那些|当时|可以|今天|如果|自己|不过|之前|但是|然后|其实|现在|大家|所有|这次|一下|东西|里面|完全|直接|出来|事情|只是|原本|本来|怎么|终于|好像|而且|后来|结果|知道|有个|给我|都是|这套|没想到|谁知|到头来|竟然|居然|还真|还是|一下子|起来|下来|里面|上面|这种|其实|所有人|因为|有什么|怎么说|刚才|另外|说到|一会儿|之后|时候|非常|已经|可能|接着|其他|真的|这个时候|要是|正在|包括|感觉|特别|后来|所以说|突然|反而|一个人|一样|东西|基本|继续|之前|开始|比较|加了|做了|用了|到了|听了|看了)$/u.test(
          token,
        ) ||
        (/[\d０-９]/u.test(token) && risky)
      )
        return pick
      const score =
        size(token) + Number(!risky && literalObject(parts, i, token)) * 1.35 -
        Number(passingTime(text, at, token, chapter)) * 1.75 +
        Number(
          /(?:金额|账单|费用|数据|代码|改进|调整|锻炼|方案|计划|同步|订阅|插件|工具|系统|模型|功能|项目|健康|电影|报告|证据|方法|结构|问题|结论|应用|目标)$/u.test(
            token,
          ),
        ) *
          1.2 +
        Number(!!chapter && token.length > 1 && chapter.includes(token)) * 3 +
        Number(parts[i - 1] === '的' && token.length >= 2) * 0.65 +
        Number(i === parts.length - 1 && token.length >= 2) * 0.1 +
        Number(/\d/u.test(word) && !risky) * 1.3
      return score > pick.score ? { i, score } : pick
    },
    { score: 1.5, i: -1 },
  ).i
  if (!risky && !scope && !inlinePrice && !amounts.length && !identifier && !useIntro &&
      !anchored && turn < 0 && text === node.label && (node.compact || node.narratedExcerpt) &&
      /\d/u.test(text) && visiblePanel(node)) {
    const measure = spokenMeasure(node)
    const index = measure && parts.indexOf(measure)
    if (index > 0 && parts.slice(0, index).join('').length === 2) anchor = index
  }
  // A spoken echo keeps both clauses. Stress the repeated value once
  // in place rather than turning the explanation into a second price.
  if (!risky && scope === 'echo' && !identifier && turn < 0) {
    const words = parts.map(w => w.replace(/[，,。！!、；;]+$/u, ''))
    const repeat = words.findLastIndex((word, i) => /^(?:[\d０-９]|[零一二两三四五六七八九十百千].*[元块])/u.test(word)
      && words.indexOf(word) < i)
    if (repeat >= 0) anchor = repeat
  }
  if (anchored) {
    // A handoff is identified by the whole verb, recipient and object.
    // Accenting the object lets a long recipient stay on the previous
    // line. Never change the source span used to qualify the drawing.
    const highlight = span?.accent || handoffAccent(node)
    const end = start + (span ? highlight.length : node.penWord.length)
    const accent = end - highlight.length
    parts.length = 0
    push(text.slice(0, accent))
    parts.push(highlight)
    push(text.slice(end), parts.length)
    bindNames(parts)
    bindOccupations(parts)
    let offset = 0
    anchor = parts.findIndex(part => {
      const match = offset === accent && part === highlight
      offset += part.length
      return match
    })
  }
  if (inlinePrice && !risky && !scope && !featured && !identifier && turn < 0 &&
      !anchored && text === node.label) {
    anchor = detailUnderline(parts, text)
  }
  if (!risky && !anchored && turn < 0 && !amounts.length && !scope && !identifier &&
      !inlinePrice && !useIntro && text === node.label && !node.penKey && !node.image) {
    anchor = breathAccent(text, parts, anchor)
  }
  // Never underline a positive predicate in isolation when the speaker
  // has negated it. Preserve the literal spelling and punctuation, and
  // leave quantities, named illustrations and reversals on their own path.
  if (!quiet && !anchored && turn < 0 && !amounts.length && !scope && !identifier && !inlinePrice)
    anchor = negativePhrase(parts, anchor)
  // A verbatim fragment is not a new topic or proof of its spelling.
  // Emphasize the whole short name, never the generic noun at its end.
  const title = !useIntro && !anchored && !inlinePrice && !amounts.length &&
    !identifier && !node.image && !node.penKey && !node.artSlot && !node.performance &&
    turn < 0 && text === node.label && nameInFragment(text)
  if (title && text.endsWith(title)) {
    anchor = -1
    if (!risky && size(title) <= 8 && size(title) * 28 <= node.w - 76) {
      parts.splice(0, parts.length, text.slice(0, -title.length), title)
      anchor = 1
    }
  }
  // A compact score independently asks for art in its panel column.
  // Use a text-only copy here so the fallback cannot promote hearsay or a
  // withdrawn amount. Keep the published panel and any supplied image intact.
  const subject = uncertain && !node.image ? { ...node, panel: false } : node
  return { node: subject, parent, chapter, parts, anchor, turn, text, featured, amounts, width: size(text),
    ...(measures && { measures }),
    ...(naming && { naming }) }
}

// Fit the complete utterance and a quiet origin line. Leave the ordinary
// panel alone if the name would have to split, shrink or lose context.
function sentencePlate(label, phrase, room, height) {
  if (room < 146 || !phrase.endsWith(label)) return
  const count = Array.from(phrase).length
  for (const lines of [1, 2]) {
    const cells = Math.max(Math.ceil(count / lines), Array.from(label).length)
    const font = Math.min(33, Math.floor(room / (cells * 1.08)), Math.floor((height - 87) / (lines * 1.32)))
    if (font >= 28) return { label, phrase, font, dictated: true, heard: true }
  }
}

// Measure conservatively before selecting a one- or two-line heading.
// The context line is optional. The name is always present in full.
function namePlate(label, intro, width = 400, height = 150, dictated = '', source = '') {
  const room = Math.max(1, width - 60)
  if (dictated && source === intro) return sentencePlate(label, source, room, height)
  const units = Array.from(label).reduce((n, c) => n + (/[a-z0-9]/u.test(c) ? 0.7 : 1.05), 0)
  const single = Math.floor(room / units)
  const lines = single >= 29 || height < 118 ? 1 : 2
  const font = Math.min(46, Math.floor((height - 30) / (1.27 * lines)),
    lines === 1 ? single : Math.floor(room / Math.ceil(units / 2)))
  const lead = Math.min(23, Math.floor(room / (Array.from(intro).length * 1.04)))
  const show = lead >= 18 && 38 + 1.27 * lines * font + 1.35 * lead <= height
  const plate = { label, font, ...(show && { intro, lead }) }
  if (!dictated || !dictated.endsWith(label)) return plate
  // Keep the naming verb in the spoken sentence, without signing an
  // unconfirmed spelling as a headline. Budget for a line break *before*
  // the name. Don't separate a single short name just to fit a badge.
  const body = Math.min(font, 33)
  const leadSize = Math.min(Math.floor(room / (Array.from(intro).length * 1.06)), 26)
  const wrapped = Math.ceil(Array.from(dictated).length * 1.06 * body / room)
  const spare = height - 38 - Math.max(1, wrapped) * 1.32 * body - 1.35 * leadSize
  if (!show || body < 28 || leadSize < 18 || wrapped > 2 || spare < 49 || room < 146)
    return sentencePlate(label, source, room, height)
  return { ...plate, font: body, lead: leadSize, dictated: true, phrase: dictated, heard: true }
}
