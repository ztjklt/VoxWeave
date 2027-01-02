import { matchingSections } from './presentationMaterials.js'
import { hiddenSpeech } from './speechRelations.js'
import { explicitRemoval } from './withdrawal.js'
import { containsTerm } from './terms.js'

// The document and speaker's notes stay on the desk. Send a small, ordered
// intersection with the current public utterance, never a future claim.
const words = typeof Intl.Segmenter === 'function' && new Intl.Segmenter('zh', { granularity: 'word' })
const noise =
  /^(?:可以|比如|这个|那个|我们的|我们|大家|然后|为什么|怎么|什么|今天|一个|就是|接下来|介绍|第一|第二|第三|所以|如果|时候|之前|已经|以后|但是|一下|现在|没有|还有|这次|刚才|这样|刚刚|实际|需要|认为|当时|问题|自己|看到|因为|出现|一场|也会|来说)$/u
export function speakerGuide(doc, text) {
  if (
    !doc?.sections?.some((s) => s.share && !s.private) ||
    !text ||
    hiddenSpeech(text) ||
    explicitRemoval.test(text) ||
    /撤回|撤销|私密|仅自己|不对外|不要记录/u.test(text)
  )
    return
  const [section] = matchingSections(doc, text)
  if (!section?.share || section.private || hiddenSpeech(section.text)) return
  const keys = new Set()
  const heard = text.toLowerCase()
  const whole = section.title + ' ' + section.text
  function remember(value) {
    if (
      keys.size < 8 &&
      /^[\p{L}][\p{L} .+-]{1,23}$/u.test(value) &&
      !noise.test(value) &&
      containsTerm(heard, value.toLowerCase()) &&
      containsTerm(whole, value)
    )
      keys.add(value)
  }
  for (const t of doc.terms || []) {
    if (t.selected) remember(t.name)
  }
  if (words) {
    for (const { segment, isWordLike } of words.segment(whole)) {
      if (isWordLike) remember(segment)
      if (keys.size === 8) break
    }
  }
  if (!keys.size) return
  // No titles or notes serialized. Matching words gain grouping priority only.
  return { terms: [...keys] }
}
