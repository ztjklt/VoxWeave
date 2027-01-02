import { headingTerms, pointTerms, topicTerms } from './publicTerms.js'
import { validRef } from './evidence.js'
import { subjectAliases, subjectEvidence } from './subjectRank.js'
import { returnCue } from './returnCue.js'
import { orderKey } from './collectionMemory.js'

// A collection is a reading aid on the public plane. It grants no parent
// edge or lookup permission. Only independent scoped claims below it, never
// navigation links or word counts, can give it visual priority.
const risk =
  /不是|不再|并非|无关|撤回|更正|纠正|口误|别提|不要|保密|私下|不公开|据说|可能|假设|不确定|误写|取消展示/u
const segmenter =
  typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh', { granularity: 'word' }) : null

// A two-character noun can be shared across unrelated fields. Use a second
// shared, independently grounded subject to decide which headlines belong
// together. A single matching verb, suffix particle or number is too weak.
function scopedHits(term, list, evidence) {
  if (!segmenter || term.length !== 2 || list.length < 3) return list
  const scopes = list.map(({ branch, members }) => {
    const words = new Set()
    for (const p of members.slice(1)) {
      for (const ref of p.refs) {
        const row = evidence.get(ref.sourceId)
        if (!row || row.provisional || row.verifiedShort) continue
        const raw = row.text.slice(ref.start, ref.end)
        if (!raw.includes(term)) continue
        for (const { segment: word } of segmenter.segment(branch.label + ' ' + p.label)) {
          if (!/^[\p{Script=Han}]{2,8}$/u.test(word) || word === term || !raw.includes(word)) continue
          if (
            /^(?:研究|进行|了解|影响|管理|关注|解决|相关|发现|当前|可能|需要|提出|通过|情况|工作|内容|变化|计划|安排|完成|因为|所以|我们|怎么|时候|大家|各位|时间|具体|可以|不同|一些|一起|应该|部门|技术|要求|这个|主题|问题|比如|自己|案例|公司|重点|产品|公开|已经|一个|介绍|方向|发展|采用|指出|讨论|当时|说明|这是|方法|提到|设计|结果|方面|阶段|环节|领域|都是|改善|提高|主要|项目|是否|准备|方案|开始|需要|才能|分析|建立|包括)$/u.test(
              word,
            )
          )
            continue
          words.add(word)
        }
        // A consistently named code or regulation is a separate witness.
        for (let at = raw.indexOf(term); at >= 0; at = raw.indexOf(term, at + term.length)) {
          const prefix = raw[at - 1]
          if (prefix && /[原超微多副单双高低冷热大中小]/u.test(prefix) && p.label.includes(prefix + term))
            words.add(prefix + term)
          const suffix = raw[at + term.length]
          if (suffix && /[法条例制率局院所站权型]/u.test(suffix)) words.add(term + suffix)
        }
      }
    }
    return words
  })
  // Keep one unambiguous connected context. Never coalesce two disjoint
  // uses of the same noun merely because both have evidence.
  const neighbors = new Map()
  for (const [i, words] of scopes.entries()) for (const word of words) {
    if (!neighbors.has(word)) neighbors.set(word, [])
    neighbors.get(word).push(i)
  }
  const components = []
  const pending = new Set(scopes.keys())
  for (const first of pending) {
    const ids = [first]
    pending.delete(first)
    for (const i of ids) {
      for (const word of scopes[i]) {
        const connected = neighbors.get(word)
        if (!connected) continue
        // The first visit discovers the whole set sharing this word.
        neighbors.delete(word)
        for (const j of connected) if (pending.delete(j)) ids.push(j)
      }
    }
    components.push(ids)
  }
  components.sort((a, b) => b.length - a.length)
  const chosen =
    components.find((ids) => ids.some((i) => list[i].known)) ||
    (components[0]?.length !== components[1]?.length && components[0])
  const included = new Set(chosen || [])
  return list.filter((_, i) => included.has(i))
}
function proof(node, term, evidence) {
  for (const ref of node.refs) {
    if (!validRef(ref, evidence)) continue
    const row = evidence.get(ref.sourceId)
    if (row.provisional || row.verifiedShort) continue
    const source = row.text.slice(ref.start, ref.end)
    if (risk.test(source) || risk.test(node.label)) continue
    if (/^[A-Z]/u.test(term)) {
      if (source.match(/[A-Za-z0-9_-]+/gu)?.includes(term)) return ref.sourceId
    } else if (source.includes(term)) return ref.sourceId
  }
}

