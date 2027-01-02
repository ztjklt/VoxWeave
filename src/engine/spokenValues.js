// Only convert canonical Mandarin cardinal readings on a comparison copy.
// Reject e.g. 一百二, for which a trailing decade might be implicit.
const digits = '零一二三四五六七八九'
function cardinal(raw) {
  const s = raw.replace(/两(?=[百千])/gu, '二').replace(/^两$/u, '二')
  if (s.length === 1 && digits.includes(s)) return digits.indexOf(s)
  const units = { 千: 1000, 百: 100, 十: 10 }
  let total = 0,
    pending = 0,
    last = 10000
  for (const c of s) {
    if (c === '零') continue
    if (digits.includes(c)) {
      if (pending) return
      pending = digits.indexOf(c)
    } else {
      const unit = units[c]
      if (!unit || unit >= last || (!pending && (total || unit !== 10))) return
      total += (pending || 1) * unit
      pending = 0
      last = unit
    }
  }
  total += pending
  let rendered = '',
    gap = false
  for (const [c, unit] of [...Object.entries(units), ['', 1]]) {
    const value = Math.floor(total / unit) % 10
    if (!value) {
      gap = !!rendered
      continue
    }
    if (gap) rendered += '零'
    gap = false
    if (!(unit === 10 && !rendered && value === 1)) rendered += digits[value]
    rendered += c
  }
  if (rendered === s) return total
}

// Keep the unit the speaker actually said. Different units only match an
// explicit, exact conversion. Decimal multiplication uses integer scales so
// floating point rounding never turns a near miss into a confirmation.
const units = {
  元: ['CNY', 1],
  万元: ['CNY', 10000],
  亿元: ['CNY', 100000000],
  秒: ['s', 1000],
  毫秒: ['s', 1],
  分钟: ['s', 60000],
  小时: ['s', 3600000],
  克: ['g', 1],
  千克: ['g', 1000],
  公斤: ['g', 1000],
  吨: ['g', 1000000],
  毫米: ['mm', 1],
  厘米: ['mm', 10],
  米: ['mm', 1000],
  千米: ['mm', 1000000],
  公里: ['mm', 1000000],
  毫升: ['ml', 1],
  升: ['ml', 1000],
  平方米: ['m2', 1],
  平方公里: ['m2', 1000000],
  人: ['人', 1],
  万人: ['人', 10000],
  人次: ['人次', 1],
  万人次: ['人次', 10000],
}
// A display hint only. Related units need not denote equal quantities.
// Neither a conversion nor permission to edit a value follows from this.
export function sameMeasureFamily(a, b) {
  return Object.hasOwn(units, a) && Object.hasOwn(units, b) && units[a][0] === units[b][0]
}

// For displaying a whole range only. Neither end on its own is a
// quantity, or an invitation to edit a reading in a previous record.
const clock = /(?:[01]?\d|2[0-3])(?:[:：][0-5]\d|[时点](?:半|[0-5]?\d分)?)/u
export const clockInterval = new RegExp('(?<!\\d)' + clock.source + '\\s*(?:至|到|[-–—~～])\\s*' + clock.source + '(?!\\d)', 'u')

function scaled(n, multiplier, precision) {
  const [head, fraction = ''] = n.split('.')
  return BigInt(head + fraction.padEnd(precision, '0')) * BigInt(multiplier)
}
export function convertsExactly(from, to) {
  if (from.literal || to.literal) return false
  const a = units[from.unit],
    b = units[to.unit]
  if (!a || !b || a[0] !== b[0]) return false
  const places = Math.max(...[from, to].map((q) => q.value.split('.')[1]?.length || 0))
  return scaled(from.value, a[1], places) === scaled(to.value, b[1], places)
}

