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
}
function scaled(n, multiplier, precision) {
  const [head, fraction = ''] = n.split('.')
  return BigInt(head + fraction.padEnd(precision, '0')) * BigInt(multiplier)
}
export function convertsExactly(from, to) {
  const a = units[from.unit],
    b = units[to.unit]
  if (!a || !b || a[0] !== b[0]) return false
  const places = Math.max(...[from, to].map((q) => q.value.split('.')[1]?.length || 0))
  return scaled(from.value, a[1], places) === scaled(to.value, b[1], places)
}

const physical = Object.keys(units)
  .sort((a, b) => b.length - a.length)
  .join('|')
const unit =
  physical +
  '|美元|人次|名|位|辆|家|份|件|套|台|间|个|所|项|座|次|天|张|本|箱|只|单|批|组|场|条|倍|度|%|％|株|棵|立方米|亩|公顷|毫克|千瓦时|课时'
const number = '([+＋−－负正-]?)([0-9]+(?:\\.[0-9]+)?|[零一二两三四五六七八九十百千]+)'
const amount = new RegExp(number + '\\s*(' + unit + ')?([。.!！\\s]*)$', 'u')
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

export function readAmount(text) {
  if (typeof text !== 'string' || !text || text.length > 180) return
  const m = amount.exec(text)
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
  }
}

export function describeAmount(text) {
  const amount = readAmount(text)
  if (!amount?.unit || uncertainNumber.test(amount.bare)) return
  const prefix = own(amount.bare)
  const subject = subjectOf(prefix)
  if (subject.length < 2 || subject.length > 32) return
  const attribute = prefix.slice(subject.length)
  return { ...amount, subject, attribute }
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
export const changeVerb = /(?:修改|调整|更新|更正|纠正|修正|改|换算|折算)(?:一下)?(?:成|为|到|至)|应(?:该)?是/u
export const correctionLead =
  /^(?:现在|我们|这里|刚才|再|我|要|请)*(?:更正|修正|纠正|改口|说错了)(?:一下)?(?:[，,：:。！!\s]|$)/u
export const prohibited =
  /[?？“”「」]|例如|比如|举例|假使|不改|没改|不调|先别|别改|不对|不要|不必|不该|先不|撤回|作废|算了|暂缓|别动|^(?:可以|请问)|(?:吗|么|呢|吧)[。！!\s]*$/u

export function candidate(clause, lead) {
  const verb = changeVerb.exec(clause)
  if (!verb && !lead && !correctionLead.test(clause)) return
  let owner = '',
    old
  const q = readAmount((verb ? clause.slice(verb.index + verb[0].length) : clause).replace(/了$/u, ''))
  if (!q || (!verb && !q.unit) || (verb && q.prefix)) return
  if (verb) {
    const prefix = clause.slice(0, verb.index)
    old = readAmount(prefix)
    owner = old ? old.prefix.replace(/(?:从|由)$/u, '') : prefix
  } else owner = q.prefix
  const time = timeOf(owner)
  const name = own(noPeriod(owner)).replace(
    /(?:已经|已|的|请|现在|为|是|也|数值|数字|那个|这个|那项|这一项|\s)+$/u,
    '',
  )
  if (uncertainNumber.test(name) || /[\d+＋−－-]/u.test(name)) return
  const convert = /换算|折算/u.test(verb?.[0])
  return { name, time, old, convert, q, quote: clause }
}
export function fits(c, { name, time, old, convert, q }) {
  if (time !== c.time || (old && (old.value !== c.oldValue || (old.unit && old.unit !== c.unit))))
    return false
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
