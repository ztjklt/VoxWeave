import { isFigurative } from './assetVectors.js'
import { disputed, isQuestion, unreliable } from './statementChecks.js'

// Only the visible utterance can establish a change. Titles resolve a short
// elliptical predicate ("已经补种了七百亩"), never its tense or certainty.
const water = /河冲|河涌|河汊|河道|河流|小河|水道|潮沟|水系/u
const coast = /湿地|滩涂|潮滩|岸地|红树/u
const builtSite = /停车场|广场|厂房|工地|道路|公路|仓库|商场|操场/u
const neighbouringSite = new RegExp(
  `(?:湿地|滩涂|潮滩|岸地)(?:的)?(?:旁边?|附近|周边|边上|对面|外面?)的?(?:${builtSite.source})`,
  'u',
)
const trees = /树林|森林|林地|林木|山林|林子|竹林|树木|古树|老树|行道树|大树|棵树|树苗/u
const town =
  /老街|旧街|街区|老城|旧城|古城|古镇|老镇|老巷|古街|老房|老屋|老宅|古宅|古建|老建筑|历史(?:文化区|建筑)|骑楼|拆迁/u
const building = /房子|房屋|民居|纪念馆|图书馆/u
const figurative =
  /比喻|比作|譬如|虚构|文字里|故事中|小说里|如同|仿佛|好似|像.{0,18}(?:一样|一般|似的)|(?:钢筋|水泥|钢铁|知识|信息|数字|数据|代码|网络|思想|心灵|梦想|黑暗|随机|蚂蚁)(?:的)?(?:森林|树林|湿地)|森林法则|树形结构|树状图|决策树|技能树|科技树|目录树|二叉树|知识树|搜索树/u
const cut = /砍|伐倒|补植|补种|栽种|复种|造林|植树/u
const fill = /填埋|填平|填掉|填(?:了|过)?$|淤塞|清淤|疏浚/u
const demolish = /拆除|拆掉|拆毁|拆了|拆光|拆完|修缮|翻修/u

function target(line, parent) {
  const river = water.test(line)
  const mangrove = /红树/u.test(line)
  const wood = trees.test(line) || /树(?:都|已经|给|被|还在|砍了)|片林/u.test(line)
  const shore = coast.test(line) || river
  const city = town.test(line) || (parent?.subject === 'town' && building.test(line))
  const woodland = { subject: 'grove', impact: 'trees' }
  const street = { subject: 'town', impact: 'site' }
  if (city && demolish.test(line)) return street
  if (!river && !mangrove && !wood && neighbouringSite.test(line)) return null
  if (
    shore ||
    (wood && !/树林|森林|林地|山林|林子|竹林|古树|老树/u.test(line) && parent?.subject === 'wetland')
  ) {
    // "河道两岸的红树" describes the trees, not a changed watercourse.
    const both =
      river && (mangrove || wood) && (/[和与及、]/u.test(line) || (cut.test(line) && fill.test(line)))
    let impact = 'site'
    // ASR can append the next noun before its own verb arrives.
    if (river && /(?:河涌|河冲|水道|河道)(?:都|也|会|将|原地)*保留(?:两岸|岸边)/u.test(line)) impact = 'water'
    else if (both) impact = 'both'
    else if (river && fill.test(line)) impact = 'water'
    else if (mangrove || wood || cut.test(line)) impact = 'trees'
    else if (river) impact = 'water'
    return { subject: 'wetland', impact }
  }
  if (wood) return woodland
  if (city) return street
  if (!parent) return null
  if (
    parent.subject === 'wetland' &&
    /已经?把(?:这|那)(?:个地方|片地|一带)(?:大概|基本|完全|全部)?(?:推平|铲平)/u.test(line)
  )
    return { subject: 'wetland', impact: 'site' }
  if (!elliptical.test(line)) return null
  if (cut.test(line)) return parent.subject === 'town' ? null : { ...parent, impact: 'trees' }
  if (fill.test(line)) return parent.subject === 'wetland' ? { ...parent, impact: 'water' } : null
  if (demolish.test(line) && parent.subject !== 'town') return null
  return parent
}

const elliptical =
  /^(?:这里|那里|这片地|它们?|这几条|这几棵|我们|部门|当地|后来|目前|到现在|现在|如今|今天|这次)?(?:也|都|又|还|就会?|基本|已经?|正在|开始|被|给|遭到|全部|完全|终于|承诺|答应|计划|准备|口头|原地)*(?:推平|填埋|填平|砍|拆|损毁|受损|修缮|翻修|修复|修好|补植|补种|恢复|复绿|重建|保留|保护|还活着|还在|完好)/u
