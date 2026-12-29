// A spoken edit is evidence about an earlier claim, not a second, competing
// claim. Keep the exact original transcript and a local versioned edit log.
import { mergeTopics } from '../topicFlow.js'
import { screenSources } from './project.js'
import { bindValue, directRepair } from './valueProjection.js'
import { isPrivate } from '../meetingGraph.js'
import { opposite } from './claimChecks.js'
import { aside, evidenceScope, introducedScope } from './evidence.js'
import { unfinishedName } from './clauseCoverage.js'
import {
  candidate,
  changeVerb,
  correctionLead,
  fits,
  prohibited,
  compact as strip,
  convertsExactly,
  describeAmount,
  measures,
  own,
  propertyOf,
  propertyOnly,
  readAmount,
  sameFact,
  subjectOf,
  timeOf,
} from './spokenValues.js'
export { opposite }

const change =
  /(?:更正|纠正|修正|改口|(?:修|调)?改(?:成|为|到)|调整(?:为|到)|换算(?:成|为)|应(?:该)?是|说错了)/u
const unsafe =
  /(?:并非|未必|不能|并未|没有|不要|不必|请勿|不该|不是|不改|不变|保持|不动|先别|不对吗|假如|假设|如果|比如|举例|可能|建议|可以|能否|能不能|是否|据说|转述|听说|[“”「」?？])/u
const unfinished =
  /(?:(?:计划|预计|准备|打算|拟|需要|将|将要)(?:招收|录取|邀请|新增|投入|增加|减少|完成|发布|采用|安排|采购|提供|投资|达到|建成|建设|交付|推出)|共有|共计|目标是|调整为|改为|更正为|修改为|定为|总共|人数为|预算为|总数为|数量为|金额为)[。.!！…\s]*$/u
// Quoted examples can repeat an earlier claim under an unrelated heading.
// The original precise assertion must occur in the quoted source. Do not
// drop other metrics with the same figure or facts from a different period.
function obsoleteQuote(point, row, edit) {
  if (!row?.text || !edit?.before || !edit.subject || !edit.unit || !edit.oldValue) return false
  const amount = edit.oldValue + edit.unit
  const clean = strip(point)
  const pos = clean.indexOf(amount)
  if (
    pos < 0 ||
    /\d/u.test(clean[pos - 1] || '') ||
    !clean.slice(0, pos).includes(edit.subject) ||
    timeOf(point) !== edit.time ||
    !/(?:说过|说完|提到|提及|说到|复述|举例|原话|例子|引用|曾经|刚才|开头|之前|先前)/u.test(point)
  )
    return false
  const same = row.text
    .split(/[，。！？；\n]/u)
    .filter((part) => strip(part).includes(strip(edit.before)) && timeOf(part) === edit.time)
  return same.length === 1 && (point.match(/\d+(?:\.\d+)?/gu) || []).length === 1
}
function ready(r) {
  return (
    r?.recorded &&
    typeof r.text === 'string' &&
    !r.partial &&
    !r.draft &&
    r.final !== false &&
    !r.review &&
    !r.captionCheck &&
    !r.checking &&
    !r.provisional &&
    !r.repair?.falseStart &&
    !r.imported &&
    !r.speakerReview &&
    !r.private &&
    !r.withdrawn &&
    !isPrivate(r.text)
  )
}

