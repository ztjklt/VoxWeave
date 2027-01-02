import { inspectingBill, lookupInRecords, paymentBatch, receipt } from '../engine/receiptWords.js'
import { recordGesture, recordGestureBlocked } from './recordGesture.js'
import { declinedCheck, documentInspection, documentLocation } from './workflow.js'
import { receiptCents } from './partScore.js'
import { boughtItem } from './purchaseWords.js'
import { printSurface } from './printLayers.js'
import { elapsedHeld } from '../elapsedFrame.js'
import { normalizeFormulaNumber } from '../engine/formulaSyntax.js'
import { commentary, compactSpeech, deniedMotion, outsideTitles, repeatKey, sameTurnKey, unavailable } from './utterance.js'
import { disputed, isQuestion, unreliable } from '../statementChecks.js'

// Only chronological public text enters here. Each output is a complete shot
// at that point in time; a later correction must not edit an earlier frame.
const print = /(?:明信片|邀请函|贺卡|名片|卡片|海报|印刷品|版画|卡面|画册|封面)/u
const idea = /(?:核心|主要|基本|中心)?(?:观点|主张|概念|结论|论点|看法|想法|假说|原则|命题)/u
const claim =
  /(?:我的|我们(?:的)?|我|提出|有一?个|首先|先说|说说|换一?个|另一?个|一个|这[个条]|第[一二三\d]+[个条]).{0,3}(?:观点|主张|概念|结论|论点|看法|想法|假说|原则|命题)|(?:观点|主张|概念|结论|论点|看法|想法|假说|原则|命题)(?:就?是|叫|为|[:,])|^(?:我认为|我觉得|我的理解是|我们认为|最重要的是|关键在于|核心是)/u
const revisit = /回到|回过头(?:来)?看|回头再看|再看(?:看)?(?:刚才|之前|前面|最初)|回顾一下|重提|重新看/u
const fresh =
  /(?:另外?一?|换一?|再(?:来|看)一|新的一?|下(?:一)?|第[二三四五六七八九十2-9])[张份个幅条]|另一种/u
const compare =
  /对比|相比|对照|比较一下|相反|反过来|反倒|反而|但(?:是)?|然而|没想到|反例|恰好相反|却|反驳|区别在/u
const reversedDigits =
  /(?:数字|金额|数额|价格|价钱|第[一二两三四五六七八九十\d]+笔).{0,6}(?:看反|看错|读反|读错|写反|抄反)了/u
const revise =
  /更正|改成|改为|改到|修正|纠正|说错|讲错|记错|报错|口误|算错|不对[,。!]|(?:并?不是|并非).{1,22}?(?:而是|,是)/u
const deferred =
  /[?？]|(?:待会|等会|过会儿|等下|稍后|之后再|以后再|后面再|回头再讲|下次|下节|下一节|预告|先不|暂不|不再|别看|别放|不要|并未|未经|待定|尚未|还没|不确定|没有确认|无法确认|还没定|未核实|未确认|待确认|不知道|等.{0,10}确认|可能|假如|如果|预估|估计|也许|大概|保密|撤回|作废|放弃|取消|不公开|先别|先跳过|先略过|后面会|将会|打算)/u
const inspect =
  /(?:核对|查账|对账(?!单)|核查|搜不到|查不到|找不到|[查搜找]了?一?下|查看|查找|查询|搜索|翻找|翻出来|找来|找出来|拿来核|看了?一?下.{0,3}明细|看明细|逐笔|放大|细节|特写|仔细看|看清)/u
const tool = /(?:滚筒|画笔|刷子|颜料|刻刀|版材|胶辊|刮刀|印台|油墨|印刷机|铅笔|画板|水彩|印泥|调色盘|刮板)/u
const printing =
  /(?:铺(?:上|开|一层)|叠印|晾干|压印|雕刻|绘制|上色|染色|印刷|印上|填色|着色|排版|涂抹|涂上|描绘)/u
const layer =
  /底色|底图|底纹|底版|底板|线稿|图案|纹理|插画|文字层?|图层|烫金|压纹|标题|背景(?:色)?(?!音乐|音效|声音|故事|资料|信息|调查|介绍|知识|噪声|环境)|前景(?!广阔|良好|看好)|边框|剪影|印章|覆膜|构图|油墨|水印|留白|色块|版式|纸张/gu
const flip = /翻(?:转|到|开|回|过来|过去|面)|背面|正面|反面|旋转|折叠|对折|展开/u
const assemble = /合起来|合回|合成(?:一(?:张|份|幅|个|体)|整张|整体)|合为一(?:张|体)?|合并(?:(?:所有|这些|全部)?图层|各层|起来|(?=[,。!]|$))|叠回|重新叠(?:在一起|起来)|收拢|恢复(?:成|为)?(?:原样|整张|卡面)/u
const explain =
  /(?:举(?:个|一?个)?例(?:子)?|譬如|例如|比如(?:说)?|比方说|举例来说|原因是|因为|意思是|也就是说|换句话说|具体来(?:讲|说)|解释一下|通俗地说|首先|其次|最后|第一点|第二点|第三点|一方面|另一方面)/u

const receiptPart = /[账帐]|小票|收据|发票|明细|金额|总额|总价|交易|付款|支付|消费|收款|订单|价格|单价|票据|[一二两三四五六七八九十\d逐另]笔/u
const printPart = /正面|反面|背面|版面|各层|图层|分层|[一二两三四五六七八九十\d]层/u

