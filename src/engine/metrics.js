import { chartTurn, timeComparison, metricsFor, durationPair } from '../live.js'
import { seriesFor } from '../series.js'
import { reportPending, reportText } from '../reportPolicy.js'
import { conditionalClause } from '../captionScope.js'
import { disputed, isQuestion, unreliable } from '../statementChecks.js'
import { pairUnitPattern, protectedDigits } from './spokenValues.js'
import { evidenceScope } from './evidence.js'

// A single literal measure with two endpoints. Never borrow a missing unit
// from another clause or silently interpret an interval as a change.
const amount = '(0|[1-9]\\d{0,5})(\\.\\d{1,2})?'
const unit = '(' + pairUnitPattern + ')'
const unitName = new RegExp('^' + unit + '$', 'u')
const direction =
  '(减少|下降|降低|降|缩短|下跌|增|升|增加|提高|上升|增长|上涨|延长)了?[到至]|变成|变为|调整为|→'
const change = new RegExp(
  '^(.*?)(?:从|由)?' + amount + unit + '(?:' + direction + ')' + amount + unit + '(.*)$',
  'u',
)
const correction = new RegExp(
  '^(?:刚才|这里|最后)?(?:更正|改|修正|调整|修改|纠正)(?:一下)?(?:成|为|到|至|[:,])' + amount + unit + '?$',
  'u',
)
const possibleChange = new RegExp('^[\\p{Script=Han}a-zA-Z]{0,18}' + correction.source.slice(1), 'u')
// This wider match can only withhold a command. To change a chart we
// still require the exact label, both source rows and the spoken unit.
export function pairInstruction(text) {
  return typeof text === 'string' && possibleChange.test(clean(text))
}
export function finalUnit(metric) {
  const spoken = metric.text.match(change)
  if (spoken) return spoken[8]
  const duration = timeComparison(metric.text)
  return (duration && metricsFor(duration)?.[1]?.unit) || metric.mark.unit
}
// A concealed comparison can still veto a guess. Never return its
// amounts, assert it as a fact or use it as the destination of an edit.
export function possiblePairOwner(text) {
  if (typeof text !== 'string' || !text) return
  const line = clean(text)
  const pair = line.match(change)
  if (pair) return { label: subject(pair[1]), unit: pair[8] }
  const duration = timeComparison(line)
  if (duration) return { unit: metricsFor(duration)?.[1]?.unit }
}
// A name may only repeat the complete preceding label. A shared suffix
// or the same number in another subject is never sufficient.
function replacementFor(text, label) {
  return correction.exec(text) || (label && text.startsWith(label) && correction.exec(text.slice(label.length)))
}
const difference = new RegExp(
  '^,(?:仅仅|只|仅|共)?(减少|下降|降低|缩短|增加|上升|提高|增长|延长)了?' +
    amount +
    '(个百分点|' +
    unit +
    ')$',
  'u',
)
const ambiguous =
  /[?？≈~～]|没有|并非|不是|未能|不再|并未|不会|不到|不超过|达不到|不一定|不代表|有误|错误|待定|假定|约|左右|上下|至少|至多|最多|最少|超过|多于|少于|不足|高于|低于|预期|目标|计划|将从|预计|估算|估计|范围|区间|大致|接近|将近|差不多|疑似|假使|以为|我猜|据传|否认|并不|口误|纠正|改成|改为|撤回|或是|作废|弄错|漏算|(?:不|未)(?:正确|准确|真实|属实|有效|成立|算|符合|确定)/u
const namedMeasure =
  /时间|时长|用时|耗时|人[数次]|数量|价格|收入|支出|销售额|金额|费用|成本|总量|距离|次数|里程|比例|比重|占比|率|销量|产量|客流|订单/u
const clean = (s) =>
  s
    .normalize('NFKC')
    .replace(/\s+/gu, '')
    .replace(/[。.！!]+$/u, '')