function oldClaims(s, rows, at, allowed) {
  const log = Array.isArray(s.spokenEdits) ? s.spokenEdits : []
  return s.outline.flatMap((b, i) =>
    b.points.flatMap((before, j) => {
      const amount = describeAmount(before)
      if (!amount || unsafe.test(before) || evidenceScope(before)) return []
      const owners = s.sources?.[b.label]
      if (!Array.isArray(owners)) return []
      const explicit = b.pointSources?.[j]
      const sources = (explicit == null ? owners : [explicit]).filter((ref) => {
        if (!Number.isSafeInteger(ref) || ref >= at || !owners.includes(ref) || !allowed(ref)) return false
        // A correction can supply only the new value. Its verified log, not
        // a neighbouring sentence with the same number, carries the subject.
        if (
          log.some(
            (e) =>
              e?.kind === 'value' &&
              e.after === before &&
              e.topicId === b.topicId &&
              e.at === ref &&
              rows[ref].revision === e.revision &&
              rows[ref].sourceId === e.sourceId &&
              s.records[ref].text.includes(e.quote),
          )
        )
          return true
        if (introducedScope(s.records, ref)) return false
        return s.records[ref].text.split(/(?<=[。！？!?；;])|\n/u).some(
          (sentence) =>
            !unsafe.test(sentence) &&
            !evidenceScope(sentence) &&
            sentence.split(/[，,]/u).some((clause) => {
              const old = describeAmount(clause)
              return old && old.value === amount.value && sameFact(old, amount)
            }),
        )
      })
      if (sources.length !== 1) return []
      return [{ ...amount, i, j, ref: sources[0], oldValue: amount.value, before }]
    }),
  )
}

function direction(s, at, allowed) {
  const clauses = []
  for (let i = Math.max(0, at - 3); i <= at; i++) {
    if (!allowed(i)) {
      clauses.length = 0
      continue
    }
    for (const part of s.records[i].text.split(/[，。！？；,!?;…\n]/u)) {
      if (part.trim() && !aside.test(part.trim())) clauses.push({ text: part.trim(), ref: i })
    }
  }
  for (let i = clauses.length - 2; i >= 0; i--) {
    const a = clauses[i],
      b = clauses[i + 1]
    if (!opposite(a.text, b.text)) continue
    if (
      [a, b].some(
        (c) =>
          introducedScope(s.records, c.ref) ||
          /[?？]|有人说|引述|听说|转述|据说|错误示范|并非|没有|[“「]/u.test(s.records[c.ref].text),
      )
    )
      continue
    const after = clauses
      .slice(i + 2)
      .filter((r) => r.ref === at)
      .map((r) => r.text)
      .join('，')
    const first =
      /(?:前|上|第[一1])(?:面|边|半|那|一|个|条|部|段){0,5}(?:句|部分|话|说法|个)?(?:话|的|我|才|是){0,3}(?:说|讲|念|读|写|弄|搞)?(?:反|错)了/u
    const last =
      /(?:后|下|第[二2])(?:面|边|半|那|一|个|条|部|段){0,5}(?:句|部分|话|说法|个)?(?:话|的|我|才|是){0,3}(?:说|讲|念|读|写|弄|搞)?(?:反|错)了/u
    const marker = after.split(/[，。！？]/u).find((v) => first.test(v) || last.test(v))
    if (
      b.ref < at &&
      (!marker ||
        (Array.isArray(s.spokenEdits) &&
          s.spokenEdits.some((e) => e?.kind === 'direction' && e.priorRef === a.ref && e.otherRef === b.ref)))
    )
      continue
    if (
      !marker ||
      unsafe.test(marker) ||
      introducedScope(s.records, at) ||
      /据说|转述|听说|引用|引述|有人说|错误示范|[“「]/u.test(after) ||
      first.test(after) === last.test(after) ||
      /[?？]|是否|如果|假如|也许|可能|不是|没有|并未|并非|并不/u.test(s.records[at].text.slice(0, 100))
    ) {
      if (b.ref === at) return { a, b }
      continue
    }
    return { a, b, selected: first.test(marker) ? b : a }
  }
}

const repeat = /(?:仍然|依旧|仍旧|依然|还是|仍为|仍是)(?:是|为)?$/u
const unchanged = /(?:不变|保持原样|不动|维持原样|照旧|不做调整)$/u
const retract =
  /^(?:刚才的?|先|等等|还是|这条|这句|上句|上一句|刚才这句|请|我)*(?:别改|不改了?|不要改|别动|等一下|不对|算了|取消|撤回|作废|先不改|说错了|说反了|可以吗|行吗|对吗|是吗)[。！？!?,，\s]*$/u

