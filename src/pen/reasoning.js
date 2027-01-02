import { limitedEvidence } from '../speechOutcome.js'

// A complete claim about reasoning can be illustrated metaphorically.
// The metaphor must not suggest that a witness, a photo or an exhibit
// actually exists. Match the whole public utterance, never a title cut
// from a longer question, instruction or quote.
const gap = /^(?:(?:目前|眼下|现在|当下|现有|已有|现阶段|到目前为止)的?)?(?:(?:这|那|该)(?:一?个)?(?:判断|结论|猜想|观点|推论)的?)?(?:仍然?|还|依然)?(?:证据(?:不足|不充分|不够充分|还不够)|没有足够的证据|缺乏证据|缺少关键证据|证据链不完整|依据不足)$/u
const experiment = /^(?:接下来|然后|现在|这次|下一步|最后)?(?:我们?|大家|小组|团队)?(?:需要|要|会|可以)?(?:先|再|来|一起|通过实验|做实验|用实验|进行){0,3}(?:验证(?:这个)?假设|检验(?:这个)?假设|假设验证)$/u
const words = s => typeof s === 'string' && s.replace(/[。！.!]$/u, '')
export function reasoningPhrase(label, detail) {
  if (!label || label.length > 36 || !/证据|依据|假设/u.test(label)) return
  const phrase = words(label)
  if (!phrase || detail && phrase !== words(detail)) return
  if (gap.test(phrase)) return 'missingEvidence'
  const parts = phrase.split(/[，,]/u)
  if (parts.length === 2 && limitedEvidence(parts[0], parts[1])) return 'missingEvidence'
  if (experiment.test(phrase)) return 'testPrediction'
}

const unasserted = /还没|不必|不应|没有必要|不用|并不|并非|并未|不是|不存在|不会|并无|是否|不叫|拒绝|误以为|误称|误解|否认|避免|以防|防止|反对|阻止|担心|一旦|万一|据说|听说|声称|引用|原话|提出疑问|反例|设想|讨论的是不是|字样|[「」“”『』‘’"'?？]/u
export function reasoningContext(node, label, id, word, phrase) {
  if (node.role !== 'claim' || node.paperProof || node.paperSober || node.paperQuiet ||
      node.locked || node.dictatedName || node.manual || node.live || node.replyTo ||
      node.artwork || node.visualLabel || node.paperBlank || node.tag ||
      node.performance?.manual || node.performance?.live || node.performance?.cover ||
      node.performance?.items?.length || words(node.text || label) !== words(label) ||
      (node.detail && words(node.detail) !== words(label))) return false
  if (id === 'missingEvidence' || /假设/u.test(word)) return phrase === id
  if (phrase || unasserted.test(label)) return false
  // Remove only the supported phrase before looking for denial. In
  // 样本不具代表性 the negative is part of the concept itself.
  const at = label.indexOf(word)
  if (at < 0 || at !== label.lastIndexOf(word)) return false
  const lead = label.slice(0,at), tail = label.slice(at+word.length)
  return !/(?:没|未|不|无|别|禁止|排除|并非|错误地)[^，,。！？]{0,6}$/u.test(lead) &&
    !/^(?:的说法|这个词|这句话|并?不|并?没|并?无|是错|被否|只是传闻)/u.test(tail)
}
