// Writer acceptance is a second input boundary. Server filtering alone
// cannot protect retries, older producer versions and restored results.
import { anchored } from './dictated.js'
import { assertsCause, exchangeRole, oralReport, quotedAt, supportedAssertion } from './claimScope.js'
import { disavowedTurn, evidenceScope, introducedScope, quotedScope, unframedAdvice, validRef } from './evidence.js'
import { compact, describeAmount, measures, sameFact, timeOf } from './spokenValues.js'
import { disputed, isQuestion, unreliable } from '../statementChecks.js'
import { reportPending, reportText } from '../reportPolicy.js'
import { nameBoundary, spokenExcerpt } from '../spokenExcerpt.js'
import { projectionPolicy } from '../stageRelations.js'
import {
  alteredAttribution,
  containedExample,
  directReply,
  contentRole,
  declaredBody,
  isTransition,
  qualifiedClaim,
  qualifiedHeading,
  scopedWords,
} from './contentRoles.js'

// Require the same predicate between the same two arguments, in reverse.
// A mere anagram, shared verb or explicit two-way comparison is insufficient.
export function opposite(a, b) {
  if (
    !a ||
    !b ||
    a === b ||
    a.length < 3 ||
    a.length > 24 ||
    a.length !== b.length ||
    /[^\p{L}]|相互|彼此|不|没|未|假如|如果|可能|例如|互相/u.test(a + b)
  )
    return false
  for (let l = 1; l <= Math.min(10, a.length - 2); l++)
    for (let r = 1; r <= Math.min(10, a.length - l - 1); r++) {
      const verb = a.slice(l, -r)
      if (/^(?:是|和|与|比|或|的|还是|也是)$/u.test(verb) || verb.length > 5) continue
      if (a.slice(-r) + verb + a.slice(0, l) === b && a.slice(0, l) !== a.slice(-r)) return true
    }
  return false
}

const clauses = (text) =>
  text
    .split(/[，。！？；,!?;\n]/u)
    .map((s) => s.trim())
    .filter(Boolean)
const restrictions =
  /(?:至少|至多|不少于|多于|少于|不超过|大约|大概|将近|约|以上|以下|左右|超过|估计|预计|计划|拟定|拟将|预期|原本|本来|暂时|暂不)/gu

// Seeing a pair of prices is not proof of shared ownership, joint billing
// or a common transaction. A heading is also a claim. Use the actual
// cited clause, never another transaction in the same transcript row.
const sharedCharge =
  /(?:(?:属于|归于)?(?<!合|相)同(?:属(?:于)?|归)?一?(?:个|张|份|条)?(?:订单|合同|账户|账号|项目|发票|收据|交易|批次?|单|笔)|(?:合并|共同|一起|一并|一同|统一)(?:开票|报销|支付|付款|结算|收费|计费|采购|下单))/gu
const cash =
  /(?:\d+(?:\.\d+)?|[一二两三四五六七八九十百千万亿零]+)\s*(?:[万亿千百美欧日港]?元|块(?:钱|(?=$|费用|成本|开支|货款|[，。！？；、,.!?;\s])))/u