// A search inside a sentence cannot backtrack from 人 to 人次 the way
// an end-anchored amount can. Order the complete vocabulary, including
// counters, before using it in either the chart or the evidence check.
const longestFirst = names => [...new Set(names)].sort((a, b) => b.length - a.length).join('|')
const chartUnits = '分钟|小时|秒|天|公里|千米|米|元|万元|亿元|美元|人|人次|万人|万人次|次|个|件|份|台|家|场|单|辆|吨|千克|公斤|%'.split('|')
export const pairUnitPattern = longestFirst(chartUnits)
const unit = longestFirst([
  ...Object.keys(units), ...chartUnits,
  ...'名|位|套|间|所|项|座|张|本|箱|只|批|组|条|倍|度|％|株|棵|立方米|亩|公顷|毫克|千瓦时|课时'.split('|'),
])
// A veto only. Never use the normalized copy to print a number or to
// grant permission. Invisible format codes can split a run on the wire
// while the audience sees consecutive digits.
export function protectedDigits(text) {
  return typeof text === 'string' && /[\p{N}\p{Cf}\p{Default_Ignorable_Code_Point}]/u.test(text) &&
    /\p{Nd}{5}/u.test(text.normalize('NFKC').replace(/[\s\p{Cf}\p{Default_Ignorable_Code_Point}「」“”‘’]/gu, ''))
}
const number = '([+＋−－负正-]?)([0-9]+(?:\\.[0-9]+)?|[零一二两三四五六七八九十百千]+)'
const amount = new RegExp(number + '\\s*(' + unit + ')?([。.!！\\s]*)$', 'u')
// An unfamiliar counter is eligible only for an exact, presenter-chosen
// match. Never infer its scale, convert it, or borrow an omitted unit.
const localUnit = new RegExp(number + '\\s*([\\p{Script=Han}]|[a-zA-Z]{1,6})([。.!！\\s]*)$', 'u')
const date =
  /(?:\d{4}年(?:\d{1,2}月(?:\d{1,2}[日号])?)?|\d{1,2}月(?:\d{1,2}[日号])?|第?[一二三四1-4]季度|[上下]半年|本季度|[上下]季度|[上本下]周|这周|[上本下]月|去年同期|今年|明年|去年|昨天|昨日|今天|明天)(?:(?:至|到|—|~|～|-)(?:\d{4}年(?:\d{1,2}月)?|\d{1,2}月|\d{1,2}[日号]|第?[一二三四1-4]季度|[上下]半年))?/gu
export const timeOf = (s) => (s.match(date) || []).join('、')
export const noPeriod = (s) => s.replace(date, '')
export const subjectTail =
  /(?:也|的|是|为|共有|有|共计|一共|共|计划|预计|已经|目前|总计|需要|招收|招聘|录取|招生|人数|名额|总数|数量|预算|总金额|金额|总额|目标|产量|库存|订单|销量|采购|投入|交付|安排|投资|新增|增加|完成|达到|提供|售出|售卖|销售|确定|修改|更新|调整|改为|改成|改到|设为|变成|专业|项目|计划数|余额|温度|用量|费用|收入|支出|成本|占比|比例|里程|距离|用时|时长|耗时|重量|面积|长度|增长率|完成率|增长|净额|价格|单价|总价|\s)$/u
export const uncertainNumber =
  /约|大概|大约|将近|至少|至多|不少于|超过|不到|[多几近]|少于|上限|下限|范围|前后|左右|[~～-]/u
export const own = (s) =>
  s
    .trim()
    .replace(
      /^(?:现在|我们|刚才|请|把|将|关于|对|我要|再|这里|更正|修正|纠正|一下|昨天说的|原来的|原先的|前面提到的|说错了|是)+/u,
      '',
    )
export function subjectOf(s) {
  let stem = own(noPeriod(s))
  while (subjectTail.test(stem)) stem = stem.replace(subjectTail, '')
  return stem.trim()
}
export const propertyOf = (s) => s.replace(/(?:的|也|已|已经|为|是|共有|共计|一共|有|共|总计|\s)+/gu, '')
export const propertyOnly = name =>
  name.length >= 2 && !subjectOf(name) && name === propertyOf(name)

export function readAmount(text, manual = false) {
  if (typeof text !== 'string' || !text || text.length > 180) return
  const known = amount.exec(text)
  const m = known || (manual && localUnit.exec(text))
  if (!known && m && (/^\d{5}/u.test(m[2]) ||
      /^(?:年|月|日|号|周|时|点|第|下|多|来|几|余|倍|了|吗|呢|吧|的|万|亿)$/u.test(m[3]))) return
  if (!m || m[2].length > 24) return
  const [, rawSign, digits, rawUnit, trail] = m
  const sign = rawSign ? (/^[+＋正]$/u.test(rawSign) ? '+' : '-') : ''
  const value = /^\d/u.test(digits) ? digits : cardinal(digits)
  if (value === undefined || /^0\d/u.test(digits)) return
  const prefix = text.slice(0, m.index).trim()
  const bare = noPeriod(prefix)
  // Do not parse the high endpoint of a range, a serial number, an
  // unrecognised Mandarin decimal, or multiple measures as one reading.
  if (/[\d+＋−－-]|(?:点|第|万|亿|负|正)$/u.test(bare)) return
  return {
    prefix,
    bare,
    time: timeOf(prefix),
    value: sign + value,
    unit: rawUnit === '％' ? '%' : rawUnit || '',
    trail,
    ...(!known && { literalUnit: true }),
  }
}

