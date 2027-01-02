// The recap can narrow a public point's role, never write a replacement.
// A final is not a sentence boundary. Keep the nearest complete utterances
// on both sides and the original indices for the presenter's source buttons.
import { reportPending } from '../reportPolicy.js'
import { denialLead, denialReply, isQuestion } from '../statementChecks.js'
import { adjacentPublicFinals, aside, evidenceScope } from './evidence.js'
import { contentRole } from './contentRoles.js'
import { oralReport, quotedAt } from './claimScope.js'
import { candidate, describeAmount, fits, prohibited } from './spokenValues.js'

export const mainCue =
  /^(?:(?:最后|因此|所以|那么)[，,\s]*)?(?:(?:主要|核心|基本|最终|我的|我们的)?(?:结论|主张|判断|观点|看法|重点)(?:是|在于|就是|为|如下|[，,:：])|(?:总结|概括)(?:一下|起来)|最重要的是|总之|由此可见|归根结底)/u
const personal = /^(?:所以|因此|总之|综上所述)[，,\s]*我(?:们)?认为[，,：:\s]*/u
const example = /^(?:(?:以下|下面|接下来|这里|这)?(?:我们?)?(?:只是?|是|要)?(?:先|再|来)?(?:举了?)?(?:一?个)?(?:例子|示例|案例|反例|反面的?例子)|比如说?|举例来说|例如)(?:是|如下)?$/u
const support = /^(?:支持(?:这个|这一)?(?:结论|判断|观点)的)?(?:依据|证据|理由|佐证)(?:是|为|如下|在于)$/u
const decision = /^(?:正式|最终|一致|会议|经表决|本次|大家|已|已经|经讨论)*(?:决定|决议|确定采用|确认通过|表决通过|敲定)$/u
const verify = /(?:还|仍|尚)?(?:需要?|要|得|有待|待|正在|在|未|没有)(?:进一步|再)?(?:确认|核实|核对)/u
export const unresolved = s => verify.test(s) || /未决定|未确定|有争议|再议|暂定/u.test(s)
const trim = s => s.trim().replace(/[，,。：:！!；;\s]+$/u, '')
function cue(s) {
  const line = trim(s)
  if (!line) return
  if (denialLead(line) || (oralReport(line) && /(?:说过?|讲过?|表示|指出|认为|提到|写道|原话是|告诉我(?:们)?)$/u.test(line)) ||
      /^(?:这|下面|以下)?(?:只是|是)?(?:一?个)?(?:假设|假想|推测|猜测|传闻|转述)$/u.test(line))
    return 'withhold'
  if (example.test(line)) return line.includes('反') ? 'counterexample' : 'example'
  if (verify.test(line) && /^(?:的是)?$/u.test(line.replace(verify, ''))) return 'pending'
  if (support.test(line)) return 'support'
  if (decision.test(line) || (mainCue.test(line) && !trim(line.replace(mainCue, '')))) return 'main'
}

// An excerpt can have a bare heading and a complete, already public
// quotation. The two displays must be able to reconstruct the very same
// words from this item alone. No fallback to private transcript text.
export function closingText(item) {
  if (!item || typeof item.text !== 'string') return
  const title = trim(item.text)
  if (!['main', 'support'].includes(cue(title))) return item.text
  const detail = item.detail
  if (typeof detail !== 'string' || detail.length > 56 || !detail.startsWith(title) ||
      !/^[，,：:\s]+[^，,：:\s。！？!?；;][^。！？!?；;\n]*[。！!]?$/u.test(detail.slice(title.length)) ||
      oralReport(detail) || isQuestion(detail)) return
  const frame = evidenceScope(detail)
  if (frame && frame !== 'denial') return
  return detail
}

// Older automatic outlines sometimes retain the original point and the
// literal command side by side. The matching command can veto a stale
// reading, but only the normal verified edit chain can create a revision.
function replaced(text, next) {
  if (!next || next.quoted || prohibited.test(next.words) || evidenceScope(next.words) ||
      oralReport(next.words) || unresolved(next.words)) return false
  const old = describeAmount(text)
  if (!old) return false
  const edit = candidate(next.words, false)
  return edit?.name === old.subject + old.attribute && edit.q.unit === old.unit &&
    fits({ ...old, oldValue: old.value }, edit) && edit.q.value !== old.value
}

