// Deterministic false-start / self-correction detection on finalized ASR turns.
// This module never edits or deletes speech text. It only attaches a reviewable
// flag so the canvas can skip a discarded attempt while the transcript keeps
// the original evidence for the speaker to check.

const norm = (s) =>
  String(s || '')
    .replace(/[\s，。、；：！？,.!?;:·…—\-「」『』"']/gu, '')
    .toLowerCase()
const correctionRe = /(?:不对|不是|应该说|准确地说|准确来讲|重说|重新说|更正|我是说|我的意思是|等一下)/u

function longestCommon(a, b) {
  let best = 0
  const dp = new Array(b.length + 1).fill(0)
  for (let i = 1; i <= a.length; i++) {
    let prev = 0
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j]
      dp[j] = a[i - 1] === b[j - 1] ? prev + 1 : 0
      prev = tmp
      if (dp[j] > best) best = dp[j]
    }
  }
  return best
}

function repeatedSpan(s) {
  for (let size = 4; size <= 8; size++) {
    const seen = new Map()
    for (let i = 0; i + size <= s.length; i++) {
      const gram = s.slice(i, i + size)
      const prior = seen.get(gram)
      if (prior !== undefined && i - prior <= 16) return gram
      if (!seen.has(gram)) seen.set(gram, i)
    }
  }
  return ''
}

function sortedEqual(a, b) {
  if (a.length !== b.length) return false
  const x = [...a].sort().join('')
  const y = [...b].sort().join('')
  return x === y
}

// "美方敦促中方" followed by "中方敦促美方" carries the same content in a
// swapped order: a classic self-correction that must not become two points.
function swappedRepeat(a, b) {
  if (a.length < 4 || b.length < 4 || a.length > 20 || b.length > 20 || a === b) return false
  return sortedEqual(a, b) && longestCommon(a, b) >= 2
}

export function detectRepair(text, recent = []) {
  const clean = norm(text)
  if (clean.length < 4) return null
  const prev = (Array.isArray(recent) ? recent : [])
    .filter((s) => typeof s === 'string' && s.trim())
    .slice(-3)
    .map(norm)
  const last = prev.at(-1) || ''
  const span = repeatedSpan(clean)

  if (last && last.length >= 4) {
    if (last === clean) return { falseStart: true, reason: '与上句完全重复' }
    const prefix = Math.min(6, last.length, clean.length)
    if (
      prefix >= 4 &&
      clean.slice(0, prefix) === last.slice(0, prefix) &&
      Math.abs(clean.length - last.length) <= 12
    )
      return { falseStart: true, reason: '相邻两句重复起句' }
    if (swappedRepeat(last, clean)) return { selfCorrection: true, reason: '主宾顺序互换重复' }
  }
  if (span && !/[0-9]/.test(span))
    return { falseStart: true, reason: '句内重复起句：' + span }
  if (correctionRe.test(text) && (span || prev.some((p) => longestCommon(clean, p) >= 3)))
    return { selfCorrection: true, reason: '说话人自我修正' }
  return null
}
