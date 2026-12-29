import { hiddenSpeech } from '../speechRelations.js'

// A journal is already ordered and holds at most one version per source. Fail
// closed on conflicting snapshots, drafts, withdrawn and non-retainable rows.
export function evidenceIndex(rows) {
  const index = new Map()
  const seen = new Set()
  for (const row of rows) {
    const id = row?.sourceId
    if (seen.has(id)) {
      index.delete(id)
      continue
    }
    seen.add(id)
    if (
      typeof id === 'string' &&
      id &&
      Number.isSafeInteger(row.revision) &&
      row.revision > 0 &&
      !row.private &&
      !row.draft &&
      !row.withdrawn &&
      !row.partial &&
      row.final !== false &&
      !row.speakerReview &&
      typeof row.text === 'string' &&
      row.kind !== 'draft' &&
      row.event !== 'draft' &&
      row.event !== 'withdraw' &&
      row.kind !== 'withdraw' &&
      !hiddenSpeech(row.text) &&
      row.text.trim()
    )
      index.set(id, row)
  }
  return index
}

// Scope matters even when a model quoted every character of a clause.
// Quoting a mistake, reporting somebody else's claim or asking a rhetorical
// question does not assert the inner proposition. Retain the original row.
const example =
  /错误(?:示范|示例|例子|说法|案例|引述)|反面的?例子|反例|举个例子|(?:刚才|先前|原先|前面|之前)?(?:讲|念|说|写|读|标|填|报|算)(?:反|错)(?:了|的)|(?:是|属于|只是)(?:一[个条段])?(?:谣言|误传|错误|口误)|有误|不(?:成立|属实|正确|准确)/u
const reported =
  /转述|复述|传闻|据(?:说|称|传)|听(?:说|闻)|有人(?:说|称|表示|认为|告诉)|(?:他|她|他们|她们|对方|同事|同学|老师|朋友)(?:刚才|曾经|曾|也)?(?:说|表示|认为|称)|原话(?:是|如下)|引述|引用|[“「『]/u
const denial =
  /并(?:非|不|没|未)|不是|不曾|没有|从未|未曾|否认|不承认|不相信|不认为|不接受|不赞成|不同意|暂不|还没|不(?:会|能|该|应|必|再|想|要|允许)/u
const rhetorical = /难道|岂(?:能|不是|有|会)|这怎么可能|怎么可能|怎么会|谁会相信|哪有|何尝/u
const conditional = /假如|假设|假定|如果|要是|倘若|也许|可能|能否|是否|建议|或许|尚未|待核|未经证实|尚待确认/u
export function evidenceScope(text) {
  if (rhetorical.test(text)) return 'rhetorical'
  if (example.test(text)) return 'example'
  if (reported.test(text)) return 'reported'
  if (denial.test(text)) return 'denial'
  if (conditional.test(text)) return 'conditional'
}

// A brief interruption does not consume an explicit forward quotation.
// Stop at another voice, a private or unfinished turn or a substantive line.
export const aside = /^(?:[啊哦嗯呃唔诶额哎]{1,4}|稍等(?:一下)?|等一下|停一下|我看一下)[。！!，,、…\s]*$/u
const sentenceEnd = /[。！？!?；;\n]/u
const forwardCue =
  /(?:错误示例|错误示范|反面的?例子|反例|传闻|转述|(?:讲|念|说|写|画|标)(?:反|错)的(?:截图|图片|截屏|例子|样本|案例|示意图|投影|内容)|原话(?:是|如下)?|有人说|(?:他|她|他们|她们|对方)(?:刚才|曾经|曾|也)?(?:说|表示|认为|称)|听说|据说|还没有核实|是否|是不是|我不认为|并非|如果|假如)$/u
const backwards = /^(?:刚才|前面|上一句|前面那句|之前|以上|上面|前一个)/u
const disavowal =
  /^(?:(?:但是|但|不过|然而|其实|请注意)[，,\s]*)*(?:(?:这(?:种说法|个说法|个推断|个结论|句话|一点|句|个|一说法)?|上(?:一|面那)句(?:话)?|刚才(?:那句话|的说法))(?:(?:只|就|仍|还)?是(?:一[个种段句])?)?(?:转述|传闻|反例|误传|错误|假设|谣言|说错了|口误|有误|没有证据|未获证实|尚未核实|(?:并)?不(?:成立|对|正确|属实|准确|可靠|是事实))|我(?:们)?(?:并)?不(?:认同|同意|接受|赞成|相信)(?:这个说法|这种说法|这句|这个结论)|(?:请)?(?:不要|别)把这(?:个|句|句话|种说法)?当(?:作|成)?(?:结论|事实)|我的意思不是这样)/u