// A heading must contain a complete heading term. A point may instead
// contain any literal variant longer than two characters, even across word
// boundaries. Index those exact substrings, then check the original proofs
// in heading / alias / point order. A hit here alone grants no membership.
function matchSubjects(candidates, canonical, eligible, evidence, prior, restored) {
  if (!candidates.size) return
  const families = new Map(), lengths = new Map()
  function register(word, family) {
    families.set(word, family)
    if (word.length <= 2) return
    if (!lengths.has(word[0])) lengths.set(word[0], new Set())
    lengths.get(word[0]).add(word.length)
  }
  for (const [term, hits] of candidates)
    register(term, { term, hits, variants: [term], token: restored && orderKey(term) })
  for (const [alias, full] of canonical) {
    const family = families.get(full)
    if (!family) continue
    family.variants.push(alias)
    register(alias, family)
  }
  for (const { branch, members, terms, locked } of eligible) {
    const possible = new Set()
    for (const term of terms) if (families.has(term)) possible.add(families.get(term))
    for (let i = 1; i < members.length; i++) {
      const text = members[i].label
      for (let j = 0; j < text.length; j++) {
        const sizes = lengths.get(text[j])
        if (!sizes) continue
        for (const size of sizes) {
          if (j + size > text.length) continue
          const family = families.get(text.slice(j, j + size))
          if (family) possible.add(family)
        }
      }
    }
    for (const { term, hits, variants, token } of possible) {
      const remembered = !!restored && restored.get(members[0].id) === token
      const known = remembered || prior.get(branch.id) === term
      if (!known && locked) continue
      let source
      for (const s of variants) {
        if (terms.has(s)) source = proof(members[0], s, evidence)
        if (source) break
      }
      const heading = !!source
      if (!heading) {
        for (const s of variants) {
          if (s.length <= 2) continue
          for (let i = 1; i < members.length && !source; i++)
            if (members[i].label.includes(s)) source = proof(members[i], s, evidence)
          if (source) break
        }
      }
      if (source) hits.push({ branch, members, source, known, remembered, heading })
    }
  }
  for (const [term, hits] of candidates)
    if (families.get(term).variants.length === 1) candidates.set(term, scopedHits(term, hits, evidence))
}

export function collectSubjects({ branches, nodes, evidence, links, actions, protect, previous, key, safe, restored }) {
  const result = { branches, weights: {}, subjects: [] }
  if (branches.length < 3) return result
  const forbidden = new Set(links.filter((e) => e.kind !== 'reference').flatMap((e) => [e.from, e.to]))
  const veto = new Set(
    actions
      .filter((a) => a.op === 'reject')
      .flatMap((a) => (a.refs || []).filter((ref) => validRef(ref, evidence)).map((ref) => ref.sourceId)),
  )
  const prior = new Map()
  for (const b of previous?.branches || []) {
    if (!b.collection) continue
    for (const group of b.groups) prior.set(group.id, b.label)
  }
  const candidates = new Map(),
    eligible = [],
    mentioned = new Map()
  for (const branch of branches) {
    const body = branch.groups[0]
    if (
      branch.role !== 'topic' ||
      branch.core ||
      branch.groups.length !== 1 ||
      body.label ||
      !body.items.length ||
      body.items.length > 6 ||
      body.items.some((p) => p.formula || p.variable || p.mark)
    )
      continue
    const members = [branch, ...body.items].map((p) => nodes.get(p.id))
    if (
      members.some(
        (n) =>
          !n ||
          n.names ||
          n.generated ||
          n.mathematical ||
          n.status !== 'confirmed' ||
          !n.refs?.length ||
          n.refs.some((ref) => veto.has(ref.sourceId)),
      )
    )
      continue
    // Preserve explicit topic-level edges. Point endpoints survive an
    // index unchanged and remain independently addressable inside it.
    if (forbidden.has(branch.id)) continue
    const locked = [branch, ...body.items].some((n) => protect.has(n.id))
    if (locked && !prior.has(branch.id) && !restored?.has(members[0].id)) continue
    const terms = [...topicTerms(members[0], branch.label.replace(/（\d+）$/u, ''))]
    for (const token of branch.label.match(/[A-Za-z0-9_-]+/gu) || [])
      if (/^[A-Z][A-Z0-9-]{1,9}$/u.test(token)) terms.push(token)
    eligible.push({ branch, members, terms: new Set(terms), locked })
    for (const term of terms) if (!candidates.has(term) && safe(term)) candidates.set(term, [])
    for (const term of new Set(body.items.flatMap((p, i) => pointTerms(members[i + 1], p.text)))) {
      if (
        /^(?:邀请|要求|开始|参加|看到|讨论|发现|出现|取消|讲述|公开|建议|同意|进行|影响|研究|关注|提出|大家|可能)/u.test(
          term,
        )
      )
        continue
      mentioned.set(term, (mentioned.get(term) || 0) + 1)
    }
  }
  for (const [term, count] of mentioned) if (count >= 3 && safe(term)) candidates.set(term, [])
  const canonical = subjectAliases(candidates.keys(), evidence, veto)
  for (const alias of canonical.keys()) candidates.delete(alias)
  const rank = subjectEvidence(eligible, evidence, links, canonical)
  matchSubjects(candidates, canonical, eligible, evidence, prior, restored)
  const merits = new Map()
  for (const [term, list] of candidates) if (list.length >= 3) merits.set(term, rank(term, list))
  const claimed = new Map()
  const score = ([term, list]) =>
    (merits.get(term)?.core ? 150 : 0) +
    (list.some((h) => h.known) ? 100 : 0) +
    Math.min(5, term.length) * 2 +
    Math.min(6, list.length) +
    list.filter((h) => h.heading).length
  // A previously published, still-supported group gets first choice on a
  // cold reopen. It must satisfy the same independent evidence rules below.
  const priorRank = ([, list]) => restored && list.some(h => h.remembered) ? 1 : 0
  for (const [term, all] of [...candidates]
    .filter(([, list]) => list.length >= 3)
    .sort((a, b) => priorRank(b) - priorRank(a) || score(b) - score(a))) {
    // On reopen an incomplete group must not grab another still-supported
    // group's members just because the recovered groups are ranked anew.
    const remembered = restored && all.filter(h => h.remembered)
    const hits = (remembered?.length >= 3 ? remembered : all)
      .filter((h) => !claimed.has(h.branch.id))
      .sort((a, b) => Number(b.known) - Number(a.known) || Number(b.heading) - Number(a.heading))
      .slice(0, 6)
    const minimumHeadings = term.length <= 2 ? 3 : mentioned.get(term) >= 3 ? 0 : 1
    if (
      new Set(hits.map((h) => h.source)).size < 3 ||
      new Set(hits.filter((h) => h.heading).map((h) => h.source)).size < minimumHeadings
    )
      continue
    const priority = rank(term, hits)
    const diagnostic = { term, ...priority }
    result.subjects.push(diagnostic)
    if (!priority.core && branches.length < 8 && !hits.some((h) => h.known)) continue
    // Use a new identity if an old collection lost all its original members.
    const first = hits[0].branch
    const old = previous?.branches.find((b) => b.collection && b.label === term)
    const owner = remembered?.length && Array.from(restored.keys()).find(id =>
      hits.some(h => h.remembered && h.members[0].id === id))
    const source = owner || hits[0].members[0].id
    const id = old && hits.some((h) => h.known) ? old.id : key('\0subjects:' + term + ':' + source)
    diagnostic.id = id
    const collection = {
      id,
      collection: true,
      label: term,
      ...(priority.core ? { core: true } : {}),
      subtitle: (priority.core ? '跨段重点' : '同谈') + ' · ' + hits.length + ' 处',
      side: first.side,
      groups: [],
      role: 'navigation',
    }
    result.weights[id] = priority.core ? (priority.cooled ? 0.82 : 1) : 0.58 + 0.06 * hits.length
    for (const { branch } of hits) claimed.set(branch.id, collection)
  }
  if (!claimed.size) return result
  result.branches = []
  for (const branch of branches) {
    const collection = claimed.get(branch.id)
    if (!collection) result.branches.push(branch)
    else {
      if (!collection.groups.length) result.branches.push(collection)
      collection.groups.push({ id: branch.id, label: branch.label, items: branch.groups[0].items })
    }
  }
  return result
}

