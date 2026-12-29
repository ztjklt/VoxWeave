import { normalizeFormulaNumber } from '../engine/formulaSyntax.js'
import { hiddenSpeech } from '../speechRelations.js'
import { disputed, isQuestion, unreliable } from '../statementChecks.js'

// Only chronological public text enters here. Each output is a complete shot
// at that point in time; a later correction must not edit an earlier frame.
const receipt = /(?:信用卡|消费|交易|电子|对)?[账帐]单|(?:购物|超市)?小票|收据|发票/u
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
  /(?:核对|查账|对账|核查|搜不到|查不到|找不到|[查搜找]了?一?下|查看|查找|查询|搜索|翻找|翻出来|找来|找出来|拿来核|看了?一?下.{0,3}明细|看明细|逐笔|放大|细节|特写|仔细看|看清)/u
const tool = /(?:滚筒|画笔|刷子|颜料|刻刀|版材|胶辊|刮刀|印台|油墨|印刷机|铅笔|画板|水彩|印泥|调色盘|刮板)/u
const printing =
  /(?:铺(?:上|开|一层)|叠印|晾干|压印|雕刻|绘制|上色|染色|印刷|印上|填色|着色|排版|涂抹|涂上|描绘)/u
const layer =
  /底色|底图|底纹|底版|底板|线稿|图案|纹理|插画|文字层?|图层|烫金|压纹|标题|背景(?:色)?|前景|边框|剪影|印章|覆膜|构图|油墨|水印|留白|色块|版式|纸张/gu
const flip = /翻(?:转|到|开|回|过来|过去|面)|背面|正面|反面|旋转|折叠|对折|展开/u
const assemble = /合起来|合回|合成(?:一(?:张|份|幅|个|体)|整张|整体)|合为一(?:张|体)?|合并(?:(?:所有|这些|全部)?图层|各层|起来|(?=[,。!]|$))|叠回|重新叠(?:在一起|起来)|收拢|恢复(?:成|为)?(?:原样|整张|卡面)/u
const explain =
  /(?:举(?:个|一?个)?例(?:子)?|譬如|例如|比如(?:说)?|比方说|举例来说|原因是|因为|意思是|也就是说|换句话说|具体来(?:讲|说)|解释一下|通俗地说|首先|其次|最后|第一点|第二点|第三点|一方面|另一方面)/u

