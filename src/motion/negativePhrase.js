// Keep negation and its predicate on the same pencil mark. Tokenizers
// can attach 不 to an adverb on its left or to a result on its right.
// Reuse the exact public tokens. Abstaining is safer than emphasizing
// only a positive reading or only an adverb.
const prefix = /^(?:不|没|未|并不|不太|不够|并未|很不|没有|难以|(?:都|也|总|又|真|还|就|可|并|从|更|才|全|却|绝|很|太|一点也|完全|其实|实在)[不没未]|[看想记听算读认装做分找走拿吃喝猜写说学弄试][不没])$/u
const stem = /^[看想记听算读认装做分找走拿吃喝猜写说学弄试]$/u
const result = /^不(?:得|出来|明白|见|着|清楚?|懂|下|开|起|来|走|动|到|住|透|准|对|完|稳|成|好)[了啦]?[。！!]?$/u
const attach = /^\p{Script=Han}{1,4}[。！!]?$/u
const pause = /^(?:我|你|他|她|它|这|那|但|就|却|而|然后|只是|就是|因为|所以|不过|后来|可是|要是|如果|大家|应该|可能)$/u

export function negativePhrase(parts, anchor) {
  if (!(anchor >= 0 && anchor < parts.length)) return anchor
  const word = parts[anchor]
  let first = anchor, last = anchor
  if (prefix.test(word)) last++
  else if (anchor && prefix.test(parts[anchor-1])) first--
  else if (anchor && result.test(word) && stem.test(parts[anchor-1])) first--
  else return anchor
  if (!attach.test(parts[last] || '') || pause.test(parts[last])) return -1
  if (last === first + 1 && first && parts[first] === '不' && stem.test(parts[first-1]) &&
      result.test('不' + parts[last])) first--
  const phrase = parts.slice(first, last + 1).join('')
  if (Array.from(phrase).length > 6) return -1
  parts.splice(first, last - first + 1, phrase)
  return first
}