// A local numeric chart asserts a fact. Check the whole turn before
// extracting a shorter heading, including the source of a split subject.
// A preceding sentence may end with a pivot followed by an explicit
// new subject after a comma. Ignore only that connective, never its
// accompanying qualifier or any earlier clause.
const splitSubject = (s) =>
  s.replace(/(^|[。!;])(?:但是?|然而)(?=[^。!;,:]+[,:][^。!;,:]+$)/u, '$1')
const safe = (s, priorTitle = false) =>
  (!s || (reportText(s) && !protectedDigits(s))) &&
  !evidenceScope(s) &&
  !isQuestion(s) &&
  !disputed.test(s) &&
  !unreliable.test(s) &&
  !ambiguous.test(s) &&
  (!s || (!conditionalClause(priorTitle ? splitSubject(s) : s) && !/比如|例如|举例|假想/u.test(s)))
const ready = (r) =>
  !reportPending(r) &&
  !['draft', 'withdraw'].includes(r.kind) &&
  !['draft', 'withdraw'].includes(r.event) &&
  reportText(r.text) && !protectedDigits(r.text)
const subject = (s) => {
  // Only an unfinished final clause is eligible as the subject of the
  // next turn. A title followed by ':' is also explicit.
  const title = s
    .replace(/[:,]$/u, '')
    .split(/[。!;,:]/u)
    .at(-1)
    .replace(/^(?:我们|他们|大家|我|他|她)(?:的)?/u, '')
    .replace(/^(?:现在|这次|目前|后来|实际|数据显示|可以看到)/u, '')
  if (
    !/^[\p{Script=Han}a-zA-Z]{2,18}$/u.test(title) ||
    /^(?:这个|那个|它们?|这样|这次|这项|分别|平均|数值|结果|数字|数据|总共|一共|其中|指标|时间|之前|原来|现在|后来)$/u.test(
      title,
    ) ||
    /(?:和|以及|还有|或|分别|同时|对比|不是|如果|应该|下降|上升|减少|增长|增加|不|没|约|将|预计|将要|接近|高达|低至|从|由)$/u.test(
      title,
    ) ||
    /和|以及|分别|或者|还是|还有|同时|、/u.test(title)
  )
    return null
  return title
}
function validPair(a, b, u) {
  return (
    Number.isFinite(a) &&
    Number.isFinite(b) &&
    Math.min(a, b) >= 0 &&
    Math.max(a, b) > 0 &&
    Math.max(a, b) < 1000000 &&
    (u !== '%' || Math.max(a, b) <= 100) &&
    unitName.test(u)
  )
}
function agrees(direction, delta) {
  if (/减少|降|缩短|跌/u.test(direction)) return delta < 0
  if (/增|升|涨|提高|延长/u.test(direction)) return delta > 0
  return true
}
function pairResult(label, { a, b, unit, caption }, extra) {
  if (!label || !validPair(a, b, unit)) return null
  if (/(?:用时|时长|耗时|时间)$/u.test(label) && !/^(?:秒|分钟|小时|天)$/u.test(unit)) return null
  const delta = Math.round(b * 100) - Math.round(a * 100)
  const text = caption || '从' + a + unit + (delta < 0 ? '降至' : delta > 0 ? '升至' : '变为') + b + unit
  return {
    label,
    points: [text],
    text,
    mark: { kind: 'pair', a, b, unit },
    deltaLabel: delta
      ? (delta < 0 ? '减少' : '增加') + Math.abs(delta) / 100 + (unit === '%' ? '个百分点' : unit)
      : '无变化',
    ...extra,
  }
}
function parsePair(s) {
  // A trailing stated difference is independently checked. Discard the
  // whole candidate on disagreement, including a second contradictory turn.
  const [line, ...tail] = s.split(/[。!;]/u)
  if (tail.some((t) => /[\d%]|不对|其实|说反|但|改|有误|不是/u.test(t))) return null
  const m = line.match(change)
  if (!m) return null
  const [, prefix, first, fraction = '', u, d, second, decimals = '', v, suffix] = m
  const left = first + fraction,
    right = second + decimals
  const measure =
    u === v
      ? { a: +left, b: +right, unit: u }
      : durationPair({ count: left, unit: u }, { count: right, unit: v })
  if (!measure || /\d|%|负|[+~\-]|不(?:是|会|再|能|应|要|从|由|将|仅|必)|没|并非|尚未/u.test(prefix))
    return null
  const { a, b, unit } = measure
  if (!validPair(a, b, unit) || !agrees(d || '', b - a)) return null
  if (u !== v) measure.caption = '从' + left + u + (a > b ? '降至' : a < b ? '升至' : '变为') + right + v
  if (suffix) {
    const stated = suffix.match(difference)
    if (
      !stated ||
      stated[4] !== (unit === '%' ? '个百分点' : unit) ||
      !agrees(stated[1], b - a) ||
      Math.round(Number(stated[2] + (stated[3] || '')) * 100) !==
        Math.abs(Math.round(b * 100) - Math.round(a * 100))
    )
      return null
  }
  return { prefix, ...measure }
}
function parseDuration(s) {
  const pair = timeComparison(s)
  const metrics = pair && metricsFor(pair)
  if (!metrics) return null
  const [from, to] = metrics
  const measure = durationPair(from, to)
  if (!measure) return null
  const left = from.count + from.unit,
    right = to.count + to.unit
  const before = s.indexOf(from.label),
    i = s.indexOf(left),
    after = s.indexOf(to.label, i + left.length)
  if (
    before < 0 ||
    i < before + from.label.length ||
    after < 0 ||
    !/^[,。;]?$/u.test(s.slice(i + left.length, after))
  )
    return null
  const lead = s.slice(0, before)
  const target = s
    .slice(before + from.label.length, i)
    .replace(/^,?(?:光是|仅仅是|仅仅|单是)?/u, '')
    .replace(/(?:就|只)?(?:需要|得要|得|要|为|是|用了|花了|耗费|只需)$/u, '')
  // A different action in the second half is not a comparison of the
  // same operation. Only a bare duration and the listed particles qualify.
  const end = s
    .slice(after + to.label.length)
    .replace(/^,?(?:只需|只要|仅需|只花了|用了|要|需要|耗时|用时|为|是)?/u, '')
  if (
    !end.startsWith(right) ||
    !/^(?:就够了|就完成了|就行了|就可以了|就好了)?$/u.test(end.slice(right.length))
  )
    return null
  if (lead && target && !/^(?:用时|耗时)$/u.test(target)) return null
  if (/\d|%|[+负\-]/u.test(lead + target)) return null
  return { prefix: lead || target, ...measure, caption: from.label + left + '，' + to.label + right }
}
function percentage(s) {
  const match = s.match(/^(.+?(?:占比|份额|比重|比例|率|进度|完成度))(?:是|为|:)?(\d{1,3}(?:\.\d{1,2})?%)$/u)
  if (!match || !subject(match[1]) || /增|降|升|减|涨|跌|变化|同比|环比|收益率|利率/u.test(match[1]))
    return null
  const pct = seriesFor([match[2]], match[1])
  if (!pct) return null
  return { label: match[1], points: [s], text: s, mark: { kind: 'percent', value: pct.values[0].count } }
}

