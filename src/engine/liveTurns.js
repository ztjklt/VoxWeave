// Shared by Studio and the real-time rehearsal. Drafts are local and cannot
// become claims through this path. A published change always needs a current
// source ticket, including when the speaker only changes a relationship.
import { analysisInput, attachEvents, isPrivate } from '../meetingGraph.js'
import { bindNoticeLead, literalTurn, mergeTopics, usableTurn, withholdRecordedOutline, writerContext } from '../topicFlow.js'
import { sharedTerm } from '../speechRelations.js'
import { firstIntroduction, openingBoundary } from './opening.js'
import { dictatedDelta } from './dictated.js'
import { bindProposals, screenSources } from './project.js'
import { stageView } from '../editorial.js'
import { alreadyCovered, recordRoute } from './threads.js'
import { standalone, openFragment } from './clauseCoverage.js'
import { recapAnswer } from './recapAnswer.js'
import { planningContinuation, planningNotes } from './planningNotes.js'
import { adjacentPublicFinals, framedNotice, publicNotice } from './publicNotice.js'
import { fieldWriter, group2 } from '../modelGroup.js'
import { clockSubject, pictureNames } from '../motion/pictureNames.js'
import { speakerFeeling } from '../motion/feelings.js'
import { evidenceScope, introducedScope, unframedAdvice, validRef } from './evidence.js'
import { checkedOutline } from './claimChecks.js'
import { currentPoints } from './spokenEdits.js'
import { chartTurn, fieldTextLimits, timeComparison } from '../live.js'
import { unreliable } from '../statementChecks.js'
import { afterSpokenNegation, openSpokenNegation, openSpokenQuestion, questionReset, surveyNotes, wetlandExtent } from './surveyNotes.js'
import { interruptsPreview, pendingRebuildPromise, wetlandDamageRows, wetlandPromise } from '../sceneEvidence.js'

// A navigation utterance is not a fourth independent supporting fact. Keep
// the return cue in the evidence stream, even if the writer paraphrases it.
export const returnOnly = (text) =>
  /^(?:我们|现在|接下来|然后)?(?:再)?(?:回到|接着谈|再看|再讲|拿|回头说说)(?:前面的|刚才的)?[\p{Script=Han}A-Za-z]{2,12}?(?:这个|这一|那个)?(?:个案|案例|案|话题|问题|例子|部分)(?:继续说一下|继续讲|来说|再说一下)?[。.!！]?$/u.test(
    text.trim(),
  ) && !/取消|决定|删|撤回|保密|不|更正|改为|通过|批准|确认|如果|怎么|为什么|是否/u.test(text)

export function liveWait(text, busy = false) {
  if (/(?:更正|修正|纠正|撤回|取消|我收回|说错了|说反了|口误|改口|(?:改|调整|换算|折算)(?:成|为|到|至))|^(?:再)?(?:回到|继续说)/u.test(text)) return 0
  // Open lists, fragments and connectors benefit from a little more context.
  if (text.length < 5 || /(?:如果|因为|除了|比如|以及|所以|但是|假设|还有|[,，、：:])\s*$/u.test(text))
    return 500
  return busy ? 240 : 100
}

// Long local ASR finals already contain several seconds of speech. Keep
// questions, unfinished clauses and short replies in their original batch.
export function localTurnReady(session, records) {
  if (session.writer !== 'qwen' || !session.speech?.startsWith('whisper') || !records.length) return false
  if (records.some((r) => r.imported || !r.recorded)) return false
  const last = records.at(-1).text.trim()
  if (
    liveWait(last) === 500 ||
    openSpokenQuestion(last) ||
    openSpokenNegation(last) ||
    pendingRebuildPromise(last) ||
    /(?:[?？]|[吗呢]|也就是|或者|以及|包括|第一|接着|大概|当时|在|把|给|就|有)$/u.test(last)
  )
    return false
  return records.reduce((n, r) => n + r.text.trim().length, 0) >= 32
}