const charge = (s) => s.normalize('NFKC').replace(/\s/gu, '')
export function supportsCharge(point, label, excerpt) {
  const links = (label + ' ' + point).match(sharedCharge)
  if (!links) return true
  const at = excerpt.indexOf(point)
  if (at < 0 || at !== excerpt.lastIndexOf(point)) return false
  const before = excerpt.slice(0, at).split(/[。！？!?；;，,\n]/u).at(-1)
  const after = excerpt.slice(at + point.length).split(/[。！？!?；;，,\n]/u)[0]
  const part = before + point + after
  const frame = evidenceScope(part)
  if (label.match(sharedCharge) && frame !== evidenceScope(label)) return false
  return links.every((link) => part.includes(link)) && (!frame || frame === evidenceScope(point))
}
function feeOwner(text) {
  const words = charge(text)
  const m = /^([\p{L}]{2,18})(?:收费|的)((?:\d+(?:\.\d+)?|[一二两三四五六七八九十百千万亿零]+)(?:万元|元|块钱?))(?:费用)?$/u.exec(words)
  if (m) return m[1] + ' ' + m[2]
}
// Older automatic points have no stored span. A recognized fee and its
// owner must survive the same check against their final as a new point.
export function supportsSavedCharge(point, label, source) {
  return supportsCharge(point, label, source) &&
    (!cash.test(point) || !feeOwner(point) || numericSupport(point, source))
}
function jointItem(point, s) {
  if (!s.endsWith(point)) return false
  const intro = s.slice(0, -point.length)
  const cues = intro.match(sharedCharge)
  return cues?.length === 1 && intro.startsWith(cues[0]) &&
    /^(?:还有|另有|包括|其中)$/u.test(intro.slice(cues[0].length))
}
function numericSupport(point, excerpt) {
  const values = measures(point)
  const price = cash.test(point)
  if (!values.length && !price) return true
  const amounts = measures(excerpt)
  if (!values.every((n) => amounts.includes(n))) return false
  const amount = values.length && describeAmount(point)
  if (!amount) {
    if (!price || excerpt.trim().replace(/[。！!]$/u, '') === point) return true
    const fee = feeOwner(point)
    return clauses(excerpt).some((s) =>
      s === point || jointItem(point, s) || (!!fee && feeOwner(s) === fee)
    )
  }
  if (price && point.includes('，') && point.match(sharedCharge) &&
      evidenceScope(point) === 'denial' &&
      excerpt.trim().replace(/[。！!]$/u, '') === point) return true
  // Matching a bag of numbers is insufficient. A speaker can put several
  // measures, owners and periods in one final or even one quoted range.
  return clauses(excerpt).some((s) => {
    if (!measures(s).includes(amount.value + amount.unit)) return false
    if (timeOf(s) !== amount.time || (s.match(restrictions) || []).some((t) => !point.includes(t)))
      return false
    if (compact(s) === compact(point)) return true
    // An actual joint charge can have an explicit lead-in followed by
    // the literal item. Do not clip dates, denials or a longer name.
    if (price && jointItem(point, s)) return true
    const source = describeAmount(s)
    return source && source.value === amount.value && sameFact(amount, source)
  })
}
const end = /[。！？!?；;\n]/u
function neighbourhood(text, start, stop) {
  const first = text.slice(0, start).split(end).at(-1)
  const tail = text.slice(stop)
  const next = tail.search(end)
  return (
    first +
    text.slice(start, stop) +
    (end.test(text[stop - 1]) ? '' : tail.slice(0, next === -1 ? undefined : next + 1))
  )
}

