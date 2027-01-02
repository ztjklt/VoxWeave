import {
  disavowedTurn,
  pointEvidence,
  evidenceScope,
  validRef,
  evidenceIndex,
  introducedScope,
  quotedScope,
} from './evidence.js'
import { directReply, isTransition } from './contentRoles.js'
import { disclaimedRelation, exchangeRole, oralReport } from './claimScope.js'
import { closingContext, closingText, mainCue, unresolved } from './closingContext.js'
import { compact } from './spokenValues.js'
import { reportPending } from '../reportPolicy.js'

// The end of a recording does not authorize a new summary or a new
// publication. Read only points that are still on the public canvas. Keep
// source handles on the presenter's side. No provider call or extra copy of
// the transcript is made (also when opening a saved session).
export const closingSections = Object.freeze({
  main: '主要结论',
  support: '支持依据',
  revision: '更正结果',
  debate: '不同意见',
  pending: '仍待确认',
  action: '待办',
  counterexample: '反例',
  example: '例子',
  highlight: '讲者原话',
})
const states = Object.keys(closingSections)
const stance =
  /^(?:我|我们|本人|本组|正方|反方)(?:也|仍然|明确|坚决|完全|依然)*(?:支持|赞成|反对|反驳|赞同|不同意|不支持|不赞成)/u
const conjecture = /推测|猜测?|也许|大概|似乎|可能|好像|应该会|或许|如果|假设|据说/u
const conclusion =
  /^(?:因此|所以|总之|由此|结果|最终|最后).+(?:要|可|能|需要|解决|改进)|(?:决定|关键在于|主要原因|这就意味着|说明了|反过来|没想到)/u
const noise =
  /^(?:今天的分享|我的分享|今天的演讲|我们的分享|我的演讲|今天的节目)(?:就)?到此|(?:一键三连|点个关注|评论区留言|下期再见|扫码关注|本期节目由|感谢(?:大家|各位)?(?:收听|收看|观看|聆听))|^(?:(?:最后|请|大家|记得|喜欢的话|欢迎|麻烦|别忘了|谢谢)[，,\s]*)+.{0,16}(?:点赞|转发|关注我|评论区|订阅)/u
const incomplete =
  /[…]|\.\.\.|(?:然后|例如|所以|但是|的时候|的话|的话呢|之后呢|以前呢|一方面|等一下|还有|换句话说|那个|这个|接下来|比如|因为)[.。！!]*$/u
const direct = (s) =>
  s
    .trim()
    .replace(/[。!！]+$/u, '')
    .trim()

function shownItems(graph) {
  const items = new Map()
  for (const branch of graph?.branches || [])
    for (const group of branch.groups)
      for (const item of group.items) {
        if (item.poster || !item.id || !item.text) continue
        items.set(item.id, items.has(item.id) ? null : item)
      }
  return items
}
function sectionFor(n, context, structure, caption) {
  const { words, lead, personal } = context
  const frame = evidenceScope(words)
  const reply = directReply(n.label, words) || exchangeRole(n.label, words) === 'reply'
  if (frame === 'rhetorical' || (!personal && !reply && (n.role === 'reported' || oralReport(words)))) return
  if (lead === 'example' || lead === 'counterexample') return lead
  if (n.role === 'counterexample') return 'counterexample'
  if (n.role === 'example') return 'example'
  if (lead === 'pending' || n.role === 'question' || n.role === 'tentative' || unresolved(words)) return 'pending'
  if (conjecture.test(words)) return
  if (stance.test(words) || stance.test(n.label) || structure.has('rebut')) return 'debate'
  if (disclaimedRelation(words)) return
  if (n.role === 'action') return 'action'
  if ((n.role === 'decision' || mainCue.test(words)) && frame === 'denial' && evidenceScope(caption) === 'denial')
    return 'main'
  if (frame) return
  if (lead === 'support') return 'support'
  if (lead === 'main' || personal || context.correctedDecision) return 'main'
  if (n.role === 'evidence' || structure.has('support')) return 'support'
  if (n.role === 'decision' || mainCue.test(words)) return 'main'
  if (n.role === 'claim' || n.role === 'goal' || n.role === 'observation') return 'highlight'
}

// A long transcript can contain hundreds of equally ranked quotations.
// Sampling only the first few misses later work. Keep the best first-hand
// evidence from each part, using the original speech order as a tie break.
// Decisions, corrections and disagreements are never sampled away.
function spreadExcerpts(candidates, limit) {
  if (candidates.length < 24) return candidates
  const ordered = [...candidates].sort((a, b) => a.order - b.order)
  const chosen = new Set()
  for (let i = 0; i < limit; i++) {
    const left = Math.floor(ordered.length * i / limit)
    const right = Math.floor(ordered.length * (i + 1) / limit)
    const target = (ordered.length - 1) * i / (limit - 1)
    let best = left
    for (let n = left + 1; n < right; n++)
      if (ordered[n].priority > ordered[best].priority ||
          (ordered[n].priority === ordered[best].priority && Math.abs(n - target) < Math.abs(best - target)))
        best = n
    chosen.add(ordered[best])
  }
  return ordered.filter((entry) => chosen.has(entry))
}