function editCandidates(claims, input, at, records, pending) {
  const direct = claims.filter((c) => fits(c, input))
  if (direct.length || !propertyOnly(input.name)) return direct
  // A named measure can be repeated immediately without its subject.
  // Require a single literal prior statement and a unique property among
  // this speaker's live claims. A common amount is never an owner.
  const property = input.name
  const matches = claims.filter((c) => propertyOf(c.attribute) === property)
  const eligible = claim => fits(claim, { ...input, name: claim.subject + property })
  if (pending) return matches.filter(eligible)
  if (matches.length !== 1) return []
  const [claim] = matches
  if (claim.ref !== at - 1 || strip(records[claim.ref].text) !== strip(claim.before)) return []
  return eligible(claim) ? [claim] : []
}

const selection = new WeakMap()
function choicesFor(live, rows, at, options) {
  const candidates = options.map(({ i, j, ref, before, after, leadRef }) => ({
    original: live.records[ref], prior: rows[ref], topic: live.outline[i].topicId,
    label: live.outline[i].label, j, before, after,
    ...(leadRef != null && { leadRef, lead: rows[leadRef], cue: live.records[leadRef] }),
  }))
  return options.map((m, index) => {
    const token = {}
    selection.set(token, { session: live.id, record: live.records[at], current: rows[at], candidates, index })
    return { label: m.before + ' → ' + m.value + m.newUnit, token }
  })
}

function sameChoice(live, rows, m, prior) {
  return live.records[m.ref] === prior.original && rows[m.ref] === prior.prior &&
    m.leadRef === prior.leadRef && (m.leadRef == null ||
      (rows[m.leadRef] === prior.lead && live.records[m.leadRef] === prior.cue)) &&
    m.before === prior.before && m.after === prior.after && m.j === prior.j &&
    live.outline[m.i].topicId === prior.topic && live.outline[m.i].label === prior.label
}

// Only in-memory choices from the presenter are actionable. Re-parse on
// click, requiring all journal row identities and the same candidate text.
// Do not let a delayed click reapply a superseded correction or a split row.
export function resolveSpokenChoice(live, ref, rows, token) {
  const proof = selection.get(token)
  if (!proof || proof.session !== live.id || live.records[ref] !== proof.record || rows[ref] !== proof.current) return
  const result = revisionFor(live, [ref], rows, proof)
  if (result?.outline && result.spokenEdits?.at(-1)?.manual === true) return result
}

function applyValues(live, matches, rows, at, allowed, save) {
  // All targets were checked against the original outline. Apply all or
  // none. A second target must not depend on a first, uncommitted mutation.
  const outline = [...live.outline],
    sources = { ...live.sources }
  const edits = []
  for (const m of matches) {
    const { i, j, ref, before, after, subject, attribute, time, unit, oldValue, value, quote, leadRef } = m
    if (after === before) continue
    const branch = outline[i],
      points = [...branch.points]
    const pointSources = branch.points.map((_, k) => branch.pointSources?.[k] ?? null)
    points[j] = after
    pointSources[j] = at
    outline[i] = { ...branch, points, pointSources }
    sources[branch.label] = [
      ...new Set([...(sources[branch.label] || []), ...(leadRef != null ? [leadRef] : []), at]),
    ]
    edits.push({
      kind: 'value',
      topicId: branch.topicId,
      slot: j,
      pointId: branch.topicId + '/' + j,
      subject,
      attribute,
      time,
      unit,
      before,
      after,
      oldValue,
      value,
      quote,
      priorRef: ref,
      priorSourceId: rows[ref].sourceId,
      priorRevision: rows[ref].revision,
      ...(m.newUnit !== unit && { newUnit: m.newUnit }),
      ...(m.manual && { manual: true }),
      ...(leadRef != null && {
        leadRef,
        leadSourceId: rows[leadRef].sourceId,
        leadRevision: rows[leadRef].revision,
      }),
    })
  }
  if (!edits.length) return { revisit: true, active: matches.at(-1).i }
  const active = outline[matches.at(-1).i]
  const clean = outline.flatMap((topic, i) => {
    const keep = topic.points.map((point, k) => {
      const origin = topic.pointSources?.[k]
      if (!Number.isSafeInteger(origin) || origin >= at || !allowed(origin)) return true
      const edit = edits.find((e) => obsoleteQuote(point, live.records[origin], e))
      if (!edit) return true
      ;(edit.retired ??= []).push({
        topicId: topic.topicId,
        slot: k,
        ref: origin,
        revision: rows[origin].revision,
      })
      return false
    })
    if (keep.every(Boolean)) return [topic]
    if (!keep.some(Boolean)) {
      delete sources[topic.label]
      return []
    }
    return [
      {
        ...topic,
        points: topic.points.filter((_, k) => keep[k]),
        pointSources: topic.pointSources.filter((_, k) => keep[k]),
      },
    ]
  })
  return save(
    { outline: clean, sources, active: clean.findIndex((b) => b.topicId === active.topicId) },
    ...edits,
  )
}