// Financial words in the archive name or after the verb do not
// identify a bill. A verified objectless lookup has its own gate.
function unboundSearch(text) {
  if (declinedCheck.test(text) || documentInspection(text) || (inspect.test(text) && documentLocation.test(text))) return true
  const location = /(?:历史|记录|流水|历史的?(?:明细|账单|订单))(?:里面?|中|内)(?:还是?|也|都|全都|一直|仍然)?[查搜找]不到/u.exec(text)
  if (!location) return false
  const before = text.slice(0, location.index).replace(/(?:交易|支付|消费|付款|订单|账单)的?(?:历史的?)?$/u, '')
  return !receiptPart.test(before)
}

// Distinguish denial of a bill from a failed search or the absence
// of a problem while checking a real bill.
function deniedReceipt(text) {
  if (!text.includes('不存在') || !receiptPart.test(text)) return false
  return text.split('不存在').slice(1).some(rest => {
    const tail = rest.split(/[，,。.!！;；]|但|而是|不过|可是/u, 1)[0]
    return /^了?$/u.test(tail) || receiptPart.test(tail)
  })
}

// A bare gesture can refer to the active object. An explicit complement
// (“核对地址”, “翻开文件”) needs its own evidence; do not bind by verb alone.
function localOperation(kind, text) {
  if (kind === 'receipt' ? receiptPart.test(text) : print.test(text) || printPart.test(text) || text.match(layer))
    return true
  const verb = text.match(inspect) || (kind === 'print' && text.match(flip))
  if (!verb) return false
  const rest = text.slice(verb.index + verb[0].length)
  return /^(?:我|我们|请|来|再|然后|接着|先|把|将|这[个张]|它|大家|一起|现在|仔细|一下|就|要|想|[,。!]){0,10}$/u.test(text.slice(0, verb.index)) &&
    /^(?:了|一?下|看看?|细节|一下子|这里|这[个张]|它|试试|吧|看清|点|一点|[,。!]){0,6}$/u.test(rest)
}

export function subjectPreview(kind, stable, text) {
  if (kind === 'idea') return explain.test(stable) || compare.test(stable) ? 'expand' : ''
  if (kind !== 'receipt' && kind !== 'print') return ''
  if (kind === 'receipt' && (deniedReceipt(text) || unboundSearch(compactSpeech(text)))) return ''
  if (assemble.test(text) || revise.test(text) || compare.test(text) || revisit.test(text)) return ''
  if (inspect.test(stable)) return localOperation(kind, text) ? 'inspect' : ''
  if (kind === 'print') {
    if (flip.test(stable) && localOperation(kind, text)) return 'inspect'
    return stable.match(layer) || printPart.test(stable) ? 'expand' : ''
  }
  return /第[一二两三四五六七八九十\d]+笔|另一笔|两笔|明细|\d+(?:\.\d+)?(?:元(?!件|素)|块钱)/u.test(stable) ? 'expand' : ''
}

function publicText(row) {
  if (row?.id == null || unavailable(row) || /[\d０-９][\s\p{Cf}]+[\d０-９]/u.test(row.text)) return false
  if (commentary(row.text, true) || elapsedHeld(row.text)) return
  let t = compactSpeech(outsideTitles(row.text))
  // A final may include an unrelated introductory sentence. Ignore an
  // incidental “还没” there, but never skip a deferral, denial or privacy cue.
  const first = t.indexOf('。')
  if (first > 0 && receipt.test(t.slice(first + 1))) {
    const prefix = t.slice(0, first)
    if (
      !receipt.test(prefix) &&
      !/账|金额|[元块]|别|不|未|查|说|讲|展示|核实|确认/u.test(prefix) &&
      !deferred.test(prefix.replaceAll('还没', ''))
    )
      t = t.slice(first + 1)
  }
  if (deferred.test(t) || isQuestion(t) || deniedReceipt(t)) return
  // “不是旧值，而是新值” is a possible replacement. A refusal
  // to make that replacement still wins, even when the verb says “改为”.
  const replacement = /(?:不是|并非)[^,。;]{1,22},?(?:而是|(?<=,)是)/u.test(t)
  if (deniedMotion(replacement ? t.replace(/不是|并非/u, '') : t)) return
  if (revise.test(t)) {
    if (unreliable.test(t.replace(/口误|改口|更正|说错|刚才.{0,10}不对/gu, ''))) return
    return t
  }
  // “正在核对这张发票” names the physical inspection. Do not
  // turn an amount still being checked into a confirmed transaction.
  const scope = !/[\d元块]/u.test(t)
    ? t.replace(/正在(?=核对(?:这|那)?[一张份]*(?:账单|帐单|收据|小票|发票|明细))/u, '')
    : t
  if (
    disputed.test(scope) ||
    unreliable.test(t) ||
    /(?:并非|不是|没有|不(?:必|用|看|需|查|是|会|放|提|能|该|想|展示|对)|有误|不正确|说反了)/u.test(t)
  )
    return
  return t
}

function ordinal(t, noun) {
  const raw = t.match(new RegExp('第([一二两三四五六七八九十0-9]{1,3})' + noun, 'u'))?.[1]
  const n = Number(normalizeFormulaNumber(raw))
  return Number.isSafeInteger(n) && n > 0 ? n - 1 : null
}

const money =
  /(?<![\d.零〇一二两三四五六七八九十百千万亿点])((?:\d{1,7}(?:\.\d{1,2})?|[零〇一二两三四五六七八九十百千]{1,8}(?:点[零〇一二三四五六七八九]{1,2})?))(?:元(?!件|素|宇宙|音|旦|数据)|块钱|块(?![砖石地板田冰布糖蛋木肉纸面饼屏玉表巧]|的?[木砖石板纸]))/gu