function revisedEndpoints(original, replacement) {
  const { a, unit } = original.mark
  const count = replacement[1] + (replacement[2] || '')
  const spoken = original.text.match(change)
  if (spoken && spoken[4] === spoken[8]) {
    if (replacement[3] && replacement[3] !== unit) return
    return { a, unit, b: Number(count) }
  }
  const pair = !spoken && timeComparison(original.text)
  const [from, to] = spoken
    ? [{ count: spoken[2] + (spoken[3] || ''), unit: spoken[4] }, { unit: spoken[8] }]
    : (pair && metricsFor(pair)) || []
  // An omitted unit could refer to the last spoken endpoint or to the
  // chart's common scale. Preserve the first spoken duration verbatim.
  if (!from || !to || replacement[3] !== to.unit) return
  const revised = durationPair(from, { count, unit: to.unit })
  if (!revised || revised.unit !== unit || revised.a !== a) return
  const verb = a > revised.b ? '降至' : a < revised.b ? '升至' : '变为'
  const left = from.count + from.unit, right = count + to.unit
  return { ...revised, caption: spoken ? '从' + left + verb + right : from.label + left + '，' + to.label + right }
}

export function fastMetric(row, previousRow, previousMetric, precedingPair) {
  if (!ready(row)) return null
  const s = clean(row.text)
  const adjacent =
    ready(previousRow) &&
    (row.speaker || '') === (previousRow.speaker || '') &&
    (row.order == null || previousRow.order == null || row.order === previousRow.order + 1)
  const replacement = replacementFor(s, previousMetric?.label)
  if (replacement) {
    const old = previousMetric?.mark
    const live = !!(row.sourceId || row.recorded)
    if (!adjacent || old?.kind !== 'pair' ||
        (!replacement[3] && (live || /^[万亿]/u.test(old.unit))) ||
        (live && previousMetric.usesPrevious && !previousMetric.corrected) ||
        [row, previousRow].some(r => r.imported || r.replayed || (r.sourceId && r.revision !== 1)) ||
        (precedingPair?.mark?.kind === 'pair' && precedingPair.mark.unit === old.unit &&
          !s.startsWith(previousMetric.label))) return null
    const prior = clean(previousRow.text)
    // Check the actual endpoints, too. A mark can belong to an earlier
    // version of the caption. A mixed-unit comparison needs both spoken
    // units, so never inherit its internal bar scale as the speaker's unit.
    const original = metricForPoint(previousMetric.label, previousMetric.corrected ? previousMetric.text : prior)
    if (original?.mark?.kind !== 'pair' || original.label !== previousMetric.label ||
        original.text !== previousMetric.text || original.mark.a !== old.a ||
        original.mark.b !== old.b || original.mark.unit !== old.unit) return null
    const revised = revisedEndpoints(original, replacement)
    if (!revised) return null
    if (previousMetric.corrected) {
      const fixed = replacementFor(prior, previousMetric.label)
      if (!fixed || (live && !fixed[3]) || revisedEndpoints(original, fixed)?.b !== old.b) return null
    }
    return pairResult(previousMetric.label, revised, { usesPrevious: true, corrected: true })
  }
  if (!safe(s)) return null
  const list = chartTurn(s)
  if (list)
    return {
      ...list,
      text: list.points.join('，'),
      mark: { kind: 'series', values: seriesFor(list.points, list.label).values },
    }
  const measure = parsePair(s) || parseDuration(s)
  if (!measure) return percentage(s)
  const { prefix } = measure
  if (prefix) return pairResult(subject(prefix), measure)
  if (!adjacent || previousMetric) return null
  const prior = previousRow.text.normalize('NFKC').replace(/\s+/gu, '')
  if (!safe(prior, true) || /[。!;]$/u.test(prior) || /(?:[、和]|以及|还有|或者|分别).{1,15}$/u.test(prior))
    return null
  const measures = prior
    .split(/[。!;]/u)
    .at(-1)
    .split(/[:,]/u)
    .filter((t) => namedMeasure.test(t))
  if (measures.length !== 1) return null
  const label = subject(prior)
  if (!label || !namedMeasure.test(label)) return null
  return pairResult(label, measure, { usesPrevious: true })
}

// Projected titles and notes have already passed the graph's evidence gate.
// Re-parse their literal contents so stale marks cannot survive a correction.
export function metricForPoint(label, text) {
  if (!text || !safe(label || '') || !safe(text)) return null
  const s = clean(text)
  const list = chartTurn(label + ':' + s)
  if (list) return { mark: { kind: 'series', values: seriesFor(list.points, list.label).values } }
  const measure = parsePair(s) || parseDuration(s)
  if (measure) {
    const { prefix } = measure
    const owner = prefix ? subject(prefix) : label
    if (prefix && label && owner !== clean(label)) return null
    return pairResult(owner, measure)
  }
  const share = percentage(s)
  if (share) return !label || share.label === clean(label) ? share : null
  return typeof label === 'string' && /^\d{1,3}(?:\.\d{1,2})?%$/u.test(s) ? percentage(label + s) : null
}
