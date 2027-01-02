import { hasConditionalContext } from '../captionScope.js'
import { beforeCue, afterCue, supportedAssertion } from '../engine/claimScope.js'
import { quotedScope } from '../engine/evidence.js'
import { staticIllustrationLabel } from '../fieldIllustrations.js'
import { denialConfinedToLead, sourceOnly, numericPoint, seriousPoint } from '../pen/intent.js'
import { sharedTerm } from '../speechRelations.js'
import { actionClause } from '../spokenAction.js'
import { denialLead, denialReply, disputed, isQuestion, unreliable } from '../statementChecks.js'
import { liveSourceSafe } from './album.js'
import { commentary, deniedMotion } from './utterance.js'
import { suppressAccent } from './visualAccent.js'

// A reply can disown a saved, positive excerpt. In particular, a comma
// followed by a first-person denial is not necessarily a change of topic.
export function disownedExcerpt({ text, detail }) {
  if (typeof detail !== 'string' || !text) return false
  const start = detail.indexOf(text)
  if (start < 0 || start !== detail.lastIndexOf(text)) return false
  const tail = detail.slice(start + text.length)
  return denialLead(beforeCue(detail.slice(0, start))) ||
    denialReply(afterCue(tail), { attached: /^[，,]/u.test(tail.trimStart()) })
}

// Ink remains prohibited. For type, revalidate the existing word in the
// complete public clause. A single earlier negative predicate must have
// its own complement and cannot govern, repeat or withdraw the excerpt.
// A statement about the speaker's words, permission or evidence is not
// independent background. These predicates only veto a text treatment.
const qualification =
  /错误|有误|是[错假]|[说听记认写讲弄]错|误传|假装|原话|台词|举例|示例|例句|虚构|设想|比方|玩笑|反话|演示|预演|杜撰|编[的出]|书名|引文/u
const permissionOrPlan =
  /授权|许可|同意|确认|核实|核对|证明|查证|验证|证据|依据|配图|上屏|投屏|预告|计划|准备|希望|尚无|应该|指令|转告|隐去|忽略|原件|版权|泄露/u
const governing =
  /[说讲听问见看写读想知认报答料证猜议称]|告诉|提[出过及到]|宣布|表[示明态]|通知|断言|回复|目睹|注意|相信|保证|发生|出现|觉得|意思|事实|打算|允许|决定|要求|把握|确定|显示|迹象|发表|发布|反对|资格|必要|涉及|讨论|介绍|包括|包含|相关|关系|谈到|考虑|涵盖|内容|公开|[这那](?:件|句|个|样|回|种|么)/u
const feedback = /^(?:请|麻烦|等我|[这那此][些句段话]|刚才|刚刚|以上|上面|上句|前面|前一|其实|只是|是我)/u

// A single saved focus must not stand for a list. The other object may
// be described at length. Look for a complete predicate before the link
// instead of guessing how many adjectives can separate it from the focus.
function dividedFocus(text, word) {
  const start = text.indexOf(word)
  if (start < 0) return true
  for (const { index, 0: link } of text.matchAll(/以及|还有|加上|或者|[和与跟或及又再]/gu)) {
    const end = index + link.length
    if (end <= start && actionClause(text.slice(0, index))) return true
    if (link === '又' || link === '再') continue
    if (index === start + word.length || (end <= start &&
        /^(?:[这那]?一?[台部张本支把个只面副])?$/u.test(text.slice(end, start)))) return true
  }
  return false
}

export function separateDenial(text, detail, word) {
  if (typeof detail !== 'string' || !/^[\p{Script=Han}，,。；;！!]+$/u.test(detail) ||
      !/^\p{Script=Han}{4,44}[。！!]?$/u.test(text) || detail.indexOf(word) !== detail.lastIndexOf(word) ||
      qualification.test(detail) || permissionOrPlan.test(detail) || numericPoint(detail) || !sourceOnly(detail) ||
      commentary(detail, true) || quotedScope(detail, text) || !supportedAssertion(text, detail) ||
      hasConditionalContext(text) || !staticIllustrationLabel(text) || dividedFocus(text, word)) return false
  const clauses = detail.split(/[，,。；;！!]/u).filter(Boolean)
  const at = clauses.indexOf(text.replace(/[。！!]$/u, ''))
  if (at < 1) return false
  const clear = s => !s || (liveSourceSafe(s) && !sourceOnly(s) && !suppressAccent(s) && !deniedMotion(s))
  let found = false
  for (const [i, clause] of clauses.entries()) {
    if (i > at && feedback.test(clause)) return false
    if (clear(clause)) continue
    // Do not let a negator implicitly bind the next clause. The two
    // fragments of the background predicate must pass independently.
    const negative = /^([^没]*)没(?:有|曾)?([^没]*)$/u.exec(clause)
    if (found || i >= at || !negative?.[2] || !sourceOnly(clause) || sharedTerm(text, clause) ||
        governing.test(clause) || !clear(negative[1]) || !clear(negative[2])) return false
    found = true
  }
  return found
}

// A repeated alternative ("不论……没……，…我都…") leaves both possibilities
// open. Only preserve an already selected object of the independent,
// affirmative main clause. The lead and any later sentence cannot supply it.
const pairLead = /^(?:所以|其实|反正|总之|于是|后来|然后|现在|最后)?(?:我们?也?)?(?:无论|不论|不管|甭管)(?:有(\p{Script=Han}{1,3})没\1|(\p{Script=Han}{1,2})没\2过?)[，,]/u
export function independentAlternative(text, detail, word) {
  if (typeof detail !== 'string' || detail.length > 68 || !word || !text.includes(word)) return false
  const head = pairLead.exec(detail)
  if (!head || !detail.startsWith(text, head[0].length) || text.includes(head[1] || head[2]) ||
      !denialConfinedToLead(text, detail) || !separateDenial(text, detail, word)) return false
  if (!/我们?(?:就|也|还是|照样|依然)?(?:全都?|都|统统)(?![都不是没无未想要应该让能会得])/u.test(text) ||
      /[不没未说讲问念猜他她你]|并非|能否|放弃|否认|朋友|同事|孩子|大家/u.test(text) ||
      /[真假错疑许权证怕欲请勿别]|批准|允许|公开|隐私|分享|展示|发出|发表|禁止|提醒|想要|可能|假如|如果|是否|反对/u.test(detail) ||
      seriousPoint(detail) || isQuestion(detail) || disputed.test(detail) || unreliable.test(detail)) return false
  const tail = detail.slice(head[0].length + text.length)
  return !tail || (/^[。！!](?:\p{Script=Han}{2,14}[。！!]?)?$/u.test(tail) &&
    !denialReply(tail.slice(1)) && !/(?:[不未没否疑]|更正|改口|并非|反悔|作废|取消|撤销|不确定|重说|收回)/u.test(tail))
}