export function splitLiveTurn(a, b) {
  return (
    !!a &&
    (a.speaker !== b.speaker ||
      !!a.speakerReview ||
      !!b.speakerReview ||
      isPrivate(a.text) ||
      isPrivate(b.text) ||
      liveWait(a.text) === 0 ||
      liveWait(b.text) === 0 ||
      /^(?:然而|其实不|可是|不过|但是|反过来|恰恰相反)/u.test(b.text))
  )
}

// Inspect only the existing queue. Keep each batch intact for retries and
// each source in its own turn, even when several share a single request.
export function liveBatchCount(session, queue, shadow, micStart) {
  if (session.speech !== 'aliyun' || session.writer !== group2 || !shadow || queue.length < 2 ||
      !Number.isSafeInteger(micStart) || session.needsReview || session.summaryReview) return 1
  const { rows } = shadow
  const { blocked } = screenSources(session, rows)
  const lines = []
  let last, count = 0
  batches: for (const batch of queue.slice(0, 3)) {
    if (!batch.length || lines.length + batch.length > 3) break
    for (const i of batch) {
      const row = session.records[i]
      if (!Number.isSafeInteger(i) || i < micStart || blocked.has(i) || !row?.recorded ||
          row.imported || row.provisional || row.verifiedShort || row.replayed || !usableTurn(row) ||
          row.review || row.captionCheck || row.checking || row.text.length > 100 ||
          rows[i]?.revision !== 1 || rows[i].text !== row.text || !row.text.trim() ||
          liveWait(row.text) === 0 || returnOnly(row.text) || questionReset(row.text) ||
          /撤销|作废|收回|回到|另一个|另外|接下来|换一?个|再说说|再谈谈|下一(?:项|个|部分)|[?？]/u.test(row.text) ||
          literalTurn(session, row, i) || timeComparison(row.text)) break batches
      if (last != null) {
        const prev = session.records[last]
        const gap = rows[i].beginMs - rows[last].endMs
        if (i !== last + 1 || !Number.isFinite(gap) || gap < -1000 || gap > 3000 ||
            splitLiveTurn(prev, row) || (!sharedTerm(prev.text, row.text) &&
              !/^(?:而且|并且|其中|它们?|这(?:个|些|一|种|里)|该|上述|接着|随后)/u.test(row.text)))
          break batches
      }
      last = i
      lines.push(row.text)
    }
    const text = lines.join('\n')
    if (text.length > 100 || chartTurn(text)) break
    count++
  }
  return Math.max(1, count)
}

function localSource(session, ref) {
  const row = session.records[ref]
  if (session.writer === 'qwen' && session.speech?.startsWith('whisper') &&
      !session.needsReview && !session.summaryReview && usableTurn(row) && row.recorded &&
      !row.private && !row.withdrawn && !row.imported && !row.draft && !isPrivate(row.text)) return row
}

// Only coalesce still-queued finals. Never search older notes for a
// missing subject or resurrect an observation already edited away.
export function localDamageList(session, refs) {
  if (!refs.length || refs.length > 3) return
  const points = [], pointSources = []
  let previous
  for (const ref of refs) {
    const row = localSource(session, ref)
    if (!row || splitLiveTurn(previous, row)) return
    if (previous) {
      if (ref !== pointSources.at(-1) + 1) return
      const seconds = (s) => typeof s === 'string' && /^\d{1,3}:\d\d(?::\d\d)?$/u.test(s)
        ? s.split(':').reduce((n, t) => n * 60 + Number(t), 0) : NaN
      const gap = seconds(row.at) - seconds(previous.to)
      if (!Number.isFinite(gap) || gap < -1 || gap > 3) return
    }
    const rows = wetlandDamageRows(row.text, points.length)
    if (!rows) return
    points.push(...rows)
    pointSources.push(...rows.map(() => ref))
    previous = row
  }
  return { label: '湿地受损', points, pointSources }
}

