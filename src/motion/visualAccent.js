import { disputed, isQuestion } from '../statementChecks.js'
import { evidenceScope } from '../engine/evidence.js'
import { compactSpeech, deniedMotion, reportedSpeech, restrictedSpeech } from './utterance.js'

// Same negators for the tokenizer, the spoken beat and the map. A revision
// verb (e.g. cancellation) alone does not carry the polarity of its clause.
export const negationSignal = /并未|没有|不再|否认|尚未|不能|不会|不要|不是|并非|暂不|未能|还没|没能|不应|不许/u

// Check the sentence before tokenisation. In A-not-A questions the negative
// half is not an independent claim, even if a line break separates the two.
const alternatives = /(\p{Script=Han}{1,3})(?:不|没)\1/u
const inquiry =
  /\?|请问|想问|有人问|问道|能否|可否|是否|(?<![设配具拥含持带])有无|怎么|怎样|如何|为何|为什么|何时|何处|何必|何尝|岂|难道|谁知道|谁(?!知)|哪(?!怕)|什么|多少|多久|(?:吗|呢|嘛|是吧|对吧|[了过]没(?:有)?)(?:$|[,.。!;:])/u
const unresolved =
  /未必|暂定|待定|待核|尚待|待确认|未确认|未核实|无法核实|不确定|不清楚|说不准|不知道|没准|似乎|好像|(?:怀疑|担心|猜测|推断|猜想)(?:的?是|[,：:]|.{1,3}(?:会|能|可能))|推测|估计|预计|可能|或许|也许|大概|存疑|有待|(?:还需|仍需|尚需|需要)(?:再|重新)?(?:查证|核实|确认|核对)|假设|假如|如果|除非|即使|即便|倘若|一旦|万一|只要|只有.{1,22}才/u
const retracted = /说错|口误|改口|有误|更正|纠正|说反|不对(?:$|[,.。!;:])/u
// Two operators cannot be represented by one stressed token. This also
// covers denying that one *said* the negative clause, not the clause itself.
const nested =
  /(?:并非|不是|不能|不得|并不|没有|没|无法|未曾|从未)(?:说过?|表示|认为|承认|完全|真的)?(?:并非|没|不|未(?!来))|不一定|(?:不能|难以|无法)(?:确定|判断|断定|证实|保证)/u

// A whole negated status can describe the lack of a decision. It must be
// the complete last token and the only source of dispute. Never transfer
// this beat to a figure, a disputed object, a clause or a map label.
function terminalDenial(s, word) {
  if (!word || negationSignal.exec(word)?.index !== 0) return false
  const marker = disputed.exec(word)
  if (!marker || marker.index + marker[0].length !== word.length) return false
  const line = s.replace(/[。.!]+$/u, '')
  if (!line.endsWith(word)) return false
  const lead = line.slice(0, -word.length)
  return !/[\p{N}零〇二两三四五六七八九十百千万亿]/u.test(lead) &&
    !disputed.test(lead) && !negationSignal.test(lead) && !deniedMotion(lead)
}

// Normalisation is for checks only. Only word selection supplies a tail.
// The sentence, map and persistent ink checks always retain the full veto.
export function suppressAccent(text, tailWord) {
  if (typeof text !== 'string' || !text.trim()) return true
  const s = compactSpeech(text)
  if (inquiry.test(s) || alternatives.test(s) || s.split(/[,。!;:]/u).some(isQuestion)) return true
  if (unresolved.test(s) || nested.test(s) || retracted.test(s) || restrictedSpeech(s)) return true
  if (disputed.test(s) && !terminalDenial(s, tailWord)) return true
  return reportedSpeech(s, true) || ['rhetorical', 'example', 'reported'].includes(evidenceScope(s))
}