const unsafePrice =
  /[~～±+−—-]|负|估算|近似|超过|至少|不满|不到|不超过|约|将近|最多|不足|上下|左右|少于|高于|低于|几块|多块|几元|多元|差不多|或者|还是|或是|或为|[万亿美英港日欧澳加]元|\d,\d|[\d十百千万元块](?:至|到|或)[\d一二两三四五六七八九十]|[元块](?:钱)?(?:以上|以下|多|左右|上下|整?到|之[内外]|[零一二三四五六七八九\d])/u

// A numbered statement can end before a new product phrase starts.
// Neither a neighbouring ordinal nor an equal price establishes ownership.
// When the tie is unclear, keep the public sentences out of the item table.
const totalName = /总额|总价|合计|总金额|总计/u
const numberedLine = /第[一二两三四五六七八九十0-9]{1,3}笔/gu
const timeOfDay = /[0-9零〇一二两三四五六七八九十]{1,3}[点时]|[0-9]{1,2}:[0-9]{2}/u
const addedPurchase = /(?:另(?:外)?(?:还?有)?一笔|还有一笔|又一笔|(?:另外还?|还|又|再|另)(?:订|购买|买|购入|付|支付|花)(?:了|过)?[\p{Script=Han}]{0,5})$/u
const amountLead = /(?:交易金额|付款金额|实付金额|金额|数额|实付|合计)(?:就是|是|为)?[:]?$/u
const paymentLead = /(?:付(?:款|了)?|支出|支付|花(?:了|费)?|消费|扣款|买了?|购买|购入|订购)(?:了|过)?(?:一?[个套只笔盒件瓶份束把块张包双袋台本幅支辆枚根])?$/u
const openLine = /^(?:的)?(?:交易)?(?:金额|数额|实付|支出|付款)?(?:就是|是|为)?[,。:;!]?$/u

function ordinalTail(text) {
  const last = [...text.matchAll(numberedLine)].at(-1)
  if (last) return text.slice(last.index + last[0].length)
}

function detachedPrice(before) {
  const lead = ordinalTail(before)
  if (!lead) return false
  // A bare line number can introduce its value after a pause. An
  // already complete time/payee statement cannot lend its ordinal to
  // the next sentence, even if a purchase verb occurs there.
  const split = lead.search(/[。!;]/u)
  if (split >= 0 && !openLine.test(lead.slice(0, split))) {
    return !/^(?:这笔(?:交易)?的?)?(?:交易金额|实付金额|金额|数额)(?:就是|是|为)?:?$/u.test(lead.slice(split + 1))
  }
  if (amountLead.test(lead) || paymentLead.test(lead)) return false
  return timeOfDay.test(lead) || /(?:收款人|收款方|付款人|交易时间|交易对象|商户|卖家|买家)/u.test(lead)
}

function amounts(t) {
  const result = []
  let start = 0
  for (const m of t.matchAll(money)) {
    const value = /^\d/u.test(m[1]) ? m[1] : normalizeFormulaNumber(m[1])
    if (!value) return []
    const before = t.slice(start, m.index)
    start = m.index + m[0].length
    let label = t.slice(start).match(/^的([\p{Script=Han}A-Za-z]{1,12})(?=[,。;!、]|$)/u)?.[1]
    // A transaction timestamp is not the name of a purchased item.
    if (label && (/^(?:交易|付款|消费|支出)$/u.test(label) ||
        (timeOfDay.test(label) && /^(?:交易|时间|付款|支付|消费|发生在)/u.test(label)))) label = undefined
    if (detachedPrice(before) || (label && /(?:吧|吗|呢|没准|不对|没错|应该|好像|似乎|大约|未必)$/u.test(label))) return []
    result.push({ position: ordinal(before, '笔'), raw: m[0], value, label,
      described: t[start] === '的', added: addedPurchase.test(before) })
  }
  return result
}

// A price can validate an explicitly addressed row, never select it.
// For a demonstrative, the preceding final must itself identify the
// sole numbered payment. Time or a bare product supplies no reference.
function addressProducts(state, t, nums, source) {
  if (!source) return false
  const { prior, plain, unique } = source
  const { items } = state
  if (!items.length || nums.every(n => n.added || (n.position != null && n.position >= items.length))) return true
  if (!unique) return false
  if (nums.length > 1) {
    // A complete ordered enumeration may describe existing rows. Never
    // reorder it by price, resolve a tie or create a row from a remainder.
    if (nums.every(n => n.position != null)) return true
    if (!nums.every(n => n.position == null && n.label && !n.added) ||
        nums.length < items.length || (!plain && nums.length !== (state.expected ?? items.length)) ||
        new Set(nums.map(n => receiptCents(n.value))).size !== nums.length) return false
    nums.forEach((n,i) => { n.position = i })
  } else {
    const item = nums[0]
    const prefix = t.slice(0, t.indexOf(item.raw))
    if (t.slice(prefix.length + item.raw.length).replace(/[。.!]$/u, '') !== '的' + item.label) return false
    const lead = prefix.replace(/,?(?:买的|购买的|购入的)?(?:就是|是)?(?:一[个件台本盒把张支只双套袋包瓶枚块幅])?$/u, '')
    if (item.position == null) {
      if (plain && !lead) {
        // Authored, untimed lists may name a directly preceding numbered
        // line or continue an already named list. Never scan for a price.
        if (items.at(-1).label && !items.some(i => i.value === item.value)) return true
        if ([...prior.matchAll(numberedLine)].length !== 1 ||
            new Set(items.map(i => receiptCents(i.value))).size !== items.length) return false
        item.position = ordinal(prior, '笔')
      } else {
        if (plain || !/^(?:这一?笔|同一笔|刚才那一?笔)$/u.test(lead) || items.length !== 1 ||
            !/第[一1]笔/u.test(prior) || [...prior.matchAll(numberedLine)].length !== 1) return false
        item.position = 0
      }
    } else if (!/^第[一二两三四五六七八九十0-9]{1,3}笔$/u.test(lead)) return false
  }
  for (const n of nums) {
    const old = items[n.position]
    if (!old) continue
    if (old.unit !== '元' || receiptCents(old.value) !== receiptCents(n.value)) return false
    // Preserve the original precision. Changing a name cannot edit a price.
    n.value = old.value
  }
  return true
}