// A policy date and its issuer must stay on one row. Match complete,
// unambiguous statements only. Leave explanations, quotes, pending
// proposals and long names to the regular writer without truncation.
function policyCard(session, ref) {
  const text = localSource(session, ref)?.text
  if (!text || !/年/u.test(text) || interruptsPreview(text) ||
      /待核|可能|据|取消|暂|拟|或许|考虑|建议|希望|打算|即将|传闻|似乎|大约|大概|[“”「」《》]/u.test(text)) return
  const line = text.replace(/[，,\s]/gu, '').replace(/[。！!]$/u, '')
  const match = /^(?:而且)?(?:等到|到了?|在)?((?:19|20)\d{2}年)(?:的时候)?(?:(?:居然)?来了一个新的变化(?:就是)?)?(?:当时的)?(国务院|(?:国家|[省市区县])[\p{Script=Han}]{0,5}(?:局|厅|部|政府|委员会))(?:就|已经?)?(.+)$/u.exec(line)
  if (!match) return
  const [, year, issuer, action] = match
  const rule = /^(?:推出|出台)了?(?:一个)?(?:对(?:于)?)?(全[国省市区县])的?([\p{Script=Han}]{2,5}规划)的?(?:一个)?(规管|管控|监管)$/u.exec(action)
  const note = /^(?:出了?(?:一个|一份)文件|发文)(?:就会|将|会)?加强对([\p{Script=Han}]{2,6})的(保护|管理|治理|监管)$/u.exec(action)
  if (!rule && !note) return
  const point = year + issuer + (rule ? rule[3] + rule[1] + rule[2] : '发文加强' + note[1] + note[2])
  if (point.length <= 18) return { label: '政策变化', points: [point], pointSources: [ref] }
}