// The title is often shown before the sentence becomes legible. Evidence
// for a whole quotation does not make its inner proposition a safe title.
const titleWords = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter('zh', { granularity: 'word' }) : null
const framing = /[“「『？?]|(?<!小|解|传|评)说(?!明|法|教)|(?<!名|简|俗|又)称(?!重|谓|号|呼)|认为|表示|反馈|提议|问道|请问|追问|引述|反对|反映|提醒|希望|主张|传言|提到|提出|指出|写道|告诉|只有|只要|除非|一旦|拟将|计划(?:把|于|将|在)|暂缓|待定|待确认|待确定|不(?!锈钢|同|足)|未(?!来)|没|否认|请别|勿|禁止|辟谣/u
const subjectStart = /(?:^|[，,：:“「『]|说|称|表示|提到|认为|提议|提醒|反馈|问|建议|如果|只有|关于)$/u
const subjectEnd = /^(?:[，,：:]|有没|是|不|没|未|尚|暂|仍|已|会|能|需|将|才|就|从未|并未|并非|并不|可以|应|如何|究竟|到底|何时|是否|能否|可能|本周|周末|今日|明天|昨天|更正为|更正到)/u
const assertion = /已经?|了|能够|可以|应该|必须|导致|造成|通过|取消|停止|变成|确认|确定|批准|增加|减少|需要|应当|禁止|不再|主张|有人|据说/u
// A whole proposition can be the grammatical subject of a denial. The
// words before "is untrue" or "is still unconfirmed" are not a noun.
const aboutClaim = /^.{0,10}(?:属实|非事实|不是事实|谣言|传闻|误传|假设|辟谣|假消息|道听途说|口误|说错|误解|打比方|有误(?!差)|不准确|不正确|不成立|不可靠|未(?:得到|获)?证实|是否(?:正确|准确|真实|成立|可靠|可信))/u
const neutral = /^(?:(?:原文)?(?:记录|片段)\s*\d+|发言要点|现场提问|口头更正|观点分歧)$/u
const hearsay = /^(?:的(?:事情|内容|消息|报道))?(?:只|仅|还|仍|不过|也)*(?:是|为|属于|算是)(?:一[则个种]?|未经证实的|没有根据的)?(?:传言|传闻|谣传|流言|猜测|推测|假定|假象|误会|误报|设想|假说|臆测)/u
function omittedWords(label, row) {
  let cursor = 0
  for (const unit of label.replace(/[\s\p{P}]/gu, '')) {
    const found = row.indexOf(unit, cursor)
    if (found < 0) return false
    cursor = found + unit.length
  }
  return cursor > 0
}
// A naming verb is not a report when the entire final is an explicit
// declaration. Use the same literal name checks as the excerpt path.
function declaredName(label, point, row) {
  const text = row.replace(/[。！!]$/u, '')
  if (!text.endsWith(label) || !/(?:称作|称为)/u.test(text) ||
      point.replace(/[。！!]$/u, '') !== text || nameBoundary(text)?.label !== label ||
      framing.test(text.replace(/称(?:作|为)/u, '')) || evidenceScope(text) ||
      disputed.test(text) || unreliable.test(text) || isQuestion(text)) return false
  const excerpt = spokenExcerpt({ text }, 40)
  return excerpt?.label === label && excerpt.point === text
}

// When proposals are the object of a future task or a decision is still
// pending, the stated subject can stand on its own. Require the complete
// predicate in the body. The subject must not itself assert a result.
const outcome = /(?:停业|关闭|开业|开通|延期|调整|涨价|降价|暂停|开放|放开|获批|停用|下调|上调|实施|搬迁|变更|封闭|延长|恢复|停工|停运|达成|完成|生效|启动|成立|开工|决定|实行|支持|拒绝|变动|降低|投产|结束|撤销)$/u
export function subjectName(label) {
  return /^[\p{L}][\p{L}\d]{1,15}$/u.test(label) &&
    !outcome.test(label) && !framing.test(label) && !assertion.test(label)
}
export function literalSubject(label, text) {
  return text.startsWith(label) && subjectName(label) &&
    titleWords?.segment(text).containing(label.length)?.index === label.length
}

// Separate the stated position from its object. A heading may identify
// the actor in a proposal, but must not promote the action to a fact.
const position = /^(?:我(?:们)?|本人|本组|正方|反方)(?:也|仍然|明确|坚决|完全|依然)*(支持|赞成|赞同|同意|反对|不支持|不赞成|不赞同|不同意)(\p{L}+)$/u
const proposal = /^(?:增(?:设|加|开|配|建)|减(?:少|免)|加(?:装|建|强)|降低|提(?:高|升|供)|延(?:长|迟)|缩(?:短|减)|扩(?:建|大)|改(?:善|造|变)|调整|设(?:立|置)|建(?:立|设)|开(?:设|放|办)|停(?:止|用)|撤销|采用|引入|招收|采购|安装|配备|更换|恢复|保留|修订|实行|实施|试行|执行|取消)\p{L}{2,}$/u
export function firstHandPosition(label, point, source) {
  const text = source.replace(/[。！!]$/u, '')
  if (text !== point.replace(/[。！!]$/u, '') || isQuestion(text) || disputed.test(text)) return
  const parts = position.exec(text)
  if (!parts) return
  const [, verb, target] = parts
  if (!literalSubject(label, target) ||
      (label.length > 2 && titleWords.segment(target).containing(0)?.segment !== label) ||
      !proposal.test(target.slice(label.length)) || framing.test(target) || evidenceScope(target) ||
      /属实|事实|曾经|传闻|谣言|错误/u.test(target)) return
  return { target, supports: !/^(?:反|不)/u.test(verb) }
}