function billShot(state, t, pending, replace, verifiedLookup, names, productSource) {
  if (!verifiedLookup && unboundSearch(t)) return
  if (names) {
    if (names.size !== state.items.length || [...names.values()].join('、') !== t ||
        state.items.some((item,i) => !names.has(i+1) || (item.label && item.label !== names.get(i+1)))) return
    const items = state.items.map((item,i) => ({...item, label:names.get(i+1)}))
    return { action:'expand', items, accent:t, lookup:'', inspectIndex:null }
  }
  const batch = paymentBatch(t)
  if (batch) {
    if (state.expected && batch.count !== state.expected || batch.count < state.items.length) return
    return { action:'focus', accent:batch.words, lookup:'', expected:batch.count, inspectIndex:null }
  }
  const operation = (t.includes('检查') && inspectingBill(t)) ? '检查' : t.match(inspect)?.[0]
  let nums = amounts(t)
  const editing = revise.test(t)
  const target = ordinal(t, '笔')
  // Spoken ordinals may end one final, with the actual amount arriving
  // alone in the next. Never treat the amount as a total in that case.
  const nextAmount =
    nums.length === 1 && t.replace(nums[0].raw, '').match(/^(?:是|就是|为|金额[是为]?:?)?[.。!]?$/u)
  if (pending != null && nextAmount) nums[0].position = pending
  const ordered =
    target != null ||
    (pending != null && nextAmount) ||
    /另一笔|又一笔|还有一笔|两笔|几笔|明细/u.test(t) ||
    (state.items.length > 0 && nums.some((n) => n.label || n.added))
  if (nums.length && unsafePrice.test(t.replace(/(?:搜|查|找)不到/gu, ''))) return
  if (!nums.length && /[\d零〇一二两三四五六七八九十百千万亿](?:多|余|[美欧日港])?[元块]/u.test(t)) return
  if (!nums.length && !editing && target != null && !inspect.test(t) &&
      !reversedDigits.test(t) && !revisit.test(t) && !compare.test(t) &&
      !openLine.test(ordinalTail(t))) return
  // Don't turn “buy X for …” into the document's main amount. An omitted
  // or ambiguous subject keeps its own quote, never a guessed row.
  if (state.id != null && !editing && target == null && nums.length === 1 &&
      !nums[0].described && /(?:购买|买|购入)/u.test(t) && !receipt.test(t)) {
    const name = boughtItem(t, nums[0])
    if (!name || pending != null || replace != null || state.main || state.lookup ||
        state.items.length >= (state.expected || 8) || state.items.some(item => item.label === name) ||
        (state.items.length && !state.purchaseList) || !productSource?.(true)?.unique) return
    const n = nums[0]
    return {
      items: [...state.items, { label: name, value: n.value, unit: '元' }],
      purchaseList: true, accent: n.raw, action: 'expand', lookup: '', inspectIndex: null,
    }
  }
  if (state.purchaseList && state.unverifiedLines) return
  const items = state.items.slice()
  let main = state.main
  let action = 'focus',
    accent = state.label
  // Remove a retracted last amount now. A future replacement must be
  // explicitly spoken with a matching ordinal; never reverse digits by guess.
  if (reversedDigits.test(t) && !nums.length) {
    const index = target ?? (state.action === 'expand' && items.length === 1 ? 0 : null)
    if (index != null && index === items.length - 1 && items.length) {
      items.pop()
      return { action: 'revise', main, items, accent: t.match(reversedDigits)[0] }
    }
    if (index == null && !items.length && main)
      return { action: 'revise', main: '', items, accent: t.match(reversedDigits)[0] }
    return
  }
  if (/应该是|应为/u.test(t) && (replace == null || target !== replace)) return
  if (editing) {
    // A correction needs both a previous referent and a replacement.
    // A new amount with no clear target never edits the last of many rows.
    const n = nums.at(-1)
    const targets = [...t.matchAll(/第[一二两三四五六七八九十0-9]+笔/gu)]
    // Only a value on the affirmative side may replace the prior value.
    const contrast = t.match(/(?:不是|并非).{1,22}?(?:而是|,是)/u)
    if (contrast && !amounts(t.slice(contrast.index + contrast[0].length)).length) return
    if (
      !n ||
      targets.some(m => ordinal(m[0], '笔') !== target) ||
      (target != null && totalName.test(t)) ||
      nums.length > 2 ||
      /(?:不对|说错|记错|口误|报错|有误|错误|而是|改成|改为)/u.test(
        t.slice(t.lastIndexOf(n.raw) + n.raw.length),
      )
    )
      return
    let index = target
    if (index == null && items.length && !totalName.test(t)) {
      if (items.length === 1) index = 0
      else return
    }
    if (index != null) {
      if (!items[index] || (nums.length === 2 && nums[0].value !== items[index].value)) return
      items[index] = { ...items[index], value: n.value, ...(n.label && { label: n.label }) }
    } else {
      if (!main || (nums.length === 2 && nums[0].value !== main)) return
      main = n.value
    }
    return { action: 'revise', main, items, accent: n.raw,
      ...(index == null && totalName.test(t) && { statedTotal: true }) }
  }
  // A count such as “一共两笔” cannot promote an earlier transaction
  // price to the stated total. Bind the total cue to its own amount.
  const stated = nums.length && nums[0].position == null &&
    /(?:总额|总价|总金额|合计|总计|总共|共计|一共)(?:是|为|花了|支付了|付了)?[:]?$/u.test(t.slice(0, t.indexOf(nums[0].raw)))
  if (nums.length) {
    if (receipt.test(t) && ((t.match(new RegExp(receipt, 'gu')) || []).length > 1 ||
        /(?<![第0-9一二三四五六七八九十])(?:[两二三四五六七八九十几多2-9]|[1-9][0-9]+)[张份](?:电子|购物|消费)?(?:[账帐]单|小票|发票|收据)/u.test(t))) return
    // A recognizer may join two clauses. A named price after a numbered
    // line is not automatically another charge. Keep explicit additions.
    const numbered = nums.findIndex(n => n.position != null)
    if (numbered >= 0 && nums.length > 1)
      nums = nums.filter((n, i) => i <= numbered || n.position != null || n.added || !n.described)
    // An unfinished name or an unsupported spelling is not a bare charge.
    if (state.id != null && !stated && nums.some(n => n.described && !n.label && n.position == null && !n.added)) return
    if (state.id != null && nums.some(n => n.label) && !addressProducts(state, t, nums, productSource())) return
    if (!items.length && main && !ordered && !receipt.test(t) && nums.some(n => n.label)) return
    if (
      !receipt.test(t) &&
      !ordered &&
      !nextAmount &&
      !/消费|交易|账|价格|付款|支付|金额|花了|合计|总价|一共|共计|总额|买了|块的|元的/u.test(t)
    )
      return
    const total = stated || /总额|总价|合计|总金额|总共|共计|一共/u.test(t)
    const standalone = nums.length === 1 && !ordered && (!items.length || total)
    for (const [i, n] of nums.entries()) {
      accent = n.raw
      if (standalone || (i === 0 && total && n.position == null)) {
        if (main && main !== n.value && !ordered) return
        main = n.value
        continue
      }
      const index = n.position ?? items.length
      if (index > items.length || (items[index] && items[index].value !== n.value)) return
      if (items[index]?.label && n.label && items[index].label !== n.label) return
      items[index] = { ...items[index], value: n.value, unit: '元', ...(n.label ? { label: n.label } : {}) }
      action = 'expand'
    }
  } else if (operation) {
    if (!verifiedLookup && !localOperation('receipt', t)) return
    action = 'inspect'
    accent = operation
  } else if (
    !receipt.test(t) &&
    !ordered &&
    !revisit.test(t) &&
    !(compare.test(t) && /金额|两笔|明细/u.test(t))
  )
    return
  else
    accent = t.match(/第[一二两三四五六七八九十0-9]+笔|另一笔|又一笔|还有一笔|两笔|明细/u)?.[0] || state.label
  if (compare.test(t) && items.length > 1) action = 'compare'
  if (replace != null && target === replace && items[replace]) action = 'revise'
  const lookup = t.match(/搜不到|查不到|找不到/u)?.[0] ||
    (!nums.length && t.match(/(?:找到|查到|找出|翻出|翻出来|查出)([一二两三四五六七八九十\d]+笔)/u)?.[0])
  const inspectIndex = action === 'inspect' && target != null && items[target] ? target : null
  const count = t.match(/(?:找到|查到|找出|翻出(?:来)?|查出|总共|一共|共有?|合计|分成|分为|包含)([一二两三四五六七八九十百0-9]{1,3})笔/u)
  const expected = count && Number(normalizeFormulaNumber(count[1]))
  return {
    main, items, accent, action, lookup: lookup || '', inspectIndex,
    ...(Number.isSafeInteger(expected) && expected > 0 && { expected }),
    ...(main && !state.main && stated && { statedTotal: true }),
  }
}

