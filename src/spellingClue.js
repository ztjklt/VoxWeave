import { currentReview, reviewTargets } from './nameReview.js'
import { similarReading } from './phonetics.js'

// This is a local comparison between two complete, public, editable rows.
// Neither the live transcript nor the presentation is rewritten by a hint.
const words = typeof Intl.Segmenter === 'function' ?
  new Intl.Segmenter('zh-Hans', { granularity: 'word' }) : null
const han = /^[\u4e00-\u9fff]{2,5}$/u
const protectedVoice = /(?:人名|姓名|名字|姓氏|名叫|叫我|我叫|他叫|她叫|称呼|同学|老师|先生|女士|经理|嘉宾|教授|联系人|地址|电话|账号|用户名|密码|密钥|机密|保密|撤回|删掉|隐私|代号|型号|更正|说错|听错|写错|误写|改成|不是|不要|请勿|千万别|据说|听说|他说|她说|他们说|假如|如果|也许|可能|是否|[“”「」『』"'？！?@]|(?:https?|file):)/iu
const particles = /[这那的地得了嘛吗呀吧啊嗯呃呢着在会是有跟和但不没也可都把将给让你我他她它们就才又还只为或从向而与及每]/u
function comparable(row) {
  return !!row && row.text?.length <= 240 && !row.nameEdited && !row.verifiedShort &&
    !row.spellings?.length && !row.heard && !row.repair && !row.preview && !protectedVoice.test(row.text)
}
function matches(a, b) {
  if (a.length !== b.length || a === b || particles.test(a) || particles.test(b)) return false
  let count = 0
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) {
    if (++count > 1 || !similarReading(a[i], b[i])) return false
  }
  return count === 1
}
// Two distinct, public occurrences may support a compound even if
// the word segmenter never emits a single token for it. Keep one stable
// multi-character stem and one isolated final character. Never average
// readings, numbers, names or headings or suggest a change on stage.
const protectedEnd = /[一二三四五六七八九十百千万亿兆零两半几多少第上下前后左右内外大小先仅再才更最高低长短早晚来去进出个次分秒年月日元块倍度克米斤点到开关增减升降买卖对错真假或未无非别否正负姓名称叫某男女生者人家领导员师群队位总厂]/u
function compound(heard, stem, suffix) {
  return stem.length >= 2 && suffix.length === 1 && han.test(heard) &&
    !particles.test(heard) && !protectedEnd.test(suffix)
}
function brokenWords(text) {
  const parts = Array.from(words.segment(text))
  const result = []
  for (let i = 0; i < parts.length; i++) {
    if (!parts[i].isWordLike) continue
    let heard = parts[i].segment
    for (let j = i + 1; j < parts.length && parts[j].isWordLike && heard.length < 5; j++) {
      heard += parts[j].segment
      if (han.test(heard) && !particles.test(heard) &&
          text.indexOf(heard) === text.lastIndexOf(heard))
        result.push({ heard, start: parts[i].index,
          compound: j === i + 1 && compound(heard, parts[i].segment, parts[j].segment) })
    }
  }
  return result
}

export function spellingClue(inputs, draft) {
  const rows = inputs?.session?.records, i = draft?.index
  const row = rows?.[i]
  if (!words || !Number.isSafeInteger(i) || !row || row !== draft.original || !comparable(row) ||
      row.text !== draft.text || (row.speaker || '') !== (draft.speaker || '') ||
      draft.second !== undefined || draft.all || (draft.nameRange && (draft.nameRange[0] !== 0 || draft.nameRange[1] !== row.text.length)) || inputs.hearing?.has(row)) return
  const targets = reviewTargets(inputs)
  const target = targets.get(row)
  if (!target || target.index !== i) return
  const pieces = brokenWords(row.text)
  if (!pieces.length) return
  let candidate
  const votes = []
  const fragments = pieces.filter(p => p.compound)
  const veto = new Set()
  const start = Math.max(0, i - 12), end = Math.min(rows.length, i + 13)
  for (let index = start; index < end; index++) {
    const other = rows[index]
    if (index === i || !comparable(other) || other.speakerId !== row.speakerId || (other.speaker || '') !== (row.speaker || '') ||
        inputs.hearing?.has(other)) continue
    const source = targets.get(other)
    if (!source || source.index !== index) continue
    if (fragments.length) {
      for (const { heard, start } of fragments) {
        if (other.text.includes(heard)) veto.add(start)
      }
      for (const piece of brokenWords(other.text)) {
        if (!piece.compound || row.text.includes(piece.heard)) continue
        for (const { heard, start } of fragments) {
          if (!heard.startsWith(piece.heard.slice(0, -1)) || !matches(heard, piece.heard)) continue
          votes.push({ heard, start, spelling:piece.heard, index, source, target })
        }
      }
    }
    for (const {segment: spelling, isWordLike} of words.segment(other.text)) {
      if (!isWordLike || !han.test(spelling) || row.text.includes(spelling)) continue
      for (const {heard, start} of pieces) {
        if (!matches(heard, spelling)) continue
        if (candidate && (candidate.start !== start || candidate.spelling !== spelling)) return
        if (!candidate || Math.abs(index - i) < Math.abs(candidate.index - i))
          candidate = { heard, start, spelling, index, source, target }
      }
    }
  }
  if (!votes.length) return candidate
  const { start:position, spelling } = votes[0]
  if (votes.some(v => v.start !== position || v.spelling !== spelling) ||
      (candidate && (candidate.start !== position || candidate.spelling !== spelling))) return
  if (candidate) return candidate
  if (votes.length < 2 || veto.has(position)) return
  const plain = row => row.text.replace(/[\s\p{P}]/gu, '')
  votes.sort((a,b) => Math.abs(a.index-i)-Math.abs(b.index-i))
  const first = votes[0]
  const next = votes.find(v => v.index !== first.index &&
    plain(rows[v.index]) !== plain(rows[first.index]))
  if (next) return { ...first, support:next.source }
}

// A click produces an unsaved local draft. Re-resolve both endpoint
// identities, material revision and eligibility before returning any text.
export function applySpellingClue(inputs, draft, prior) {
  if (!prior) return
  const current = spellingClue(inputs, draft)
  if (!current || current.start !== prior.start || current.index !== prior.index ||
      current.heard !== prior.heard || current.spelling !== prior.spelling) return
  const targets = reviewTargets(inputs)
  if (!currentReview(prior.target, targets) || !currentReview(prior.source, targets)) return
  if (current.support?.index !== prior.support?.index ||
      (current.support && !currentReview(prior.support, targets))) return
  return draft.text.slice(0,current.start) + current.spelling + draft.text.slice(current.start + current.heard.length)
}