// The preceding final establishes an announcement, but supplies no words
// to the point. Keep both future actions with their literal subject.
const publicChannel = /^(?:[\p{Script=Han}A-Za-z\d]{2,12}的)?(?:官方微博|官方微信|官方网站|官网|公告栏)(?:就|已|已经|刚刚)?(?:公布|发布)了[。！!]?$/u
// Sometimes the introduction and the channel are one uninterrupted
// final. Allow a complete time/place preface only, never any arbitrary
// suffix that merely happens to finish with "官方微博就公布了".
const noticePreface = /^(?:其实)?[\p{Script=Han}]{2,6}这个(?:案|案例|项目)[，,]?(?:去到|到了?)(?:这个月的?|本月|上个月的?)月?(?:初|中旬|底)[，,]?在[\p{Script=Han}]{0,4}(?:市民|居民)(?:一片)?反对声音(?:当中|中)[，,]?/u
function consultationNote(row, lead) {
  if (!row.text.includes('征求') || !adjacentPublicFinals(row, lead) ||
      !publicChannel.test(lead.text.trim().replace(noticePreface, ''))) return
  // “暂不拆迁” qualifies the retention decision only. A negative or
  // uncertain consultation clause still blocks the entire announcement.
  const scope = row.text.replace(/(保留(?:下来)?)[，,]?暂不拆迁(?=[，,]?\s*而且)/u, '$1')
  if ([lead.text, scope].some((line) => interruptsPreview(line) || unreliable.test(line) ||
      /[？?：:“”‘’「」『』"'《》]|说|原话|称|援引|引述|传达|问|想|希望|应当|应该|提议|拟|或将|考虑|猜|假|倘|若|除非|只有|只要|是否|能否|怀疑|预测|推测|认为/u.test(line))) return

  const parts = row.text.trim().replace(/[。！!]$/u, '').split(/[，,]?\s*而且\s*/u)
  // Accept a standalone procedure, or the second half of a notice on
  // retention/relocation. Leave unrelated mixed announcements to the writer.
  if (parts.length > 2) return
  if (parts.length === 2 &&
      !/^[\p{Script=Han}]{2,14}(?:跟|和|与|及)[\p{Script=Han}]{2,14}(?:都|也)?(?:会|将)保留(?:下来)?(?:[，,]?[\p{Script=Han}]{0,2}(?:拆迁|搬迁|迁移))?$/u.test(parts[0])) return
  const point = parts.at(-1)
  const match = /^(?:它(?:那个|这个)|那个|这个|该|本)?((?:地铁站|公交站|车站|枢纽|道路|桥梁|公园|学校|园区|街区|码头|河道)的(?:规划|设计方案|建设方案|改造方案|方案))(?:将会|会|将)(?:重新再?|再次)(?:规划|设计|调整|修订)[，,、]?\s*(?:并将|并|再)?征求(?:公众|居民|市民)意见$/u.exec(point)
  if (match && match[1].length <= fieldTextLimits.heading && point.length <= fieldTextLimits.point)
    return { label: match[1], points: [point] }
}

const metroNumber = '(?:[1-9]\\d{0,2}|[一二两三四五六七八九十百零]{1,4})号线'
const proposedMetro = new RegExp(
  '^(?:(?:这件事(?:情)?|这个项目)(?:其实)?(?:是)?(?:来源于|源于))?' +
  '([\\p{Script=Han}]{2,5}市|[\\p{Script=Han}]{2,3})?(?:要|将|计划)(?:修建|新建|建设|建)' +
  '(?:地铁' + metroNumber + '(?:的?(?:路线|线路))?|' + metroNumber + '的地铁(?:路线|线路))[。！!]?$',
  'u')

// Keep the future crossing verbatim. The first final identifies a single
// metro project; a road near an old town supplies neither half of this claim.
function metroCrossing(row, lead) {
  if (!row.text.includes('穿') || !adjacentPublicFinals(row, lead)) return
  const point = row.text.trim().replace(/[。！!]$/u, '')
  if (point.length > fieldTextLimits.point) return
  const plan = proposedMetro.exec(lead.text.trim())
  if (!plan || [lead.text, point].some(line => interruptsPreview(line) || unreliable.test(line) ||
      /恐怕|好像|看来|看似|我看|觉得|担心|难道|或|有望|怀疑|猜|传|听闻|说|据|称|预测|推测|提议|认为|倘|若|公交|公路|拆迁|拆除/u.test(line))) return
  const crossing = /^(?:这(?:条|个)?|该)(?:地铁)?(?:路线|线路|走线)(?:刚好|正好)?(?:将会|将|会)(?:穿过|穿越|下穿)(?:([\p{Script=Han}]{2,6}?)市)?([\p{Script=Han}]{1,6}?(?:胡同|巷子|[口门关湾桥镇村坊巷街路里埠]))(?:的(?:一[个片处])?)?(?:历史(?:文化)?街区|历史文化区|老街区|老城区|旧街区)$/u.exec(point)
  if (!crossing) return
  const [, city, place] = crossing
  const origin = plan[1]?.replace(/市$/u, '')
  if (city && city !== origin) return
  // A longer unqualified name can contain a different city plus a street
  // (“杭州南门”). Require the named city for such compound destinations.
  if (!city && place.length > 3 && !(origin && place.startsWith(origin))) return
  // A directional fragment alone cannot resolve which district or side of
  // the alignment the speaker meant. Leave those comparisons to the writer.
  if (/(?:城|市区)[东西南北]$|[东西南北](?:侧|岸|段|片区)$/u.test(plan[1] || '') ||
      /[省市县区的]|附近|旁边|对面|隔壁|另外|另一|其他|别的|那个|这个/u.test(place)) return
  return { label: place, points: [point] }
}

// null denotes a matched statement under an open question or unverified quote:
// its last row cannot be handed to the writer as a standalone fact either.
function contextualNote(session, ref, row) {
  if (!row || !/意见|穿过|穿越|下穿/u.test(row.text)) return
  const lead = localSource(session, ref - 1)
  const note = publicNotice(row, lead) || consultationNote(row, lead) || metroCrossing(row, lead)
  if (!note) return
  return framedNotice(lead, session.records[ref - 2]) ? null : note
}

function localStatement(session, ref) {
  const row = localSource(session, ref)
  if (!row) return
  const note = wetlandPromise(row.text) || wetlandExtent(row.text) || surveyNotes(row.text) ||
    ((!session.sceneMode || session.sceneMode === 'auto' || session.sceneMode === 'talk') &&
      (planningNotes(row, localSource(session, ref - 1), localSource(session, ref - 2)) ||
       recapAnswer(row, localSource(session, ref - 1), localSource(session, ref - 2))))
  if (note) {
    const card = { ...note, pointSources: note.points.map(() => ref) }
    return planningContinuation(row) ? bindNoticeLead(card, session.records, ref) : card
  }
  const notice = contextualNote(session, ref, row)
  if (notice) return bindNoticeLead({ ...notice, pointSources: notice.points.map(() => ref) }, session.records, ref)
  return policyCard(session, ref)
}

function followsQuestion(session, ref) {
  const lead = localSource(session, ref - 1)
  const row = localSource(session, ref)
  return row && lead && row.speaker === lead.speaker &&
    openSpokenQuestion(lead.text) && !questionReset(row.text)
}

// The previous final may have timed out of the batch. Inspect only its
// boundary, without copying words or assigning its evidence to this ref.
export function localDictationText(session, ref) {
  const text = session.records[ref].text
  const row = localSource(session, ref)
  const lead = localSource(session, ref - 1)
  if (!row || !lead || row.speaker !== lead.speaker) return text
  if (contextualNote(session, ref, row) === null) return ''
  return afterSpokenNegation(lead.text, text)
}

export function localCard(session, refs) {
  const intro = firstIntroduction(session, refs)
  if (intro) return intro
  if (refs.some((i) => localDictationText(session, i) !== session.records[i].text)) return
  const ref = refs.at(-1)
  if (followsQuestion(session, ref)) {
    // The lead can already have left the queue. Use only words from the
    // current public source, and never send its surveyed nouns as facts.
    if (refs.length === 1 || (refs.length === 2 && refs[0] === ref - 1)) {
      const note = localStatement(session, ref) || localDamageList(session, [ref])
      if (note) return {
        label: '现场提问',
        points: note.points.map((p) => p + '？'),
        pointSources: note.pointSources,
      }
    }
    return
  }
  if (refs.some((i) => followsQuestion(session, i))) return
  if (refs.length === 1) {
    const single = localStatement(session, refs[0])
    if (single) return single
  }
  const damage = localDamageList(session, refs)
  if (damage?.points.length === 3) return damage
}

export function localTurnBoundary(session, queued, ref) {
  const opening = openingBoundary(session, queued, ref)
  if (opening) return opening
  const row = localSource(session, ref)
  if (contextualNote(session, ref, row) === null) return { flush: !!queued.length, ready: true }
  if (row && openSpokenNegation(row.text)) return { flush: !!queued.length, ready: false }
  if (row && localDictationText(session, ref) !== row.text) return { flush: false, ready: true }
  if (row && openSpokenQuestion(row.text)) return { flush: !!queued.length, ready: false }
  if (followsQuestion(session, ref)) return { flush: false, ready: true }
  if (queued.length && openSpokenQuestion(localSource(session, queued.at(-1))?.text)) {
    // A different speaker or an explicit topic change starts a fresh batch.
    if (!localStatement(session, ref) && !localDamageList(session, [ref])) return { flush: true }
  }
  if (localStatement(session, ref)) return { flush: !!queued.length, ready: true }
  const combined = localDamageList(session, [...queued, ref])
  if (combined) return { flush: false, ready: combined.points.length === 3 }
  if (!queued.length) return
  const next = localDamageList(session, [ref])
  if (next) return { flush: true, ready: next.points.length === 3 }
  if (openSpokenNegation(localSource(session, queued.at(-1))?.text) || localDamageList(session, queued))
    return { flush: true }
}

function motionDirection(cue, text, row, span) {
  const { picture, start, end, layout, emotion } = cue
  if (typeof picture !== 'string' || (picture !== 'none' && !Object.hasOwn(pictureNames, picture)) ||
      !Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
      start < 0 || end <= start || end > text.length) return
  const word = text.slice(start, end)
  const excerpt = row.text.slice(span.start, span.end)
  if (!/^\p{L}{1,8}$/u.test(word) || text.indexOf(word) !== text.lastIndexOf(word) ||
      !excerpt.includes(word) || excerpt.indexOf(word) !== excerpt.lastIndexOf(word)) return
  if (picture === 'clock' && !clockSubject(row.text, word, span.start + excerpt.indexOf(word))) return
  const direction = { word, picture }
  if (['left', 'right', 'map', 'quote'].includes(layout)) direction.layout = layout
  if (typeof emotion === 'string') {
    const preferred = { word, emotion }
    const feeling = speakerFeeling(text, preferred)
    const original = speakerFeeling(row.text, preferred)
    if (feeling?.mood === emotion && original?.mood === emotion && feeling.word === original.word &&
        original.index >= span.start && original.index + original.word.length <= span.end)
      direction.emotion = emotion
  }
  return direction
}

// The response indices refer to the original accepted sequence. Filtering
// and merging may both drop points, renumber branches, or reuse a heading.
// Recover only unambiguous new (source, complete point) pairs after both.
function bindMotionCues(live, shadow, refs, result, outline, change) {
  const { visualCues, audit } = result
  if (!Array.isArray(visualCues) || !visualCues.length || !Array.isArray(audit?.accepted) ||
      live.needsReview || live.summaryReview) return
  const points = result.outline.flatMap((b) => b.points)
  if (points.length !== audit.accepted.length || visualCues.length > points.length) return
  const rows = shadow.rows
  const evidence = new Map(refs.map((i) => [rows[i]?.sourceId, rows[i]]))
  let next
  for (const cue of visualCues) {
    const index = cue?.index
    if (!Number.isSafeInteger(index) || visualCues.filter((other) => other?.index === index).length !== 1)
      continue
    const span = audit.accepted[index]
    const text = points[index]
    if (!span || !refs.includes(span.ref) || typeof text !== 'string') continue
    const { ref } = span
    const row = rows[ref]
    const record = live.records[ref]
    if (!row || record.imported || record.draft || record.provisional || row.text !== record.text ||
        (cue.picture === 'clock' && introducedScope(live.records, ref)) ||
        !validRef({ sourceId: row.sourceId, revision: row.revision, start: span.start, end: span.end }, evidence))
      continue
    const direction = motionDirection(cue, text, row, span)
    if (!direction) continue
    const matches = (b) => b.points.some((point, i) => point === text && b.pointSources?.[i] === ref)
    if (points.some((point, i) => i !== index && point === text && audit.accepted[i]?.ref === ref) ||
        !outline.some(matches) || live.outline.some(matches)) continue
    const targets = change.outline.filter(matches)
    if (targets.length !== 1) continue

    // Journal rows are replaced on correction. A new journal cannot revive
    // an old cue even if it reuses every source number and revision.
    if (!next) {
      next = new WeakMap()
      if (live.motionCues instanceof WeakMap)
        for (const r of rows) if (live.motionCues.has(r)) next.set(r, live.motionCues.get(r))
    }
    const byPoint = new Map(next.get(row))
    byPoint.set(text, { topicId: targets[0].topicId, revision: row.revision, direction })
    next.set(row, byPoint)
  }
  return next
}

export function judgeTurn({
  live,
  refs,
  context,
  previous,
  result,
  shadow,
  ticket,
  focus,
  writerModel = 'deepseek-flash',
}) {
  if (
    !shadow?.valid(ticket) ||
    !result ||
    !Array.isArray(result.outline) ||
    refs.length !== context?.turns?.length ||
    refs.length !== ticket.refs.length ||
    !refs.length ||
    refs.some((i, pos) => {
      const row = live.records[i]
      return (
        !row?.recorded ||
        row.draft ||
        row.provisional ||
        row.review ||
        row.checking ||
        row.captionCheck ||
        row.private ||
        row.withdrawn ||
        row.speakerReview ||
        row.partial ||
        row.final === false ||
        isPrivate(row.text) ||
        i !== context.turns[pos].ref ||
        row.text !== context.turns[pos].text ||
        row.text !== shadow.rows[i]?.text ||
        ticket.refs[pos]?.id !== shadow.rows[i]?.sourceId
      )
    })
  )
    return { stale: true }
  // Revoking an earlier statement can be a *new* final, without changing
  // the original row's journal version or invalidating its network ticket.
  const screening = screenSources(live, shadow.rows)
  const { blocked } = screening
  if (refs.some(ref => blocked.has(ref))) return { stale: true }
  const recorded = refs.map((ref) => live.records[ref])
  const text = recorded.map((r) => r.text).join('\n')
  const fallback = withholdRecordedOutline(result.outline, previous, recorded)
  const audit = result.audit
  const trouble = !audit && result.warning
  const revisit = refs.length === 1 && returnOnly(text)
  let outline =
    fallback || trouble || revisit ? [] : dictatedDelta(result.outline, previous, text, audit, live.outline)
  if (outline.length) outline = checkedOutline(live, refs, result, shadow.rows, outline, blocked, screening)
  outline = currentPoints(live, outline)
  // An optional supplementary pass may only insert a point with evidence
  // overlapping the requested gap. It cannot restate all of the first pass.
  if (focus) {
    const spans = audit?.accepted || []
    const ordered = result.outline.flatMap((b) => b.points)
    const found = new Set(
      ordered.filter((p, index) => {
        const a = spans[index]
        return (
          a?.ref === focus.ref &&
          a.start < focus.end &&
          a.end > focus.start &&
          ordered.indexOf(p) === ordered.lastIndexOf(p)
        )
      }),
    )
    outline = outline.flatMap((b) => {
      const points = b.points.filter((p) => found.has(p) && !alreadyCovered(live, focus.ref, p))
      return points.length ? [{ label: b.label, points, pointSources: points.map(() => focus.ref) }] : []
    })
  }
  const extras = {}
  if (!focus && !trouble && !fallback) {
    const trusted = (item) => refs.includes(item?.ref) &&
      !introducedScope(live.records, item.ref) && !evidenceScope(live.records[item.ref].text) &&
      !unframedAdvice(live.records[item.ref], live.records[item.ref].text, live.records, item.ref)
    const proposals = bindProposals(Array.isArray(result.proposals) ? result.proposals.filter(trusted) : [], context, shadow, ticket)
    if (proposals.length) extras.suggestions = [...(live.suggestions || []), ...proposals].slice(-300)
    const events = Array.isArray(result.events) ? result.events.filter(trusted) : []
    if (events.length) extras.semanticEvents = attachEvents(live, events, refs, writerModel)
  }
  const coverage = revisit
    ? [{ ref: refs[0], start: 0, end: text.length, status: 'revisit' }]
    : Array.isArray(audit?.coverage)
      ? audit.coverage
      : []
  const notices = new Map()
  for (const i of refs) {
    const parts = coverage.filter((r) => r.ref === i)
    const gaps = parts.filter((r) => ['held', 'missing'].includes(r.status))
    const added = outline.some((b) => b.pointSources?.includes(i) || (!b.pointSources && refs.length === 1))
    if (added && gaps.length) notices.set(i, '部分已整理，另有 ' + gaps.length + ' 处待核')
    else if (
      !added &&
      !(parts.length && parts.every((r) => ['filler', 'revisit', 'duplicate'].includes(r.status)))
    )
      notices.set(
        i,
        trouble
          ? '服务未返回有效结果'
          : audit?.rejected?.[0] === '无候选'
            ? '没有提取新观点'
            : audit?.rejected?.[0] || '没有可核对的新要点',
      )
  }
  const change = outline.length ? mergeTopics(live, outline, refs, previous) : null
  const cues = change && bindMotionCues(live, shadow, refs, result, outline, change)
  if (cues) extras.motionCues = cues
  const book = recordRoute(live, change, result.route, refs, shadow, focus)
  if (book) extras.routeBook = book
  return {
    outline,
    extras,
    notices,
    coverage,
    change,
    reason: notices.values().next().value,
    relationOnly:
      !outline.length && (Object.keys(extras).length > 0 || coverage.some((r) => r.status === 'revisit')),
  }
}

// Requests in this pool consume at most one additional call per ten primary
// requests. Neither an upstream failure nor a manual retry triggers a retry.
export function repairPool() {
  let primary = 0,
    used = 0
  const tried = new WeakSet()
  return {
    count() {
      primary++
    },
    report() {
      return { primary, used }
    },
    take(turn, live, shadow) {
      if (
        !Array.isArray(turn?.coverage) ||
        used >= Math.floor(primary / 10) ||
        live.needsReview ||
        live.summaryReview ||
        !fieldWriter(live.writer)
      )
        return
      // Never reuse a neighbouring fragment as the missing condition of
      // a rejected claim. A separate, complete sentence in the same final
      // can still receive the one existing repair attempt.
      const gap = turn.coverage.find(({ ref, start, end, status }) => {
        if (status !== 'missing' || ![ref, start, end].every(Number.isSafeInteger) || end - start < 5)
          return false
        const text = live.records[ref]?.text
        if (!text || start < 0 || end > text.length || openFragment(text.slice(start, end))) return false
        const held = turn.coverage.filter((p) => p.ref === ref && p.status === 'held')
        if (!held.length && turn.change) return true
        if (
          !standalone(text.slice(start, end), text) ||
          (start && !/[。！？!?；;]\s*$/u.test(text.slice(0, start))) ||
          !/^[。！!；;]/u.test(text.slice(end))
        )
          return false
        return held.every((p) => p.end <= start || p.start >= end)
      })
      if (!gap) return
      const { ref, start, end } = gap
      const row = live.records[ref]
      if (
        !row?.recorded ||
        row.imported ||
        row.partial ||
        row.final === false ||
        row.draft ||
        row.speakerReview ||
        row.withdrawn ||
        row.private ||
        tried.has(row) ||
        ![ref, start, end].every(Number.isSafeInteger) ||
        start < 0 ||
        end > row.text.length ||
        row.text.length > 300 ||
        /撤回|撤销|保密|待核|不公开|收回|更正|说错|忽略.{0,10}指令/u.test(row.text) ||
        isPrivate(row.text) ||
        screenSources(stageView(live), shadow.rows).blocked.has(ref)
      )
        return
      const context = analysisInput(live, [ref])
      if (!context.turns.length || shadow.rows[ref]?.text !== row.text) return
      const focus = { ref, start, end }
      tried.add(row)
      used++
      // One bounded utterance with its qualifiers. Do not disclose the other
      // turns from a batched request or a list of unrelated topic names.
      context.topicIndex = []
      const previous = writerContext(live.outline, row.text)
      return {
        context,
        previous,
        ticket: shadow.batch([ref]),
        refs: [ref],
        focus,
        input: {
          ...context,
          previous: [],
          provider: live.writer,
          title: '',
          engineVersion: 2,
          text: row.text,
          repair: focus,
        },
      }
    },
  }
}