function forwardScope(value) {
  const last = value
    .trim()
    .replace(/[。！？!?；;：:，,\s]+$/u, '')
    .split(sentenceEnd)
    .at(-1)
  if (!backwards.test(last) && forwardCue.test(last)) return evidenceScope(last) || 'conditional'
}

// ASR may put a full stop after "someone said" or before "that claim
// was wrong". Inspect the nearest complete sentences, skipping only brief
// fillers. Do not give a trailing unrelated question or a new subject a
// veto over an earlier, complete assertion.
export function adjacentScope(text, start, end) {
  const before = text.slice(Math.max(0, start - 192), start).split(sentenceEnd)
  const after = text.slice(end, end + 192).split(sentenceEnd)
  before.pop()
  if (!sentenceEnd.test(text[end - 1])) after.shift()
  const content = (s) => s.trim() && !aside.test(s.trim())
  const prior = before.findLast(content)
  const next = after.find(content)
  return (prior && forwardScope(prior)) || (next && disavowal.test(next.trim()) ? 'disavowed' : undefined)
}

// A clipped writer span and a full-row writer span must agree when they
// cite the same literal words. Do not guess which occurrence was meant.
export function quotedScope(text, point, start = 0, end = text.length) {
  const excerpt = text.slice(start, end)
  const at = excerpt.indexOf(point)
  if (at >= 0 && at === excerpt.lastIndexOf(point))
    return adjacentScope(text, start + at, start + at + point.length)
  return adjacentScope(text, start, end)
}

// Later finals sometimes contain only the speaker's correction of their
// previous *one* sentence. Do not erase a whole paragraph, reach across a
// private interval, or treat another speaker's disagreement as a withdrawal.
export function disavowedTurn(records, ref) {
  const row = records[ref]
  if (!row?.speaker || !row.text || sentenceEnd.test(row.text.trim().replace(/[。！？!?；;\s]+$/u, '')))
    return false
  for (let i = ref + 1; i <= Math.min(ref + 3, records.length - 1); i++) {
    const next = records[i]
    if (
      !next?.text ||
      next.speaker !== row.speaker ||
      next.speakerReview ||
      next.private ||
      next.withdrawn ||
      next.partial ||
      next.draft ||
      next.provisional ||
      next.final === false ||
      (Number.isSafeInteger(row.order) &&
        Number.isSafeInteger(next.order) &&
        next.order - row.order !== i - ref) ||
      hiddenSpeech(next.text)
    )
      return false
    if (aside.test(next.text.trim())) continue
    return disavowal.test(next.text.trim())
  }
  return false
}

export function introducedScope(records, ref) {
  const row = records[ref]
  if (!row) return
  for (let i = ref - 1; i >= Math.max(0, ref - 3); i--) {
    const prior = records[i]
    if (
      !prior?.text ||
      prior.speaker !== row.speaker ||
      (Number.isSafeInteger(row.order) &&
        Number.isSafeInteger(prior.order) &&
        row.order - prior.order !== ref - i) ||
      prior.speakerReview ||
      prior.private ||
      prior.withdrawn ||
      prior.partial ||
      prior.draft ||
      prior.provisional ||
      prior.final === false ||
      hiddenSpeech(prior.text)
    )
      return
    const s = prior.text.trim()
    if (aside.test(s)) continue
    return forwardScope(s)
  }
}

function publicFinal(row) {
  return row && !hiddenSpeech(row.text) && !row.private && !row.withdrawn && !row.imported && !row.replayed &&
    !row.partial && !row.draft && !row.provisional && !row.verifiedShort && row.final !== false && row.recorded !== false &&
    !row.speakerReview && !row.review && !row.captionCheck && !row.checking && row.kind !== 'withdraw'
}

function seconds(value) {
  if (Number.isFinite(value)) return value
  if (typeof value === 'string' && /^\d{1,3}:(?:[0-5]\d:)?[0-5]\d$/u.test(value))
    return value.split(':').reduce((sum, part) => sum * 60 + Number(part), 0)
  return NaN
}

function sameRun(row, previous) {
  if (!publicFinal(row) || !publicFinal(previous) || row.speaker !== previous.speaker) return false
  if (previous.order != null || row.order != null) {
    if (!Number.isSafeInteger(previous.order) || row.order !== previous.order + 1) return false
  }
  const start = row.beginMs != null ? row.beginMs / 1000 : seconds(row.begin ?? row.at)
  const end = previous.endMs != null ? previous.endMs / 1000 : seconds(previous.end ?? previous.to)
  if (row.beginMs != null || row.begin != null || row.at != null ||
      previous.endMs != null || previous.end != null || previous.to != null) {
    const gap = start - end
    if (!Number.isFinite(gap) || gap < -1 || gap > 3) return false
  }
  return true
}

