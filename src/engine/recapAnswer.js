import { disputed, isQuestion, unreliable } from '../statementChecks.js'

function milliseconds(precise, value) {
  if (Number.isFinite(precise)) return precise
  if (Number.isFinite(value)) return value * 1000
  if (typeof value === 'string' && /^\d{1,3}:(?:[0-5]\d:)?[0-5]\d$/u.test(value))
    return value.split(':').reduce((s, v) => s * 60 + Number(v), 0) * 1000
}

// A short sign-off can be withheld for speaker review. Recognise a complete
// first-person answer from the preceding public finals alone. The recap
// establishes context, but no words or speaker metadata are copied from it.
export function recapAnswer(row, prior, start) {
  if (!row?.speaker || row.speaker !== prior?.speaker || row.speaker !== start?.speaker) return
  for (const [a, b] of [[start, prior], [prior, row]]) {
    const gap = milliseconds(b.beginMs, b.begin ?? b.at) - milliseconds(a.endMs, a.end ?? a.to)
    if (!Number.isFinite(gap) || gap < -1000 || gap > 4000) return
  }
  if ([start, prior, row].some(r => r.provisional || r.verifiedShort || r.speakerReview || r.private ||
      r.withdrawn || r.draft || r.partial || r.final === false || !r.text ||
      /撤回|换个话题|改口|作废|收回|口误|更正|另一个(?:话题|案例)|[“”「」]/u.test(r.text))) return
  if (!/^回到(?:今天的|开头的|最初的|我们今天的)?(?:题目|主题|问题)/u.test(start.text)) return
  // A pause on either side of the objection to the preceding claim
  // should give the same answer. Never approve a claim the speaker is
  // introducing to dispute or quote it.
  const turn = /^(?:可是|但是|然而|不过)[，,\s]*我们/u.test(prior.text)
  const afterTurn = /(?:可是|但是|然而|不过)[，,\s]*我们不(?:相信|认同|同意)(?:上述说法|这种说法)?[，,。！!\s]*$/u.test(start.text) &&
    /^因为[，,\s]*(?:其实)?[^？?]+/u.test(prior.text)
  if ((!turn && !afterTurn) ||
      /(?:下(?:面|边|一)|以下|接下来|如下|这番话|原话是|有一种说法|举个例子|反例|转述|引用)|(?:反对|不(?:赞成|接受|认可|相信|同意|认同))[，。,:：\s]*$/u.test(prior.text)) return
  if (isQuestion(prior.text) || /(?:是否|有没有|不是|并非|如果|假如|有人说|据说|转述|例如|比如|假设|不认为)[，,：:\s]*$/u.test(prior.text)) return
  const words = row.text.trim()
  if (unreliable.test(words) || disputed.test(words) ||
      /否认|不是|是否|没有|不一定|误传|假如|据称|据传|有人说|未必|不能|要求|希望|打算|猜测|想象|听说|转述/u.test(words)) return
  const answer = /^(?:而且|所以|因此)?[，,\s]*(通过([\p{Script=Han}]{2,7}?)[，,]?(?:其实)?我们才能(?:一起|共同)?(?:来)?(?:讨论|找到|得出|给出|确定|探讨|形成)[\p{Script=Han}]{2,14}的(?:最好|最终)(?:答案|结论))[。！!]?$/u.exec(words)
  if (answer && !/[没无不]/u.test(answer[2]))
    return { label: answer[2], points: [answer[1]] }
}
