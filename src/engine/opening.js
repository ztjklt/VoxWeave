import { isPrivate } from '../meetingGraph.js'
import { nameBoundary, spokenExcerpt } from '../spokenExcerpt.js'
import { unreliable, disputed } from '../statementChecks.js'
import { termBudget } from '../terms.js'
import { usableTurn } from '../topicFlow.js'
import { evidenceScope } from './evidence.js'

// Accept a simple declaration, never the last noun of an arbitrary claim.
// Extra clauses, conditions, alternative labels and reports belong to the
// selected writer. No name, title or topic is inferred from the glossary.
const greeting = /^(?:大家好|各位好|朋友们好|同学们好|老师们好|我们是[\p{L}\d ]{1,12}(?:组|社|队|团队|小组|工作室))$/u
const introduce = /^(?:今天|这次|现在|这一节|本次)?(?:我们?|咱们)?(?:来|要|想)?(?:给(?:各位|大家|你们))?(?:介绍|演示|展示|分享)(?:一下)?/u
const object =
  /^(?:本次|我们?把)?(?:我们?(?:(?:刚|新)?(?:发明|开发|设计|做|提出))?的)?(?:这|那)?(?:一)?(?:个|件|套|种|项|台|款|门|部)?新?(?:方法|技术|模式|现象|原理|方案|系统|工具|产品|工艺|项目|算法|平台|装置|作品|插件|功能|软件|课程|协议|设备|流程|程序|模型|机制|实验|应用|结构|策略)$/u

function ready(session) {
  return session.writer === 'deepseek' && !session.outline?.length &&
    !session.needsReview && !session.summaryReview
}

function publicLine(row) {
  if (!usableTurn(row) || !row.recorded || row.private || row.withdrawn || row.repair ||
      row.imported || row.draft || row.text.length > 80 || isPrivate(row.text)) return
  const line = row.text.trim().replace(/[。！!]$/u, '')
  if (/[。？！!?；;\n]|[，,:：]$/u.test(line) || evidenceScope(line) ||
      unreliable.test(line) || disputed.test(line)) return
  return line
}

function subjectStart(text, leadOnly) {
  const parts = text.split(/[，,]/u)
  const last = parts.pop().trim()
  if (!parts.every(p => greeting.test(p.trim()))) return
  const noun = last.replace(introduce, '')
  if ((leadOnly && noun === last) || !object.test(noun)) return
  return text.lastIndexOf(last)
}

// One complete public final supplies both the heading and a contiguous
// excerpt with the subject. Studio still checks the source ticket, scope
// and withdrawal state immediately before committing this card.
export function firstIntroduction(session, refs) {
  if (!ready(session) || !session.hints || refs.length !== 1 ||
      refs[0] !== 0 || session.records.length !== 1) return
  const row = session.records[0]
  const line = publicLine(row)
  const match = line && nameBoundary(line)
  if (!match || spokenExcerpt(row, 40)?.label !== match.label ||
      !termBudget(session.hints).terms.includes(match.label)) return
  const start = subjectStart(line.slice(0, match.offset).replace(/[，,\s]+$/u, ''), false)
  if (start === undefined || line.length - start > 40) return
  return { label: match.label, points: [line.slice(start)], pointSources: [0] }
}

// A bare introduction can stop just before the name. Keep both finals
// separate in the ordinary writer request. Never promote the second one
// alone, invent a speaker identity or change its source reference.
export function openingBoundary(session, queued, ref) {
  if (ref > 1 || !ready(session) || session.records.length !== ref + 1 ||
      queued.length !== ref || (ref === 1 && queued[0] !== 0)) return
  const lead = session.records[0]
  const first = publicLine(lead)
  if (!first || subjectStart(first, true) === undefined) return
  if (!ref) return { flush: false, ready: false, wait: 1200 }
  const next = session.records[1]
  const second = publicLine(next)
  if (lead.speaker !== next.speaker || !second || nameBoundary(second)?.offset !== 0)
    return { flush: true }
  return { flush: false, ready: true }
}
