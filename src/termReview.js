import { hiddenSpeech } from './speechRelations.js'
import { projectionPolicy } from './stageRelations.js'
import { termBudget } from './terms.js'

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

export function missingTerms() {
  let open
  const clear = () => { open = null }
  function observe(item, session, epoch) {
    if (!item.id || !session || session.speech !== 'aliyun' || item.restart || item.vocabularyBoundary ||
        item.reconnecting || item.stopping || item.error) return clear()
    if (!('partial' in item) && !('final' in item)) return
    if ('final' in item) {
      const candidate = open
      clear()
      if (!candidate?.match || candidate.id !== item.id || candidate.epoch !== epoch ||
          candidate.session !== session.id || candidate.hints !== session.hints || candidate.blocked ||
          invalid(item) || item.heard && !clean(item.heard) || !clean(item.final)) return
      const { prefix, term } = candidate.match
      if (item.final.trim().replace(ending,'') !== prefix || !projectionPolicy(session).safe(item.final)) return
      // Do not retain the provisional wording once the final has arrived.
      return { term, epoch }
    }
    if (item.checking) return
    if (!open || open.id !== item.id)
      open = { id:item.id, session:session.id, hints:session.hints, epoch }
    open.blocked ||= invalid(item) || !item.replace || !clean(item.partial)
    open.match = open.blocked ? undefined : matchHypothesis(item.partial, session)
  }
  return { observe, clear }
}

export function reviewText(note, record, session, epoch) {
  if (!note || note.epoch !== epoch || !record?.recorded || invalid(record) || !clean(record.text) ||
      !session.records.includes(record) || session.needsReview || session.summaryReview ||
      !termBudget(session.hints).terms.includes(note.term)) return
  const text = record.text.trim().replace(ending,'') + (/^[A-Za-z]/.test(note.term) ? ' ' : '') + note.term + '。'
  if (projectionPolicy(session).safe(text) && clean(text)) return text
}