function short(s, limit = 12) {
  const phrase = (s || '').replace(/^[,。:;\s]+|[,。:;!\s]+$/gu, '').split(/[,。:;!]/u)[0]
  return Array.from(phrase).length <= limit
    ? phrase
    : Array.from(phrase)
        .slice(0, limit - 1)
        .join('') + '…'
}
function item(value) {
  return { value, unit: '', label: value }
}
function printShot(state, t) {
  const parts = [...new Set(printSurface(t).match(layer) || [])]
  const items = state.items.slice()
  if (revise.test(t)) {
    const change = t.match(/改[成为到]|(?:修正|更正|纠正)(?:为|成)?|替换为|而是|,是/u)
    if (!change) return
    const before = t.slice(0, change.index)
    const after = t.slice(change.index + change[0].length)
    const prior = printSurface(before).match(layer)?.filter(name => name !== '图层') || []
    const fresh = printSurface(after).match(layer)
    const stated = ordinal(t, '层')
    const index = stated ?? (prior.length ? items.findIndex(x => x.value === prior[0]) : items.length === 1 ? 0 : null)
    if (!items[index] || prior.some(name => name !== items[index].value) ||
        fresh?.length !== 1 || fresh[0] === '图层' ||
        [...t.matchAll(/第[一二两三四五六七八九十0-9]+层/gu)].some(m => ordinal(m[0], '层') !== stated))
      return
    items[index] = item(fresh[0])
    return { items, accent: fresh[0], action: 'revise', inspectIndex: null }
  }
  if (assemble.test(t) && items.length && parts.every(part => part === '图层'))
    return { items, action: 'collapse', accent: t.match(assemble)[0], separated: false }
  const cue = t.match(flip) || t.match(inspect)
  const process = t.match(tool) || t.match(printing)
  if (cue && !localOperation('print', t)) return
  if (
    !parts.length &&
    !cue &&
    !process &&
    !print.test(t) &&
    !revisit.test(t) &&
    !/分成|分为|分层|拆开|几层|[两三四\d]层/u.test(t)
  )
    return
  for (const part of parts) if (!items.some((i) => i.value === part)) items.push(item(part))
  const action = compare.test(t) ? 'compare' : cue ? 'inspect' : parts.length ? 'expand' : 'focus'
  let side = state.flip || 0
  if (/翻(?:到|至|成|过来是|过去是)?(?:卡片的?)?(?:背|反)面|看(?:看)?(?:背|反)面/u.test(t)) side = 1
  else if (/翻回|翻到正面|看(?:看)?正面/u.test(t)) side = 0
  else if (/翻(?:过来|过去|面|转)/u.test(t)) side = 1 - side
  // A turn reunites the registered plates before the stock turns over.
  // Otherwise leave an exploded view in place until the speaker closes it.
  const separated = side === 0 && items.length > 1 && (parts.length > 0 || state.separated === true)
  const inspectIndex = action === 'inspect' && parts.length === 1 ? items.findIndex(i => i.value === parts[0]) : null
  return { items, action, flip: side, separated, inspectIndex, accent: cue?.[0] || parts.at(-1) || process?.[0] || state.label }
}
function ideaShot(state, t) {
  const re = revise.test(t)
  const cue = t.match(compare) || t.match(explain)
  const phrase = short(
    t
      .replace(
        /^.*?(?:换句话说|也就是说|举个例子|例如|比如说?|反例是|原因是|意思是|但是|然而|改成|改为|更正为|而是|应该是|正确的是|观点是|结论是|我认为|我觉得|核心是|主张是|概念叫)[:,]?/u,
        '',
      )
      .replace(/^.{1,14}(?:时|时候),/u, '')
      .replace(/^(?:首先|其次|最后|第[一二三四五六七八九十\d]+点|一方面|另一方面)[,:]?/u, ''),
    18,
  )
  const items = state.items.slice()
  if (re) {
    const change = t.match(/改成|改为|更正为|修正为|纠正为|而是|,是|应该是|正确的是/u)
    if (!change) return
    const current = short(t.slice(change.index + change[0].length), 18)
    if (!current || revise.test(current)) return
    return { action: 'revise', items: [], accent: current, label: current }
  }
  if (!cue && !idea.test(t) && !claim.test(t) && !revisit.test(t)) return
  if (cue && phrase && phrase !== state.label && !items.some((i) => i.value === phrase)) {
    const role = /反例/u.test(cue[0]) ? '反例'
      : /反驳/u.test(cue[0]) ? '反驳'
        : /相比|比较|对比|对照|区别/u.test(cue[0]) ? '对照'
          : compare.test(cue[0]) ? '转折'
            : /因为|原因/u.test(cue[0]) ? '原因'
              : /例|譬如|比如|比方/u.test(cue[0]) ? '举例'
                : /首先|其次|最后|第.+点/u.test(cue[0]) ? '步骤'
                  : /方面/u.test(cue[0]) ? '并列' : '解释'
    items.push({ ...item(phrase), role })
  }
  return {
    items,
    action: cue ? (compare.test(t) ? 'compare' : 'expand') : 'focus',
    accent: phrase || state.label,
  }
}

