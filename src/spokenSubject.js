import { nameBoundary } from './spokenExcerpt.js'
import { fieldTextLimits } from './outlineText.js'
import { reportPending, reportText } from './reportPolicy.js'
import { disputed, isQuestion, unreliable } from './statementChecks.js'
import { disavowedTurn, evidenceScope, introducedScope } from './engine/evidence.js'
import { subjectName } from './engine/claimChecks.js'
import { openFragment } from './engine/clauseCoverage.js'
import { topicFragment } from './topicBoundary.js'

const cue = /(?:反复强调|再强调一次|最重要的是|关键在于|主要讨论|核心问题是|重点是|考虑|强调|关注|讨论|聊聊|想聊聊?|谈谈|围绕)[，,：: ]*/u
export const genericTopic =
  /^(?:我们|你们|这[个些]|大家|今天|现在|刚才|需要|可以|一下|这个问题|一件事|一个|方案|事情|问题|怎么|什么时候|什么|如何|是否|注意|继续|第[一二三四五六七八九十])|(?:一下|这个|什么|还是|需要|的|很|了|吗|呢|吧)$/u

// The older slide format and frequency hints still have a six-letter limit.
const shortCue = new RegExp(cue.source + '([a-zA-Z\\p{Script=Han}]{2,6})(?=$|[，,。！!]|这个问题|这件事)', 'gu')
export function cueTerm(text) {
  const terms = [...text.matchAll(shortCue)].map(m => m[1]).filter(t => !genericTopic.test(t))
  return terms.length === 1 ? terms[0] : null
}

const opening = /^(?:(?:我们?|咱们|大家|今天|本次|这次|现在|接下来|下面|然后|首先|继续|最后|先|再|来|想|要|得)[，, ]*){0,5}$/u
const clause = /[和与或]|以及|还有|怎么|如何|什么|为什么|什么时候|多少|哪里|是否|能够|正在|已经|应该|要不要|[了吗吧呢啊]$|^(?:把|将|让|拿|从|对|给|那[个些])/u
const clean = text => text.trim().replace(/[。！!]+$/u, '').trim()

export function topicIntroduction(text) {
  return cue.test(text)
}

// Only an entire, directly introduced phrase supplies its own boundaries.
// Never split it on a word break or borrow the next final to finish it.
export function declaredTopic(text) {
  if (typeof text !== 'string' || text.length > fieldTextLimits.point) return
  const line = clean(text)
  const marker = cue.exec(line)
  if (!marker || !opening.test(line.slice(0, marker.index)) || !reportText(line) || evidenceScope(line) ||
      unreliable.test(line) || disputed.test(line) || isQuestion(line)) return
  const name = line.slice(marker.index + marker[0].length).replace(/^一下/u, '')
    .replace(/(?:这个问题|这件事)$/u, '')
  if (name.length <= fieldTextLimits.heading && subjectName(name) && !genericTopic.test(name) &&
      !clause.test(name) && !cue.test(name) && !openFragment(name) && !Object.hasOwn(Object.prototype, name))
    return name
}

export function directFinal(record, records, ref) {
  return !reportPending(record) && (!records || !Number.isSafeInteger(ref) ||
    (!introducedScope(records, ref) && !disavowedTurn(records, ref)))
}

// A declined cue (an unfinished title, list, objection, etc.) must not get
// a second chance as an accidental substring match in the excerpt fallback.
export function recordedSubject(outline, record, records, ref) {
  if (!directFinal(record, records, ref)) return
  const text = clean(record.text)
  // Leave a definition, including a possible explanation after a breath,
  // to spokenExcerpt. It owns the precise naming phrase and its evidence.
  if (/[。！？?!；;\n“”「」『』"‘’]/u.test(text) || unreliable.test(text) || disputed.test(text) ||
      isQuestion(text) || nameBoundary(text) || nameBoundary(text.replace(/[，,][^，,]+$/u, ''))) return
  if (topicIntroduction(text)) return declaredTopic(text)
  const matches = outline.filter(b => b.spokenTopic && !b.excerptClosed && text.includes(b.label))
  if (!matches.length) return
  const owner = matches.reduce((a, b) => a.label.length >= b.label.length ? a : b)
  if (topicFragment(owner.label, text)) return
  const start = text.indexOf(owner.label)
  // Negating the predicate of an explicitly named subject still belongs
  // with that subject. Never extract only the positive part of the claim.
  const scope = evidenceScope(text)
  if (scope && !(scope === 'denial' && start === 0 &&
      /^(?:并[非不没未]|还没|不|没有|未曾|从未|暂不)/u.test(text.slice(owner.label.length)))) return
  // An embedded short name is redundant only when every occurrence is
  // inside the same longer title. Two separately named topics remain two.
  if (matches.some(b => b !== owner && (b.label === owner.label || text.indexOf(b.label) < start ||
      text.lastIndexOf(b.label) + b.label.length > start + owner.label.length))) return
  return owner.label
}
