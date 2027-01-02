// The recorder, presenter and model boundary must agree on the scope of a
// numeric correction even before a matching canvas slot exists. Parsing can
// only request a local review. It does not establish an owner or disclosure.
import { candidate, changeVerb, clockInterval, correctionLead, measures, prohibited, readAmount } from './spokenValues.js'
import { evidenceScope } from './transcript.js'
import { documentLineMatches, introducedScope } from './documentWords.js'

export const change =
  /(?:更正|纠正|修正|改口|(?:修|调)?改(?:成|为|到)|调整(?:为|到)|换算(?:成|为)|应(?:该)?是|说错了|改一下|要改)/u
export const unsafe =
  /(?:并非|未必|不能|并未|没有|不要|不必|请勿|不该|不是|不改|不变|保持|不动|先别|不对吗|假如|假设|如果|比如|举例|可能|建议|可以|能否|能不能|是否|据说|转述|听说|[“”「」?？])/u
const unchanged = /(?:不变|保持原样|不动|维持原样|照旧|不做调整)$/u
const retract =
  /^(?:刚才的?|先|等等|还是|这条|这句|上句|上一句|刚才这句|请|我|其实|好像|暂时|看|认为)*(?:不行|来不及确认|没确定|没核实|没确认|别改|不改了?|不要改|别动|等一下|不对|算了|取消|撤回|作废|先不改|说错了|说反了|可以吗|行吗|对吗|是吗)[。！？!?,，\s]*$/u
// A later final can cancel a change explicitly. A pause, an admission
// that the speaker misspoke, and a question cannot do so on their own.
const cancelChange =
  /^(?:先|我|我们|刚才|这次|暂时|请|还是|这条|那个|这项)*(?:(?:别|不要|不用|不|勿)(?:更正|修改|调整|改|动)了?|(?:撤销|取消|撤回|作废)(?:这次|刚才的?|刚才那次|上次|这个)?(?:改动|更正|调整|修改|修正))[。！!，,\s]*$/u
const exampleTail = /^(?:这|那|上)(?:句|句话|个|条|点)?(?:只|就)?是(?:一?个)?(?:假设|举例|例子|反例|转述|误传|口误|假说)$/u
const abandonsChange = part => retract.test(part) || cancelChange.test(part) || exampleTail.test(part)
const possibleCue = /(?:更正|修正|纠正|改口|说错了)(?:一下)?[”」』]*$/u
// A missing diarization result is not an identity. A deliberately
// single-speaker dictation has no such requirement.
export const unassignedSpeaker = (speech, speaker) =>
  speech === 'whisper-speakers' && (typeof speaker !== 'string' || !/[\p{L}\p{N}]/u.test(speaker))

const exampleLead = /^(?:下面|以下|接下来|这)(?:只是|是|举)(?:一个|个)?(?:演示|示范)?(?:例子|示例|假设|反例)[，,。！!：:\s]*$/u
const unfinishedPeer = /(?:还没定|不确定|未定|待核对?|尚未确认|还没确认|未知)(?:了|的)?$/u
// Splitting a clock, ratio, grouped number or decimal into commands can
// turn its first digits into a replacement with an inherited wrong unit.
const splitNumber = /[\p{Nd}零〇一二两三四五六七八九十百千万亿][,，:：。；;\n]+(?:大概|大约|约|将近|至少|至多|不到|超过)?[+＋−－负正-]?\p{Sc}?[\p{Nd}零〇一二两三四五六七八九十百千万亿]/u
const wholeWindows = new RegExp(clockInterval.source, 'gu')
const clauseBreak = /[，,。！？；!?;]|(?<!\d)[:：]|[:：](?!\d)/u
export const literalCorrections = live => live.writer === 'excerpt' &&
  (live.speech === 'whisper' || live.speech === 'whisper-speakers')