function subject(t) {
  const bill = t.match(receipt)?.[0],
    design = t.match(print)?.[0]
  if (bill && design) return null
  if (bill || /(?:[查核对]账|账目|付款记录|支付记录)/u.test(t))
    return { kind: 'receipt', label: bill || '账单' }
  if (design) return { kind: 'print', label: design }
  if (claim.test(t) || (revisit.test(t) && idea.test(t))) {
    const label = short(
      t.split(
        /(?:观点|看法|结论|主张|想法|概念|命题|原则)(?:就?是|叫做?|为|[:,])|我认为|我觉得|核心是|关键在于/u,
      )[1],
    )
    return { kind: 'idea', label: label.replace(/^(?:叫做?|称为|名为)/u, '') || t.match(idea)?.[0] || '观点' }
  }
}

// A single recognition result can end with a different sentence. Do not
// introduce an empty receipt for a heading or operation printed only in
// the preceding sentence. Never detach a price, a reference or a lookup.
function earlierReceipt(row, shot) {
  if (!row.excerpt || shot.main || shot.expected || shot.items?.length ||
      shot.lookup || shot.statedTotal || shot.inspectIndex != null) return false
  const phrase = compactSpeech(row.excerpt).replace(/[。!]+$/u, '')
  const source = compactSpeech(row.text).replace(/[。!]+$/u, '')
  if (phrase.length < 4 || !source.endsWith('。' + phrase) ||
      source.indexOf(phrase) !== source.lastIndexOf(phrase) ||
      /[。!?？;《》「」“”]/u.test(phrase) || /[元块钱]|[¥￥]/u.test(source)) return false
  if (localOperation('receipt', phrase) || revisit.test(phrase) || inspect.test(phrase) ||
      revise.test(phrase) || compare.test(phrase) || invitation.test(phrase)) return false
  return !/(?:它|[这那上下一两][张笔页行款项个]|[这那上下两]份|第.{1,3}[张笔份页行款项个]|上面|里面|其中|打款|扣费|还款|总计|合计|数字|原件|凭证|原图|报销|收支|费用|余额|花了|买了|付了|[0-9])/u.test(phrase)
}

