// A venue may modify an occupation, or an activity may modify a place.
// Word boundaries alone are insufficient: ICU can emit the person or
// place suffix as a separate token. Never promote that modifier by itself.
const occupation = /^(?:员工|主管|会计|经理|(?:副|总)?主任|[\p{Script=Han}]{2,3}[员师]|[\p{Script=Han}]{1,3}者)$/u
const person = /^(?:主持|负责|代言|经纪)人$/u
const suffix = /^(?:[员师者家场馆站院室厂店厅]|人员)$/u
const predicate = /^(?:[的在往将会要把由给被能才从只有是派请招需正都已还没未不]|安排|增加|招聘|雇用|组织|派出|调派|召集|要求|联系|已有|已经|正在|需要|每天|今天|明天|昨天|今年|去年)$/u
const group = /(?:[团社队院局校厂馆所站台司会]|中心|部门|组织)$/u
const modifier = /^(?:刚|曾|亲|直|又|再|早|现|昨|今|前|上|目|还|明确|公开|正式|特意|当时|之前)|[着地声]$/u
const words = typeof Intl.Segmenter === 'function' && new Intl.Segmenter('zh', { granularity: 'word' })

function attached(label, tail) {
  if (!/^\p{Script=Han}/u.test(tail)) return false
  if (!words) return suffix.test(tail[0]) || tail.startsWith('人员')
  const parts = words.segment(tail)
  const first = parts.containing(0).segment
  if (suffix.test(first) || occupation.test(first) || person.test(first)) return true
  // A repeated institutional ending followed by a post is distinct
  // from an unrelated verb or attribute ending in the same character.
  if (tail[0] === label.at(-1) && /^[长员主]$/u.test(tail[1])) return true
  if (first.length > 3 || predicate.test(first)) return false
  const next = parts.containing(first.length)?.segment
  if (next === '人' && person.test(first + next)) return true
  if (/^(?:员|师|者|人员)$/u.test(next)) return true
  // A short intervening speaker can belong to a group without speaking
  // on its behalf. Do not confuse a time or manner adverb with a speaker.
  return next === '说' && first.length === 2 && group.test(label) && !modifier.test(first)
}

// Repeated words may also occur independently in the same public point.
// Only veto when every literal occurrence is a fragment. Do not supply a
// replacement name, match a synonym, or make an unavailable source usable.
export function topicFragment(label, text) {
  if (!label || !text || !/\p{Script=Han}$/u.test(label)) return false
  let i = text.indexOf(label)
  if (i < 0) return false
  do {
    if (!attached(label, text.slice(i + label.length))) return false
    i = text.indexOf(label, i + label.length)
  } while (i >= 0)
  return true
}