function completeSubject(label, point, row) {
  const text = row.replace(/[。！!]$/u, '')
  if (point.replace(/[。！!]$/u, '') !== text || !literalSubject(label, text)) return false
  const rest = text.slice(label.length)
  return /^(?:(?:还需(?:要)?|还?要)(?!是|不要|求|等)\p{L}{2,14}(?:建议|提议|反馈)|还(?:有|剩下|包括)\p{L}{2,14}(?:待定|待确认|待确定|尚未确定))$/u.test(rest) &&
    !/否认|传言|消息|推测|事实|说法|是否|计划|不实|证实|核实|成立|怀疑|误传|谣言|未必|假设/u.test(rest)
}

function roleSubject(label, point, row) {
  const body = declaredBody(point, row)
  if (!body || !literalSubject(label, body) || isQuestion(body) ||
      unreliable.test(body) || disputed.test(body) || aboutClaim.test(body.slice(label.length))) return false
  return body.length > label.length + 1
}

// A complete counterexample can refer to a subject already established
// in another public turn. Its words cannot establish a new assertion.
export function priorRoleSubject(live, rows, blocked, label, point, at) {
  const row = live.records[at], text = row?.text
  if (!text || point !== text.replace(/[。！!]$/u, '') || contentRole(point, text) !== 'counterexample' ||
      !row.recorded || row.imported || row.replayed || !row.speaker || reportPending(row) ||
      rows[at]?.text !== text || blocked?.has(at) || !subjectName(label) ||
      introducedScope(live.records, at) || disavowedTurn(live.records, at) ||
      !literalSubject(label, declaredBody(point, text) || '')) return false
  const topics = live.outline.filter(t => t.label === label)
  const topic = topics[0], refs = live.sources?.[label]
  if (topics.length !== 1 || topic.from || reportPending(topic) || !Array.isArray(refs)) return false
  return topic.points.some((p, k) => {
    const i = topic.pointSources?.[k], r = live.records[i]
    return Number.isSafeInteger(i) && i < at && refs.includes(i) && !blocked?.has(i) &&
      r?.recorded && !r.imported && !r.replayed && !reportPending(r) && r.speaker === row.speaker &&
      rows[i]?.text === r.text && !introducedScope(live.records, i) && !disavowedTurn(live.records, i) &&
      contentRole(p, r.text) === 'claim' && roleSubject(label, p, r.text) && !headingRisk(label, p, r.text, true)
  })
}

// An example can stand on its own with its original role and evidence.
// That exception belongs to the body only. A title is read without the role.
function supportedBody(point, local) {
  return supportedAssertion(point, local) || containedExample(point, local)
}

