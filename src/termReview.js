import { hiddenSpeech } from './speechRelations.js'
import { projectionPolicy } from './stageRelations.js'
import { glossary, termBudget } from './terms.js'
import { disputedName, readingKey } from './nameReading.js'
import { reportPending } from './reportPolicy.js'
import { explicitRemoval, noRecord, withholdScreen } from './withdrawal.js'

// Hypotheses may disappear entirely at a sentence boundary. They are never
// factual evidence. Keep a suggestion for the private correction UI only.
const refused = /请勿|不(?:是|叫|用|要|对|该|公开)|不能|错误|说错|改口|撤(?:下|回)|取消|删除|忽略|机密|保密|隐私|姓名|发言人|同学|老师|我叫|叫我|引述|转述|别人说|听说|假如|假设|如果|据说|[“”「」『』"'<>?？]|(?:https?|file|data):/iu
const ending = /[\s，,。.!！:：;；、]+$/u
const shortWord = /^[a-zA-Z]{3,18}(?: [a-zA-Z]{2,12})?$|^[\p{Script=Han}]{3,10}$/u
const fold = word => word.normalize('NFKC').toLowerCase().replace(/\s+/gu,'')
const invalid = item => item.replayed || item.private || item.withdrawn || item.imported || item.draft ||
  item.review || item.captionCheck || item.speakerReview || item.repair || item.clipped || item.gapReview
const clean = s => typeof s === 'string' && s.trim() && !hiddenSpeech(s) && !refused.test(s)

function oneEdit(a,b) {
  if (a === b) return true
  if (!/^[a-z]{5,18}$/u.test(a) || !/^[a-z]{5,18}$/u.test(b) || Math.abs(a.length-b.length)>1) return false
  const [x,y] = a.length <= b.length ? [a,b] : [b,a]
  let n = 0
  while (n < x.length && x[n] === y[n]) n++
  return x.slice(n + (x.length === y.length ? 1 : 0)) === y.slice(n+1)
}

function matchHypothesis(text, session) {
  const m = text.trim().replace(ending,'')
    .match(/^(.{2,200}(?:称为|叫作|叫做|名叫|名为|例如|比如|全称是|简称为|产品叫|系统叫|工具叫|它叫|名称是))[，,:：\s]*([\p{Script=Han}a-zA-Z ]{3,24})$/u)
  if (!m || !shortWord.test(m[2]) || !session.hints) return
  const candidates = termBudget(session.hints).terms
    .filter(t => shortWord.test(t) && clean(t) && oneEdit(fold(t),fold(m[2])))
  if (candidates.length !== 1 || !projectionPolicy(session).safe(text)) return
  return { prefix: m[1], term: candidates[0] }
}

const localSpeech = service => service === 'whisper' || service === 'whisper-speakers'
const naming = /^(.{0,140}?(?:产品|平台|软件|设备|装置|工具|项目|品牌|系统|应用|仪器|模型|程序)(?:的?(?:英文|中文)?(?:名称|全称|简称|名字|代号))?(?:叫[作做]?|名为|命名为|称为|是|为))[，,:：\s]*([一-龥]{2,12}|[A-Za-z]+(?: +[A-Za-z]+){0,5})$/u
const localNotes = new WeakMap()

// The wire list contains both a spelling and its optional pronunciation.
// Only an independently selected spelling can enter a correction draft.
function selectedSpelling(name, session, doc) {
  if (!doc && session.manualHints == null) return true
  if (termBudget(session.manualHints || '').terms.includes(name)) return true
  return doc?.terms?.some(t => t.selected && !t.private && !t.excluded &&
    t.name.trim().replace(/\s+/gu, ' ') === name &&
    (!t.sectionId || doc.sections?.some(s => s.id === t.sectionId && !s.private)))
}

function localChoice(name, session, doc) {
  const { hints } = session
  if (!hints || !clean(name) || disputedName(name) || /[零〇一二两三四五六七八九十百千万亿\d]/u.test(name)) return
  const book = glossary(hints)
  const key = readingKey(name)
  const choices = [...book.names].filter(term => readingKey(term) === key)
  // The local preview is downstream of explicit aliases. A substitution
  // in that preview cannot serve as independent confirmation of itself.
  if (choices.length !== 1 || [...book.aliases.values()].includes(choices[0])) return
  const term = choices[0]
  if (!selectedSpelling(term, session, doc)) return
  if (term === name || (/^[A-Z]{3,8}$/u.test(term) && /^(?:[A-Z] +){2,7}[A-Z]$/u.test(name) &&
      name.replace(/ /gu, '') === term)) return term
}

function localMatch(text, session, doc) {
  if (disputedName(text) || !session.hints || session.accountPause || session.needsReview ||
      session.summaryReview || !projectionPolicy(session).safe(text)) return
  const match = naming.exec(text.trim().replace(ending, ''))
  if (!match || !/(?:叫[作做]?|名为|命名为|称为|(?:名称|全称|简称|名字|代号)[是为])$/u.test(match[1])) return
  const term = localChoice(match[2], session, doc)
  if (term) return { prefix: match[1], term }
}

function localNote({ prefix, term }, item, session, epoch) {
  if (item.heard || item.gapRestored || reportPending(item) || session.accountPause ||
      session.needsReview || session.summaryReview || disputedName(item.final) ||
      !projectionPolicy(session).safe(item.final)) return
  const line = item.final.trim().replace(ending, '')
  if (!line.startsWith(prefix)) return
  const tail = line.slice(prefix.length).replace(/^[，,:：\s]+/u, '')
  // Keep both ends intact. A different suffix can name a different place
  // or product even when the readings coincide.
  if (tail && (!/^[一-龥]{3,12}$/u.test(tail) || readingKey(tail) !== readingKey(term) ||
      tail[0] !== term[0] || tail.at(-1) !== term.at(-1) ||
      [...tail].filter((c, i) => c !== term[i]).length !== 1)) return
  const note = Object.freeze({ term, epoch, local: true, conflict: !!tail })
  localNotes.set(note, { session: session.id, speech: session.speech, index: session.records.length,
    final: item.final, tail })
  return note
}

export function missingTerms() {
  let open
  const clear = () => { open = null }
  function observe(item, session, epoch, doc) {
    const local = localSpeech(session?.speech)
    if (!item.id || !session || (!local && session.speech !== 'aliyun') || item.restart || item.vocabularyBoundary ||
        item.reconnecting || item.stopping || item.error) return clear()
    if (!('partial' in item) && !('final' in item)) return
    if ('final' in item) {
      const candidate = open
      clear()
      if (!candidate?.match || candidate.id !== item.id || candidate.epoch !== epoch ||
          candidate.session !== session.id || candidate.hints !== session.hints || candidate.blocked ||
          invalid(item) || item.heard && !clean(item.heard) || !clean(item.final)) return
      if (candidate.speech !== session.speech) return
      if (local) {
        if (selectedSpelling(candidate.match.term, session, doc)) return localNote(candidate.match, item, session, epoch)
        return
      }
      const { prefix, term } = candidate.match
      if (item.final.trim().replace(ending,'') !== prefix || !projectionPolicy(session).safe(item.final)) return
      // Do not retain the provisional wording once the final has arrived.
      return { term, epoch }
    }
    if (item.checking) return local ? clear() : undefined
    if (!open || open.id !== item.id)
      open = { id:item.id, session:session.id, speech:session.speech, hints:session.hints, epoch }
    open.blocked ||= invalid(item) || !item.replace || !clean(item.partial) ||
      (local && (item.heard || item.gapRestored || item.hidden || item.unverified ||
        item.visibility === 'private' || item.provisional || disputedName(item.partial)))
    open.match = open.blocked ? undefined : local ? localMatch(item.partial, session, doc) : matchHypothesis(item.partial, session)
  }
  return { observe, clear }
}

export function reviewText(note, record, session, epoch, doc) {
  if (!note || note.epoch !== epoch || !session?.records || !record?.recorded || invalid(record) || !clean(record.text) ||
      !session.records.includes(record) || session.needsReview || session.summaryReview ||
      !termBudget(session.hints).terms.includes(note.term)) return
  if (note.local || localSpeech(session.speech)) {
    const source = localNotes.get(note)
    if (!source || source.session !== session.id || source.speech !== session.speech || session.accountPause ||
        source.final !== record.text || session.records[source.index] !== record ||
        (source.row && source.row !== record) || reportPending(record) || record.heard || record.nameEdited ||
        record.revoked || record.noRecord || record.visible === false || session.showcase ||
        localChoice(note.term, session, doc) !== note.term) return
    const next = session.records[source.index + 1]
    if (next && (next.private || next.withdrawn || (typeof next.text === 'string' &&
        (disputedName(next.text) || explicitRemoval.test(next.text.trim()) || withholdScreen(next.text) ||
         noRecord.test(next.text))))) return
    source.row = record
    const base = record.text.trim().replace(ending, '')
    const start = base.length - source.tail.length
    const text = source.tail ? base.slice(0, start) + note.term +
      record.text.trim().slice(base.length) : base + (/^[A-Za-z]/u.test(note.term) ? ' ' : '') + note.term + '。'
    if (clean(text) && projectionPolicy(session).safe(text)) return text
    return
  }
  const text = record.text.trim().replace(ending,'') + (/^[A-Za-z]/.test(note.term) ? ' ' : '') + note.term + '。'
  if (projectionPolicy(session).safe(text) && clean(text)) return text
}
