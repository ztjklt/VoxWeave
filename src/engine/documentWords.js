// Shared clause and scope checks for the desktop service and canvas.
// Matching the words alone can never validate an edit or open a journal.
import { aside, precedingScope } from './transcript.js'
import { disputedReading } from './readingGuard.js'
import { reportPending, reportText } from '../reportPolicy.js'
import { disputed, unreliable } from '../statementChecks.js'
import { candidate, describeAmount, fits, prohibited, protectedDigits, readAmount } from './spokenValues.js'
import { countValue, inspectingBill, lookupInRecords, paymentBatch } from './receiptWords.js'

const kind = '对账单|报销单|报价单|结算单|付款单|采购单|账单|帐单|清单|收据|发票|小票|订单'
const total = '合计|总计|共计|总金额|总额|总价'
const documentName = new RegExp(kind, 'u')
const heading = new RegExp(
  '^(?:这是|这里是|现在是|手上是|打开|来看|看一下|出示|拿出|取出|展示|看看)?' +
  '(?:这|那|一)?(?:份|张|笔|个)?(' + kind + ')[，,：:](?:' + total + ')(?:为|是)?$', 'u')
const pointed = new RegExp('^这(?:一)?(?:份|张|笔|个)?(' + kind + ')的?', 'u')
const amountName = new RegExp('^(?:' + total + ')$', 'u')
const competitor = new RegExp(kind + '|' + total, 'u')
// A single named document can anchor its numbered rows without granting
// permission to change its stated amount. Only heading can prove a total.
const detailHeading = new RegExp(
  '^(?:(?:这|那|一)(?:份|张|笔|个)(\\p{Script=Han}{0,6}?))?(' + kind + ')的(?:金额|' + total + ')(?:为|是)$', 'u')
// A pause before the amount is optional in speech. The less formal
// wording can establish a list, never permission to revise its total.
const plainHeading = new RegExp(
  '^(?:这是|现在是|打开|来看|看一下|看看|出示|拿出|展示)?(?:这|那|一)?(?:张|份|笔|个)?(' + kind +
  ')的?(?:' + total + ')(?:为|是)?$', 'u')
const transactionHeading = new RegExp(
  '^(?:这是|现在是|打开|来看|看一下|看看|出示|拿出|展示)?(?:这|那|一)?(?:张|份|笔|个)?(?:购物|超市|电子)?(' + kind +
  ')[，,：:]?(?:上面|里面|其中|上|里)?有一?笔(.+)的(?:交易|支出|开支|消费|付款|支付)$', 'u')
const compareList = /^(?:请|我们|咱们)?(?:对比|比较|核对)(?:一下)?(?:这)?([一二两三四五六七八九十百0-9]{1,3})笔的?(?:金额|明细|价格)$/u
const pricedName = /^(?:一[张把套只包袋个杯盒件幅双支本枚根瓶顶台份块束条辆])?([\d.零〇一二两三四五六七八九十百千万点]+元)的([\p{Script=Han}A-Za-z]{1,12})$/u
const inspectLines = /^(?:我们|咱们|请)?(?:先|再)?(?:核对|核实|检查|查看|查阅)(?:一下)?(?:明细|分项|行项目)$/u
const numbered = /^(?:第[一二两三四五六七八九十百\d]+(?:项|笔|行|条|个)|首笔|末笔)/u
const generic = /^(?:分项|行项目|小计|单价|明细)/u
const field = /^(?:的)?(?:金额|明细|小计|单价|费用)?/u
const leaveLine = /^(?:请)?(?:先|暂时)?(?:勿|别|不要|禁止|不)(?:修改|调整|更正|改动|改|动)/u
const editLine = /^(?:修改|调整|更新|更正|纠正|修正|改)(?:成|为|到|至)/u
const currency = /^(?:元|美元|欧元|英镑|日元)$/u
const trim = text => text.trim().replace(/[。.]$/u, '').trim()
const squeeze = text => text.replace(/\s/gu, '')

