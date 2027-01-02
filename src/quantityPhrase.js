// Keep the sign and qualifier inside the same accent as the amount.
// A line break between "不是" or a minus sign and the number reverses
// its meaning for a viewer catching only the last row.
export const quantity =
  /(?:(?:并非|不是|不超过|不到|至少|至多|超过|大约|约)\s*)?(?:(?<!\d)[+＋−－负-]\s*|零下)?[¥￥$]?(?:\d+(?:[.,:]\d+)*|[零一二三四五六七八九十百千万亿两〇]+(?:点[零一二三四五六七八九〇]+)?)(?:\s*[%％万亿])?(?:\s*(?:多?(?:公顷|亩|条|棵|块钱?|美元|欧元|港元|元)|摄氏度|度|个人|人次|分钟|小时|公里|天|人|个|座|场|点|年|月|日|米|秒|页|次|家|岁))?/u

// Preserve a common literal unit when selecting a continuous excerpt.
export const measuredValue = /(\d{1,6}(?:\.\d{1,2})?)(\s*)(万元|美元|欧元|港元|块钱|元(?!素|件|音|数据|旦|宇宙|组)|块(?![砖石地板田冰布糖蛋木]|的?[面肉饼])|公里|千米|厘米|毫米|米(?!饭|粉)|小时|分钟|毫秒|秒|天|人次|人(?!民|工|生)|次|场|张|本|页|家|辆|台|%|％)/u
export function pairedQuantities(line) {
  const clauses = line.split(/[，,、]/u)
  if (clauses.length !== 2) return false
  const unit = measuredValue.exec(clauses[0])?.[3]
  return unit ? unit === measuredValue.exec(clauses[1])?.[3] : !!parallelLabels(line)
}

// Only a veto on accent selection. Never replace a glyph or infer a value.
// All offsets are UTF-16 in the original, unwrapped public phrase. Fold only
// full-width ASCII, which cannot change an offset (unlike normalising a name).
const identifierLead =
  /(?:版本号?|版号|型号|序列号|序号|编号|代号|(?:^|[^a-z])(?:v|ver|version|rev|build|model|id|no)\.?)(?:为|是)?[\s:#_-]*$/iu
const identifierTail = /^\s*(?:版本|版(?!面|图|权)|型(?:号)?|系列|号机)/u
const numericUnit =
  /^\s*(?:[%‰°℃]|美元|欧元|港元|万元|元(?!素|件|音|数据|旦|宇宙|组)|块钱?|摄氏度|度|个人|人次|分钟|小时|公里|千米|厘米|毫米|毫秒|毫升|公斤|千克|公顷|[亩条棵天人个座场点年月日米秒页次家岁张本辆台倍件项斤克吨升箱套份]|(?:[kmgt]?i?b|[kmgt]?hz|kwh?|ms|mm|cm|km|kg|ml|fps)(?![a-z]))/iu

export function identifierFigures(text, detail) {
  const source = detail?.includes(text) ? detail : text
  if (!/[\d０-９]/u.test(text) && !/(?:版本|版号|型号|序列号|序号|编号|代号)/u.test(source)) return
  const line = source.replace(/[！-～]/gu, char => char.normalize('NFKC'))
  const digits = line.matchAll(/\d+(?:\s*[.点]\s*\d+)*|[零〇一二三四五六七八九十]+(?:\s*点\s*[零〇一二三四五六七八九]+)*/gu)
  const models = /(?:版本|型号|编号|机型|款|系列|代号)/u.test(line)
  const blocked = []
  for (const { 0:run, index } of digits) {
    const end = index + run.length
    const before = line.slice(Math.max(0,index - 24), index)
    const after = line.slice(end, end + 20)
    // Explicit units, currency and measured comparisons remain eligible in
    // the same line as a model. A multi-dot sequence is not one decimal.
    const dotted = /[.点].+[.点]/u.test(run)
    const wrapped = /[a-z]$/iu.test(before) && /^[a-z](?![a-z])/iu.test(after)
    if (!dotted && !wrapped && (numericUnit.test(after) || /[¥$]\s*$/u.test(before))) continue
    const attached = /[a-z][_.-]?$/iu.test(before) || /^[_-]?[a-z]/iu.test(after)
    // ASR may insert a space within a code. A foreign word elsewhere in a
    // sentence is insufficient evidence to suppress an independent number.
    const spaced = /(?:^|[^a-zA-Z])(?:[A-Z]{1,5}|[a-z])\s+$/u.test(before) ||
      (models && /\d/u.test(run) && /[a-z]\s+$/iu.test(before))
    const prior = blocked.at(-1)?.[1]
    const gap = prior != null && index - prior <= 12 ? line.slice(prior, index) : ''
    const continuation = /^[_-]$/u.test(gap) || ((models || /[.点]/u.test(run)) &&
      /^(?:[\s、,/]|和|或|及|与|以及|对比)+$/u.test(gap))
    if (dotted || attached || spaced || continuation || identifierLead.test(before) || identifierTail.test(after))
      blocked.push([index, end])
  }
  if (!blocked.length) return
  // A repeated literal excerpt may have more than one location. Never use
  // a separate clear instance to certify the ambiguous one.
  const ranges = []
  for (let at = source.indexOf(text); at >= 0; at = source.indexOf(text, at + 1)) {
    for (const [a,b] of blocked) if (a < at + text.length && b > at) ranges.push([a-at,b-at])
    if (source === text) break
  }
  return (index, word) => ranges.some(([a,b]) => a < index + word.length && b > index)
}

// These are existing local hold flags, never a confidence estimate.
export function pendingFigure(row) {
  return !!(row.unverified || row.review || row.needsReview || row.checking || row.pending)
}

// Some finals label two things with numerals but no unit. Keep the
// repetition, not a guess from a draft. The classifier, value and noun
// must all be present on *both* sides. Never split a list of three.
const counterLabel = /^(一[件组套张笔双项份种辆本把台支对个只座盒家包款条块段枚班袋幅])(\d{1,4}(?:\.\d{1,2})?)(的[\p{Script=Han}a-zA-Z]{1,11}[，,、。！!]?)$/u
export function parallelLabels(text) {
  const parts = text.split(/(?<=[、，,])/u)
  if (parts.length !== 2) return
  const cells = parts.map(part => counterLabel.exec(part))
  if (cells.some(c => !c) || cells[0][1] !== cells[1][1]) return
  return cells.map(([,before,digits,after])=>({ before,digits,after,space:'',unit:'' }))
}