export function cancelsPreviousChange(records, at) {
  const prior = records[at - 1], current = records[at]
  if (!current?.recorded || typeof current.text !== 'string' || !prior?.recorded ||
      current.imported || prior.imported || current.replayed ||
      prior.replayed || prior.speaker !== current.speaker || !cancelChange.test(current.text.trim())) return false
  const lead = records[at - 2]
  return earlyCorrection(prior.text, lead?.speaker === prior.speaker && correctionCue(lead?.text))
}

const ownLead = /^(?:(?:刚才|我|我们|现在|这里|再|请|要)*说错了)[，,：:。！!\s]*$/u
function directRepair(text) {
  const [lead, ...rest] = text.trim().split(/[，,：:。！!]/u)
  return ownLead.test(lead) && !evidenceScope(rest.join('，'))
}

// Look for a quantity at the replacement itself. A day of the week, an
// unrelated head count in the next clause, and the 一 in 一下 are not one.
function quantityRequest(part, lead) {
  const verb = changeVerb.exec(part)
  if (!verb) {
    if (!lead && !change.test(part)) return false
    const text = part.replace(/一下/gu, '')
    return !!(measures(text).length || readAmount(text, true)?.unit ||
      (lead && /[零〇一二两三四五六七八九十百千]点[零〇一二三四五六七八九]+[\p{L}%％]/u.test(text)))
  }
  const target = part.slice(verb.index + verb[0].length).trimStart()
    // A label before an uncertain amount is still an attempted edit.
    // Only the review detector strips it, never the replacement parser.
    .replace(/^(?:数字|数值|金额|数量)(?:为|是|大概是|大约是)?[：:\s]*/u, '')
  if (/^[零一二两三四五六七八九十\d]+(?:年|月|日|号|星期|点半)/u.test(target)) return false
  const amount = target.replace(/^(?:(?:大概|大约|约|将近|至少|至多|不到|超过|正负|[加减近])(?:为|是)?)?\s*[+＋−－负正-]?/u, '')
  if (/^\s*(?:\p{Sc}\s*[+＋−－-]?\s*)?\p{Nd}/u.test(amount)) return true
  // A full phrase can start with 一 without proposing a replacement.
  const reading = readAmount(amount, true)
  if (reading && !reading.prefix) return true
  // 一 + classifier + noun is often a new format or object. A bare
  // measure (including 一张) was checked in full above.
  if (/^一(?:对一|[个份片段章封张套幅篇层行种本名根条轮批道]\p{L}+)$/u.test(amount)) return false
  return /^[零一二两三四五六七八九十百千万亿几]+(?:[多来几余点至到]|[\p{L}%％]{0,2}$)/u.test(amount)
}

// "Change the amount to … approximately …" can be punctuated as
// separate clauses. Carry the review only, never manufacture a command.
function interruptedQuantity(text) {
  const parts = text.split(/[，,：:]/u)
  for (let i = 1; i < parts.length; i++) {
    const prior = parts[i - 1]
    const verb = changeVerb.exec(prior)
    if (!verb || !/^\s*(?:数值|数字|金额|数量)(?:为|是)?\s*$/u.test(prior.slice(verb.index + verb[0].length))) continue
    if (quantityRequest(prior + parts[i].trimStart(), false)) return true
  }
  return false
}

// Captions and optional speech-side services run before any canvas
// attribution. Keep only the fact that a prior cue opened a correction.
export function correctionCue(text) {
  if (typeof text !== 'string') return false
  const line = text.trim()
  const cue = correctionLead.exec(line)
  return !!cue && /^[，,：:。！!\s]*$/u.test(line.slice(cue[0].length))
}
export function earlyCorrection(text, lead = false) {
  if (typeof text !== 'string' || (!lead && !changeVerb.test(text) && !change.test(text))) return false
  if (interruptedQuantity(text)) return true
  for (const part of text.split(/[，,。！？；!?;：:\n]/u)) {
    const clause = part.trim()
    if (!clause) continue
    if (quantityRequest(clause, lead)) return true
    if (possibleCue.test(clause)) lead = true
  }
  return false
}

