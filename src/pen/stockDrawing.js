import { catalogue, plates } from '../inkArt.js'
import { staticIllustrationLabel } from '../fieldIllustrations.js'
import { compactSpeech, unavailable } from '../motion/utterance.js'
import { reportPending } from '../reportPolicy.js'
import { privatePhotoTerm } from '../terms.js'
import { blankDrawing, numericPoint, seriousPoint } from './intent.js'
import { inkSubject, literalTopic, playfulInk } from './library.js'

// A bundled print and its hand-drawn edition share an asset id. This map
// changes the brush, never the selected subject or the source stored on disk.
const editions = new Map()
for (const { id, tags } of catalogue) {
  if (!Object.hasOwn(plates, id) || !inkSubject(id) || playfulInk(id)) continue
  const words = tags.filter(w => w.length >= 2)
  if (words.length) editions.set(plates[id], { id, words })
}

// A print on its own needs explicit automatic provenance. fillPlan removes
// autoPhoto when reserving a slot. Only an automatic photo lookup retains
// the local print while pending. The slot must still match that exact shape.
function automaticPrint(node) {
  if (node.manual || node.manualPhoto || node.automatic === false || node.textOnly ||
      node.candidate || node.approved || node.reviewed || node.visuallyChecked ||
      node.credit || node.source || node.author || node.license || node.provider) return false
  const slot = node.artSlot
  if (slot === undefined) return !node.pendingPrint && node.autoPhoto === true &&
    (node.visual == null || ['image','text','evidence'].includes(node.visual))
  return slot && node.pendingPrint === true && node.autoPhoto === undefined &&
    node.visual === 'art' && node.text === node.label &&
    slot.kind === 'photo' && slot.state === 'pending' &&
    Object.keys(slot).every(k => k === 'state' || k === 'kind' || k === 'wrapAt') &&
    (slot.wrapAt === undefined || (Number.isInteger(slot.wrapAt) && slot.wrapAt > 0 &&
      slot.wrapAt <= 8 && node.label.length > 8 && node.label.length - slot.wrapAt <= 8 &&
      /^[\p{Script=Han}，,。！!]+$/u.test(node.label)))
}

// Veto the unmasked text, before deciding which noun is visible. A normal
// article (一杯咖啡) can introduce an object; amounts and totals stay literal.
const aside = /旁白|画外音|场外音|题外话|插播|插一?句|顺(?:便|带)(?:提一[下句]|一提|说一?[下句])/u
const withheld = /隐私|未公开|非公开|个人信息|涉密|仅(?:限|供)?内部|内部专用|禁止外传|仅自己可见|只留文字/u
const figure = /[\p{N}\p{Sc}%‰壹贰叁肆伍陆柒捌玖拾佰仟萬億]/u
const numeral = '[零〇一二两三四五六七八九十百千万亿]'
const quantity = new RegExp([
  numeral + '{2}',
  '(?:共|总计|合计|累计|库存|数量|编号|单价|差值|总数|金额|价格|负|第)[是为有:]*' + numeral,
  numeral + '(?:分之|点)' + numeral,
  '(?:' + numeral + '|半)(?:分钟|小时|秒|天|年|月|日|周|毫升|升|毫克|克|公斤|千克|斤|吨|公里|[千毫厘]?米|度|倍|成|折|个百分点)',
  '[零〇二两三四五六七八九十百千万亿][个只名位人瓶杯箱盒件套辆台批次份组条张本座袋包单笔家场]',
].join('|'), 'u')
function reserved(text) {
  const s = compactSpeech(text)
  return privatePhotoTerm(text) || withheld.test(s) || aside.test(s) ||
    seriousPoint(text) || numericPoint(s) || figure.test(text) || quantity.test(s)
}

export function stockDrawing(node) {
  const edition = node && editions.get(node.image)
  if (!edition || !node.id || node.kind !== 'note' || node.panel !== true ||
      !['claim','observation','example'].includes(node.role) ||
      reportPending(node) || node.needsReview || node.summaryReview ||
      (node.status != null && node.status !== 'confirmed') ||
      (node.visibility != null && !['public','auto'].includes(node.visibility)) ||
      node.opening || node.banner || node.poster || node.hasNotes || node.mark || node.generated ||
      node.generatedBy || node.listPart || node.formula || node.variable || node.annotation ||
      node.sceneLabel || node.visualLabel || node.actorId || node.performance || node.cover || node.collection ||
      node.aside || node.category === 'aside' || node.feeling || node.mood || node.dictatedName ||
      node.paperQuiet || node.speakerReactions === false ||
      node.penKey || node.paired || node.paperProof || node.paperSober || node.reactions === false ||
      typeof node.label !== 'string' || !node.label || node.label.length > 78 ||
      (node.text !== undefined && node.text !== node.label) ||
      (node.detail != null && typeof node.detail !== 'string') || !automaticPrint(node)) return

  if (blankDrawing(node, node.label) || unavailable({ ...node, text:node.label })) return
  if (reserved(node.label) || node.detail && reserved(node.detail)) return
  const caption = staticIllustrationLabel(node.label, node.detail)
  if (!caption) return
  // Keep the same public subject. Nearby hidden words and titles do not
  // qualify a print for an animated close-up.
  if (edition.words.some(word => caption.includes(word) &&
      literalTopic(edition.id, node.label, word, node.detail))) return edition.id
}
