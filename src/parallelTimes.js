import { disavowedTurn, introducedScope } from './engine/evidence.js'
import { reportPending } from './reportPolicy.js'

// Only an intact, short timetable from a single final. A day of the week
// cannot order an hour, and two names for the morning are not two slots.
const slots = new Map()
function scale(groups) {
  groups.forEach((group, index) => {
    for (const word of group.split(' ')) slots.set(word, { groups, index })
  })
}
scale(['清晨 早晨 早上 上午', '中午 正午', '下午 午后', '傍晚 黄昏', '晚上 晚间 夜里 夜间'])
scale(['前天', '昨天 昨日', '今天 今日', '明天 明日', '后天'])
scale(Array.from('一二三四五六日', day =>
  '周' + day + ' 星期' + day + ' 礼拜' + day + (day === '日' ? ' 周天 星期天 礼拜天' : '')))

// A time prefix alone also fits names, venues, amounts and instructions.
// Require *two* independent event predicates with no actor or object tail.
const session = /^(?:开[工业会课学班场幕赛馆门演讲市]|[散清收进入离退]场|闭[幕馆会市]|关门|散会|[上下][班课]|[动收完复]工|开始|结束|休息|放假|布展|撤展|彩排|排练|演出|比赛|训练)$/u
const travel = /^(?:启[程航]|出[发行海港站]|进[港站]|到[达站港]|抵达|试[飞航]|返[回程航工校]|回程|集合|集结|出勤|[进发送备取补交]货)$/u
const activity = /^(?:报[到名]|排队|签[到退]|预[备习演赛]|准备|备[课考]|复[习课盘赛]|[授讲听]课|学习|培训|考试|练习|研讨|讨论|沟通|交流|会谈|座谈|协商|总结|汇报|公布|发布|公示)$/u

function event(part) {
  const match = /^([\p{Script=Han}]{2,3})([\p{Script=Han}]{2})$/u.exec(part.trim())
  if (!match) return
  const [, when, what] = match
  const slot = slots.get(when)
  if (slot && (session.test(what) || travel.test(what) || activity.test(what)))
    return { ...slot, what }
}

export function parallelTimes(line, record, records, ref) {
  if (line.length < 9 || line.length > 15) return false
  const parts = line.split(/[，,]/u)
  if (parts.length !== 2) return false
  const first = event(parts[0])
  const next = first && event(parts[1])
  if (!next || first.groups !== next.groups || first.index >= next.index || first.what === next.what) return false

  // Do not extend an existing excerpt across a review flag, a quotation or
  // a correction. No neighbouring text is ever copied into the candidate.
  if (reportPending(record) || record.verifiedShort || record.redacted || record.noRecord || record.revoked ||
      record.public === false || record.visible === false || record.needsReview || record.imported || record.typed ||
      record.kind === 'withdraw' || record.kind === 'draft' || record.event === 'withdraw' || record.event === 'draft')
    return false
  if (records && Number.isSafeInteger(ref)) {
    if (introducedScope(records, ref) || disavowedTurn(records, ref)) return false
    const previous = records[ref - 1]
    const after = records[ref + 1]
    if (!reportPending(previous) && previous.speaker === record.speaker &&
        /(?:错误|反面)的?(?:例子|示例|示范|案例)[。！:：\s]*$/u.test(previous.text)) return false
    if (!reportPending(after) && after.speaker === record.speaker &&
        /^(?:我)?(?:刚才|刚刚|上一句|前一句)(?:我)?(?:口误|说错|说反|记错|不对)了?(?:[，,。！!：:\s]|$)/u.test(after.text))
      return false
  }
  return true
}
