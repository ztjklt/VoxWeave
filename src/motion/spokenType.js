import { joinedBreaks } from './wordJoins.js'
import { unavailable, commentary, restrictedSpeech } from './utterance.js'
import { isQuestion, disputed, unreliable } from '../statementChecks.js'
import { passageWords } from './passageWords.js'

// A typographic break is not a new claim or a graph edge. Only lay out
// complete, matched clauses. Never add a connective or supply an answer.
function clauseType(a, b) {
  if (/(?:原本|起初|本来|原来|原以为|起先|以为).+/u.test(a) &&
      /^(?:没想到|谁知|结果|反倒|反而|到头来|却).+/u.test(b)) return 'turn'
  if (/虽然.+/u.test(a) && /^(?:但|却|然而).+/u.test(b)) return 'turn'
  if (/(?:并非|不是).+/u.test(a) && /^而是.+/u.test(b)) return 'contrast'
  if (/^(?:我们|我|大家|首先|第一步|先|请先|要先)/u.test(a) && /(?:第一步|首先|先).+/u.test(a) &&
      /^(?:再|接着|然后|第二步|随后).+/u.test(b)) return 'sequence'
  if (/^因为.+/u.test(a) && /^所以.+/u.test(b)) return 'reason'
  if (/^(?:一方面|一边).+/u.test(a) && /^(?:另一方面|一边).+/u.test(b)) return 'parallel'
}

const width = str => Array.from(str).reduce((v,c) =>
  v + (/\p{M}/u.test(c) ? 0 : /[a-z0-9 ]/u.test(c) ? .72 : 1.04), 0)
function lines(str, span, max, min, rows) {
  const words = passageWords(str).map(w => w.text)
  const joined = joinedBreaks(words)
  const full = width(str)
  if (!words.length || full < 1) return
  let best
  // Respect word and sign boundaries. Neighbouring runs may share a line
  // but a line cannot start with closing punctuation or end with a prefix.
  function add(start, result, widest, breaks = 0) {
    let section = ''
    for (let k = start; k < words.length; k++) {
      section += words[k]
      const units = width(section)
      if (units * min > span) break
      if (!section.trim() || /^[,，。；;：:、！？!?.]/u.test(section)) continue
      const next = [...result, section]
      const atEnd = k === words.length - 1
      const longest = Math.max(units, widest)
      if (atEnd) {
        const font = Math.min(max, Math.floor(span / longest))
        const score = font - 8 * breaks - 5 * (next.length - 1) - (longest - full / next.length) * 1.25
        if (!best || score > best.score) best = { rows: next, font, score }
      } else if (next.length < rows && !/(?:[（《「“‘]|[+−-]|[¥￥$]|[零负]下|[超过不足]过|至少|不到|约|不是|并非|不能|[不未没])$/u.test(section))
        add(k + 1, next, longest, breaks + Number(joined.has(k + 1)))
    }
  }
  add(0, [], 0)
  return best
}

export function spokenType(point) {
  const text = point?.label
  if (!point?.compact || (!point.panel && point.role !== 'question') || point.kind !== 'note' || point.w < 548 || point.h < 220 ||
      !['claim','observation','question'].includes(point.role) ||
      !text || typeof text !== 'string' || text.length > 50 || /[\n\r]/u.test(text) ||
      point.paired || point.image || point.performance || point.artSlot || point.poster ||
      point.hasNotes || point.actorId || point.mark || point.formula || point.variable || point.listPart ||
      point.generated || point.annotation || point.sceneLabel || point.allowArt === false ||
      unavailable({...point,text}) || disputed.test(text) ||
      point.detail && (typeof point.detail !== 'string' || !point.detail.includes(text) ||
        restrictedSpeech(point.detail) || disputed.test(point.detail) || commentary(point.detail))) return
  if (isQuestion(text) || point.role === 'question') {
    if (!/[?？]$/u.test(text) || /[?？]/u.test(text.slice(0,-1))) return
    const words = text.slice(0,-1)
    const phrase = lines(words, point.w - 167, 48, 28, 3)
    if (phrase && phrase.rows.length * phrase.font * 1.3 < point.h - 32)
      return { kind: 'question', phrase, mark: text.at(-1) }
    return
  }
  const match = /^([^，,。!！?？；;]+[，,。!！；;])([^，,。!！?？；;]+[。!！]?)$/u.exec(text)
  if (!match || commentary(text) || unreliable.test(text) || /可能|不确定|作废|待核|够不够/u.test(text)) return
  const [, a, b] = match
  const kind = clauseType(a,b)
  if (!kind) return
  const equal = kind === 'contrast' || kind === 'parallel' || kind === 'sequence'
  const first = lines(a, point.w-135, equal ? 37 : 30, 25, 2)
  const last = lines(b, point.w-135, equal ? 37 : 42, 26, 2)
  if (!first || !last) return
  if (equal) first.font = last.font = Math.min(first.font, last.font)
  if (1.31 * (first.font * first.rows.length + last.font * last.rows.length) > point.h - 65) return
  return { kind, first, last }
}
