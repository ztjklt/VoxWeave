// Level messages and draft changes share a local monotonic clock. Only infer
// a delivery accent for the newest phrase, never a word timestamp or a fact.
// No transcript or raw samples survive in this meter.
export function cadence() {
  let last = -Infinity,
    lastPacket = -Infinity,
    mean = 0,
    peak = 0,
    count = 0,
    voiced = 0
  function clear() {
    last = lastPacket = -Infinity
    count = mean = peak = voiced = 0
  }
  return {
    clear,
    level(v, t) {
      if (!Number.isFinite(v) || !Number.isFinite(t) || t < last || t < lastPacket) return
      // The first sample follows the start of the turn. Keep that packet's
      // timestamp so the second phrase can be compared with its own onset.
      if (last !== -Infinity && t - last > 550) clear()
      last = t
      const level = Math.min(1, Math.max(0, v))
      if (level > 0.08) voiced++
      // Respond to an onset relative to this speaker, not steady loudness.
      if (count >= 3 && level > 0.36 && mean > 0.08)
        peak = Math.max(peak, Math.min(1, (level - mean - 0.14) * 3.4))
      mean += (level - mean) * (count < 3 ? 1 / (count + 1) : 0.16)
      count++
    },
    packet(t, added, reset = false) {
      if (reset) clear()
      const gap = t - lastPacket
      const fresh = added > 0 && gap >= 0 && gap < 650 && last >= lastPacket && t >= last && t - last < 220
      const stress = fresh ? peak : 0
      const sampled = fresh && voiced >= 3
      const pace = !added || gap > 750 ? 1 : Math.min(1.14, Math.max(0.64, gap / (160 * added)))
      lastPacket = t
      peak = voiced = 0
      return sampled ? { stress, pace, sampled } : { stress, pace }
    },
  }
}
// The tokenizer and the meter must agree about these cues. Otherwise
// a recognizer split inside a correction could promote the following noun.
export const revisionSignal = /并未|没有|不再|取消|更正|撤回|说错|否认|尚未|不能|不会|不要|不是|并非|暂不|未能|还没|没能|不应|不许/u
export const conditionSignal = /如果|假如|除非|仅当|只要|只有|倘若|前提是/u
const protectedAccent = (word) => revisionSignal.test(word) || conditionSignal.test(word) ||
  /[\d０-９零〇二两三四五六七八九十百千万亿]|^一|未|不|无|暂|元|块/u.test(word)
export function accentByVoice(words, change, stress, sampled = false) {
  const { tail, accent } = words
  // Don't override negations, amounts or corrections identified by text.
  if (
    !Number.isFinite(stress) ||
    !change.append ||
    !tail ||
    protectedAccent(accent?.word || '') ||
    protectedAccent(tail.word)
  )
    return words
  if (
    !/^(?:[\p{Script=Han}]{2,7}|[A-Za-z]{2,12})$/u.test(tail.word) ||
    /^(我们|他们|你们|一下|这个|那个|已经|因为|所以|如果|这里|就是|那么|然后|还是|其实|可以)$/u.test(
      tail.word,
    )
  )
    return words
  const end = tail.offset + Array.from(tail.word).length
  if (end <= change.from) return words
  if (stress < 0.32) {
    // No samples is not the same as a measured, level continuation. Avoid
    // giving each such continuation a new downbeat just because it is last.
    if (!sampled || accent !== tail || !change.from || tail.offset !== change.from || end !== change.until)
      return words
    const previous = words.visible?.flat().at(-2)
    if (!previous || !/^[\p{L}]{2,12}$/u.test(previous.word) || protectedAccent(previous.word) ||
        previous.offset + Array.from(previous.word).length !== tail.offset)
      return words
    return { ...words, accent: previous }
  }
  if (tail === accent) return words
  return { ...words, accent: tail }
}