export function headingRisk(label, point, source, saved = false) {
  if (!saved && label === '发言要点' && source && !source.includes(label) && framing.test(source)) return 'scope'
  if (!label || !source) return
  const here = source.indexOf(point)
  const row = (here >= 0 && here === source.lastIndexOf(point)
    ? neighbourhood(source, here, here + point.length) : source).trim()
  if (assertsCause(label) && !supportedAssertion(label, row)) return 'scope'
  if (saved && (assertsCause(point) || (here >= 0 && oralReport(row))) &&
      (quotedAt(source, here) || (!supportedBody(point, row) && !directReply(point, source) &&
        !exchangeRole(point, source)))) return 'scope'
  if (neutral.test(label)) return
  if (label === row.replace(/[。！!]+$/u, '')) return
  const start = row.indexOf(label)
  const stop = start + label.length
  const once = start >= 0 && start === row.lastIndexOf(label)
  const suffix = row.slice(stop)
  if (once && (aboutClaim.test(suffix) || hearsay.test(suffix))) return 'scope'
  // "有误差" describes a measurement tolerance, not the admission "有误".
  // Keep all other signals and never modify the actual title or evidence.
  const stance = evidenceScope(row.replace(/有(?=误差)/gu, ''))
  if (framing.test(row) || disputed.test(row) || unreliable.test(row) || stance || isQuestion(row)) {
    if (once && outcome.test(label)) return 'scope'
    // Old maps include editorial section names. Without an asserted
    // outcome or a clipped claim here, this is not evidence to block
    // the section and its independently supported neighbouring points.
    if (saved && !once && !assertion.test(label) && !omittedWords(label, row)) return
    if (once && row === source.trim() && !assertion.test(label) && !framing.test(label) &&
        (declaredName(label, point, row) || completeSubject(label, point, row) || roleSubject(label, point, row))) return
    // A standalone, literal subject is safe even if the following
    // predicate is quoted, conditional, negative or interrogative.
    if (!once || !subjectStart.test(row.slice(0, start)) || !subjectEnd.test(suffix) ||
        assertion.test(label) || framing.test(label)) return 'scope'
  }
  if (saved || !once || start || stop >= row.length) return
  // Reject a unique leading prefix cut *inside* a word, never infer the
  // missing characters from the source or append the next number.
  if (titleWords?.segment(row).containing(stop)?.index < stop ||
      (!/[\p{P}\s]/u.test(row[stop]) &&
       /(?:(?:可以|已经|应当|必须|允许|需要|计划|应该)\p{Script=Han}?|因为|如果|除非|只有|所以|能够|为了|打算|建议|准备|沿|到|向|从|把|被|将|的|与|和|为|是|让|由)$/u.test(label)))
    return 'cut'
}
function safeClaim(point, text, start, stop) {
  if (quotedScope(text, point, start, stop) || alteredAttribution(point, text)) return false
  const excerpt = text.slice(start, stop)
  if (quotedAt(text, start + Math.max(0, excerpt.indexOf(point)))) return false
  const scope = neighbourhood(text, start, stop)
  const self = /^(?:依我看|在我看来|我的(?:结论|意见|建议|看法)|我(?:们)?(?:认为|主张|声明|决定|建议|反对|坚持|不同意))/u
  // "My own view is …" following a complete, independent "…'s
  // suggestion." has its own scope. Never reset a denial or quotation.
  const independent = self.test(point) && evidenceScope(scope) === 'conditional' &&
    scopedWords(scope, point).trim().replace(/[。！!]$/u, '') === point &&
    /(?:建议|意见|主张|提议|看法|设想|提案)[。!！；;\n]\s*$/u.test(scope.slice(0, scope.indexOf(point))) &&
    !/(?:如果|假如|假设|一旦|除非|只要|难道|反例|错误|[“「『])/u.test(scope)
  const exchange = directReply(point, text) || exchangeRole(point, text)
  const context = evidenceScope(independent || exchange ? point : scope)
  if (context === 'rhetorical') return false
  if (
    context &&
    context !== evidenceScope(point) &&
    !(context === 'example' && containedExample(point, scope))
  )
    return false
  const local = scope.includes(point) ? scopedWords(scope, point) : scope
  if (!qualifiedClaim(point, local)) return false
  if (!exchange && !supportedBody(point, local)) return false
  if (!excerpt.includes(point) && (assertsCause(point) || oralReport(point)) &&
      !supportedAssertion(point, excerpt)) return false
  if (isQuestion(scope) && !isQuestion(point)) return false
  if (clauses(scope).some((s) => opposite(compact(s), compact(point)))) return false
  if (!numericSupport(point, excerpt)) return false
  // A short range can start midway through the negation, the name of a
  // larger entity, a time restriction, or a number.
  if ((/\d/u.test(point) || cash.test(point)) && !numericSupport(point, scope)) return false
  return true
}

function uniqueSpan(points, spans, point, ref) {
  let hit
  for (let i = 0; i < points.length; i++) {
    if (points[i] !== point || spans[i]?.ref !== ref) continue
    if (hit) return
    hit = spans[i]
  }
  return hit
}