function resume(objects, kind, t) {
  const choices = [...objects.values()].filter((x) => x.kind === kind)
  const position = ordinal(t, '[张份个幅条]')
  if (position != null) return choices[position]
  if (/最初|开头|最开始/u.test(t)) return choices[0]
  if (/上一[张份个幅条]/u.test(t)) return choices.at(-2)
  if (choices.length === 1) return choices[0]
  const named = choices.filter((x) => t.includes(x.label))
  return named.length === 1 ? named[0] : null
}

// A brief invitation to the audience introduces no new object. Match
// the whole utterance so “一起看视频” still ends work on the old print.
const invitation =
  /^(?:来|好|请|现在|接下来|接着|继续|咱们|我们|大家|各位|都|跟着|跟我|一起|先|动手|开始|做|看|试|一下|[,。!]){1,12}$/u
const background = /^(?:那时|那会儿|当时)(?:我们?|他|她)?(?:还?正在|还在)/u

// A single public interruption may separate a subject from an explicit
// operation. Do not carry a pending amount, a bare pronoun, a generic
// “看看”, or a guess across that boundary.
function continues(subject, text) {
  if (subject.kind === 'receipt')
    return ordinal(text, '笔') != null || /(?:核对|查看|逐笔|查找).{0,6}明细/u.test(text) ||
      (revise.test(text) && /总额|总价|总金额/u.test(text))
  if (subject.kind === 'print')
    return (ordinal(text, '层') != null && !!text.match(layer)) ||
      /翻(?:回|到|至|过来|过去|面|转).{0,4}(?:正面|反面|背面)/u.test(text) ||
      (printing.test(text) && !!text.match(layer)) || (assemble.test(text) && /层/u.test(text))
  return (idea.test(text) && revise.test(text)) ||
    /^(?:反例|反驳|然而|但是|比如|例如|举个例|原因是|意思是|第[一二三四五六七八九十\d]+点)/u.test(text)
}

function unchanged(shot, last) {
  if (shot.action !== 'expand' && shot.action !== 'compare' && shot.action !== 'revise') return false
  return shot.action === last.action && shot.label === last.label && shot.main === last.main &&
    shot.expected === last.expected && shot.statedTotal === last.statedTotal &&
    shot.flip === last.flip && shot.separated === last.separated &&
    shot.items.length === last.items.length && shot.items.every((item, i) => {
      const prior = last.items[i]
      return item.value === prior.value && item.label === prior.label &&
        item.unit === prior.unit && item.role === prior.role
    })
}

// Never promote a clipped search or an inspection embedded in a longer
// quote. Normalizing punctuation here does not change the public caption.
function recordLine(row) {
  if (!row?.text || (row.excerpt != null && repeatKey(row.excerpt) !== repeatKey(row.text)) ||
      (row.detail && (typeof row.detail !== 'string' || repeatKey(row.detail) !== repeatKey(row.text)))) return
  return { ...row, text: compactSpeech(row.text) }
}