// The caller supplies adjacent records in speech order, never a search hit.
export function adjacentPublicFinals(row, previous) {
  return !!row?.speaker && !!String(row.speaker).trim() && sameRun(row, previous)
}

function possibleContinuation(row, previous) {
  if (!sameRun(row, previous)) return false
  for (const source of [row, previous]) {
    if (source.hidden || source.unverified || source.gapReview || source.visibility === 'private' ||
        source.event === 'withdraw' || source.event === 'draft' || source.kind === 'draft') return false
  }
  if (row.speaker && String(row.speaker).trim()) return true
  // A timed, single-channel capture may have no speaker labels at all.
  // Only withhold an ambiguous phrase. Never bind two such rows together.
  return row.recorded === true && previous.recorded === true &&
    (row.beginMs ?? row.begin ?? row.at) != null && (previous.endMs ?? previous.end ?? previous.to) != null
}

// An ASR boundary can fall inside reported speech, after the reporting
// verb and its first complete sentence. Only withhold an unqualified
// recommendation, not every subsequent observation or command.
const advising =
  /(?:不(?:需要?|必|用|应该?|宜)|无须|无需|毋须|必须|务必|可以(?!看[到出见]|听[到出见]|发现|理解为|看[作成]|分为|说明)|应该|应当)(?=[\p{L}\d])/u
const reportCue =
  /(?:写道|声称|提到|宣称|断言|通知我|告诉我|提醒我)|(?:回答|回复|答复|反馈|表示|判断|回应|指出|解释)(?=说|称|道|[，,：:]|已|将|会|暂|现在|目前|可以|不再|需要)|[，,](?:说(?!明|法)|称(?!为|作))/u
const ownVoice = /^(?:我(?:们)?(?:认为|说|表示|提到|判断|解释)|请|下面我|接下来我)/u
const linking = /(?:就是|比方|换句话|总的来|通常来|一般来|举[一二两]个例子来|举例来|比如|可以|这么|先|再|简单|继续|怎么)说/gu
function attributed(s) {
  if (reported.test(s)) return true
  return s.split(/[，,：:]/u).some((part) =>
    !ownVoice.test(part) && /[\p{L}]{2,10}(?:认为|说(?!明|法))/u.test(part.replace(linking, ''))
  ) || reportCue.test(s)
}
const resetVoice =
  /^(?:但(?:是)?|然而|不过|另外|换个话题|回到|接下来|至于|请|麻烦|别|不要|我(?:们)?|(?:今天|明天|现在)我(?:们)?)/u
const continuation = /^(?:而且|并且|同时|再说|加上)|^[^。，；！？]{1,12}(?:同样|也没|也不|也都)/u
function priorSpeech(record, records, ref) {
  if (!records || !Number.isSafeInteger(ref)) return ''
  let next = record
  let link = ''
  for (let i = ref - 1; i >= Math.max(0, ref - 3); i--) {
    const r = records[i]
    if (!possibleContinuation(next, r)) return ''
    const s = r.text.trim().slice(-192)
    if (!aside.test(s)) {
      // Only look past a complete sentence if it explicitly links back.
      if (link || !continuation.test(s) || attributed(s) || resetVoice.test(s)) return s + link
      link = '\n' + s
    }
    next = r
  }
  return ''
}
export function unframedAdvice(record, point, records, ref) {
  if (!advising.test(point) || attributed(point) || resetVoice.test(point)) return false
  const text = record?.text
  if (!text) return false
  const at = text.indexOf(point)
  const before = at < 0 ? text : text.slice(0, at)
  const context = priorSpeech(record, records, ref) + '\n' + before
  const lines = context.slice(-256).split(sentenceEnd).map((s) => s.trim()).filter((s) => s && !aside.test(s))
  for (const s of lines.slice(-3).reverse()) {
    if (/[”」』]$/u.test(s)) return false
    if (attributed(s)) return true
    if (resetVoice.test(s)) return false
  }
  return false
}

export const refFor = ({ sourceId, revision, text }, start = 0, end = text.length) => ({
  sourceId,
  revision,
  start,
  end,
})

const dividesCharacter = (text, i) =>
  /[\udc00-\udfff]/u.test(text[i] || '') && /[\ud800-\udbff]/u.test(text[i - 1] || '')

export function validRef(ref, index) {
  const row = index.get(ref?.sourceId)
  if (!row || row.revision !== ref.revision) return false
  const { start, end } = ref
  return (
    Number.isSafeInteger(start) &&
    Number.isSafeInteger(end) &&
    start >= 0 &&
    start < end &&
    end <= row.text.length &&
    !dividesCharacter(row.text, start) &&
    !dividesCharacter(row.text, end)
  )
}