export function checkedOutline(live, refs, result, rows, outline, blocked, screening) {
  const originals = result.outline.flatMap((b) => b.points)
  const spans = result.audit?.accepted
  const aligned = Array.isArray(spans) && spans.length === originals.length
  const index = new Map(refs.map((i) => [rows[i].sourceId, rows[i]]))
  let occupied, policy = screening?.policy, next = 0
  return outline.flatMap((b) => {
    const points = [],
      pointSources = []
    let label = b.label
    for (const [j, p] of b.points.entries()) {
      const ref = b.pointSources?.[j] ?? (refs.length === 1 ? refs[0] : null)
      if (
        !refs.includes(ref) ||
        introducedScope(live.records, ref) ||
        disavowedTurn(live.records, ref) ||
        isTransition(p)
      )
        continue
      // A late retry may rename an already committed excerpt. A heading
      // change alone cannot create another independent correction target.
      if (
        live.outline.some((topic) =>
          topic.points.some(
            (old, index) => topic.pointSources?.[index] === ref && compact(old) === compact(p),
          ),
        )
      )
        continue
      const row = rows[ref]
      const literalQuestion = isQuestion(row.text) && p === row.text.trim()
      const span = aligned ? uniqueSpan(originals, spans, p, ref) : undefined
      if (result.audit && !span && !literalQuestion) continue
      const start = span ? span.start : 0,
        stop = span ? span.end : row.text.length
      if (!validRef({ sourceId: row.sourceId, revision: row.revision, start, end: stop }, index)) continue
      const excerpt = row.text.slice(start, stop)
      if (!literalQuestion && !anchored(p, excerpt)) continue
      if (!safeClaim(p, row.text, start, stop)) continue
      if (!supportsCharge(p, b.label, excerpt)) continue
      if (unframedAdvice(live.records[ref], p, live.records, ref) ||
          unframedAdvice(live.records[ref], b.label, live.records, ref)) continue
      if (b.points.length === 1) label = qualifiedHeading(live, b.label, p, row.text, blocked)
      // A heading may be a noun selected for readability. An asserted
      // number or an inverted direction in the heading needs evidence too.
      if (clauses(row.text).some((s) => opposite(compact(s), compact(b.label)))) continue
      if (!numericSupport(b.label, row.text)) {
        // A truncated year or amount is not a defensible heading. Fall
        // back only to the literal subject of this verified measurement.
        const subject = describeAmount(p)?.subject
        if (
          !subject ||
          subject.length > 12 ||
          !excerpt.includes(subject) ||
          (points.length && label !== subject)
        )
          continue
        label = subject
      }
      if (label !== b.label && !excerpt.includes(label)) continue
      if (
        live.outline.some(
          (topic) =>
            topic.label === label &&
            topic.points.some(
              (old, k) =>
                compact(old) === compact(p) &&
                topic.pointSources?.[k] === ref - 1 &&
                live.records[ref - 1]?.speaker === live.records[ref]?.speaker,
            ),
        )
      )
        continue
      points.push(p)
      pointSources.push(ref)
    }
    if (!points.length) return []
    if (points.some((point, i) => headingRisk(label, point, rows[pointSources[i]].text) &&
        !priorRoleSubject(live, rows, blocked, label, point, pointSources[i]))) {
      // Keep an independently verified body. An anonymous heading never
      // inherits an unrelated subject, speaker or associated picture.
      policy ||= projectionPolicy(live)
      if (screening?.retired(label) || !reportText(label) || !policy.safe(label)) return []
      occupied ||= new Set([...live.outline, ...outline].map(t => t.label))
      // When a word boundary makes a short label uncertain, the complete
      // spoken claim may still fit. Retain the speaker's own role marker.
      const raw = rows[pointSources[0]].text
      const full = raw.replace(/[。！!]$/u, '')
      const body = points.length === 1 && contentRole(points[0], raw) === 'claim' && declaredBody(points[0], raw)
      if (body && body === points[0] && body.startsWith(label) && subjectName(label) &&
          body.length > label.length && full.length <= 14 && !evidenceScope(body) &&
          !isQuestion(body) && !unreliable.test(body) && !disputed.test(body) && !framing.test(body) &&
          !occupied.has(full) && !screening?.retired(full) && reportText(full) && policy.safe(full) &&
          ![live.photos, live.sources, live.reactions, live.citations, live.emphasis]
            .some(map => map && Object.hasOwn(map, full))) {
        occupied.add(full)
        return [{ ...b, label: full, points, pointSources }]
      }
      do {
        label = '片段 ' + ++next
      } while (occupied.has(label) || [live.photos, live.sources, live.reactions, live.citations, live.emphasis]
        .some(map => map && Object.hasOwn(map, label)))
    }
    return [{ ...b, label, points, pointSources }]
  })
}
