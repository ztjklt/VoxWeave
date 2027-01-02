// The amount on a label may be set apart from its sentence. Clauses
// about the same value, a replacement or a part of a total cannot become
// independent entries. Always retain the original published wording.
import { changeVerb, clockInterval } from '../engine/spokenValues.js'

const figures = /[\d０-９]+(?:[.．]\d+)?|[零〇一二两三四五六七八九十百千万亿]+(?:点[零〇一二三四五六七八九]+)?(?=\s*(?:元|块|人|天|米|秒|小时|分钟|克|次|升))/gu
const aside = /[（(“"「『《][^）)”"」』》\n]*?(?:[\d０-９]|[零一二两三四五六七八九十百千]+(?:元|块))[^）)”"」』》\n]*[）)”"」』》]/u
const dependent = /原价|原先|原来|先前|现价|旧价|折后|折扣|优惠|便宜|找零|减免|合计|共计|总计|一共|其中|价差|差价|差额|改[为成到]|变[为成]|降[至到]|升[至到]|从前|改口|作废|亏损|盈利|盈余/u
const repeated = /^(?:也就是说|换句话说|意思是|也就是|就是说|再说一遍|重复一次|即(?=\s*[\d０-９])|that is\b|i mean\b)/iu
const rate = /(?:元|块钱?)\s*(?:起(?:步|售|价)?|每)|每(?:个?人|小时|天|月|年|单|份|张|件|次|公里)|最[低高](?:价|收费|费用|金额|售价)/u
const parts = /(?:元|块钱?)\s*(?:[零〇一二两三四五六七八九\d０-９]{1,3}\s*[角毛分]|[／/])|块[零〇一二两三四五六七八九\d０-９](?:[，,。！!；;、]|$)/u
const interval = /[\d０-９][%％年天时分秒月点]?\s*(?:至|到|[–—~～])\s*[\d０-９]/u
const clocks = new RegExp(clockInterval, 'gu')
const endPrice = /[\d０-９零〇一二两三四五六七八九十百千万亿]+(?:[点.．][\d０-９零〇一二三四五六七八九]+)?(?:元|块钱?)$/u

export function amountContext(text) {
  if (typeof text !== 'string' || !/[\d０-９]|[元块]/u.test(text)) return
  if (parts.test(text) || aside.test(text) || (/[元块]/u.test(text) && rate.test(text))) return 'qualified'
  if (interval.test(text) || clockInterval.test(text)) return 'range'
  const runs = text.match(figures)
  if (!runs || runs.length < 2) return
  if (dependent.test(text) || changeVerb.test(text)) return 'qualified'
  const clauses = text.replace(/[。!！.]+$/u, '').split(/[，,、;；]/u)
  if (clauses.length !== 2) return
  const [first, last] = clauses.map(s => s.trim())
  // Price equality is not object identity. A different name, colour,
  // transaction number or time keeps its own slot even at the same price.
  const tail = last.replace(repeated, '').trim()
  if (first === tail) return 'echo'
  if (first.endsWith(tail) && !/[\d０-９.．点+-]$/u.test(first.slice(0, -tail.length)) &&
      tail && tail.startsWith(runs.at(-1))) return 'echo'
  if (tail !== last) return 'qualified'
  // Two different readings in exactly the same labelled price slot are
  // a conflict. Neither has been confirmed as a correction here.
  if (endPrice.test(first) && endPrice.test(tail) &&
      first.replace(endPrice, '') === tail.replace(endPrice, '')) return 'qualified'
}

// A date range may precede a separate, valid measurement. Only prevent
// an isolated endpoint of the range from taking the stress.
export function rangeEndpoint(text, at, word) {
  if (!/[\d０-９]/u.test(word)) return false
  for (const m of text.matchAll(clocks)) {
    if (at < m.index + m[0].length && at + word.length > m.index) return true
  }
  return (
    /[\d０-９][%％年天时分秒月点]?\s*(?:至|到|[–—~～])\s*$/u.test(text.slice(0, at)) ||
    /^[%％年天时分秒月点]?\s*(?:至|到|[–—~～])\s*[\d０-９]/u.test(text.slice(at + word.length))
  )
}
