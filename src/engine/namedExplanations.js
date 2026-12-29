import { fieldTextLimits } from '../live.js'
import { spokenExcerpt } from '../spokenExcerpt.js'
import { isQuestion } from '../statementChecks.js'
import { aside, evidenceScope, introducedScope, quotedScope } from './evidence.js'

const transition =
  /^(?:至于|接下来|下面|另[一外]|不同的|但是|不过|再看|再说|刚才|换个|反过来|除此之外|其他|新的|下一个)/u
const predicate =
  /(?:既能|既可以|不仅能|还能|还可以|能(?:够)?|就是指|指的是|可以|用来|用于|意味着|作用是|的用处是|的原理是|的功能是)/gu
const pronoun = /^(?:它|这(?:种方法|种模式|个方案|项技术|套系统|个工具|一做法|个概念|种机制))$/u
const ambiguity = /另一个|其他|别的|分别|一起叫|也叫|或者|还有|两种|两个|几种|多种|[、和与及或]/u
const generic = /^(?:这一|这[个种项套]|新一代|我们的|第[一二三四五六七八九十\d]|通用的|[大小]型的)/u

function explains(line, owner, names) {
  // A shortened name is useful only as the actual subject of the
  // explanation. A repeated adjective, object or shared prefix in two
  // names is not enough. Never match an arbitrary substring of a name.
  for (const match of line.matchAll(predicate)) {
    const noun = line.slice(0, match.index)
    if (!noun || /[，,、。；;：:?？!！]/u.test(noun) || ambiguity.test(noun)) return false
    if (pronoun.test(noun)) return true
    // Some words, such as technical terms for energy, contain a modal
    // verb themselves. Try the next predicate before abandoning the name.
    const word = noun.split('的').at(-1)
    if (
      /^[\p{Script=Han}]{3,}$/u.test(word) &&
      !generic.test(word) &&
      owner.label.startsWith(word) &&
      names.filter((n) => n.label.startsWith(word)).length === 1
    )
      return true
  }
  return false
}

// An offline excerpt may put the newly named method in one final and
// explain it in the next. Move the verified public point, retaining its
// own ID and references. Do not rewrite raw records, titles or edits.
export function attachNamedExplanations(topics, live, rows, blocked, topicByLabel) {
  if (live.writer !== 'excerpt' || live.needsReview || live.summaryReview || live.showcase) return
  const names = live.outline.filter((b) => b.spokenTopic)
  if (!names.length) return
  const byId = new Map(live.outline.map((b) => [b.topicId, b]))
  function eligible(i) {
    const r = live.records[i]
    return (
      r?.recorded &&
      r.speaker &&
      !r.provisional &&
      !r.speakerReview &&
      !r.withdrawn &&
      !r.imported &&
      !r.private &&
      !r.draft &&
      r.final !== false &&
      !r.partial &&
      !blocked.has(i) &&
      rows[i]?.text === r.text &&
      (!rows[i].decision || rows[i].decision.action === 'pass')
    )
  }
  for (let j = topics.length - 1; j > 0; j--) {
    const topic = topics[j],
      owner = topics[j - 1]
    const original = byId.get(topic.id),
      named = byId.get(owner.id)
    if (
      !original?.from ||
      !named?.spokenTopic ||
      named.excerptClosed ||
      named.label !== owner.label ||
      owner.points.length !== 1 ||
      owner.refs.length !== 1
    )
      continue
    const point = topic.points[0],
      anchor = owner.points[0]
    const pos = original.pointSources?.[0],
      prior = named.pointSources?.[0]
    if (
      !Number.isSafeInteger(pos) ||
      !Number.isSafeInteger(prior) ||
      pos <= prior ||
      pos > prior + 2 ||
      !eligible(prior) ||
      !eligible(pos) ||
      point?.refs?.length !== 1 ||
      anchor.refs.length !== 1 ||
      point.refs[0] !== rows[pos].sourceId ||
      anchor.refs[0] !== rows[prior].sourceId
    )
      continue
    const start = live.records[prior],
      next = live.records[pos]
    if (
      start.speaker !== next.speaker ||
      original.from !== next.speaker ||
      (pos - prior === 2 &&
        (!eligible(pos - 1) ||
          live.records[pos - 1].speaker !== next.speaker ||
          !aside.test(live.records[pos - 1].text)))
    )
      continue
    if (
      transition.test(next.text) ||
      isQuestion(next.text) ||
      ambiguity.test(start.text) ||
      evidenceScope(start.text) ||
      evidenceScope(next.text) ||
      introducedScope(live.records, prior) ||
      quotedScope(next.text, point.text) ||
      !explains(point.text, owner, names) ||
      names.some((b) => b !== named && next.text.includes(b.label))
    )
      continue
    const source = spokenExcerpt(start, fieldTextLimits.point)
    if (
      source?.label !== owner.label ||
      source.point !== anchor.text ||
      spokenExcerpt(next, fieldTextLimits.point)?.point !== point.text
    )
      continue
    owner.points.push(point)
    owner.refs.push(point.refs[0])
    topic.points.shift()
    if (!topic.points.some((p) => p.refs.includes(point.refs[0])))
      topic.refs = topic.refs.filter((r) => r !== point.refs[0])
    if (!topic.points.length) {
      topics.splice(j, 1)
      if (topicByLabel.get(topic.label) === topic.id) topicByLabel.delete(topic.label)
    }
  }
}
