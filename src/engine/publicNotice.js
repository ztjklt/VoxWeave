import { hiddenSpeech } from '../speechRelations.js'
import { fieldTextLimits } from '../live.js'
import { openSpokenQuestion } from './surveyNotes.js'

const participationTime = /^(?:(?:这些?)?(?:就是|是))?(?:法律规定里面|法律规定中|法律规定的|法规规定的)?公众参与的?(?:时间点|时间节点|时点|节点)[。！!]?$/u
const time = '(?:在|到了?)?(?:这个|这一|该|此)(?:时间点|时间节点|时点|节点)'
const office = '(?:相关|有关|主管)?部门'
const obligation = '(?:必须要?|应当|需要|须|得)'
const material = '(?:文件|地图|数据)'
const list = material + '(?:(?:[、，,]|以及|[和及与])?' + material + '){2}'
const materials = '(?:[他它其]的?)?(?:相关的?)?' + list
const disclosure = '(?:(?:把|将)' + materials + '(?:公开|公布)|(?:公开|公布)' + materials + ')'
const invitation = '(?:邀请公众(?:去|来)?(?:给出?|提出?|发表)意见|征求公众的?意见)'

// Match both complete utterances. The lead resolves “这个时间点”; only
// literal clauses of the current final are returned as evidence-bearing points.
const notice = new RegExp(
  '^(' + time + '[，,]?' + office + '(?:是)?' + obligation + disclosure + ')' +
  '[，,]?((?:而且|并且|同时|并|还)?(?:也|还)?' + obligation + '?' + invitation + ')' +
  '(?:[，,]?((?:而且|并且|同时|并)?(?:[他它]|部门)?(?:也|还)?(?:一定会|必须|应当|须|会)(?:给予|作出)?(?:反馈|回馈|回应)))?[。！!]?$',
  'u',
)

function publicFinal(row) {
  return row && !hiddenSpeech(row.text) && !row.private && !row.withdrawn && !row.imported && !row.replayed &&
    !row.partial && !row.draft && !row.provisional && !row.verifiedShort && row.final !== false && row.recorded !== false &&
    !row.speakerReview && !row.review && !row.captionCheck && !row.checking && row.kind !== 'withdraw'
}

function seconds(value) {
  if (Number.isFinite(value)) return value
  if (typeof value === 'string' && /^\d{1,3}:(?:[0-5]\d:)?[0-5]\d$/u.test(value))
    return value.split(':').reduce((sum, part) => sum * 60 + Number(part), 0)
  return NaN
}

// The caller supplies adjacent records in speech order, never a search hit.
export function adjacentPublicFinals(row, previous) {
  if (!publicFinal(row) || !publicFinal(previous) || !row.speaker || !String(row.speaker).trim() ||
      row.speaker !== previous.speaker) return false
  if (previous.order != null || row.order != null) {
    if (!Number.isSafeInteger(previous.order) || row.order !== previous.order + 1) return false
  }
  const start = row.beginMs != null ? row.beginMs / 1000 : seconds(row.begin ?? row.at)
  const end = previous.endMs != null ? previous.endMs / 1000 : seconds(previous.end ?? previous.to)
  if (row.beginMs != null || row.begin != null || row.at != null ||
      previous.endMs != null || previous.end != null || previous.to != null) {
    const gap = start - end
    if (!Number.isFinite(gap) || gap < -1 || gap > 3) return false
  }
  return true
}

// Only a forward-looking frame carries over both halves of an announcement.
// A completed question or a report that a rumour was resolved can end there.
export function framedNotice(previous, upstream) {
  if (!adjacentPublicFinals(previous, upstream)) return false
  const last = upstream.text.trim().replace(/[，,。！？!?；;：:\s…]+$/u, '').split(/[，,。！？!?；;]/u).at(-1).trim()
  return openSpokenQuestion(last) ||
    /(?:(?:原话|原文|传闻|传言|谣言|说法)(?:是|如下)|据说|听说|有人说|假设|假如)$/u.test(last) ||
    /(?:^|下面.{0,14}|以下.{0,14}|接下来.{0,14}|举个)(?:错误示范|反面例子|反例)$/u.test(last) ||
    /(?:下面|下一句|接下来|以下).{0,14}(?:未经核实|尚待核实|还没核实|有待核实|传闻|传言|谣言|不可信|是真的吗|对不对)$/u.test(last) ||
    /(?:未经(?:核实|证实)|还没核实)的(?:传闻|传言|消息)$|(?:只是(?:一?个)?)(?:传闻|传言|猜测)$/u.test(last) ||
    /(?:不相信|不同意|否认|怀疑)(?:下面|以下|接下来)(?:这个|这种|的)?(?:说法|消息)$/u.test(last)
}

export function publicNotice(row, previous) {
  if (!adjacentPublicFinals(row, previous) || !participationTime.test(previous.text.trim())) return
  const match = notice.exec(row.text.trim())
  if (!match || !['文件', '地图', '数据'].every(word => match[1].includes(word))) return
  const points = match.slice(1).filter(Boolean)
  if (points.every(point => point.length <= fieldTextLimits.point))
    return { label: '公众参与时间点', points }
}