// A correction of a named earlier subject must not silently withdraw an
// unrelated statement. Only explicit deictic references or immediate
// self-repair apply to the nearest utterance in the same speaker's run.
const repair = /^(?:不对[，,\s]*)?(?:我(?:们)?(?:刚才)?|刚才我(?:们)?)?(?:说错了|讲错了|说反了|记错了|口误了?|说得不对)(?=$|[，,：:\s])/u
const target = /^(?:刚才|刚刚|前面|上一?|这)(?:我(?:们)?)?(?:说的|讲的|的)?(?:那|这)?(?:一?[个条句])?(?:话|句子|说法|结论|决定|判断|观点)?$/u
function feedback(s) {
  const line = trim(s)
  if (!line || isQuestion(line) || /[“”「」『』"‘’]/u.test(line)) return
  if (denialReply(line) || repair.test(line)) return 'withhold'
  const words = line.split(/[，,：:]/u)[0]
  const verb = /(?:我(?:们)?)?(?:撤回|收回|撤销|作废)(?:了)?/u.exec(words)
  if (verb) {
    const left = words.slice(0, verb.index), right = words.slice(verb.index + verb[0].length)
    if ((!left && target.test(right)) || (!right && target.test(left))) return 'withhold'
  }
  const marker = /(?:只?是)(?:一?个)?(反例|例子|假设|转述)$/u.exec(words)
  if (marker && target.test(words.slice(0, marker.index)))
    return marker[1] === '例子' ? 'example' : marker[1] === '反例' ? 'counterexample' : 'withhold'
  const check = verify.exec(words)
  if (check && target.test(words.slice(0, check.index))) return 'pending'
}

const close = { '“': '”', '‘': '’', '「': '」', '『': '』', '"': '"' }
function segment(m, i, stack) {
  let offset = 0
  // A closing quote can start the segment after "…。" followed by a
  // fresh, first-person sentence. Keep offsets relative to the real row.
  while (stack.length && m[0][offset] === stack.at(-1)) {
    stack.pop()
    offset++
  }
  const words = m[0].slice(offset).trim()
  if (!words || aside.test(words)) return
  const quoted = stack.length > 0
  for (const c of words) {
    if (c === stack.at(-1)) stack.pop()
    else if (close[c]) stack.push(close[c])
  }
  return { i, words, start: m.index + offset, end: m.index + m[0].length, quoted, cue: cue(words) }
}

// Preserve an intact multi-sentence card if no later sentence changes
// its voice, role or certainty. Never choose an arbitrary repeated match.
function locate(parts, start, end, text) {
  const first = parts?.find(s => s.start <= start && start < s.end)
  if (!first || first.quoted || first.cue) return
  if (first.end >= end) return first
  let last = first
  while (last.end < end) {
    last = last.next
    if (!last || last.i !== first.i || last.quoted || last.cue || feedback(last.words) ||
        oralReport(last.words) || evidenceScope(last.words) || contentRole(last.words)) return
  }
  if (!text.startsWith(first.words) || !trim(text).endsWith(trim(last.words))) return
  return { ...first, next: last.next, end: last.end, words: text }
}

export function closingContext(projection, rows, index) {
  const parts = new Map()
  const stack = []
  let previous, prior
  for (const [i, row] of rows.entries()) {
    const record = projection.fallback.records?.[i]
    if (!row || index.get(row.sourceId) !== row || projection.blocked?.has(i) ||
        reportPending(record) || record.text !== row.text || (record.speaker || '') !== (row.speaker || '')) {
      previous = prior = undefined
      stack.length = 0
      continue
    }
    const current = { ...row, recorded: record.recorded, imported: record.imported, replayed: record.replayed,
      at: record.at, to: record.to }
    // An unlabelled channel can veto an unsafe quotation, but it cannot
    // transfer a positive assertion or provide another speaker's evidence.
    const gap = current.beginMs - prior?.endMs
    const unknown = !row.speaker && !prior?.speaker && current.recorded && prior?.recorded &&
      !current.imported && !prior.imported && !current.replayed && !prior.replayed &&
      ((current.beginMs == null && prior.endMs == null) || (gap >= -1000 && gap <= 3000))
    if (!unknown && (!prior || !adjacentPublicFinals(current, prior))) {
      previous = undefined
      stack.length = 0
    }
    const segments = []
    parts.set(row, segments)
    for (const m of row.text.matchAll(/[^。！？!?；;\n]+[。！？!?；;]?/gu)) {
      const part = segment(m, i, stack)
      if (!part) continue
      if (previous && i - previous.i <= 3) {
        previous.next = part
        part.previous = previous
      }
      segments.push(part)
      previous = part
    }
    prior = current
  }

  return (row, ref, text, correction) => {
    // The new label can combine the former subject and a new value.
    // pointEvidence has already verified every step. Inspect the turn
    // *after the change*, not the turn after the original value.
    if (correction) {
      const edit = rows[correction.index]
      const part = parts.get(edit)?.at(-1)
      if (!part || part.quoted) return
      const next = part.next
      const lead = next && !next.quoted && feedback(next.words)
      if (!lead) return { words: text }
      if (lead === 'withhold' || !edit.speaker) return
      return { words: text, lead, link: { index: next.i, role: '补充说明' } }
    }
    const excerpt = row.text.slice(ref.start, ref.end)
    const at = excerpt.indexOf(text)
    if (at < 0 || at !== excerpt.lastIndexOf(text)) return
    const start = ref.start + at, end = start + text.length
    const part = locate(parts.get(row), start, end, text)
    if (!part || quotedAt(row.text, start)) return
    const { next, words } = part
    const tail = row.text.slice(end, part.end).replace(/^[，,：:\s]+/u, '')
    // The speaker may qualify the point *inside* the selected card,
    // or directly after it. The writer's chosen end must not change that.
    const clauses = text.split(/[，,：:]/u)
    const attached = feedback(tail) || (clauses.length > 1 && feedback(clauses.at(-1)))
    const after = attached || (next && !next.quoted && feedback(next.words))
    if (after === 'withhold' || replaced(text, next)) return
    const own = feedback(words)
    if (own) {
      // A separate, explicitly stated decision can follow the repair.
      const prefix = trim(row.text.slice(part.start, start))
      if (own !== 'withhold' || !repair.test(prefix) || trim(prefix.replace(repair, '')) ||
          trim(tail) || contentRole(text) !== 'decision') return
    }
    const context = { words: own ? text : words, correctedDecision: !!own }
    const complete = trim(context.words) === trim(text)
    // An outer example or report controls a nested "my conclusion is".
    let lead
    for (let p = part.previous; p?.cue; p = p.previous) {
      if (p.quoted || p.cue === 'withhold') return
      if (!lead || !['main', 'support'].includes(p.cue)) lead = p
    }
    // A report followed by an objection can share this one sentence.
    // Leave the voice check to the full report/reply proof in sectionFor.
    const first = cue(words.split(/[，,：:]/u, 1)[0])
    const local = ['example', 'counterexample', 'pending'].includes(first) ? first : undefined
    const role = after || local || lead?.cue
    if (role && (complete || !['main', 'support'].includes(role))) {
      const source = after ? (attached ? part : next) : local ? part : lead
      if (source.i !== part.i && !row.speaker) {
        if (!['main', 'support'].includes(role)) return
      } else {
        context.lead = role
        if (source.i !== part.i) context.link = { index: source.i, role: after ? '补充说明' : '引导语' }
      }
    }
    if (complete && personal.test(words)) {
      const opinion = words.replace(personal, '')
      context.personal = !!trim(opinion) && !oralReport(opinion) && !evidenceScope(opinion)
    }
    return context
  }
}