export const versionKey = ({ sourceId, revision }) => sourceId + '@' + revision
export const refKey = (r) => versionKey(r) + '/' + r.start + '-' + r.end

export function uniqueRefs(refs) {
  return [...new Map(refs.map((r) => [refKey(r), r])).values()]
}

// Only trusted outline adapters may use short source ids. A proposal or
// correction MUST be bound to the exact source revision and UTF-16 range.
export function resolveRefs(values, index) {
  const refs = []
  for (const value of values || []) {
    const row = typeof value === 'string' && index.get(value)
    if (row) refs.push(refFor(row))
    else if (validRef(value, index)) refs.push(refFor(index.get(value.sourceId), value.start, value.end))
  }
  return uniqueRefs(refs)
}

// Presenter only. Return handles, never transcript copies. A correction may
// supply only the new amount, with the prior subject and an intervening
// correction marker in different finals. Follow those exact revisions or
// refuse the entire explanation instead of jumping to a recycled row number.
export function pointEvidence(projection, rows = []) {
  const publicItems = new Set(
    (projection?.graph?.branches || []).flatMap((b) =>
      b.groups.flatMap((g) => g.items.map((item) => item.id)),
    ),
  )
  const edits = Array.isArray(projection?.fallback?.spokenEdits) ? projection.fallback.spokenEdits : []
  const index = evidenceIndex(rows)
  const positions = new Map()
  for (const [i, row] of rows.entries()) {
    const record = projection?.fallback?.records?.[i]
    if (
      !row ||
      projection?.blocked?.has(i) ||
      !record ||
      record.provisional ||
      record.text !== row.text ||
      record.private ||
      record.withdrawn ||
      record.draft ||
      record.partial ||
      record.final === false ||
      record.speakerReview
    )
      continue
    if (index.get(row.sourceId) === row) positions.set(row.sourceId, i)
  }
  const result = []
  for (const node of projection?.knowledge?.nodes || []) {
    if (!node.owner || !publicItems.has(projection.publicIds?.get(node.id))) continue
    const links = new Map()
    function link(i, sourceId, revision, role) {
      if (!Number.isSafeInteger(i) || positions.get(sourceId) !== i || rows[i].revision !== revision)
        return false
      if (!links.has(i) || links.get(i).role === '原话') links.set(i, { index: i, role })
      return true
    }
    const valid =
      Array.isArray(node.refs) &&
      node.refs.every((ref) => {
        if (!validRef(ref, index)) return false
        const i = positions.get(ref.sourceId)
        if (!Number.isSafeInteger(i)) return false
        const direction = edits.findLast(
          (e) => e?.kind === 'direction' && e.after === node.label && e.selectedRef === i,
        )
        if (direction) {
          if (!link(direction.at, direction.sourceId, direction.revision, '更正')) return false
          if (
            direction.priorRef !== i &&
            !link(direction.priorRef, direction.priorSourceId, direction.priorRevision, '此前的说法')
          )
            return false
          if (
            direction.otherRef !== i &&
            !link(direction.otherRef, direction.otherSourceId, direction.otherRevision, '此前的说法')
          )
            return false
        }
        const answer = edits.findLast((e) => e?.kind === 'answer' && e.quote === node.label && e.at === i)
        if (
          answer &&
          (!link(i, answer.sourceId, answer.revision, '回答') ||
            !link(answer.questionRef, answer.questionSourceId, answer.questionRevision, '提问') ||
            !link(answer.peerRef, answer.peerSourceId, answer.peerRevision, '原话'))
        )
          return false
        let text = node.label,
          source = ref.sourceId,
          revision = ref.revision
        let first = true
        for (let j = edits.length - 1; j >= 0; j--) {
          const edit = edits[j]
          if (edit?.kind !== 'value' || edit.after !== text || edit.sourceId !== source) continue
          if (
            revision !== edit.revision ||
            !link(edit.at, source, revision, edit.manual ? '人工确认' : first ? '更正' : '前次更正')
          )
            return false
          if (edit.leadRef != null && !link(edit.leadRef, edit.leadSourceId, edit.leadRevision, '更正说明'))
            return false
          if (!link(edit.priorRef, edit.priorSourceId, edit.priorRevision, '原话')) return false
          text = edit.before
          source = edit.priorSourceId
          revision = edit.priorRevision
          first = false
        }
        return link(i, ref.sourceId, ref.revision, '原话')
      })
    result.push({ id: node.id, label: node.label, links: valid ? [...links.values()] : [] })
  }
  return result
}