// A line break must not separate the spoken owner from its total. This
// layout hint does not authorize a correction or expose a withheld final.
export const documentCaption = new RegExp('(?:' + kind + ').{0,10}[，,：:](?:上面|里面|其中|金额|总共|' + total + ')', 'u')

function totalShape(amount) {
  return !!amount && currency.test(amount.unit) && !amount.time && !amount.trail &&
    typeof amount.prefix === 'string' && heading.test(squeeze(amount.prefix))
}

export function originalTotal(before, amount, row) {
  return totalShape(amount) && typeof row?.text === 'string' && trim(row.text) === before
}

// Recognise the original shape independently of a changed or hidden
// transcript. Losing the proof cannot turn a document into a scalar.
export function documentEdit(edit) {
  return edit?.kind === 'value' && (edit.documentRefs != null ||
    (typeof edit.before === 'string' && totalShape(describeAmount(edit.before, true))))
}

// A generic "total" is not permission to choose the only visible scalar
// when a different document is also in scope. Hidden text may only veto.
function firstDocument(records, at) {
  for (let i = 0; i < at; i++) {
    const row = records[i]
    if (typeof row?.text === 'string' && row.speaker === records[at]?.speaker &&
        documentName.test(squeeze(row.text))) return i
  }
}

function countedDocument(records, at, name) {
  if (!numbered.test(name)) return
  const ref = firstDocument(records, at)
  if (ref == null || ref + 1 >= at) return
  const text = records[ref + 1]?.text
  if (typeof text === 'string' && countedOpening(squeeze(trim(text)))) return ref
}

export function documentRequest(records, at, input) {
  return (amountName.test(input.name) && firstDocument(records, at) != null) ||
    countedDocument(records, at, input.name) != null
}