// A completed return cue can select an existing subject even if the
// summariser correctly decides the line contains no new assertion.
export function returnTarget(row, evidence, branches, visibleNodes) {
  if (!row || row.provisional || row.verifiedShort || row.replayed || row.review || row.checking ||
      row.captionCheck || evidence.get(row.sourceId) !== row || risk.test(row.text)) return
  if (row.decision?.action === 'resume' &&
      (row.decision.ref?.sourceId !== row.sourceId || !validRef(row.decision.ref, evidence))) return
  const term = returnCue(row.text)?.subject
  if (!term) return
  // A delayed reference for one of two equally named subjects is not
  // evidence that the lecturer meant the one whose reference arrived first.
  if (branches.filter((b) => b.role === 'topic' && b.label === term).length > 1) return
  const matches = branches.filter((b) => b.collection && b.label === term)
  if (matches.length) return matches.length === 1 ? matches[0] : undefined
  if (term.length >= 3) {
    const bySubject = branches.filter(
      (b) =>
        b.arc &&
        b.groups.filter((g) => g.label.includes(term) || g.items.some((p) => p.text.includes(term))).length >=
          2,
    )
    if (bySubject.length === 1) return bySubject[0]
  }
  // Multiple contributions sometimes live under one heading. No collection
  // is needed to revisit it. Require an unambiguous, published heading and
  // two independent earlier mentions for a partial title match.
  if (!visibleNodes || term.length < 2) return
  // Recomputing an earlier cue after a delayed publication must not
  // retroactively anchor it to a subject first introduced afterwards.
  const earlier = new Set()
  for (const id of evidence.keys()) {
    if (id === row.sourceId) break
    earlier.add(id)
  }
  const direct = branches.filter((b) => {
    if (b.collection || b.role !== 'topic' ||
        (b.label !== term && (term.length < 3 || !headingTerms(b.label).includes(term)))) return false
    const refs = new Set()
    for (const ref of visibleNodes.get(b.id)?.refs || []) {
      if (!earlier.has(ref.sourceId) || !validRef(ref, evidence)) continue
      const record = evidence.get(ref.sourceId)
      const source = record.text.slice(ref.start, ref.end)
      if (record.provisional || record.verifiedShort || risk.test(source) || !source.includes(term)) continue
      refs.add(ref.sourceId)
    }
    return refs.size >= (b.label === term ? 1 : 2)
  })
  return direct.length === 1 ? direct[0] : undefined
}