const withdrawal =
  /更正|改口|口误|说错|说反|不对(?:[的了,。!]|$)|撤回|撤销|收回|作废|有误|不准确|不属实|不实|谣言|谣传|误传|辟谣|是假|并非事实|没有这回事|假的|误会|反过来/u
// These introductions can govern an entire list, even across ASR stops.
const frame =
  /假如|假设|假定|设想|想象|如果|倘若|要是|万一|一旦|即使|即便|前提是|为前提|以为|听(?:朋友|同事|当地人|人)?说|据说|据称|据传(?!感)|(?:有人|居民|村民|市民|专家|部门|媒体|对方|网上|大家|他们?|她们?)(?:说|称|表示|认为|指出)|传出消息|传言|传闻|传说|号称|声称|转述|说法|否认|没(?:有)?说|提个问题/u
const doubt =
  /未|没|不|并非|绝非|并无|拒绝|禁止|避免|防止|暂停|暂缓|阻止|停止|取消|别(?:再|把|让|去|砍|拆)|存疑|怀疑|质疑|争议|的话|尚待|待核|是否|有没有|能否|会不会/u
const question = /问的是|谁说|怎么|为什么|为何|什么时候|何时|哪一年|多少|[?]|[吗么呢吧][啊呀。!]*$/u
const disputedClaim =
  /有争议|有待(?:核实|确认|查证|证实)|(?:没有|未|无法)(?:得到)?(?:证实|证据)|不能确定|还不确定|并非如此|不一定|并非这样|说法.{0,12}(?:有问题|存疑|错误)|无从查证|(?:只是|仅是|当作|这是|这是个|纯属|不过是).{0,10}(?:假设|传闻|设想|猜测|举例|计划|提议|愿望|比方)|讨论.{0,6}传闻/u
const uncertainHarm =
  /可能|或许|也许|恐怕|担心|害怕|面临|风险|威胁|或将|(?:会|快|要|将)被|需要?拆迁|会砍|会拆|会毁/u
const proposal =
  /承诺|答应|计划|拟定|拟将|拟于|准备|建议|提议|打算|讨论|商量|方案|规划|希望|想要|应该|应当|要求|争取|考虑|同意|决定|将|以后|未来|后续|下一步|预计|预期|目标|要把|要拆|要砍|要补种|要恢复|需要|必须|务必|请|最好|等到|明年|明天|来年|下(?:个?月|周)|再?过[一两二三几](?:年|天|个月)|到时候/u
const damage =
  /填埋|填平|填掉|填(?=了?$)|推平|铲平|砍(?:伐|掉|光|倒|完|去)?|伐倒|拆(?:迁|除|毁|掉|光|完)?|破坏|受损|损毁|毁坏|毁掉|冲毁|损坏|夷为平地|失去|没了/u
const restore = /修复|修缮|修好|翻修|修葺|重建|复绿|恢复|复原|补植|补种|补栽|重新种|重新栽|疏浚|清淤/u
const workDuration =
  /^(?:工作|工程)?(?:已经?)?了?[\d一二两三四五六七八九十百几半]+个?多?(?:小时|天|星期|周|月|年)(?:了|多|左右)?(?:$|(?:今天)?才?刚)/u
const standardsLead = /(?:^|承诺的?|答应的?|念一下|读一下|宣读|下面是)验收标准(?:是|如下)?$/u
const retained = /保留|保护|保住|留住/u
// A paper record, a reservation or a right to object is not the place
// itself. Use the same object check for live hints and published points.
export function retainsInformation(text) {
  return /保留(?:了|着|下来)?[^,，。;；!?！？]{0,16}(?:意见|异议|证据|文件|档案(?!馆)|资料(?!馆)|记录|纪录|数据|方案|权利|追诉权|追责权|追究权|名称|名字|照片|影像|副本)/u.test(
    text,
  )
}
const survivor =
  /还活着|还(?:可以|行|好|完好)|幸存|仅存|仅剩|剩下|只剩|仍有|留了下来|保住了|保留下来|保留[了着]|还在(?:[呢啊呀的。!]|$)|依然(?:完好|存在)|仍然?(?:存活|完好|在$)/u