// A labelled quotation of ONE complete line edit can explain a pause.
// Never turn the quoted amount into a claim or an instruction. The caller
// must still find that exact line in the same, continuously verified bill.
export function quotedLine(raw) {
  if (typeof raw !== 'string' || !/[“「『"]/u.test(raw)) return
  const text = squeeze(trim(raw))
  const lead = /^(?:仅|只是)?(?:引述|引用|转述)[：:]/u.exec(text)
  const tail = /[，,]?(?:这(?:句话|句)?|以上)?(?:只|仅仅?)?(?:是|为)(?:引述|引用|转述)$/u.exec(text)
  if (!!lead === !!tail) return
  const words = lead ? text.slice(lead[0].length) : text.slice(0, tail.index)
  if (!['“”', '「」', '『』', '""'].includes(words[0] + words.at(-1))) return
  const clause = trim(words.slice(1, -1))
  const index = numbered.exec(clause)?.[0]
  if (!index) return
  const body = clause.slice(index.length).replace(field, '')
  const verb = editLine.exec(body)
  if (!verb) return
  const amount = readAmount(body.slice(verb[0].length))
  if (amount && !amount.prefix && !amount.trail && currency.test(amount.unit))
    return { index, unit: amount.unit }
}

function lineItem(raw, name, unit, lines) {
  const quote = quotedLine(raw)
  if (quote) return quote.unit === unit && lines.has(quote.index)
  const text = squeeze(trim(raw))
  const body = text.replace(/^(?:检查|查看|核对|核实|看一下|再看|查阅|对比)/u, '')
  const explicit = pointed.exec(body)
  if (explicit && explicit[1] !== name) return false
  const item = body.slice(explicit?.[0].length || 0)
  if (competitor.test(item) || /[?？!！。；;，,]|[吗呢么吧]$/u.test(item)) return false
  // Looking at a line, or telling the presenter to leave it alone,
  // never contributes a number to the total.
  if (explicit && /^(?:明细|分项|逐项|行项目)$/u.test(item)) return true
  const payload = item.replace(leaveLine, '').replace(/^保留/u, '')
  const index = payload.match(numbered) || payload.match(generic)
  if (!index) return false
  const rest = payload.slice(index[0].length)
  if (!rest || rest === '明细') return !!explicit || payload !== item || body !== text
  if (payload !== item) return false
  if (numbered.test(index[0]) && leaveLine.exec(rest)?.[0] === rest) return true
  const amount = readAmount(rest)
  if (!amount || amount.time || amount.trail || amount.unit !== unit) return false
  const prefix = amount.prefix.replace(field, '')
  if (/^(?:是|为|共|有)?$/u.test(prefix)) {
    // An exact repeat is harmless. Two different figures for the same
    // line need an explicit correction before it can be referenced.
    if (body === text && numbered.test(index[0])) {
      if (lines.has(index[0]) && lines.get(index[0]) !== amount.value) return false
      lines.set(index[0], amount.value)
    }
    return true
  }
  if (body !== text || !lines.has(index[0]) || editLine.exec(prefix)?.[0] !== prefix) return false
  lines.set(index[0], amount.value)
  return true
}

function detailOwner(prefix) {
  const plain = plainHeading.exec(prefix)
  if (plain) return plain[1]
  const match = detailHeading.exec(prefix)
  if (!match || prohibited.test(prefix) || disputed.test(prefix) || unreliable.test(prefix)) return
  const qualifier = match[1] || ''
  if (competitor.test(qualifier) || /[这那另第和或与及不未无非]|其[他它]|[举示样反]例|引述|引用|转述/u.test(qualifier)) return
  return match[2]
}

function detailAmount(text) {
  const match = transactionHeading.exec(squeeze(trim(text)))
  if (!match) return describeAmount(trim(text), true)
  const amount = readAmount(match[2])
  if (amount && !amount.prefix && !amount.trail && currency.test(amount.unit))
    return { ...amount, document: match[1] }
}

// An independent purchase or a partial list is not a restatement. Each
// product needs a unique price in BOTH lists and all ordinals must be
// present. Preserve the original binding when a price changes later.
function namedItems(text, lines, unit) {
  const phrases = text.split(/[，,、]/u)
  if (unit !== '元' || phrases.length < 2 || phrases.length !== lines.size) return
  const byPrice = new Map()
  for (const [key, price] of lines) {
    const word = /^第(.+)笔$/u.exec(key)?.[1]
    const number = word && countValue(word)
    if (!number || number > lines.size || byPrice.has(price)) return
    byPrice.set(price, number)
  }
  const names = new Map()
  for (const phrase of phrases) {
    const detail = pricedName.exec(phrase)
    if (!detail || competitor.test(detail[2]) || disputed.test(phrase) || prohibited.test(phrase) ||
        unreliable.test(phrase) || /另外|又买|另买|改[成为]|并非|另[一笔]|还是|可能|不是|说错/u.test(phrase)) return
    const q = readAmount(detail[1])
    const number = q && byPrice.get(q.value)
    if (!number || names.has(number)) return
    names.set(number, detail[2])
  }
  return names
}

// A payment count and the first payment may share ONE final. Keep the
// original record intact. No other multi-clause row can open a batch.
function countedOpening(text) {
  const parts = /^([^，,：:；;。.!！]+?)[，,：:；;。]?((?:第一笔|第1笔|首笔).+)$/u.exec(text)
  const batch = parts && paymentBatch(parts[1])
  if (batch) return { ...batch, first: parts[2] }
}

// Only ordinary, consecutively numbered payments may extend this opening.
// A field reference, time, additional price, edit or lookup is not a row.
function nextPayment(text, unit, lines) {
  const match = /^(首笔|第([一二两三四五六七八九十百\d]+)笔)/u.exec(text)
  if (!match || (match[2] ? countValue(match[2]) : 1) !== lines.size + 1) return false
  const q = readAmount(text.slice(match[0].length))
  if (!q || q.unit !== unit || q.time || q.trail || !/^(?:的?金额)?(?:是|为)?$/u.test(q.prefix) ||
      !/^\d+(?:\.\d{1,2})?$/u.test(q.value)) return false
  lines.set(match[1], q.value)
  return true
}

// A successful clause parse must not select a similarly numbered point
// before this document. Check the entire instruction, including any old
// amount, before allowing the ordinary point resolver to see it.
function directPayment(records, ref, at, index, unit, lines) {
  if (!lines.has(index)) return false
  const command = candidate(trim(records[at].text), false)
  if (!command || command.convert || command.time || command.q.trail || command.q.unit !== unit ||
      !/^\d+(?:\.\d{1,2})?$/u.test(command.q.value) ||
      !command.name.startsWith(index) || command.name.slice(index.length).replace(field, '')) return false
  if (command.old && (command.old.value !== lines.get(index) || command.old.unit !== unit)) return false
  for (let i = 0; i < ref; i++) {
    const r = records[i]
    if (r?.speaker === records[at].speaker && typeof r.text === 'string' && squeeze(r.text).includes(index)) return false
  }
  // A heading cannot itself be the correction following a line quote.
  if (precedingScope(records, ref)) return false
  for (let i = ref - 1; i >= 0; i--) {
    const r = records[i]
    if (!r || r.speaker !== records[at].speaker || typeof r.text !== 'string') break
    if (aside.test(r.text.trim())) continue
    return !/(?:举例|示例|例子|假设|引述|引用|原话|原文|转述|演示|示意)/u.test(r.text) &&
      !disputed.test(r.text) && !unreliable.test(r.text)
  }
  return true
}

// Journal fields on a record can veto continuity, never create it. The
// actual point and edit must still pass the caller's source/version checks.
function originalRun(records, ref, at) {
  const ids = new Set()
  for (let i = ref; i <= at; i++) {
    const row = records[i]
    if (row.recorded !== true || disputedReading(row) ||
        (row.revision !== undefined && row.revision !== 1) ||
        [row.kind, row.event].some(k => k === 'replace' || k === 'split') ||
        /[\r\n]|\d\s+[\d.]|\.\s+\d/u.test(row.text.trim())) return false
    if (row.sourceId !== undefined) {
      if (typeof row.sourceId !== 'string' || !row.sourceId || ids.has(row.sourceId)) return false
      ids.add(row.sourceId)
    }
    for (const key of ['seq', 'order']) {
      if (row[key] === undefined && records[ref][key] === undefined) continue
      if (!Number.isSafeInteger(row[key]) || row[key] < (key === 'seq' ? 1 : 0) ||
          row[key] - records[ref][key] !== i - ref) return false
    }
  }
  return !ids.size || ids.size === at - ref + 1
}

// The parser can veto a detached line number before a point is chosen.
// Only documentProof below can authorize a total, using the real journal.
function documentLines(records, at, ref, amount, blocked, detail, target) {
  const speaker = records[at].speaker
  for (let i = 0; i < ref; i++) {
    const row = records[i]
    if (typeof row?.text === 'string' && row.speaker === speaker && competitor.test(squeeze(row.text))) return
  }
  const prefix = squeeze(amount.prefix)
  const name = heading.exec(prefix)?.[1] || (detail && (amount.document || detailOwner(prefix)))
  if (!name) return
  const lines = new Map()
  let inspected = false, searching = false, expected, firstInBatch
  for (let i = ref; i <= at; i++) {
    const r = records[i]
    if (blocked?.has(i) || !r?.recorded || r.speaker !== speaker || r.imported || r.replayed ||
        reportPending(r) || !reportText(r.text) || protectedDigits(r.text) ||
        [r.kind, r.event].some(state => state === 'draft' || state === 'withdraw')) return
    if (i === ref || i === at) continue
    if (detail) {
      const text = squeeze(trim(r.text))
      const batch = paymentBatch(text) || countedOpening(text)
      if (batch) {
        if (lines.size || expected || /又/u.test(text)) return
        if (batch.first) {
          if (i !== ref + 1 || !nextPayment(batch.first, amount.unit, lines)) return
          firstInBatch = lines.keys().next().value
        }
        expected = batch.count
        searching = inspected = false
        continue
      }
      if (firstInBatch) {
        if (lines.size >= expected || !nextPayment(text, amount.unit, lines)) return
        continue
      }
      if (searching) return
      if (inspected && lookupInRecords.test(text) && speaker) {
        searching = true
        continue
      }
      const bill = inspectingBill(text)
      inspected = !!bill && bill.endsWith(name) && !lines.size && !expected
      if (inspected || inspectLines.test(text)) continue
      const compare = compareList.exec(text)
      if (compare) {
        if (countValue(compare[1]) !== lines.size) return
        continue
      }
      const names = namedItems(text, lines, amount.unit)
      if (names) {
        if (detail.names || (expected && expected !== names.size)) return
        Object.assign(detail, { names, labelRef: i })
        continue
      }
    }
    if (!lineItem(r.text, name, amount.unit, lines)) return
    if (expected && lines.size > expected) return
  }
  if (searching) return
  if (firstInBatch) {
    if (!originalRun(records, ref, at)) return
    // The embedded first payment is context, not an independently editable
    // point. A later request needs its own explicit, standalone statement.
    if (target === firstInBatch || !directPayment(records, ref, at, target, amount.unit, lines)) return
  }
  return lines
}

// Undefined leaves ordinary non-document quantities to their own parser.
export function documentLineMatches(records, at, name, unit, blocked, detail = {}) {
  const index = numbered.exec(name)?.[0]
  if (!index || name.slice(index.length).replace(field, '') || (unit && !currency.test(unit))) return
  const ref = firstDocument(records, at)
  if (ref == null) {
    if (!index.endsWith('笔')) return
    // A missing or reassigned heading must not downgrade a counted run
    // to an unrelated scalar with the same ordinal.
    for (let i = 0; i < at; i++) {
      const text = records[i]?.text
      if (typeof text === 'string' && countedOpening(squeeze(trim(text)))) return false
    }
    return
  }
  const amount = detailAmount(records[ref].text)
  if (!amount || !unit || amount.unit !== unit || amount.time || amount.trail) return false
  return !!documentLines(records, at, ref, amount, blocked, detail, index)?.has(index)
}

// A trailing attribution ends this one quotation. Do not reinterpret a
// general forward cue, any other topic or an anonymous amount.
export function followsLineQuote(records, at) {
  const quote = quotedLine(records[at - 1]?.text)
  if (!quote || typeof records[at]?.text !== 'string') return false
  const text = trim(records[at].text)
  const input = candidate(text, false)
  if (!input || input.convert || input.old || input.time || input.q.trail || input.q.unit !== quote.unit ||
      !text.startsWith(input.name) || !editLine.test(text.slice(input.name.length)) ||
      !(input.name === quote.index || amountName.test(input.name))) return false
  return documentLineMatches(records, at, quote.index, quote.unit) === true
}

export function introducedScope(records, ref) {
  return precedingScope(records, ref, followsLineQuote)
}

export const numberedLine = name => numbered.test(name)

// Return the first row the editor must verify. Do not replace the
// address of the edited price with the address of its heading.
export function documentStart(records, at, ref, before, amount, input, blocked) {
  if (typeof records[at]?.text !== 'string' || input.quote !== trim(records[at].text)) return
  const start = countedDocument(records, at, input.name) ?? ref
  if (start !== ref) {
    // The heading and opening precede the editable point. Check those
    // journal entries too, but never move the edit's origin onto either.
    if (ref <= start + 1 || typeof records[ref]?.text !== 'string' || trim(records[ref].text) !== before ||
        amount.subject !== numbered.exec(input.name)?.[0] ||
        !fits({ ...amount, oldValue: amount.value }, input) ||
        !documentLineMatches(records, at, input.name, input.q.unit, blocked)) return
  } else if (!amountName.test(input.name) || input.old || !originalTotal(before, amount, records[ref]) ||
      !documentLines(records, at, ref, amount, blocked)) return
  return start
}
