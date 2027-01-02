import { nameRuns } from './nameRuns.js'
import { quantity } from '../quantityPhrase.js'

const words = typeof Intl.Segmenter === 'function' && new Intl.Segmenter('zh', { granularity: 'word' })
const symbols = typeof Intl.Segmenter === 'function' && new Intl.Segmenter('zh', { granularity: 'grapheme' })
const split = (segmenter, s) => segmenter ? Array.from(segmenter.segment(s), (v) => v.segment) : Array.from(s)
const suffix = /(?:[eE][+−-]?\d+)?(?:[ \u00a0]*(?:°[CF]|℃|毫米|厘米|千米|毫升|公斤|千克|毫秒|(?:m[mgs]|cm|kg|km|Hz|MHz|kHz|GB|kW|kWh|mL)(?![a-zA-Z])))?/
const group = new RegExp(quantity.source + suffix.source, 'gu')
const punctuation = /^[，。；：！？、,;:!?.%％”’）)\]】》\s]+$/u

// Word breaks, emphasis and units all address the same untouched public
// text. Only break at a whole glyph, never inside a sign, unit or accent.
export function passageWords(text, accent) {
  const start = accent ? text.indexOf(accent) : -1
  const end = start >= 0 ? start + accent.length : -1
  const breaks = new Set()
  let offset = 0
  for (const part of split(words, text)) {
    offset += part.length
    breaks.add(offset)
  }
  for (const m of text.matchAll(group)) {
    for (let i = 1; i < m[0].length; i++) breaks.delete(m.index + i)
  }
  for (const [a,b] of nameRuns(text,14)) {
    for (let i = a+1; i<b; i++) breaks.delete(i)
  }
  const parts = []
  offset = 0
  for (const ch of split(symbols, text)) {
    const hot = offset >= start && offset < end && !punctuation.test(ch)
    const prev = parts.at(-1)
    if (!prev || (breaks.has(offset) && !(offset > start && offset < end) &&
      !punctuation.test(ch) && !/[（「“《【(]$/u.test(prev.text)))
      parts.push({ text: '', letters: [] })
    const part = parts.at(-1)
    part.text += ch
    part.letters.push({ ch, hot })
    offset += ch.length
  }
  return parts
}