const before = /老照片|旧照片|旧照|从前|原本|原来|曾经|原先|过去|当时|早年|那时候|那时|以前|当年/u
const existing = /完好|完整|完好无损|原生态|茂密|郁郁葱葱|枝繁叶茂|绿树成荫|葱郁|保存良好/u
const unrelated =
  /许可证?|手续|证据|预算|经费|费用|审批|申报|赔偿|纠纷|报告|课题|指标|资金|工程款|招标|公告|培训|模拟|演练|模型|示意图|效果图|照片|(?:修复|恢复|重建)了?(?:昔日的|往日的|之前的|原来的)?(?:开放|营业|通行|供电|供水|交通|通车|秩序|生产|活动|数据|信号|网络|正常|项目|设计|方案|能力|计划)/u

// Numbers in ordinary speech can be approximate even when the event is not.
// "大概七百亩" qualifies the area; "大概被砍了" qualifies the event.
function certainty(line, previous) {
  const plain = line
    .replace(/大概(?=有?[\d一二两三四五六七八九十百千几])/gu, '')
    .replace(/已经?大概(?=推平|填平|填埋|铲平)/gu, '已')
    .replace(/(已经?把(?:这|那)(?:个地方|片地|一带))大概(?=推平|铲平)/gu, '$1')
    .replace(/不久前|已经?将/gu, '')
  if (previous === 'blocked' || frame.test(line) || doubt.test(plain)) return 'blocked'
  if (previous === 'risk' || uncertainHarm.test(line)) return 'risk'
  if (previous === 'plan' || proposal.test(plain) || /就会|会保留/u.test(plain) || standardsLead.test(plain))
    return 'plan'
  return unreliable.test(plain) ? 'blocked' : null
}

function evidence(line, target, scope, historical) {
  const result = (signal, phase = null) => ({ ...target, signal, phase })
  const mention = result('mention')
  const harm = damage.exec(line)
  const repair = restore.exec(line)
  if (scope === 'blocked' || unrelated.test(line) || retainsInformation(line)) return mention
  if (harm?.[0] === '填' && (target.impact !== 'water' || !/(?:给|被)填了?$/u.test(line))) return mention
  if (scope === 'risk') return harm || /影响|失去|保护/u.test(line) ? result('risk') : mention
  if (scope === 'plan') return harm || repair || retained.test(line) ? result('plan') : mention

  // Require a verb with evidence of actual work. A bare topic like "修缮"
  // or "河涌填埋" can label a proposal just as easily as an event.
  const action = repair && (!harm || repair.index > harm.index) ? repair : harm
  if (action) {
    const left = line.slice(0, action.index)
    const right = line.slice(action.index + action[0].length)
    const happened = /(?:已经?|遭到?|被|给|确实|彻底|基本上?|全部|大概|严重|几乎|完全|全面|进行了)$/u.test(
      left,
    )
    const done =
      /^(?:工作|工程)?(?:已经?)?(?:了|过(?!程)|完成|完毕|完工|好了?|光了?|掉了?|一空|如初|原貌|成功)/u.test(
        right,
      ) || /(?:修好|砍光|拆掉|砍倒|拆毁|砍掉)$/u.test(action[0])
    const active =
      /(?:(?:^|[^现])在|开始|着手|逐步|逐渐|正在进行|正在做|开始了)$/u.test(left) ||
      /^(?:工作|工程)?(?:已经?|正式)?(?:中|着|开始|启动|正在进行|开工)/u.test(right)
    if (action === repair) {
      if (historical) return mention
      const ongoing = /修复|修缮|翻修|修葺|重建|复绿/u.test(action[0]) && workDuration.test(right)
      if (active || ongoing) return result('fact', 'repairing')
      if (!happened && !done && !/完成了?.{0,8}$/u.test(left)) return mention
      // Replanting trees is evidence of work, not proof of ecological recovery.
      if (/补植|补种|补栽|重新种|重新栽|疏浚|清淤/u.test(action[0])) return result('fact', 'repairing')
      return result('fact', 'restored')
    }
    if (happened || done || active || /受损|夷为平地/u.test(action[0])) return result('fact', 'damaged')
    return mention
  }
  if (survivor.test(line)) return result('survivor')
  if (
    existing.test(line) ||
    (historical && /(?:有|是|长着|种着).{0,10}(?:片|条|栋|棵|株|亩|公顷)/u.test(line)) ||
    /湿地(?:大概|约)?有[\d一二两三四五六七八九十百千多.]+(?:公顷|亩)/u.test(line)
  )
    return result('fact', 'intact')
  return mention
}

