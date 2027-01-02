// Preserve the complete spoken label on the page. Drop a leading quantity
// only when checking the object phrase or looking up its miniature.
const quantity = /^(?:[一二两三四五六七八九十]{1,3}|[1-9]\d?)(?:公斤|千克|个|件|套|把|支|对|台|盏|根|盒|袋|块|包|瓶|顶|份|张|本|双|束|枚|斤|只|条|辆|副|幅|部|卷|颗|棵|箱|盘|杯|碗|米|克)/u
export const purchaseNoun = label => label.replace(quantity, '')

const actorOrAction = /[我你他她它您谁把被没不退找付给买卖换问说按每]|个人|^无(?:需|须|意|法)/u
const grouped = /[又还再才共都和或跟及算]|合计|总价|差价|以上|一下|一笔|订单|收据|账单|发票|小票|块钱|元钱/u
const incomplete = /^(?:到了?|了|这|那|第|下|完|另|几|多少|哪|有|同一)|[了过吧呢啊嘛么吗呀的得着等]$|^[\d零〇一二两三四五六七八九十百千]+$/u

// Bind only a single, public, explicitly purchased object and its stated
// price. Quoted speech, uncertainty, dates, credit and revisions are
// screened upstream. This function cannot select an existing row by price.
export function boughtItem(t, n) {
  if (!n || n.position != null || n.label || n.described) return
  const at = t.indexOf(n.raw)
  if (at < 0) return
  const before = t.slice(0, at).replace(/^(?:我(?:们)?|咱们)?(?:还|又|另外|再)?/u, '')
  const after = t.slice(at + n.raw.length).replace(/[。.!]$/u, '')
  const name = !after
    ? before.match(/^(?:购买|买|购入)了?(.{1,10}?),?(?:花了|花费了?|付了|支付了)$/u)?.[1]
    : /^(?:花了|花费了?|用了?|付了|支付了)$/u.test(before)
      ? after.match(/^(?:购买|买|购入)了?(.{1,10})$/u)?.[1] : null
  if (!name || !/^[\p{Script=Han}A-Za-z0-9]{1,10}$/u.test(name)) return
  const noun = purchaseNoun(name)
  if (!/[\p{Script=Han}A-Za-z]/u.test(noun) || actorOrAction.test(noun) ||
      grouped.test(noun) || incomplete.test(noun)) return
  return name
}
