// A segmented title may leave a modifier or the last one or two syllables
// of an object on a line by themselves. Keep the source tokens unchanged.
// This is a *layout* hint and is never used to infer, name or illustrate a thing.
const particle = /^(?:了|的|着|过|地|得|吗|呢|啊|吧|呀|啦|嘛|么|则|是|也|和|跟|都|与|或|而|就|在|被|把|将|给|对|让|还|比|从|到|能|又|但|却|可|才|会|不|没|先|再|来|去|后|前|里|上|下|中|要|用|有|很|太|更|真|挺|我|你|他|它|她|那|这|每|个|所|谁)$/u
const predicate = /^(?:而且|所以|还是|不过|然后|现在|刚才|刚刚|马上|正在|已经|早就|都是|就是|没有|真的|看着|因为|我们|他们|自己|有人|有点|上面|下面|里面|外面|之前|以后|接着|之后|一起|一些|一直|今天|昨天|明天|可以|不能|开始|需要|应该|确实|终于|非常|越来越|特别|好像|讲到|讲过|看到|得到|用来|放在|摆在|留在|拿去|拿到|说到|谈到|交给|包括|属于|有些|如何|什么|怎么样?|[\p{Script=Han}]{1,2}[了着过的])$/u
const measure = /^[一两二三四五六七八九十几每那这半]?(?:个|张|件|顶|辆|条|束|瓶|把|盏|双|盒|套|台|支|部|块|副|只|款|本|枚|扇|座|面|罐|架|杯|份)$/u
const noun = /^\p{Script=Han}{1,3}$/u
const tail = /[，。；：！？、,;:!?.”’」）】]+$/u

// Both the modifier rule and the card layout must stop at the same
// grammatical boundaries, including a contrast without a printed comma.
export function nounPart(word) {
  return noun.test(word) && !particle.test(word) && !predicate.test(word) &&
    !/^(?:虽然|但是|然而|而是|反而|可是|没想到|重新|准备|继续)$/u.test(word) &&
    !(measure.test(word) && word.length > 1) && !/[零〇一二两三四五六七八九十百千万]/u.test(word[0])
}

export function nounBoundaries(words) {
  const result = new Set()
  for (let i = 1; i < words.length; i++) {
    const before = words[i - 1]
    if (!/的$/u.test(before) && !(/^(?:个|件|本|辆|台|只|份)$/u.test(before) ||
        (before.length === 2 && measure.test(before)))) continue
    let cells = 0, end = i
    for (let j = i; j < words.length; j++) {
      const word = words[j].replace(tail, '')
      if (!nounPart(word)) break
      const length = Array.from(word).length
      if (cells + length > 6) break
      cells += length
      end = j
      if (word !== words[j]) break
    }
    // An unanchored single two-syllable word is already one token. Don't
    // attach the next clause or bind two independent long words together.
    if (cells < 2 || end <= i || (end === i + 1 && cells === 6)) continue
    for (let j = i + 1; j <= end; j++) result.add(j)
  }
  return result
}