// Only carry verb categories across the boundary into the drawing layer.
// In particular, a planting promise cannot attach to a different clause.
function actionFor(line, step) {
  if (step.signal === 'plan') {
    if (/补种|补植|补栽|重新种|重新栽/u.test(line)) return 'plant'
    if (retained.test(line)) return 'keep'
  }
  if (step.phase !== 'damaged') return
  if (step.impact === 'site' && /推平|铲平|夷为平地/u.test(line)) return 'grade'
  if (step.impact === 'trees' && /砍|伐倒/u.test(line)) return 'cut'
  if (step.impact === 'water' && fill.test(line)) return 'fill'
}

// The optional label may contain only a short, complete numeral and unit.
// Do not rescue a numeric suffix from a malformed or mixed ASR number.
const quantityWord =
  /(?<![a-zA-Z\d.,+\-零〇一二两三四五六七八九十百千万亿])(?:大概|大约|约)?(?:[1-9]\d{0,5}|[一二两三四五六七八九十][零〇一二两三四五六七八九十百千万]{0,5})多?[条亩]/gu

function quantityFor(line, { subject, impact, action }) {
  if (subject !== 'wetland' || !['water', 'trees'].includes(impact)) return
  const unit = impact === 'water' ? '条' : '亩'
  const [match, other] = [...line.matchAll(quantityWord)].filter(([word]) => word.endsWith(unit))
  if (!match || other || /([十百千万])\1/u.test(match[0])) return
  const word = match[0]
  const after = line.slice(match.index + word.length)
  if (impact === 'water') {
    if ((action === 'fill' || action === 'keep') && /^(?:河涌|河冲)/u.test(after)) return word
    if (['survey', 'survive'].includes(action) && /^(?:原生态的?)?(?:河涌|河冲)/u.test(after)) return word
    return
  }
  if (/^的?红树/u.test(after)) return word
  const before = line.slice(0, match.index)
  if (
    /^(?:了|左右)?$/u.test(after) &&
    /红树林?(?:都|已经?|给|被|有|共|会|原地)*(?:砍掉?|补种|保留)?了?$/u.test(before)
  )
    return word
}

// “七百亩红树里只砍了一小片” names the size of the forest. It cannot
// supply an affected acreage. Keep the damage but leave the number out.
const partialStand =
  /(?:红树林?|树林?|林地)(?:里|当中|中|之中|有一部分|只(?:有|砍|被))|部分|其中|一小片|少数|局部/u

function survey(line, step) {
  if (
    step.subject !== 'wetland' ||
    !['mention', 'fact'].includes(step.signal) ||
    (step.phase && step.phase !== 'intact') ||
    damage.test(line) ||
    restore.test(line) ||
    unrelated.test(line) ||
    partialStand.test(line)
  )
    return
  if (step.impact === 'water' && !/原生态的?河[涌冲]/u.test(line)) return
  if (step.impact === 'trees' && !/亩的?红树/u.test(line)) return
  if (line.includes(',') && !/^[^\d,]*[1-9]\d{0,2},\d{3}多?亩的?红树/u.test(line)) return
  const quantity = quantityFor(line.replaceAll(',', ''), { ...step, action: 'survey' })
  if (quantity) Object.assign(step, { signal: 'survey', action: 'survey', quantity, phase: null })
}

function normalize(text) {
  return typeof text === 'string' ? text.normalize('NFKC').replace(/\s+/gu, '') : ''
}

function withdrawn(line) {
  return disputed.test(line) || withdrawal.test(line) || disputedClaim.test(line)
}
export function interruptsPreview(text) {
  const line = normalize(text)
  return (
    withdrawn(line) ||
    frame.test(line) ||
    isQuestion(line) ||
    /不|未|没|另一个|存疑|改正|下一个话题|换个话题|下面(?:我们)?(?:再|来)?(?:讲|聊|谈)/u.test(line)
  )
}

