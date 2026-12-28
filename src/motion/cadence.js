// Level messages and draft changes share a local monotonic clock. Only infer
// a delivery accent for the newest phrase, never a word timestamp or a fact.
// No transcript or raw samples survive in this meter.
export function cadence() {
  let last = -Infinity,
    lastPacket = -Infinity,
    mean = 0,
    peak = 0,
    count = 0
  function clear() {
    last = lastPacket = -Infinity
    count = mean = peak = 0
  }
  return {
    clear,
    level(v, t) {
      if (!Number.isFinite(v) || !Number.isFinite(t) || t < last) return
      if (t - last > 550) clear()
      last = t
      const level = Math.min(1, Math.max(0, v))
      // Respond to an onset relative to this speaker, not steady loudness.
      if (count >= 3 && level > 0.36 && mean > 0.08)
        peak = Math.max(peak, Math.min(1, (level - mean - 0.14) * 3.4))
      mean += (level - mean) * (count < 3 ? 1 / (count + 1) : 0.16)
      count++
    },
    packet(t, added, reset = false) {
      if (reset) clear()
      const gap = t - lastPacket
      const stress = added > 0 && t - last < 220 && gap < 650 ? peak : 0
      const pace = !added || gap > 750 ? 1 : Math.min(1.14, Math.max(0.64, gap / (160 * added)))
      lastPacket = t
      peak = 0
      return { stress, pace }
    },
  }
}
export function accentByVoice(words, change, stress) {
  const { tail, accent } = words
  // Don't override negations, amounts or corrections identified by text.
  if (
    stress < 0.32 ||
    !tail ||
    tail === accent ||
    /\d|未|不|无|没有|更正|取消|撤回|暂|元|块|万|亿|千|百/u.test(accent?.word || '')
  )
    return words
  if (
    !/^(?:[\p{Script=Han}]{2,7}|[A-Za-z]{2,12})$/u.test(tail.word) ||
    /^(我们|他们|你们|一下|这个|那个|已经|因为|所以|如果|这里|就是|那么|然后|还是|其实|可以)$/u.test(
      tail.word,
    )
  )
    return words
  if (!change.append || tail.offset + Array.from(tail.word).length <= change.from) return words
  return { ...words, accent: tail }
}