export function describeAmount(text, manual = false) {
  return describe(readAmount(text, manual))
}

function describe(amount) {
  if (!amount || (!amount.unit && !amount.literal) || uncertainNumber.test(amount.bare)) return
  const prefix = own(amount.bare)
  const subject = subjectOf(prefix)
  if (subject.length < 2 || subject.length > 32) return
  const attribute = prefix.slice(subject.length)
  return { ...amount, subject, attribute }
}

// Additional utterances are literal replacements only. They are not
// scalars for conversions, totals, chart inference or writer validation.
const spokenClockEnd = new RegExp('(?:' + clockInterval.source + ')$', 'u')
const periodStart = new RegExp('^(?:' + clockInterval.source +
  '|(?:[1-9]|1[0-2])(?:至|到)(?:[1-9]|1[0-2])月)(?=\\p{L})', 'u')
// A day interval is a single literal qualifier, including a shortened
// second endpoint. Do not strip the month and leave the last day as a
// separate number or synthesize a year in the displayed text.
const dayInterval = /^[1-9]\d{3}年\d{1,2}月\d{1,2}[日号](?:至|到|—)(?:(?:[1-9]\d{3}年)?\d{1,2}月)?\d{1,2}[日号](?=\p{L})/u
const periodOf = text => periodStart.exec(text)?.[0] || dayInterval.exec(text)?.[0] || ''
const signedUnit = /([+＋−－负正-]?\d{1,4}(?:\.\d{1,4})?)(°[CF]|℃|℉|块钱)$|([+＋−－负正-]\d{1,4})(分)$/u
const decimalUnit = /([+＋−－负正-]?([零一二两三四五六七八九十百千]+)点[零〇一二三四五六七八九]{1,4})(千克|公斤|毫升|厘米|毫米|千米|公里|平方米|克|吨|升|米)$/u
const moneySign = /[+＋−－负正-]?(\p{Sc})(?:0|[1-9]\d{0,3})(?:\.\d{1,2})?$/u

function readReplacement(text, manual) {
  if (!text || typeof text !== 'string' || text.length > 180) return
  const period = periodOf(text)
  const body = text.slice(period.length).trimEnd().replace(/[。！!]+$/u, '')
  const clock = spokenClockEnd.exec(body)
  const currency = moneySign.exec(body)
  const decimal = decimalUnit.exec(body)
  const q = signedUnit.exec(body)
  const match = clock || currency || decimal || q
  if (!match) {
    if (!period) return readAmount(text, manual)
    const rest = readAmount(text.slice(period.length), manual)
    if (!rest?.unit || rest.time || rest.literalUnit) return
    return { ...rest, prefix: period + rest.prefix, time: period, period }
  }
  const prefix = body.slice(0, match.index)
  if (prefix && (!/^[\p{Script=Han}A-Za-z ]{1,36}$/u.test(prefix) ||
      /(?:零[上下]|[点第万亿负正零一二两三四五六七八九十百千])$/u.test(prefix))) return
  if (decimal && cardinal(decimal[2]) == null) return
  const time = timeOf(prefix)
  if (period && time) return
  const unit = decimal?.[3] || q?.[2] || q?.[4] || ''
  // A leading currency sign and an entire clock window are part of
  // the literal value. Never move the sign or invent a trailing unit.
  const literal = clock ? 'clock' : currency ? currency[1] : decimal ? 'decimal' : 'scale'
  return {
    prefix: period + prefix, bare: noPeriod(prefix), time: period || time, period, literal,
    value: unit ? match[0].slice(0, -unit.length) : match[0],
    unit, trail: text.slice(period.length + body.length),
  }
}

export function correctionClaim(text, manual = false) {
  return describe(readReplacement(text, manual))
}