const localSpeech = speech => speech === 'whisper' || speech === 'whisper-speakers'

export function spokenRevision(live, refs, rows) {
  if (live.speech === 'aliyun') return revisionFor(live, refs, rows)
  // A single final from an on-device recognizer can use the same local
  // correction as the excerpt lane. Leave ordinary dictation untouched.
  if (localSpeech(live.speech) && refs.length === 1)
    return excerptRevision(live, refs[0], rows)
}

// The raw-excerpt lane has no writer response to intercept. It still
// needs the same versioned change of an existing assertion. Only parse a
// potential edit here, not every ordinary sentence on a local microphone.
export function excerptRevision(live, ref, rows) {
  const text = live.records[ref]?.text
  if (!text || !rows?.[ref]?.sourceId || rows[ref].text !== text) return
  if (
    !change.test(text) &&
    !changeVerb.test(text) &&
    !/说反了|说错了/u.test(text) &&
    !correctionLead.test(live.records[ref - 1]?.text || '')
  )
    return
  return revisionFor(live, [ref], rows)
}
function revisionFor(live, refs, rows, proof) {
  if (
    !['aliyun', 'whisper', 'whisper-speakers'].includes(live.speech) ||
    live.needsReview ||
    live.summaryReview ||
    refs.length !== 1
  )
    return
  const at = refs[0],
    current = live.records[at]
  if (!ready(current)) return
  const text = current.text.trim()
  const log = Array.isArray(live.spokenEdits) ? live.spokenEdits : []
  if (log.some((e) => e?.priorRef === at || e?.at === at)) return { revisit: true }
  const { blocked, choices } = screenSources(live, rows, at)
  const unresolved = choices?.get(at) === 'pending'
  const allowed = (i) =>
    !blocked.has(i) &&
    ready(live.records[i]) &&
    !(localSpeech(live.speech) && live.records[i].replayed) &&
    live.records[i].speaker === current.speaker &&
    rows[i]?.text === live.records[i].text
  if (!allowed(at)) {
    // A long digit sequence is withheld by the existing projection policy.
    // It can confirm a prior public amount without disclosing those digits,
    // exporting the private row, or rewriting the public amount or its refs.
    if (
      rows[at]?.text !== current.text ||
      !/\d{5}/u.test(text) ||
      evidenceScope(text) ||
      introducedScope(live.records, at) ||
      /[?？]/u.test(text)
    )
      return
    const parts = text.match(
      /^([^，,。！？；;\n]{2,36})(?:换算|折算)(?:为|成)(\d{5,9}(?:\.\d+)?[\p{L}]{1,3})[。！!]?$/u,
    )
    if (!parts) return
    const to = readAmount(parts[2])
    if (!to?.unit || to.prefix) return
    const prior = oldClaims(live, rows, at, allowed).filter(
      (claim) => claim.prefix === parts[1] && convertsExactly(claim, to),
    )
    if (prior.length === 1)
      return { revisit: true, active: prior[0].i, notice: '等值换算已核对，保留原来的公开单位' }
    return
  }
  const held = (reason) => ({ reason })
  const revision = rows[at].revision
  const save = (result, ...edits) => ({
    ...result,
    spokenEdits: [
      ...log,
      ...edits.map((edit, index) => bindValue({
        ...edit,
        ...(edit.kind === 'value' && !edit.manual && typeof live.id === 'string' &&
          /^[a-zA-Z0-9_-]{1,128}$/u.test(live.id) && { editSession: live.id }),
        at,
        revision,
        sourceId: rows[at].sourceId,
        version: (log.at(-1)?.version || 0) + index + 1,
      }, live, rows, undefined, result)),
    ],
  })
  if (unfinished.test(text) && !/[。！？;；!?\n].+/u.test(text)) return held('语句未说完，保留字幕等待下文')
  const reversed = direction(live, at, allowed)
  if (reversed) {
    const { a, b, selected } = reversed
    const remove = [a.text, b.text]
    const outline = live.outline.flatMap((topic) => {
      const keep = topic.points.map(
        (p, k) => !remove.includes(strip(p)) || ![a.ref, b.ref].includes(topic.pointSources?.[k]),
      )
      if (keep.every(Boolean)) return [topic]
      const points = topic.points.filter((_, k) => keep[k])
      return points.length
        ? [{ ...topic, points, pointSources: topic.pointSources.filter((_, k) => keep[k]) }]
        : []
    })
    const base = { ...live, outline }
    if (!selected) {
      const note = held('方向相反，请确认是对举还是口误')
      if (outline.length === live.outline.length && outline.every((t, i) => live.outline[i] === t))
        return note
      return save(
        { outline, sources: live.sources, active: -1, ...note },
        { kind: 'pending', priorRef: a.ref },
      )
    }
    const next = mergeTopics(
      base,
      [{ label: '口头更正', points: [selected.text], pointSources: [selected.ref] }],
      [...new Set([selected.ref, at])],
    )
    return save(next, {
      kind: 'direction',
      selectedRef: selected.ref,
      priorRef: a.ref,
      priorSourceId: rows[a.ref].sourceId,
      priorRevision: rows[a.ref].revision,
      otherRef: b.ref,
      otherSourceId: rows[b.ref].sourceId,
      otherRevision: rows[b.ref].revision,
      before: selected === b ? a.text : b.text,
      after: selected.text,
      quote: text,
    })
  }
  if (!/[\d零一二两三四五六七八九十百千]/u.test(text)) return
  const claims = oldClaims(live, rows, at, allowed)
  if (!claims.length) return unresolved ? held('更正对象无法核实，请对照原话确认') : undefined
  const previous = allowed(at - 1) ? live.records[at - 1].text.trim() : ''
  const clauses = text
    .split(/[，。！？；,!?;\n]/u)
    .map((s) => s.trim())
    .filter(Boolean)
  if (
    !/[?？]/u.test(text) &&
    clauses.slice(0, -1).every((s) => /^(?:另外|同时|与此同时|而且|然后|至于|还有|此外)$/u.test(s))
  ) {
    const q = readAmount(clauses.at(-1))
    if (q && repeat.test(q.bare)) {
      const name = q.bare.replace(repeat, '')
      const repeated = claims.filter(
        (c) =>
          c.oldValue === q.value &&
          c.unit === q.unit &&
          c.subject === subjectOf(name) &&
          c.time === q.time &&
          c.bare.startsWith(name),
      )
      if (repeated.length === 1) return { revisit: true, active: repeated[0].i }
    }
  }

  const requests = []
  let introduced =
    correctionLead.test(previous) &&
    !prohibited.test(previous) &&
    (!evidenceScope(previous) || directRepair(previous)) &&
    !measures(previous).length
  let otherRow = introduced, askOnLead = introduced && directRepair(previous)
  let needsReview = false
  for (const sentence of text.split(/(?<=[。！？!?；;])|\n/u)) {
    // A cue in the preceding sentence may be inside this same final.
    // Only a cue from a separate row can bind its source revision.
    const fromPrevious = otherRow, priorRepair = askOnLead
    otherRow = askOnLead = false
    let lead = introduced
    introduced = false
    const parts = sentence
      .split(/[，,。！？；!?;：:]/u)
      .map((s) => s.trim())
      .filter(Boolean)
    if (!parts.length) continue
    if (requests.length && retract.test(sentence.trim())) needsReview = true
    const frame = evidenceScope(sentence)
    const self = frame === 'example' && directRepair(sentence)
    const uncertain = prohibited.test(sentence) || (frame && !self)
    if (uncertain || introducedScope(live.records, at)) {
      if (changeVerb.test(sentence) || lead) needsReview = true
      continue
    }
    for (const clause of parts) {
      const explicit = changeVerb.test(clause)
      if (!explicit && change.test(clause) && !measures(clause).length && !unsafe.test(clause)) {
        lead = true
        introduced = parts.length === 1 && correctionLead.test(sentence)
        askOnLead = introduced && self
        continue
      }
      if (
        !explicit &&
        (!lead || unchanged.test(clause) || /^(?:仍然|依旧|依然|还是|仍为|仍是)/u.test(clause))
      )
        continue
      const input = candidate(clause, lead)
      if (!input || unsafe.test(clause)) {
        if (explicit || (lead && measures(clause).length)) needsReview = true
        continue
      }
      const options = editCandidates(claims, input, at, live.records, unresolved).map((c) => {
        const newUnit = input.q.unit || c.unit
        const value = input.q.value
        const after =
          c.oldValue === value && c.unit === newUnit ? c.before : c.prefix + value + newUnit + c.trail
        return {
          ...c,
          value,
          newUnit,
          quote: input.quote,
          after,
          ...(fromPrevious && !explicit && { leadRef: at - 1 }),
        }
      })
      if (!options.length) needsReview = true
      else requests.push({ options, anonymous: !input.name ||
        (self && !/^我?说错了[，,]/u.test(sentence)) || (priorRepair && !explicit) })
    }
  }
  if (needsReview) return held('更正信息不完整或有保留，请核对原话、对象和单位')
  if (!requests.length) {
    if (unresolved) return held('更正对象无法核实，请对照原话确认')
    const candidates = claims.filter((c) =>
      measures(text).some((m) => m === c.oldValue || m === c.oldValue + c.unit),
    )
    if (candidates.length > 1 && /(?:改一下|要改|哪个|更正|改为|改到|说错)/u.test(text) && text.length < 45)
      return held('待核对 · ' + [...new Set(candidates.map((c) => c.subject))].join(' / '))
    return
  }
  // Withdrawing one of two potential sources is not a choice of the
  // survivor. Offer only eligible targets and still ask the presenter.
  if (unresolved || requests.some((r) => r.options.length !== 1 || r.anonymous)) {
    if (requests.length > 1) return held('多个修改中有未指明的对象，请分别确认')
    const options = requests[0].options.filter((e) => e.before !== e.after)
    if (proof) {
      if (options.length !== proof.candidates.length ||
          !options.every((m, i) => sameChoice(live, rows, m, proof.candidates[i]))) return
      const prior = proof.candidates[proof.index]
      if (options.filter(m => sameChoice(live, rows, m, prior)).length !== 1) return
      return applyValues(live, [{ ...options[proof.index], manual: true }], rows, at, allowed, save)
    }
    return { reason: '请选择要更正的项目', choices: choicesFor(live, rows, at, options) }
  }
  if (proof) return
  const matches = requests.map((r) => r.options[0])
  if (new Set(matches.map((m) => m.i + '/' + m.j)).size !== matches.length)
    return held('同一项出现多个修改，请确认最终数值')
  if (matches.length > 1) return applyValues(live, matches, rows, at, allowed, save)
  const { i, ref, subject, oldValue, value, quote, newUnit, unit } = matches[0]
  if (oldValue === value && newUnit === unit) {
    // A confirmation can follow a short answer about a *different* owner.
    // Suppress only the repeated value. Keep that answer as literal evidence,
    // never by copying a number out of a neighbouring question.
    if (clauses.length === 1) return { revisit: true, active: i }
    if (
      clauses.at(-1) !== quote ||
      !/(?:哪[个一款项组种些类位家辆座间]|谁)[^。！？!?]{0,36}[?？。.]?$/u.test(previous)
    )
      return
    const reply = clauses.slice(0, -1).filter((s) => !/^(?:对|是的|没错|正确|对的|好)$/u.test(s))
    if (reply.length !== 1 || reply[0].length > 20 || unsafe.test(reply[0])) return
    const named = own(reply[0])
    const peers = claims.filter(
      (c) =>
        c.subject !== subject &&
        c.subject === subjectOf(named) &&
        c.prefix.startsWith(named) &&
        previous.includes(c.oldValue + c.unit),
    )
    if (peers.length !== 1) return
    const peer = peers[0]
    const label = live.outline[peer.i].label
    const linked = mergeTopics(live, [{ label, points: [reply[0]], pointSources: [at] }], [at])
    return save(
      { ...linked, revisit: true },
      {
        kind: 'answer',
        questionRef: at - 1,
        questionSourceId: rows[at - 1].sourceId,
        questionRevision: rows[at - 1].revision,
        peerRef: peer.ref,
        peerSourceId: rows[peer.ref].sourceId,
        peerRevision: rows[peer.ref].revision,
        topicId: live.outline[peer.i].topicId,
        subject: peer.subject,
        quote: reply[0],
        confirmedRef: ref,
        confirmed: quote,
      },
    )
  }
  return applyValues(live, matches, rows, at, allowed, save)
}