function publicText(row) {
  if (
    !row ||
    row.id == null ||
    hiddenSpeech(row.text) ||
    !row.text.trim() ||
    row.partial ||
    row.final === false ||
    row.private ||
    row.withdrawn ||
    row.draft ||
    row.provisional ||
    row.verifiedShort ||
    row.speakerReview
  )
    return false
  if (/[\d０-９]\s+[\d０-９]/u.test(row.text)) return
  let t = row.text.normalize('NFKC').trim().replace(/\s+/gu, '')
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
  if (deferred.test(t) || isQuestion(t)) return
  if (revise.test(t)) return t
  if (
    disputed.test(t) ||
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

function amounts(t) {
  const result = []
  let start = 0
  for (const m of t.matchAll(money)) {
    const value = /^\d/u.test(m[1]) ? m[1] : normalizeFormulaNumber(m[1])
    if (!value) return []
    const before = t.slice(start, m.index)
    start = m.index + m[0].length
    const label = t.slice(start).match(/^的([\p{Script=Han}A-Za-z]{1,12})(?=[,。;!、]|$)/u)?.[1]
    result.push({ position: ordinal(before, '笔'), raw: m[0], value, label })
  }
  return result
}

function billShot(state, t, pending, replace) {
  const nums = amounts(t)
  const editing = revise.test(t)
  const target = ordinal(t, '笔')
  // Spoken ordinals may end one final, with the actual amount arriving
  // alone in the next. Never treat the amount as a total in that case.
  const nextAmount =
    nums.length === 1 && t.replace(nums[0].raw, '').match(/^(?:是|就是|为|金额是?)?[.。!]?$/u)
  if (pending != null && nextAmount) nums[0].position = pending
  const ordered =
    target != null ||
    (pending != null && nextAmount) ||
    /另一笔|又一笔|还有一笔|两笔|几笔|明细/u.test(t) ||
    (state.items.length > 0 && nums.some((n) => n.label))
  if (nums.length && unsafePrice.test(t.replace(/(?:搜|查|找)不到/gu, ''))) return
  if (!nums.length && /[\d零〇一二两三四五六七八九十百千万亿](?:多|余|[美欧日港])?[元块]/u.test(t)) return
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
    if (
      !n ||
      nums.length > 2 ||
      /(?:不对|说错|记错|口误|报错|有误|错误|而是|改成|改为)/u.test(
        t.slice(t.lastIndexOf(n.raw) + n.raw.length),
      )
    )
      return
    let index = target
    if (index == null && items.length && !/总额|总价|合计|总金额/u.test(t)) {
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
      ...(index == null && /总额|总价|合计|总金额/u.test(t) && { statedTotal: true }) }
  }
  if (nums.length) {
    if (
      !receipt.test(t) &&
      !ordered &&
      !nextAmount &&
      !/消费|交易|账|价格|付款|支付|金额|花了|合计|总价|一共|共计|总额|买了|块的|元的/u.test(t)
    )
      return
    const total = /总额|总价|合计|总金额|总共|共计|一共/u.test(t)
    const standalone = nums.length === 1 && !ordered && (!items.length || total)
    for (const [i, n] of nums.entries()) {
      accent = n.raw
      if (standalone || (i === 0 && total && n.position == null)) {
        if (main && main !== n.value && !ordered) return
        main = n.value
        continue
      }
      let index = n.position
      if (index == null && n.label) {
        const matches = items.flatMap((item, i) =>
          item.value === n.value && (!item.label || item.label === n.label) ? [i] : [])
        // A price is not an identity. Two equal amounts cannot determine
        // which line owns a newly mentioned product without an ordinal.
        if (matches.length > 1) return
        if (matches.length) index = matches[0]
      }
      index ??= items.length
      if (index > items.length || (items[index] && items[index].value !== n.value)) return
      items[index] = { ...items[index], value: n.value, unit: '元', ...(n.label ? { label: n.label } : {}) }
      action = 'expand'
    }
  } else if (inspect.test(t)) {
    action = 'inspect'
    accent = t.match(inspect)[0]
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
    ...(main && !state.main && /总额|总价|合计|总金额|总共|共计|一共/u.test(t) && { statedTotal: true }),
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
  const parts = [...new Set(t.match(layer) || [])]
  const items = state.items.slice()
  if (revise.test(t)) {
    const i = ordinal(t, '层') ?? (items.length === 1 ? 0 : null)
    if (!parts.length || i == null || !items[i]) return
    items[i] = item(parts.at(-1))
    return { items, accent: parts.at(-1), action: 'revise' }
  }
  if (assemble.test(t) && items.length && parts.every(part => part === '图层'))
    return { items, action: 'collapse', accent: t.match(assemble)[0], separated: false }
  const cue = t.match(flip) || t.match(inspect)
  const process = t.match(tool) || t.match(printing)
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
    if (!/(?:改成|改为|更正为|而是|应该是|正确的是)/u.test(t) || !phrase) return
    return { action: 'revise', items: [], accent: phrase, label: phrase }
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

export function directSpeech(rows) {
  const result = [],
    objects = new Map(),
    ids = new Set()
  let active, pending, replacement, recentPrint
  for (const row of rows || []) {
    const deferredPosition = pending
    const replace = replacement
    const priorPrint = recentPrint
    pending = null
    replacement = null
    recentPrint = null
    const t = publicText(row)
    if (!t) {
      active = null
      continue
    }
    const { id } = row
    if (ids.has(id)) continue
    ids.add(id)
    let topic = subject(t)
    // A named printed product can belong to the existing receipt. Require
    // both a literal price and a product name attached to a known amount.
    if (topic?.kind === 'print' && active?.kind === 'receipt' &&
      amounts(t).some(n => n.label?.includes(topic.label) &&
        active.items.some(item => item.value === n.value))) topic = undefined
    const back = revisit.test(t)
    // One neutral aside is common during a demonstration. Require a
    // specific craft action to continue after it; never cross a hidden row.
    if (!active && !topic && priorPrint && printing.test(t) && t.match(layer)) active = priorPrint
    const kind = topic?.kind || active?.kind
    if (!kind || topic === null) {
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
          !inspect.test(t) &&
          topic.label.slice(-2) !== previous.label.slice(-2)) ||
        (kind === 'print' && topic.label !== previous.label && topic.label !== '卡面') ||
        (kind === 'idea' && claim.test(t) && !revise.test(t) && !explain.test(t) && !compare.test(t)))
    )
      previous = null
    if (!previous && !topic) continue
    const state = previous || {
      owner: id,
      kind,
      label: topic.label,
      unit: kind === 'receipt' ? '元' : '',
      main: '',
      items: [],
    }
    const next =
      kind === 'receipt'
        ? billShot(
            state,
            t,
            previous === active ? deferredPosition : null,
            previous === active ? replace : null,
          )
        : kind === 'print'
          ? printShot(state, t)
          : ideaShot(state, t)
    if (!next) {
      if (active?.kind === 'print' && !topic && !revise.test(t)) recentPrint = active
      active = null
      continue
    }
    const shot = { ...state, ...next, id, action: back ? 'return' : previous ? next.action : 'introduce' }
    if (kind === 'receipt' && next.action === 'focus') pending = ordinal(t, '笔')
    if (kind === 'receipt' && next.action === 'revise' && state.items.length > shot.items.length)
      replacement = shot.items.length
    objects.set(shot.owner, shot)
    active = shot
    result.push(shot)
  }
  return result
}
