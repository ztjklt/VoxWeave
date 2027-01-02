import { clockInterval } from './engine/spokenValues.js'

// Display boundaries inside the approved caption only. These patterns
// must not create an editable value or supply a unit to another record.
const either = (...patterns) => '(?:' + patterns.map(p => p.source ?? p).join('|') + ')'
const qualifier = /(?:(?:并非|不是|不超过|不到|至少|至多|超过|大约|约)\s*)?/u
const sign = /(?:(?<![\d０-９])(?:零[上下]|[+＋﹢−－﹣±负正-])\s*)?/u
const digits = /(?:[\d０-９]+(?:[,，][\d０-９]{3})*|(?!千[米克])[零〇一二两三四五六七八九十百千万亿]+)(?:[点.．][\d０-９零〇一二三四五六七八九]+)?/u
const signed = sign.source + digits.source

const coin = /[零〇0]?[零〇一二两三四五六七八九\d０-９]\s*/u
const stop = /(?=$|[，,。！!？?；;、])/u
const cents = coin.source + '(?:[角毛](?:' + coin.source + '(?:分|' + stop.source + '))?|分)'
const currency = /[万亿]?(?:[美欧港日]?元(?!件|素|音|组|旦|数据|宇宙)|英镑|美分|块钱?(?![砖石地板田冰布糖蛋木]))/u
const money = currency.source + '(?:\\s*' + either(cents, '(?<=块)' + coin.source + stop.source) + ')?'
const physical = /个百分点|摄氏度|华氏度|°[cCfF]|[℃℉%％‰]|平方公里|平方米|立方米|千米|公里|厘米|毫米|米(?!饭|粉)|千瓦时|千瓦|千克|公斤|毫克|克(?!制|服)|吨|毫升|升(?!温|级)|小时|分钟|毫秒|秒钟?|度|(?:[mkc]m|[mk]g|m[lL]|ms|kWh?|[kMG]?Hz|[kKmMgGtT]i?[bB])(?![a-zA-Z])/u
const count = /[万亿]?(?:人次|个人|人(?!民|工|生)|台|张|本|份|辆|个|家|条|场|件|项|次|页|套|名|位|只|箱|分(?!钟|之)|公顷|亩)/u
const rate = /(?:\s*(?:[／/每]\s*(?:小时|分钟|公里|人次|人|份|次|件|天|月|年|秒|千克|米)|[／/]\s*(?:km|kg|min|ms|[hsm])(?![a-zA-Z])))?/u

// A single 一 with a classifier can be an article. Leave those words to
// the existing caption segmenter unless there is an explicit scale.
const value = either(
  sign.source + '\\p{Sc}\\s*' + digits.source + '(?:\\s*' + money + ')?',
  signed + '\\s*' + either(money, physical, /[角毛分]钱/u),
  '(?!一\\s*' + count.source + ')' + signed + '\\s*' + count.source,
) + rate.source

// A range is one literal run, not two independently confirmed readings.
// A verb between endpoints (such as 上升到) keeps the normal word breaks.
const unit = either(currency, physical, count, /年|月|日|天|时|点/u)
const endpoint = signed + '(?:\\s*' + unit + ')?'
const bare = sign.source + /[\d０-９]+(?:[.．][\d０-９]+)?/u.source
const spokenClock = /(?:[01]?\d|2[0-3]|[零〇一二两三四五六七八九十]{1,3})[时点](?:半|[0-5]?\d分?|[零〇一二两三四五六七八九十]{1,3}分)?/u
const range = either(
  spokenClock.source + '\\s*(?:至|到|[-–—～~])\\s*' + spokenClock.source + '(?![\\d零〇一二两三四五六七八九十])',
  '(?<![\\d０-９]-)' + endpoint + '\\s*(?:至|到|[-–—～~])\\s*' + signed + '\\s*' + unit,
  bare + '\\s*(?:至|到|[–—～~])\\s*' + bare,
) + rate.source
export const captionMeasurement = new RegExp('(?<![a-zA-Z\\d０-９])' + qualifier.source + either(clockInterval, range, value), 'u')
const completeMeasurement = new RegExp('^' + captionMeasurement.source + '$', 'u')
const unitOnly = new RegExp('^' + either(physical) + '$', 'u')

export function isCaptionAmount(word) {
  if (unitOnly.test(word)) return false
  return /[\d０-９]|[零一二两三四五六七八九十百千万亿]+(?:多块|块|元|个|人|天|次|小时|分钟|度|米|岁|年)/u.test(word) ||
    completeMeasurement.test(word)
}