// A delayed gap repair or a quoted error must not bring the old assertion
// back under a fresh heading. Scope this filter to the same subject and time.
export function currentPoints(live, incoming) {
  const aliyun = live.speech === 'aliyun'
  const log = Array.isArray(live.spokenEdits) ? live.spokenEdits : []
  const corrected = aliyun || (localSpeech(live.speech) && log.length > 0)
  if (!corrected && !incoming.some(b => b.points.some(unfinishedName))) return incoming
  const priorDirections = new Set()
  for (const edit of log) {
    if (edit?.kind !== 'direction' || !edit.before) continue
    priorDirections.add(strip(edit.before))
    priorDirections.delete(strip(edit.after))
  }
  const obsoleteDirection = (value) =>
    typeof value === 'string' && [...priorDirections].some((old) => strip(value).includes(old))
  return incoming.flatMap((b) => {
    if (corrected && (obsoleteDirection(b.label) || log.some((e) => e?.kind === 'value' && e.before === b.label))) return []
    const keep = b.points.map((point, i) => {
      if (unfinishedName(point)) return false
      if (!corrected) return true
      if (aliyun && unfinished.test(point)) return false
      if (obsoleteDirection(point)) return false
      const row = live.records[b.pointSources?.[i]]
      if (log.some((e) => e?.kind === 'value' && obsoleteQuote(point, row, e))) return false
      const m = readAmount(point)
      if (!m) return true
      const subject = subjectOf(m.prefix)
      const attribute = propertyOf(own(m.bare).slice(subject.length))
      // An unattributed quantitative echo of a correction cannot acquire
      // a fresh owner from the previous outline.
      if (
        log.some(
          (e) =>
            e?.kind === 'value' &&
            e.value === m.value &&
            e.unit === m.unit &&
            row?.text.includes(e.subject) &&
            /(?:都|一起|全部).{0,6}(?:变|改|更新)/u.test(point) &&
            !point.includes(e.subject),
        )
      )
        return false
      return !log.some(
        (e) =>
          e?.kind === 'value' &&
          subject === e.subject &&
          timeOf(m.prefix) === e.time &&
          (!attribute || attribute === propertyOf(e.attribute || '')) &&
          (((!m.unit || m.unit === e.unit) && e.oldValue === m.value) ||
            ((!m.unit || m.unit === (e.newUnit || e.unit)) && e.value === m.value)),
      )
    })
    const points = b.points.filter((_, i) => keep[i])
    if (!points.length) return []
    return points.length === b.points.length
      ? [b]
      : [{ ...b, points, ...(b.pointSources && { pointSources: b.pointSources.filter((_, i) => keep[i]) }) }]
  })
}