// A completed action can be corrected retrospectively. Keep 了 in the
// original predicate and on screen. Never strip it from general subjects
// (it can be part of a name), or treat a request for a change as a repair.
const completedAction = /[交发收寄领送买卖订借还运装印写读拍录取捐付花用省赚退改做选填]$/u
// Classifiers in an explicitly named count, never units for charts,
// conversions, or an abbreviated instruction. Require the literal suffix
// in both readings, even when a different classifier could make sense.
const countClassifier = /^[片段章封幅篇层行种根轮道枚卷支部首门款]$/u
const smallCount = /^(?:0|[1-9]\d{0,3})$/u
const unclearOwner = /^(?:[你我他她它这那谁某哪第]|有人|别人|对方|大家|其中|[上下前后本](?:一?个)?(?:次|组|项|笔|条)|[一二两三四五六七八九十]+(?:个|家|位|名|组|队))|[各或和与及谁]|分别|两边|双方|共同|一起|上面|刚才/u
const unclearReading = /[没未不别勿约]|估计|可能|好像|计划|据说|暂定|预计|将要|准备|是否|猜测|推测|原话|假定|传闻|示范|示例|应该|恐怕/u
export const unclearLabel = name => unclearOwner.test(name) || unclearReading.test(name)
export function localRepairForm(c, { input, anonymous, leadRef }) {
  const { name, time, q, old, convert, quote } = input
  if (!c || (c.prefix !== name + '了' && !q.literalUnit) ||
      old || convert || time || c.time || !q.unit || q.unit !== c.unit ||
      q.literal !== c.literal || !smallCount.test(q.value) || !smallCount.test(c.value) ||
      !/^[\p{Script=Han}A-Za-z ]{3,32}$/u.test(name) || propertyOnly(name) ||
      unclearLabel(name)) return false
  const target = q.value + q.unit
  const repair = quote.startsWith(name) && quote.endsWith(target) &&
    /^(?:更正|纠正|修正)(?:为|成|到|至)$/u.test(quote.slice(name.length, -target.length))
  if (q.literalUnit) {
    return !!c.literalUnit && countClassifier.test(q.unit) && /(?:数量|总数|数目)$/u.test(name) &&
      (c.prefix === name + '为' || c.prefix === name + '是') &&
      (repair || (leadRef != null && quote === name + target))
  }
  return !anonymous && !c.literalUnit && repair && completedAction.test(name) &&
    name.slice(0, -1).trim().length >= 2
}

// Do not fill the unit from a neighbour or silently drop a spoken sign.
// Currency symbols and complete clock windows already travel in the value.
export function missingMeasure(c, q) {
  return (!q.unit && !q.literal) ||
    (/^[+＋−－负正-]/u.test(c.value) && !/^[+＋−－负正-]/u.test(q.value))
}

const quantities = new RegExp(
  '(?:[+＋−－负正-]?)\\d+(?:\\.\\d+)?(?:' + unit + '|年|月|日|周|万|亿|亩|公顷)?',
  'gu',
)
export const measures = (s) =>
  s
    .normalize('NFKC')
    .replace(/\s/gu, '')
    .replace(/[−负](?=\d)/gu, '-')
    .replace(/正(?=\d)/gu, '+')
    .match(quantities) || []

// Use this only to identify stale echoes, never to manufacture evidence.
// Text comparisons must preserve decimal points and signs.
export const compact = (s) =>
  String(s || '')
    .normalize('NFKC')
    .replace(/[，,。!！\s]/gu, '')
    .replace(/\.$/u, '')

// Redaction only. A delayed final may concatenate two old readings, even
// though the editor and its evidence checks process one scalar at a time.
export function retiredClause(text, retired) {
  if (!retired.size || typeof text !== 'string') return false
  return text.split(/[，,。！？；!?;\n]/u).some(s => {
    const clause = compact(s)
    if (!clause) return false
    const said = clause.replace(/^(?:我|我们)?(?:刚才|刚刚|之前|前面|先前)(?:说|讲|报|读|提到)的(?:是|为)?[：:]?/u, '')
    if ((said !== clause && retired.has(said)) ||
        (/[为是][+负正-]?\d+(?:\.\d+)?(?:[万亿]?元|%)$/u.test(said) &&
          retired.has(said.replace(/[为是](?=[+负正-]?\d+(?:\.\d+)?(?:[万亿]?元|%)$)/u,
            c => c === '为' ? '是' : '为')))) return true
    return retired.has(clause) ||
      retired.has(clause.replace(/^(?:刚才|之前)?(?:提到|说过|原话|转述|引用|引述)(?:是|为)?[：:]?/u, ''))
  })
}
export function sameFact(a, b) {
  return (
    a?.subject === b?.subject &&
    a.time === b.time &&
    propertyOf(a.attribute) === propertyOf(b.attribute) &&
    a.unit === b.unit
  )
}

