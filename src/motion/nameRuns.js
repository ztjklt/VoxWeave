// Bind short sequences of title-like words, including an ASR space.
// Layout only. Keep the exact text, accents and intervening whitespace.
// A long name may break at the next word instead of shrinking a whole panel.
export function* nameRuns(text, max = 18) {
  const words = text.matchAll(/[A-Za-z][A-Za-z\d]*(?:[._-][A-Za-z\d]+)*/gu)
  let start = -1, end
  for (const {0:word,index} of words) {
    const join = start >= 0 && /^[A-Z]/u.test(word) && !/[.\d-]/u.test(word) && index + word.length - start <= max &&
      /^[ \u00a0]{1,2}$/u.test(text.slice(end, index))
    if (join) {
      end = index + word.length
      continue
    }
    if (start >= 0 && /[ \u00a0]/u.test(text.slice(start,end))) yield [start,end]
    start = /^[A-Z]/u.test(word) && !/[.\d-]/u.test(word) ? index : -1
    end = index + word.length
  }
  if (start >= 0 && /[ \u00a0]/u.test(text.slice(start,end))) yield [start,end]
}

// Only combine complete typographic tokens. In particular, never pull
// a unit off a preceding quantity or remove an attached punctuation mark.
export function bindNames(parts) {
  if (parts.length < 3) return
  const text = parts.join('')
  if (!/[A-Z]/u.test(text) || !/[ \u00a0]/u.test(text)) return
  let at = 0
  const delimiters = new Map([[0,0]])
  for (let i=0; i<parts.length; i++) {
    at += parts[i].length
    delimiters.set(at,i+1)
  }
  for (const [start,end] of [...nameRuns(text)].reverse()) {
    const from = delimiters.get(start)
    let to = delimiters.get(end)
    if (!to && /^[，。！!？?,、；;：:]$/u.test(text[end])) to = delimiters.get(end+1)
    if (from !== undefined && to > from+1) parts.splice(from,to-from,parts.slice(from,to).join(''))
  }
}
