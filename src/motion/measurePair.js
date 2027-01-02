// Read the two labels in the current published sentence, in source order.
// Delimiters, counters, units and leading zeroes survive. No reconstruction
// from the transcript, no shared currency, sum, ranking or implied direction.
import { measuredValue as value, parallelLabels, pendingFigure } from '../quantityPhrase.js'
import { unreliable, disputed, isQuestion } from '../statementChecks.js'
import { commentary, deniedMotion, reportedSpeech, restrictedSpeech, unavailable } from './utterance.js'
import { artWithheld } from '../pen/intent.js'
import { amountContext } from './amountContext.js'
import { suppressAccent } from './visualAccent.js'

const uncertain = /[?？±+＋−－—~～…<>＜＞≤≥负不没未约几余]|至少|至多|以上|以内|以下|左右|超过|上限|下限|最多|极限|预期|估算|近\d|超\d|[多半]价|合计|共计|总计|多[元块人天米]|[从到至或比]\s*\d|改为|降到|增加|减少|从前|原价|(?:上|下)涨|(?:更|调)低|区间|范围|一共|(?:小|大)于|或者|还是|[“”「」『』"～–-]/u

const clean = text => !uncertain.test(text) && !unreliable.test(text) && !disputed.test(text) &&
  !isQuestion(text) && !restrictedSpeech(text) && !reportedSpeech(text) && !commentary(text, true) &&
  !deniedMotion(text) && !suppressAccent(text)
const weight = s => Array.from(s).reduce((n, c) => n + (/^[ -~]$/u.test(c) ? .7 : 1), 0)

function readCell(s) {
  const m = value.exec(s)
  if (!m || /[%％]/u.test(m[3]) && Number(m[1]) > 100) return
  const before = s.slice(0, m.index)
  const after = s.slice(m.index + m[0].length)
  if (/[\d０-９%％.．万亿¥￥$]/u.test(before + after) || /^[到至多左右余~～或半]/u.test(after) ||
      /[一二三四五六七八九十两百千](?:元|块|辆|米|天|人|次|小时|分钟|秒|家)/u.test(before + after)) return
  const name = (before + after).replace(/[。\s！，,、；;！!：:]/gu, '').replace(/^一[个张套次份辆本台]/u, '').replace(/^的/u, '')
  if (!/\p{L}/u.test(name) || /^(?:和|各|是|为|共|有|的|另|再|还有|每|又|以及|分别是?|价格|一个|另一个|另一)$/u.test(name) ||
      weight(before) > 8 || weight(after) > 12 || weight(before + after) > 15 || m[2].length > 1) return
  return { before, digits: m[1], space: m[2], unit: m[3], after }
}

// A single labelled measure can arrive on a separate card. Give the
// original value and unit the same inline stress on each card, without
// borrowing a neighbour, changing the unit, or making a price heading.
export function spokenMeasure(row) {
  const text = row.label
  if (!/^一[个件台张条盒册本把幅支份双根面套座辆只枚袋]/u.test(text) ||
      !['claim','observation'].includes(row.role) || row.paired || row.generated ||
      row.actorId || row.image || row.penKey || row.annotation || row.sceneLabel ||
      artWithheld(row) || pendingFigure(row) || row.text && row.text !== text ||
      row.detail && row.detail !== text && row.detail.replace(/[。！!]$/u, '') !== text) return
  const cell = readCell(text)
  if (!cell || cell.before.length !== 2 || !/^的\p{Script=Han}{2,11}[。！!]?\s*$/u.test(cell.after) ||
      !clean(text) || amountContext(text)) return
  if (cell.unit === '块' && /^(?:的)?(?:积木|石板|木板|冰|地砖|砖|饼|巧克力|糖|肉|香皂|肥皂)/u.test(cell.after)) return
  return cell.digits + cell.space + cell.unit
}

// A clock or calendar before a pair belongs to the unabridged source.
// It is not a third independent measure. Veto every other surrounding
// numeral, all corrections and unclear values, including in the prefix.
function pairContext(detail, text) {
  if (typeof detail !== 'string' || !detail.includes(text) || !clean(detail)) return false
  const context = detail.replace(text, ' ')
    .replace(/(?<!\d)(?:[01]?\d|2[0-3])(?:[:：][0-5]\d(?:[:：][0-5]\d)?|点(?:[0-5]?\d分(?:[0-5]?\d秒)?)?)(?!\d)/gu,' ')
    .replace(/(?<!\d)(?:\d{4}年)?(?:1[0-2]|0?[1-9])月(?:[12]\d|3[01]|0?[1-9])[日号](?!\d)/gu, ' ')
  return !/[\d０-９¥￥$%％]|[零一二两三四五六七八九十百千万亿](?:元|块|人|天|公里|米|分钟|小时)/u.test(context)
}

export function measurePair(row) {
  const text = row?.text
  if (typeof text !== 'string' || text.length > 56 || !/\d/u.test(text) || /[\n\r]/u.test(text) ||
      !['claim', 'observation'].includes(row.role) || row.actorId || row.sceneLabel || row.mark || row.formula || row.variable ||
      row.listPart || row.ordinal || row.artSlot || row.poster || row.hasNotes || row.generated ||
      row.image || row.feeling || artWithheld(row) || unavailable(row) || pendingFigure(row)) return
  const match = /^([^，,、;；]+[，,、;；])([^，,、;；]+)$/u.exec(text)
  if (!match || amountContext(text) || (row.detail && row.detail !== text && amountContext(row.detail))) return
  if (row.detail && row.detail !== text && !pairContext(row.detail, text)) return
  const shot = row.performance
  // A mention of two labelled objects can also match a printed product.
  // Keep them both if no actual print operation or subpart is present.
  const emptyPrint = shot?.kind === 'print' && !shot.main && shot.inspectIndex == null &&
    !shot.lookup && !shot.flip && !shot.picture && !shot.expected && !shot.priorCount &&
    !shot.changed?.length && !shot.relabelled?.length && !shot.separated && !shot.priorFlip &&
    !/(?:展开|拆开|翻面|正面|背面|印刷|折页|翻页|核对|检查|放大|查看|正反|折叠|裁切)/u.test(text)
  if (shot && ((!emptyPrint && shot.kind !== 'spread') || !row.id || shot.id !== row.id || shot.owner !== row.id ||
      shot.source !== text || shot.phrase !== text || shot.manual || shot.feeling || shot.live ||
      shot.cover || shot.items?.length || shot.action !== 'introduce')) return
  const labels = parallelLabels(text)
  const [a,b] = labels || [readCell(match[1]),readCell(match[2])]
  if (!a || !b || a.unit !== b.unit || !clean(text)) return
  const compactLead = !!labels || [a, b].every(c =>
    /^一[个项份张笔辆台本只次套种家件支盒座双条包]$/u.test(c.before) && /^的\p{L}/u.test(c.after))
  const width = Math.max(...[a,b].map(c =>
    c.digits.length * .66 + c.unit.length * .52 + .22 + (compactLead ? 1.61 : 0)))
  const label = Math.max(...[a,b].map(c => Math.max(weight(c.before), weight(c.after) / 2)))
  // Equal, quieter figures for identifiers and unmarked labels.
  return { cells: [a, b], compactLead, ...(labels && { labelsOnly:true }),
    amountSize: Math.min(labels ? 53 : 78, Math.floor(252 / width)),
    labelSize: Math.min(34, Math.floor(249 / Math.max(1, label))) }
}
