// One final, two literal clauses. Parse the speaker, polarity and direct
// object before scoring. No picture inventory or preceding turn is needed.
export const negativeState = /^我并?没(?:有)?(?:犹豫|迟疑|停顿|紧张|着急|慌张?|退缩|开口|说话|笑|坐下|起身|走动)$/u
const lead = /^([我他她])?(直接|立刻|马上|随即|接着|随后|就|便|只|继续|双手|顺手|转身)?(并?没(?:有)?|并未|未曾)?/u
const handling = /^(举起|举着|拿起|拿出|取出|端起|捧起|拿|打开|合上|推开|拉开|掀开|收起|放下|递出|展开|翻开|戴上?)(了|的是)?(.+?)(?:的是([我他她]))?$/u
const fronted = /^把(.+?)(举|拿|端|捧|收|放|打|推|拉|合|翻|展|戴)了?(?:起来|起|下|开|上|好)了?$/u
const location = /^[\p{Script=Han}]{1,3}[上下里中]的/u
const noun = /^(?:[一这那][台部张本支把个只面副])?([\p{Script=Han}]{1,6})$/u
const unsafe = /[不未没想说假如或和与及再]|照片|原件|授权|保密|展示|配图|公开|确认|撤回|例子|比如|打算|计划|准备|可能|其实/u

export function actionClause(text) {
  const [prefix, actor, link, denial] = lead.exec(text)
  const body = text.slice(prefix.length)
  const direct = handling.exec(body)
  const reversed = !direct && fronted.exec(body)
  if (!direct && !reversed) return
  const owner = direct?.[4]
  if (actor && owner) return
  const object = direct ? direct[3] : reversed[1]
  if (unsafe.test(object)) return
  // A location may qualify a rejected alternative, never supply a subject.
  const word = noun.exec(denial ? object.replace(location,'') : object)?.[1]
  if (!word || word.includes('的')) return
  return { text, actor:actor || owner, link, denied:!!denial, word,
    verb:direct ? direct[1] : reversed[2], focused:direct?.[2] === '的是' }
}

export function uncertainAction(text) {
  const match = /^(?:我们?)?(?:不|没(?:有)?|无法|不能|尚未)(?:知道|确认|确定|证实|保证)[，,]\s*([^，,。！？!?；;\n]+)[。！!]?$/u.exec(text)
  return !!match && !!actionClause(match[1].trim())
}

export function actionPair(text) {
  if (text.length > 38 || !/[没未]|而非/u.test(text)) return
  const parts = text.split(/[，,]/u).map(s => s.trim())
  if (parts.length !== 2) return
  const [before, after] = parts
  const second = actionClause(after)
  if (negativeState.test(before) && second && !second.denied)
    return { main:second, setup:true, contextOnly:second.actor && second.actor !== '我' }
  const first = actionClause(before)
  if (!first || first.actor !== '我') return
  if (!first.denied && after.startsWith('而非') && location.test(after.slice(2)))
    return { main:first, contextOnly:true }
  if (!second || first.denied === second.denied) return
  const [main, negative] = first.denied ? [second,first] : [first,second]
  // With no repeated actor, an explicit "V 的是" can resolve the object
  // of the same verb. A bare pause does not establish this relation.
  return { main, other:negative.word, contextOnly:second.actor && second.actor !== first.actor,
    repeatedFocus:main.focused && main.verb === negative.verb }
}