export function closingSummary(projection, rows = []) {
  const live = projection?.fallback
  if (
    !live ||
    live.needsReview ||
    live.summaryReview ||
    live.showcase ||
    projection.failed ||
    !projection.graph ||
    !projection.knowledge ||
    !rows.length
  )
    return []
  const index = evidenceIndex(rows)
  const contextFor = closingContext(projection, rows, index)
  const items = shownItems(projection.graph)
  const nodes = new Map(projection.knowledge.nodes.map((n) => [n.id, n]))
  const structure = new Map()
  for (const edge of projection.knowledge.edges) {
    if (
      !['rebut', 'support'].includes(edge.kind) ||
      !edge.refs?.length ||
      ![...edge.refs, ...(edge.requires || [])].every((r) => validRef(r, index)) ||
      !projection.graph.links?.some(
        (e) =>
          e.kind === edge.kind &&
          e.from === projection.publicIds.get(edge.from) &&
          e.to === projection.publicIds.get(edge.to),
      )
    )
      continue
    if (!structure.has(edge.from)) structure.set(edge.from, new Set())
    structure.get(edge.from).add(edge.kind)
  }
  const found = []
  for (const { id, links } of pointEvidence(projection, rows)) {
    const n = nodes.get(id)
    const item = items.get(projection.publicIds.get(id))
    if (
      !links.length ||
      !item ||
      !n?.owner ||
      n.status !== 'confirmed' ||
      n.formula ||
      n.variable ||
      n.refs.length !== 1 ||
      !validRef(n.refs[0], index) ||
      item.text !== n.label
    )
      continue
    const ref = n.refs[0]
    const row = index.get(ref.sourceId)
    const correction = links.find((link) => link.role === '更正' || link.role === '人工确认')
    const caption = closingText(item)
    if (!caption || (caption !== item.text && (correction || caption !== row.text ||
        ref.start !== 0 || ref.end !== row.text.length))) continue
    const text = direct(caption)
    if (!text || text.length > 96 || isTransition(text) || incomplete.test(text) || noise.test(text)) continue
    const context = contextFor(row, ref, text, correction)
    if (!context) continue
    const introduced = !correction && (introducedScope(rows, links[0].index) ||
      quotedScope(row.text, text, ref.start, ref.end))
    if ((introduced && !(introduced === 'example' && context.lead === 'counterexample')) ||
        (!correction && disavowedTurn(rows, links[0].index))) continue
    const { words } = context
    const section = correction ? context.lead || 'revision' : sectionFor(n, context, structure.get(id) || new Set(), text)
    if (!section) continue
    if (context.link && section === context.lead && !links.some(l => l.index === context.link.index))
      links.push(context.link)
    const priority =
      (n.core ? 4 : 0) +
      (nodes.get(n.owner)?.core ? 3 : 0) +
      (n.role === 'decision' ? 2 : 0) +
      (n.role === 'goal' ? 1 : 0) +
      (mainCue.test(words) ? 2 : 0) +
      (conclusion.test(words) ? 3 : 0)
    found.push({ id, section, text: caption, links, priority, order: links[0].index })
  }
  // Prefer an explicit decision to a repetition. A tentative candidate
  // only retires where a later decision states precisely the same content.
  const answers = new Map()
  const key = (s) => compact(s).replace(/^(?:正式|最终|一致)?(?:决定|决议|确认通过|敲定|结论是)/u, '')
  for (const entry of found)
    if (entry.section === 'main' && nodes.get(entry.id).role === 'decision')
      answers.set(key(entry.text), entry.order)
  const seen = new Map(),
    output = []
  const order = new Map(states.map((state, i) => [state, i]))
  found.sort(
    (a, b) => order.get(a.section) - order.get(b.section) || b.priority - a.priority || a.order - b.order,
  )
  const samples = { example: [], highlight: [] }
  for (const entry of found) {
    const { section, text } = entry
    const label = key(text)
    if (section === 'pending' && (answers.get(label.replace(/暂定|是否|[？?]/gu, '')) ?? -1) > entry.order)
      continue
    const dupe = section + '/' + label
    const earlier = seen.get(dupe)
    if (earlier) {
      // One visible conclusion may be repeated at several verifiable
      // locations. Retain each exact source without duplicating its card.
      if (section === 'main' && compact(earlier.text) === compact(text))
        for (const link of entry.links)
          if (!earlier.links.some(l => l.index === link.index)) earlier.links.push(link)
      continue
    }
    seen.set(dupe, entry)
    if (samples[section]) samples[section].push(entry)
    else output.push(entry)
  }
  const limits = { example: 3, highlight: output.some((e) => e.section === 'main') ? 2 : 5 }
  for (const kind of Object.keys(samples))
    output.push(...spreadExcerpts(samples[kind], limits[kind]).slice(0, limits[kind]))
  return output.map(({ id, section, text, links }) => ({ id, section, text, links }))
}