// A bare "改成…" may contain both the old and the new amount. Parse
// them on opposite sides of the edit verb before interpreting the owner.
export const changeVerb = /(?:修改|调整|更新|更正|纠正|修正|改|换算|折算|替换|换)(?:一下)?(?:成|为|到|至)|应(?:该)?是/u
// An unfamiliar property may have been read as part of the subject.
// A literal suffix only authorizes offering the complete original as
// a local choice. It must never split the subject for an automatic edit.
export function literalProperty(claim, name) {
  if (!/^\p{L}{2,16}$/u.test(name)) return false
  const prefix = own(claim.bare).replace(/(?:共有|共计|一共|总计|已经|有|是|为|了|共|\s)+$/u, '')
  return prefix.length >= name.length + 2 && prefix.endsWith(name) && prefix.indexOf(name) === prefix.lastIndexOf(name)
}
export const correctionLead =
  /^(?:现在|我们|这里|刚才|刚刚|再|我|要|请|让|来|帮|麻烦)*(?:更正|修正|纠正|改口|说错了)(?:一下)?(?:[，,：:。！!\s]|$)/u
export const prohibited =
  /[?？“”「」]|例如|比如|举例|假使|不改|没改|不调|先别|别改|不对|不要|不必|不该|先不|撤回|作废|算了|暂缓|别动|^(?:可以|请问)|(?:吗|么|呢|吧)[。！!\s]*$/u

export function candidate(clause, lead, literal = false) {
  const verb = changeVerb.exec(clause)
  if (!verb && !lead && !correctionLead.test(clause)) return
  let owner = '',
    old
  const read = literal ? readReplacement : readAmount
  const q = read((verb ? clause.slice(verb.index + verb[0].length) : clause).replace(/了$/u, ''), true)
  if (!q || (!verb && !q.unit && !q.literal) || (verb && q.prefix)) return
  if (verb) {
    const prefix = clause.slice(0, verb.index)
    // Keep a complete column reference intact. The demonstrative
    // followed by 一列 does not specify a previous amount.
    const column = literal && /\p{L}{2}[这那]一列$/u.test(prefix)
    old = column ? undefined : read(prefix, true)
    owner = old ? old.prefix.replace(/(?:从|由)$/u, '') : prefix
  } else owner = q.prefix
  const period = literal ? periodOf(owner) : ''
  const rest = owner.slice(period.length)
  if (period && timeOf(rest)) return
  const time = period || timeOf(rest)
  const name = own(noPeriod(rest)).replace(
    /(?:已经|已|的|请|现在|为|是|也|数值|数字|那个|这个|那项|这一项|\s)+$/u,
    '',
  )
  if (uncertainNumber.test(name) || /[\d+＋−－-]/u.test(name)) return
  const convert = /换算|折算/u.test(verb?.[0])
  if (period || q.literal || old?.literal) {
    if (convert || !name || propertyOnly(name) || q.literalUnit) return
    return { name, time, old, convert, q, quote: clause, named: name }
  }
  return { name, time, old, convert, q, quote: clause }
}
export function fits(c, { name, time, old, convert, q, named }) {
  if (c.literalUnit && (!q.literalUnit || q.unit !== c.unit || convert)) return false
  if (time !== c.time || (old && (old.value !== c.oldValue || (old.unit && old.unit !== c.unit))))
    return false
  if (c.pairedColumn && /[：:]$/u.test(c.bare))
    return !convert && !c.literal && !q.literal && !q.literalUnit && !!q.unit && q.unit === c.unit &&
      (!old || old.unit === c.unit) && name === c.bare.slice(0, -1)
  if (named || c.literal || c.period) {
    return !!named && named === name && !convert && q.literal === c.literal && q.unit === c.unit &&
      (!old || (old.literal === c.literal && old.unit === c.unit)) &&
      own(c.bare).replace(/[是为]$/u, '') === name
  }
  // Dropping an explicit magnitude (e.g. 万 or 亿) can change the reading
  // by orders of magnitude. Leave that conversion for the speaker to verify.
  if (!q.unit && !old?.unit && /^[万亿]/u.test(c.unit)) return false
  if (convert ? !convertsExactly(c, q) : q.unit && q.unit !== c.unit) return false
  if (!name) return true
  if (!name.startsWith(c.subject)) return false
  const attribute = propertyOf(name.slice(c.subject.length))
  const known = propertyOf(c.attribute)
  return (
    !attribute ||
    attribute === known ||
    (attribute.length >= 2 && known.startsWith(attribute) && subjectOf(c.subject + attribute) === c.subject)
  )
}
