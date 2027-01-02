// A suffix such as 库, 区 or 室 by itself is not evidence of a physical,
// light-hearted setting. This check can only veto an action illustration.
const remote = /(?:线上|数字|虚拟|仿真|云端?|聊天|语音|网络|网(?=店|校|课|盘))\p{Script=Han}{0,4}(?:店|校|库|间|室|厅|房|馆|课堂|教室|会场|空间)/u
const repository = /(?:数据|知识|信息|文件|资料|代码|图像|素材|模型|文档|资源)\p{Script=Han}{0,2}库(?=[内里中]|$)/u
const incident = /(?:战[地区场]|[灾疫病]区|(?:高危|危险|警戒|封锁|隔离)区|病房|急救|急诊|重症|审讯|庭审|审判|法庭)/u
export const unsuitableSetting = lead => remote.test(lead) || repository.test(lead) || incident.test(lead)

// The caller has already parsed a human subject and still has to consume
// the whole action. A modifier never supplies a participant, place or verb.
const address = /^(?:你们?|您|诸位|大家|大伙儿?|各位|乘客们?|同学们)$/u
const factual = /刚[刚才]?|已[经在]|[昨前]天|正在|曾经|了/u
const delivery = /^(?:一直在?|连忙|一口气|猛地|(?:迅速|快速|飞快|缓慢|轻轻|稳稳|仔细|仔仔细细|利落|熟练|用力|使劲|小心翼翼)地?)$/u
const stance = /^正(?=[站坐蹲]在)/u

export function observedModifier(text, actor, lead) {
  if (!actor || (address.test(actor) && !factual.test(text))) return
  // Leave the full locative for the existing place and medium checks.
  return stance.exec(lead) || delivery.exec(lead)
}

// Remove one completed-action classifier only while looking up an existing
// verb-object pair. The candidate and all later checks keep the exact span,
// with the object, classifier, surface and any recipient in the same order.
const count = /了[一几]?(张(?:便签纸?|便利贴|标签|传单|地图)|份(?:纸质资料|讲义)|[颗枚](?:螺丝|螺钉)|把扳手)(?=[。！.!]?$)/u
const transitive = /(?:贴上?|分发|发放?|摊开|铺开|展开|拧[紧好]?|上|递[过来]?)$/u

export function countedAction(label, lookup, actions) {
  const match = count.exec(label)
  if (!match) return
  const object = match[1].slice(1)
  const stem = label.slice(0, match.index)
  if (!transitive.test(stem)) return
  const phrase = stem + object
  let best
  for (const { id, word } of lookup(phrase)) {
    if (!actions.has(id) || word.length <= object.length || !phrase.endsWith(word)) continue
    if (best && best.width === word.length && best.id !== id) return
    if (!best || best.width < word.length) best = { id, width: word.length }
  }
  if (best) return { id: best.id, word: label.slice(phrase.length - best.width, match.index + match[0].length) }
}