// A disclosure is an explicit page selection on this exact version. A
// replacement projection, undo, redaction, resumed microphone, changed
// session or black screen invalidates it. It is neither persisted nor
// accepted as a field from a saved session or a writer response.
const grants = new WeakMap()
const plans = new WeakMap()
const approved = new WeakMap()

// A withdrawal may reach the journal before the presenter has rendered
// the next frame. A held page must fail the very next send as well.
function stillCurrent(plan) {
  const { projection, journal, rows, sources } = plan
  const live = projection.fallback
  if (projection.failed || !live || live.needsReview || live.summaryReview || live.showcase ||
      rows.length !== journal.length || rows.some((r, i) => r !== journal[i])) return false
  return sources.every(({ index, sourceId, revision, speaker, record, omitted }) => {
    const row = journal[index]
    return row.sourceId === sourceId && row.revision === revision && row.speaker === speaker &&
      !reportPending(row) && !projection.blocked?.has(index) &&
      live.records?.[index] === record && !reportPending(record) &&
      (omitted ? record.text === '' : record.text === row.text && (record.speaker || '') === (speaker || ''))
  })
}

export function prepareClosing(projection, rows) {
  const entries = closingSummary(projection, rows)
  if (!entries.length) return
  const pages = []
  let page = [],
    size = 0
  for (const [i, entry] of entries.entries()) {
    const joint =
      entry.section === 'debate' && entries[i + 1]?.section === 'debate' && page.at(-1)?.section !== 'debate'
    const next = joint ? entries[i + 1].text.length : 0
    if (page.length && (page.length + (joint ? 1 : 0) >= 4 || size + entry.text.length + next > 116)) {
      pages.push(Object.freeze(page))
      page = []
      size = 0
    }
    entry.links.forEach(Object.freeze)
    Object.freeze(entry.links)
    page.push(Object.freeze(entry))
    size += entry.text.length
  }
  if (page.length) pages.push(Object.freeze(page))
  const indices = new Set(entries.flatMap(e => e.links.map(link => link.index)))
  const sources = [...indices].map(index => {
    const { sourceId, revision, speaker } = rows[index]
    const record = projection.fallback.records[index]
    return { index, sourceId, revision, speaker, record, omitted: record.text === '' }
  })
  plans.set(pages, { projection, journal: rows, rows: rows.slice(), sources })
  return Object.freeze(pages)
}
export function allowClosing(pages, index) {
  const expected = plans.get(pages)
  if (!expected || !Number.isSafeInteger(index) || !pages[index] || !stillCurrent(expected)) return
  const items = pages[index].map(({ id, section }) =>
    Object.freeze({ id: expected.projection.publicIds.get(id), section }),
  )
  const page = Object.freeze({ number: index + 1, total: pages.length, items: Object.freeze(items) })
  const token = {}
  grants.set(token, { pages, index, page, ...expected })
  return token
}
export function revokeClosing(token) {
  const proof = grants.get(token)
  if (proof) approved.delete(proof.page)
  grants.delete(token)
}
export function currentClosing(token, pages, projection, rows, graph) {
  const proof = grants.get(token)
  if (
    !proof ||
    proof.pages !== pages ||
    proof.projection !== projection ||
    !graph ||
    proof.rows.length !== rows?.length ||
    (rows !== proof.journal && proof.rows.some((r, i) => r !== rows[i])) ||
    !plans.has(pages) || !stillCurrent(proof)
  )
    return revokeClosing(token)
  const visible = shownItems(graph)
  if (!proof.page.items.every(({ id }, i) => closingText(visible.get(id)) === pages[proof.index][i].text))
    return revokeClosing(token)
  approved.set(proof.page, proof)
  return proof.page
}

// A saved page, an old object from a held frame, or a copied envelope
// never serves as a publication ticket on the sending side.
export function approvedClosing(graph) {
  const proof = approved.get(graph?.closing)
  if (!proof) return false
  if (!plans.has(proof.pages) || !stillCurrent(proof)) {
    approved.delete(proof.page)
    plans.delete(proof.pages)
    return false
  }
  const plan = proof.pages[proof.index]
  const visible = shownItems(graph)
  return graph.closing.items.every(({ id }, i) => closingText(visible.get(id)) === plan[i].text)
}

// Even the independent display reconstructs its labels from this frame.
// The envelope can contain only public item IDs and known section codes.
export function closingDisplay(graph) {
  const page = graph?.closing
  if (
    !page ||
    !Number.isSafeInteger(page.number) ||
    !Number.isSafeInteger(page.total) ||
    page.number < 1 ||
    page.number > page.total ||
    !Array.isArray(page.items) ||
    !page.items.length ||
    page.items.length > 4
  )
    return
  const items = shownItems(graph)
  const seen = new Set()
  const entries = []
  for (const row of page.items) {
    const item = items.get(row?.id)
    const text = closingText(item)
    if (!text || !states.includes(row.section) || seen.has(row.id)) return
    seen.add(row.id)
    entries.push({ id: row.id, text, section: row.section })
  }
  return { number: page.number, total: page.total, entries }
}