const rebuildLead = '承诺重建后'
export function pendingRebuildPromise(text) {
  const line = normalize(text)
  return (
    /(?:承诺|答应)(?:之后|等到?|在)?(?:这[个片]地方|这里|原地)?重建(?:完工?|完成)?(?:之后|以后|后)(?:就会?|会)?[。,]*$/u.test(
      line,
    ) &&
    !interruptsPreview(line) &&
    !/取消|撤销|反悔|待核|可能|存疑|别处|另一/u.test(line)
  )
}
export function withSceneLead(lead, text) {
  // An unfinished conditional promise governs only a directly adjacent
  // planting clause. It must never turn a later completed action into a plan.
  if (
    lead === rebuildLead &&
    (!/^(?:就会?|会|将要?)?补[种植栽]/u.test(text.trim()) ||
      interruptsPreview(text) ||
      /取消|撤销|其他|另|完成了|已经|外地|异地/u.test(text))
  )
    return text
  return (lead || '') + text
}

// Only an unfinished introduction can qualify the next node. Return a
// fixed phrase, never names, numbers or arbitrary text from the speaker.
export function sceneLead(text) {
  const last = normalize(text)
    .replace(/[,。:;!]+$/u, '')
    .split(/[。!?]/u)
    .at(-1)
  // A standalone disclaimer still scopes the next utterance even when
  // it also qualifies as a disputed claim on its own.
  if (/^(?:这|那|以下|接下来)?(?:只是|仅是|是|纯属)(?:一个|个|一种)?(?:假设|设想|猜测|愿望|传闻)$/u.test(last)) return '据说。'
  if (!last || withdrawn(last) || isQuestion(last) || question.test(last)) return ''
  if (pendingRebuildPromise(text)) return rebuildLead
  if (damage.test(last) || restore.test(last) || retained.test(last) || /[“「『"‘《]/u.test(last)) return ''
  if (frame.test(last)) return '据说。'
  if (doubt.test(last)) return ''
  if (standardsLead.test(last)) return '承诺的验收标准。'
  return /(?:承诺|答应|计划|规划|方案|目标)(?:是|如下|包括|有|为)?$/u.test(last) ? '计划。' : ''
}

const correction =
  /(?<=^|[,:;。!])(?:不对|[啊哦噢呃]不|更正(?:一下)?|(?:我)?(?:刚才)?说错了)[,:;。!]*([^,:;。!?]+)(?=[,:;。!]|$)/gu

function deniedDamage(denial) {
  if (
    frame.test(denial) ||
    unreliable.test(denial) ||
    uncertainHarm.test(denial) ||
    unrelated.test(denial) ||
    question.test(denial) ||
    /还有|有些|部分|剩下|其中|是否|是不是|会不会/u.test(denial)
  )
    return null
  const scene = target(denial)
  if (scene?.subject !== 'wetland') return null
  const verb = /(?:没(?:有)?|未曾?)(?:给|被)?(填(?:平|埋|掉)?|砍(?:倒|掉|伐|光)?|推平|铲平)了?$/u.exec(
    denial,
  )?.[1]
  if (!verb) return null
  if (verb.startsWith('填')) return scene.impact === 'water' ? 'water' : null
  if (verb.startsWith('砍'))
    return scene.impact === 'trees' && /红树|树木|林木/u.test(denial) ? 'trees' : null
  return scene.impact === 'site' ? 'site' : null
}

// A late correction in a node is handled locally. Only a leading one can
// retract damage from a preceding node.
export function retractedImpact(text) {
  const line = normalize(text)
  const match = line.matchAll(correction).next().value
  if (match?.index !== 0 || withdrawn(line.slice(match[0].length))) return null
  return deniedDamage(match[1])
}

export function sceneEvidenceSteps(
  text,
  context = '',
  { actions = false, quantities = false, inventory = false } = {},
) {
  const line = normalize(text)
  if (!line) return []
  // Quoted statements may span sentence boundaries, including unfinished ASR.
  const speech = line
    .replace(/怎么说呢[,。]?/gu, '')
    .replace(/[“「『"‘《][^”」』"’》]*[”」』"’》]?/gu, '。')
    .replace(/。(?=还是[^。!?]*\?)/gu, ',')
  const parent = typeof context === 'string' ? target(context) : null
  const steps = []
  let start = 0
  // An unspecified withdrawal still blocks the entire utterance. A named
  // denial replaces just the latest matching loss, never an earlier repair.
  for (const match of speech.matchAll(correction)) {
    const impact = deniedDamage(match[1])
    if (!impact) continue
    const before = speech.slice(start, match.index)
    if (withdrawn(before)) return []
    if (collectSteps(before, parent, steps, actions, quantities, inventory) === 'framed') return []
    const index = steps.findLastIndex(
      (step) => step.subject === 'wetland' && step.phase === 'damaged' && step.impact === impact,
    )
    if (index >= 0) steps.splice(index, 1)
    start = match.index + match[0].length
  }
  if (withdrawn(start ? speech.slice(start) : line)) return []
  collectSteps(speech.slice(start), parent, steps, actions, quantities, inventory)
  return steps
}

// Unpunctuated dictation sometimes puts an entire list in one final.
// Split only at a complete predicate (or survey noun) followed by a
// quantified natural feature, or at an explicit second undertaking.
const countedFeature =
  /(?<=原生态的?河[涌冲]|(?:推平|铲平|填平|填埋|砍掉|砍伐)了?)(?=(?:上面|岸边|两岸)?(?:还|又)?有?(?:大概|大约|约)?[\d零〇一二两三四五六七八九十百千万]+多?(?:条(?:原生态的?)?河[涌冲]|亩的?红树))/u
const nextUndertaking =
  /(?<=保留(?:下来)?)(?=(?:而且|并且|另外|同时)[^,:;。!?]{0,15}(?:答应|承诺|计划|打算))/u
const nextKeptFeature =
  /(?<=原地保留)(?=(?:两岸|岸边)的?[\d一二两三四五六七八九十百千万]+多?亩的?红树(?:林)?(?:也|都|将|会|原地)*保留)/u
const survivingTrees =
  /(?<=河[涌冲]还活着)(?=(?:然后|还有|而且)?(?:两岸|沿岸|岸边)[有的]?(?:大概|大约|约)?[\d一二两三四五六七八九十百千万]+多?亩的?红树)/u
const differentPlace = /另(?:一|外一)(?:个地方|片湿地|处场地|个工地)/u
// Only a directly named wetland or channel can supply the omitted site.
// A noun between the channel and the predicate can change the referent.
const terrainAnchor = new RegExp(
  '^(?:在|这里的|当地的?)?(?:这|那|该)?(?:[\\d一二两三四五六七八九十百千多]+)?(?:片|条|处|段)?' +
    `(?:滨海|沿海|原生态的?)?(?:湿地|潮滩|滩涂|岸地|${water.source})` +
    '(?:(?:也|都|基本上?|已经?|给|被|遭到|完全)*(?:填平|填埋|受损)了?)?$',
  'u',
)
const terrainGrade = /^地势(?:也|都)?已经?(?:被|给)?(?:推平|铲平)了?$/u

function spokenClauses(raw) {
  const parts = raw
    .split(countedFeature)
    .flatMap((part) => part.split(nextUndertaking))
    .flatMap((part) => part.split(nextKeptFeature))
    .flatMap((part) => part.split(survivingTrees))
    .flatMap((part) => part.split(/(?<=(?:填平|填埋)了?)(?=地势)/u))
  if (parts.length === 1) return parts
  if (differentPlace.test(raw) || (builtSite.test(raw) && (damage.test(raw) || neighbouringSite.test(raw))))
    return [''] // An excluded interval still breaks grammatical adjacency.
  // A trailing disclaimer or object can qualify the entire unbroken list.
  // Do not move it past a new boundary and promote its prefix to a fact.
  const scope = certainty(raw, null)
  if (scope === 'blocked' || scope === 'risk' || unrelated.test(raw) || retainsInformation(raw)) return [raw]
  if (scope === 'plan' && certainty(parts[0], null) !== 'plan') return [raw]
  return parts
}

function collectSteps(speech, parent, steps, actions, quantities, inventory) {
  let carried = null
  let adjacent = null
  for (const sentence of speech.match(/[^。!?]+[。!?]*/gu) || []) {
    // A following short predicate may omit its subject, but only one
    // adjacent, unambiguous sentence can supply it.
    let subject = adjacent || parent
    adjacent = null
    if (isFigurative(sentence) || figurative.test(sentence)) continue
    if (/^(?:不过|但是|实际|事实上|后来|现场|我们到现场|现在|如今|目前)/u.test(sentence)) carried = null
    const questionForm = isQuestion(sentence) || question.test(sentence)
    const framed = frame.test(sentence) || carried === 'framed'
    let scope = questionForm || carried === 'framed' ? 'blocked' : carried
    carried = null
    let historical = false
    // Retain the original numeric grouping until after clause boundaries
    // are known. Grouped numbers are not eligible for a display label.
    let previousNumber = false
    const clauses = sentence.split(/[:;。!?]|(?<!\d),|,(?!\d{3})/u).flatMap(spokenClauses)
    for (const [index, raw] of clauses.entries()) {
      const part = raw.replaceAll(',', '')
      const numericFragment = previousNumber && /^\d/u.test(raw)
      previousNumber = /\d$/u.test(raw)
      if (!part) continue
      scope = certainty(part, scope)
      if (/现在|如今|目前|后来|终于|今天/u.test(part)) historical = false
      else historical ||= before.test(part.split(/恢复|复原/u, 1)[0])
      const sameTerrain =
        !scope && terrainGrade.test(part) && index > 0 && terrainAnchor.test(clauses[index - 1])
      const scene = sameTerrain ? { subject: 'wetland', impact: 'site' } : target(part, subject)
      if (!scene) {
        if (neighbouringSite.test(part)) subject = adjacent = null
        continue
      }
      subject = scene
      const step = evidence(part, scene, scope, historical)
      if (actions) {
        const action = actionFor(part, step)
        if (action) step.action = action
        if (quantities && (
          (action === 'fill' && /基本上?(?:都|已经?|给|被|遭到)*填/u.test(part)) ||
          (action === 'cut' && /基本上?(?:都|已经?|给|被|遭到)*(?:砍|伐倒)/u.test(part))
        )) {
          step.extent = '基本'
        }
        if (quantities && action === 'grade' && /(?:大概|基本上?)(?:已经?|给|被)*(?:推平|铲平)/u.test(part)) {
          step.extent = '大致'
        }
        if (action && quantities && step.impact === 'trees' && partialStand.test(part)) {
          step.subset = /红树/u.test(part) ? 'mangrove' : 'trees'
        } else if (action && quantities && raw === part && !numericFragment) {
          const quantity = quantityFor(part, step)
          if (quantity) step.quantity = quantity
        }
        // Do not attach a whole stand's acreage to its surviving subset.
        // Require the intact predicate directly after the measured noun.
        if (
          step.signal === 'survivor' &&
          quantities &&
          raw === part &&
          !numericFragment &&
          !partialStand.test(part) &&
          !/部分|其中|少数|几条/u.test(part) &&
          /(?:条(?:原生态的?)?河[涌冲]还活着|亩的?红树林?也?还(?:行|好|活着|在))/u.test(part)
        ) {
          const quantity = quantityFor(part, { ...step, action: 'survive' })
          if (quantity) Object.assign(step, { action: 'survive', quantity })
        }
        if (inventory && !scope && !numericFragment && (historical || step.phase === 'intact'))
          survey(raw, step)
      }
      steps.push(step)
      if (!scope && !historical) adjacent = scene
    }
    // ASR sometimes puts a full stop just after a lead-in. A quoted or
    // hypothetical list still belongs to it, even with several targets.
    if (framed && !questionForm) carried = 'framed'
    else if (
      !questionForm &&
      scope &&
      !damage.test(sentence) &&
      !restore.test(sentence) &&
      !retained.test(sentence)
    )
      carried = scope
  }
  return carried
}

export function sceneEvidence(text, context = '') {
  return sceneEvidenceSteps(text, context).at(-1) ?? null
}

// The preview uses a fixed vocabulary and optional counts with units.
// It never stores a transcript, source identifier or private note.
// Bind measured commitments without carrying implied facts across a change
// of speaker. The same literal requirements apply in the app and server.
export function wetlandPromise(source) {
  if (!/承诺|答应/u.test(source) || !/河[涌冲]|红树/u.test(source) || interruptsPreview(source)) return
  const steps = sceneEvidenceSteps(source, '湿地', { actions: true, quantities: true })
  if (steps.length && steps.every((s) => s.subject === 'wetland' && s.signal === 'plan' && s.quantity)) {
    // A pause after the first promise can split the list into two turns.
    // Use one heading, but only emit rows supported by the current turn.
    let rest = source.replace(/[，,。！!、\s]/gu, '')
    const points = []
    const [river, trees, plant] = [
      steps.find((s) => s.action === 'keep' && s.impact === 'water'),
      steps.find((s) => s.action === 'keep' && s.impact === 'trees'),
      steps.find((s) => s.action === 'plant' && s.impact === 'trees'),
    ]
    if (river && /(?:承诺|答应).{0,15}原地保留/u.test(rest)) {
      rest = rest.replace(river.quantity + '河涌', '').replace(river.quantity + '河冲', '')
      points.push('承诺原地保留' + river.quantity + '河涌')
    }
    // “重建、补种” names two projects. Only an explicit time clause
    // warrants adding “后” to the second commitment.
    if (trees && plant && /两岸.{1,14}红树也?会保留(?:下来)?.{0,18}(?:承诺|答应)/u.test(rest) &&
        rest.includes('补种') && pendingRebuildPromise(rest.slice(0, rest.indexOf('补种')))) {
      rest = rest.replace(trees.quantity + '红树', '').replace('补种' + plant.quantity + '红树', '')
      points.push('计划保留两岸' + trees.quantity + '红树', '承诺重建后补种' + plant.quantity + '红树')
    }
    rest = rest.replace(/他们|口头|承诺|答应|原地保留|两岸|的|也会保留|保留下来|下来|而且|最重要|就是|之后|这个地方|重建(?:完成|完工?)?(?:以后|之后|后)|会|就/gu, '')
    if (!rest && points.length === steps.length &&
        points.every((line) => line.length <= 18))
      return { label: '湿地保护承诺', points }
    return
  }
}

// A final may contain one, two or all three observations. Accept only
// complete clauses in order. No leftover words may be silently discarded
// (e.g. another site, a conditional, an additional cost, or a correction).
export function wetlandDamageRows(source, offset = 0) {
  if (!/推平|铲平|填埋|填平|砍/u.test(source) || interruptsPreview(source)) return
  const steps = sceneEvidenceSteps(source, '湿地', { actions: true, quantities: true })
  if (!steps.length || !steps.every((s, i) =>
    s.subject === 'wetland' && s.signal === 'fact' && s.phase === 'damaged' &&
    s.action === ['grade', 'fill', 'cut'][offset + i])) return
  let rest = source.replace(/[，,。！!、\s]/gu, '')
  for (const { action, quantity } of steps) {
    if (action === 'grade') continue
    if (!quantity || !rest.includes(quantity)) return
    const next = action === 'fill'
      ? rest.replace(quantity + '河涌', '').replace(quantity + '河冲', '')
      : rest.replace(quantity + '的红树', '').replace(quantity + '红树', '')
    if (next === rest) return
    rest = next
  }
  if (rest.replace(/好可怜|我们|他们|发现|看到|的时候|其实|已经?|把|那个地方|这个地方|这里|湿地|岸地|滩涂|岸边|地面|它|他|大概|基本上?|推平|铲平|有|都|填埋|填平|上面|砍伐|砍掉?|被|给|遭到|了/gu, '')) return
  const rows = sceneItems(steps).map((item) => item.label)
  if (rows.every((line) => line.length <= 18)) return rows
}

// Keep the time condition through the spoken preview and its handoff.
// "重建、补种" alone does not specify an order.
export function plantingLead(source) {
  const line = normalize(source)
  const at = line.lastIndexOf('补种')
  return at > 0 && pendingRebuildPromise(line.slice(0, at)) ? '承诺重建后补种' : '计划补种'
}

export function sceneItems(steps, source) {
  const items = new Map()
  for (const { action, impact, quantity = '', subset, extent = '' } of steps) {
    const river = quantity.endsWith('条') ? quantity + '河涌' : '河涌'
    const wood =
      subset === 'mangrove'
        ? '部分红树'
        : subset
          ? '部分林木'
          : quantity.endsWith('亩')
            ? quantity + '红树'
            : '林木'
    const label = {
      survey: impact === 'water' ? quantity + '原生态河涌' : wood,
      survive: impact === 'water' ? river + '仍在' : wood + '仍在',
      grade: '岸地' + extent + '被推平',
      trace: '河道变化',
      fill: river + extent + '被填埋',
      cut: wood + extent + '被砍伐',
      keep: impact === 'water' ? '拟原地保留' + river : impact === 'trees' ? '拟保留' + wood : '',
      plant: action === 'plant' && plantingLead(source) + (quantity.endsWith('亩') ? wood : '树木'),
    }[action]
    if (!label) continue
    const key = action + '-' + impact
    items.delete(key)
    items.set(key, { key, label })
  }
  return [...items.values()].slice(-3)
}