export function readCorrections(records, at, usePrior = true, literal = false) {
  const row = records[at], prior = records[at - 1]
  const previous = usePrior && prior?.speaker === row.speaker ? prior?.text?.trim() || '' : ''
  let introduced = correctionCue(previous) && !prohibited.test(previous) &&
    (!evidenceScope(previous) || directRepair(previous))
  let otherRow = introduced, askOnLead = introduced && directRepair(previous)
  const commands = [], statements = []
  let review = false, incomplete = false
  let quoted = exampleLead.test(previous) ||
    /(?:有人(?:提到|提及|谈到)|(?:根据|参照|接下来是)(?:原文|原话|引文|报道|原稿))[。！!，,：:\s]*$/u.test(previous) ||
    /(?:这(?:只是|是)|以上是|刚才是)(?:别人|对方|他人|他们|同事)说的|结束引用/u.test(row.text) ||
    introducedScope(records, at) || (introduced && introducedScope(records, at - 1)) ||
    /(?:不|没(?:有)?)(?:要|想|打算)?(?:更正|修改|改|改口|修正)[。！!\s]*$/u.test(previous)
  // For this veto alone, leave one digit in place of a complete window.
  // Either adjacent numeric fragment can still invalidate the whole turn.
  const check = literal ? row.text.replace(wholeWindows, window => window[0]) : row.text
  if (splitNumber.test(check.replace(/[^\S\n]/gu, '')) && earlyCorrection(row.text, introduced))
    return { commands, statements, review: true, quoted }
  for (const sentence of row.text.trim().split(/(?<=[。！？!?；;])|\n/u)) {
    // A cue can precede a separate sentence in this final. Only a cue
    // in a previous final may bind an additional source revision.
    const fromPrevious = otherRow, priorRepair = askOnLead
    otherRow = askOnLead = false
    let lead = introduced
    introduced = false
    const parts = sentence.split(literal ? clauseBreak : /[，,。！？；!?;：:]/u).map(s => s.trim()).filter(Boolean)
    if (!parts.length) continue
    if (interruptedQuantity(sentence)) {
      review = true
      continue
    }
    if (commands.length && parts.some(abandonsChange)) review = true
    if (parts.some(part => unfinishedPeer.test(part))) incomplete = true
    const frame = evidenceScope(sentence)
    const self = frame === 'example' && directRepair(sentence)
    if (exampleLead.test(sentence.trim())) quoted = true
    if (prohibited.test(sentence) || (frame && !self) || quoted) {
      if (earlyCorrection(sentence, lead)) review = true
      else if (changeVerb.test(sentence)) incomplete = true
      continue
    }
    for (const clause of parts) {
      if (commands.length && abandonsChange(clause)) review = true
      const explicit = changeVerb.test(clause)
      if (!explicit && (correctionCue(clause) || /(?:改一下|要改)$/u.test(clause)) &&
          !measures(clause).length && !unsafe.test(clause)) {
        lead = true
        introduced = parts.length === 1 && correctionCue(sentence)
        askOnLead = introduced && self
        continue
      }
      if (!explicit && (!lead || unchanged.test(clause) || /^(?:仍然|依旧|依然|还是|仍为|仍是)/u.test(clause))) {
        if (quantityRequest(clause, false)) review = true
        else statements.push(clause)
        continue
      }
      const input = candidate(clause, lead, literal)
      if (!input || (input.named && (row.imported || row.replayed)) ||
          unsafe.test(clause) || documentLineMatches(records, at, input.name, input.q.unit) === false) {
        if (explicit) incomplete = true
        if (quantityRequest(clause, lead)) review = true
        continue
      }
      commands.push({
        input, anonymous: !input.name || input.q.literalUnit || /(?:替换|换)(?:成|为|到|至)/u.test(clause) ||
          (self && !/^我?说错了[，,]/u.test(sentence)) ||
          (priorRepair && !explicit),
        ...(fromPrevious && !explicit && { leadRef: at - 1 }),
      })
    }
  }
  // A non-numeric request by itself stays ordinary prose. Never apply
  // just one side of a batch when the other request is unfinished.
  if (incomplete && commands.length) return { commands: [], statements, review: true, quoted }
  return { commands, statements, review, quoted }
}