export function directSpeech(rows, quiet, sameReceiptRun, lineSpeaker) {
  const result = [],
    objects = new Map(),
    ids = new Set(),
    plain = new Set()
  let active, pending, replacement, interrupted, previousText, lastRow, penultimate, beforeLookup, inspected
  for (const row of rows || []) {
    if (ids.has(row?.id)) continue
    const previousInspection = inspected
    inspected = null
    const origin = penultimate
    const preceding = lastRow
    penultimate = lastRow
    lastRow = row
    const t = publicText(row)
    if (beforeLookup && (!t || !sameReceiptRun(preceding, row))) {
      // Stop the implicit continuation. Do not carry an amount, pending
      // ordinal or an implicit search result into a different speaker's run.
      objects.set(beforeLookup.owner, beforeLookup)
      if (active?.owner === beforeLookup.owner) active = pending = replacement = null
      if (interrupted?.owner === beforeLookup.owner) interrupted = null
      beforeLookup = null
    }
    const signature = t && sameTurnKey(row.text, row.excerpt)
    if (t && signature === previousText && !/另[外一]|又一|再来|再翻/u.test(t)) {
      quiet?.add(row.id)
      continue
    }
    previousText = signature
    const deferredPosition = pending
    const replace = replacement
    const prior = interrupted
    pending = null
    replacement = null
    interrupted = null
    if (!t) {
      if (t !== false && active && (commentary(row.text, true) || deniedMotion(row.text))) interrupted = active
      active = null
      continue
    }
    const { id } = row
    ids.add(id)
    if (!sameReceiptRun && !row.speaker && !row.recorded && !row.imported &&
        !row.replayed && !row.private && t === compactSpeech(row.text)) plain.add(id)
    let topic = subject(t)
    const batch = !topic && paymentBatch(t)
    if (batch && active?.kind !== 'receipt') {
      // A reading gesture grants no ownership. Only an explicit payment
      // list can resume an authored inspection after that interruption.
      if (previousInspection && plain.has(id) && !active && !recordGestureBlocked(row, true) && recordLine(row)) {
        active = previousInspection
      } else topic = { kind:'receipt', label:batch.label }
    }
    // A named printed product can belong to the existing receipt. Require
    // both a literal price and a product name attached to a known amount.
    if (topic?.kind === 'print' && active?.kind === 'receipt' &&
      amounts(t).some(n => n.label?.includes(topic.label) &&
        active.items.some(item => item.value === n.value))) topic = undefined
    const back = revisit.test(t)
    if (!active && prior && (!topic || topic.kind === prior.kind) && continues(prior, t)) active = prior
    const kind = topic?.kind || active?.kind
    const knownReturn = topic || /(?:刚才|上次|之前|前面|最初|原来|开头|上一|第[一二三四五六七八九十\d]+)[的是那这]*[张份个幅条笔层]/u.test(t) ||
      (kind === 'receipt' && receiptPart.test(t)) || (kind === 'print' && printPart.test(t))
    if (!kind || topic === null || (back && !knownReturn)) {
      active = null
      continue
    }
    let previous = back ? resume(objects, kind, t) : active
    if (back && !previous) {
      active = null
      continue
    }
    if (
      topic &&
      !back &&
      (!previous ||
        previous.kind !== kind ||
        fresh.test(t) ||
        (kind === 'receipt' &&
          receipt.test(t) &&
          (inspectingBill(t)
            ? !previous.label.endsWith(topic.label)
            : !inspect.test(t) && topic.label.slice(-2) !== previous.label.slice(-2))) ||
        (kind === 'print' && topic.label !== previous.label && topic.label !== '卡面') ||
        (kind === 'idea' && claim.test(t) && !revise.test(t) && !explain.test(t) && !compare.test(t)))
    )
      previous = null
    if (!previous && (!topic || revise.test(t))) {
      active = null
      continue
    }
    const state = previous || {
      owner: id,
      kind,
      label: topic.label,
      unit: kind === 'receipt' ? '元' : '',
      main: '',
      items: [],
    }
    const lookup = kind === 'receipt' && previous === active && previous?.action === 'inspect' &&
      !previous.lookup && (previous.main || previous.items.length) && preceding?.id === previous.id &&
      lookupInRecords.test(t) && t === compactSpeech(row.text) && inspectingBill(compactSpeech(preceding.text)) &&
      sameReceiptRun?.(preceding, row, previous.owner)
    // The live projector alone can verify speaker, source and adjacency.
    // A direct authored sequence has no live provenance to borrow.
    function productSource(purchase = false) {
      if (previous !== active || previous?.id !== preceding?.id || t !== compactSpeech(row.text)) return
      const prior = compactSpeech(preceding.text)
      const authored = plain.has(id) && plain.has(previous.id) && plain.has(previous.owner) && !timeOfDay.test(prior)
      if (!authored && !sameReceiptRun?.(preceding, row, previous.owner, purchase)) return
      const unique = ![...objects.values()].some(s => s.kind === 'receipt' && s.owner !== previous.owner)
      return { prior, plain: authored, unique }
    }
    const next =
      kind === 'receipt'
        ? billShot(
            state,
            t,
            previous === active ? deferredPosition : null,
            previous === active ? replace : null,
            lookup,
            row.receiptNames,
            productSource,
          )
        : kind === 'print'
          ? printShot(state, t)
          : ideaShot(state, t)
    if (kind === 'receipt' && previous && lineSpeaker && next?.items?.length > previous.items.length) {
      const same = lineSpeaker(previous.owner, row)
      if (same === false) {
        active = null
        continue
      }
      if (same !== true) next.unverifiedLines = true
    }
    if (!next) {
      if (!topic && kind === 'receipt' && previous === active && previous?.action === 'inspect' &&
          t === compactSpeech(row.text)) {
        const gesture = recordGesture(previous, [origin, preceding, row].map(recordLine), !sameReceiptRun)
        if (gesture && ![...objects.values()].some(s => s.kind === 'receipt' && s.owner !== gesture.owner) &&
            (sameReceiptRun ? sameReceiptRun(preceding, row, gesture.owner)
              : !lineSpeaker && plain.has(id) && plain.has(preceding.id) && plain.has(gesture.owner))) {
          // Animate this utterance without putting it into the object
          // history or carrying an implicit link to the next amount.
          result.push(gesture)
          if (!sameReceiptRun) inspected = previous
        }
      }
      // Background narration can be a one-line interruption. An explicit
      // action on a different object ends the thread instead.
      if (!topic && (background.test(t) || invitation.test(t)) &&
          !(kind === 'receipt' && unboundSearch(t))) interrupted = active
      active = null
      continue
    }
    if (kind === 'receipt' && !previous && earlierReceipt(row, next)) {
      active = null
      continue
    }
    const shot = { ...state, ...next, id, action: back ? 'return' : previous ? next.action : 'introduce' }
    if (kind === 'receipt' && shot.action === 'revise') {
      shot.lookup = ''
      shot.inspectIndex = null
    }
    if (previous && unchanged(shot, previous)) {
      quiet?.add(id)
      continue
    }
    if (kind === 'receipt' && next.action === 'focus' && openLine.test(ordinalTail(t) ?? '')) pending = ordinal(t, '笔')
    if (kind === 'receipt' && next.action === 'revise' && state.items.length > shot.items.length)
      replacement = shot.items.length
    if (lookup && !beforeLookup) beforeLookup = previous
    else if (back || beforeLookup?.owner !== shot.owner) beforeLookup = null
    objects.set(shot.owner, shot)
    active = shot
    result.push(shot)
  }
  return result
}
