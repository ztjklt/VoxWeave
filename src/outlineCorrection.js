import { renamedHeading } from './namingOrigin.js'
import { normalizeFormulaNumber } from './engine/formulaSyntax.js'
import { projectionPolicy } from './stageRelations.js'
import { hiddenSpeech } from './speechRelations.js'
import { fieldTextLimits } from './live.js'

// A source range (or a unique quotation) must select the point *before*
// we compare numbers. The same number elsewhere in a talk isn't evidence.
const quantity =
  /(?:百分之)?[+＋\-−负]?(?:(?:[\d０-９]{1,3}(?:[,，][\d０-９]{3})+|[\d０-９]+)(?:[.．][\d０-９]+)?|[零〇一二两三四五六七八九十百千]+(?:点[零〇一二两三四五六七八九]+)?)[万亿]?[％%]?/gu
const unit =
  /^\s*(?:个)?(百分点|平方米|平方公里|分钟|小时|公里|公斤|公顷|千米|千克|毫升|毫秒|人次|美元|港元|元|亩|米|吨|人|名|位|台|辆|件|个|户|份|家|套|项|所|座|棵|条|年|月|日|天|周|秒|倍|次)/u
const compact = (s) =>
  s
    .normalize('NFKC')
    .replace(/\s+/gu, '')
    .replace(/[。!]+$/u, '')
const safeText = (s, policy) =>
  !hiddenSpeech(s) && policy.safe(s) && !/(?:https?|javascript|data|file):|[<>]/iu.test(s)
function amounts(text) {
  const result = []
  for (const match of text.matchAll(quantity)) {
    const raw = match[0]
    const end = match.index + raw.length
    const measure = text.slice(end).match(unit)?.[1] || ''
    // Do not interpret words such as “一共” and “二楼” as bare quantities.
    if (!measure && !/[\d０-９%％十百千万亿]/u.test(raw) && !raw.startsWith('百分之')) continue
    const value = normalizeFormulaNumber(raw)
    const percent = /百分之|[%％]/u.test(raw)
    result.push({
      start: match.index,
      end,
      raw,
      value,
      percent,
      unit: /^(?:名|位)$/u.test(measure) ? '人' : measure,
    })
  }
  return result
}

function pattern(text, tokens) {
  let start = 0,
    result = ''
  for (const token of tokens) {
    result += text.slice(start, token.start) + '#'
    start = token.end
  }
  return compact(result + text.slice(start))
}
const equivalent = (a, b) =>
  a.value != null && a.value === b.value && a.unit === b.unit && a.percent === b.percent

// Map the actual occurrence in the transcript to its new value. For
// paraphrases a repeated value or conflicting unit needs a human decision.
function dataChange(old, text) {
  const before = amounts(old),
    after = amounts(text)
  if (!before.length || before.length !== after.length || pattern(old, before) !== pattern(text, after))
    return
  const changed = before.filter((t, i) => t.raw !== after[i].raw)
  if (!changed.length) return
  return (point, others) => {
    let value = '',
      cursor = 0
    const tokens = amounts(point)
    for (const token of tokens) {
      if (!changed.some((t) => equivalent(t, token))) continue
      const possible = before.filter((t) => equivalent(t, token))
      if (
        possible.length !== 1 ||
        tokens.some((t) => t !== token && equivalent(t, token)) ||
        others.some((r) => r.tokens.some((t) => equivalent(t, token)))
      )
        return null
      const replacement = after[before.indexOf(possible[0])]
      if (
        replacement.value == null ||
        replacement.unit !== token.unit ||
        replacement.percent !== token.percent
      )
        return null
      // Keep the outline's Arabic notation when the recording spells out a number.
      const numeric = /^[+\-]?\d+(?:\.\d+)?$/u.test(token.raw)
      const next = numeric || /^\+?\d+(?:\.\d+)?%$/u.test(token.raw) ? replacement.value : replacement.raw
      const sign = token.raw.startsWith('+') && !/^[+\-负−]/u.test(next) ? '+' : ''
      value += point.slice(cursor, token.start) + sign + next
      cursor = token.end
    }
    return cursor ? value + point.slice(cursor) : undefined
  }
}

// A literal quote can include a corrected name or unit as well. Match
// both boundaries, keeping punctuation and unquoted clauses off the screen.
function passage(text) {
  const normalized = compact(text)
  const tokens = amounts(normalized)
  const inside = (offset) => tokens.some((t) => t.start < offset && t.end > offset)
  // Counting bounded matches prevents “20人” from matching “120人”, or
  // a decimal or percentage from being treated as two different figures.
  function occurrences(quote) {
    const positions = []
    if (quote.length < 2) return positions
    for (let p = normalized.indexOf(quote); p !== -1; p = normalized.indexOf(quote, p + 1)) {
      if (!inside(p) && !inside(p + quote.length)) positions.push(p)
      if (positions.length === 2) break
    }
    return positions
  }
  // Matching ignores spacing, but the public quote must retain word
  // boundaries from the corrected transcript. Offsets are UTF-16 offsets,
  // as in indexOf and slice above. Never include the neighbouring clauses.
  function display(from, until) {
    const source = text.normalize('NFKC').replace(/\s+/gu, ' ').trim().replace(/[。!]+$/u, '')
    let value = '', offset = 0
    for (let i = 0; i < source.length && offset < until; i++) {
      if (offset >= from) value += source[i]
      if (source[i] !== ' ') offset++
    }
    return value.trim()
  }
  return { normalized, tokens, occurrences, display }
}

function revisedQuote(point, quote, old, revised, left) {
  const text = revised.normalized
  const start = old.slice(0, left),
    end = old.slice(left + quote.length)
  if (!text.startsWith(start) || !text.endsWith(end)) return
  const right = text.length - end.length
  if (right <= left) return
  const value = revised.display(left, right)
  if (!value || /[。!?;]/u.test(value) || value.length > fieldTextLimits.point) return
  if (compact(value) !== text.slice(left, right)) return
  if (compact(value) === quote &&
      (old === text && point.normalize('NFKC').trim().replace(/[。!]+$/u, '') === value || old !== text)) return
  return value + (point.match(/[。！!]+$/u)?.[0] || '')
}

// A heading is also the lookup key for attribution and placed artwork.
// Never merge two branches or reuse an orphan image by renaming a heading.
function canRename(session, before, name) {
  return (
    !/[：:\n]/u.test(name) &&
    !(name in Object.prototype) &&
    session.outline.filter((b) => b.label === before).length === 1 &&
    !session.outline.some((b) => b.label === name) &&
    !Object.hasOwn(session.sources ?? {}, name) &&
    !Object.hasOwn(session.photos ?? {}, name)
  )
}

export function outlineCorrection(session, draft) {
  const { index, text } = draft
  const row = session.records[index]
  if (
    !row ||
    draft.second != null ||
    !text.trim() ||
    row.text === text ||
    !session.outline.length ||
    row.private ||
    row.withdrawn ||
    row.partial ||
    row.draft ||
    row.final === false ||
    row.speakerReview
  )
    return null
  const policy = projectionPolicy(session)
  if (
    !safeText(text, policy) ||
    !safeText(row.text, policy) ||
    /撤回|收回|口误|更正|说错|纠正|删掉|取消展示/u.test(text)
  )
    return null
  const old = passage(row.text),
    revised = passage(text)
  const replace = dataChange(row.text, text)
  const cache = new Map()
  function other(i) {
    if (!cache.has(i)) cache.set(i, passage(session.records[i].text))
    return cache.get(i)
  }
  const entries = []
  let hasSource = false
  for (const [slot, b] of session.outline.entries()) {
    const ids = session.sources?.[b.label]
    const refs = Array.isArray(ids) ? [...new Set(ids)] : []
    const linked = refs.length > 0
    if (linked && !refs.includes(index)) continue
    if (linked) hasSource = true
    const rest = linked ? refs.filter((i) => i !== index && session.records[i]) : null
    const fields = b.points.map((point, n) => ({ point, n }))
    // One introduction can supply both the quoted point and its heading.
    // Include both in the preview, while keeping a hand-authored title intact.
    const rename = linked && !session.corrected && renamedHeading(b, index, row, text)
    if (rename) {
      const limit = Math.max(fieldTextLimits.heading, Array.from(b.label).length)
      const { after } = rename
      const uniqueHere = old.occurrences(compact(b.label)).length === 1
      const available = uniqueHere && safeText(after, policy) &&
        Array.from(after).length <= limit && canRename(session, b.label, after)
      const clear = available && !rest.some(i => other(i).occurrences(compact(b.label)).length)
      // A spelling the presenter just typed can be offered in the private
      // editor. A second source still forbids an automatic rename.
      entries.push({ slot, heading: true, naming: true, topic: b.label, before: b.label,
        ...(available && !clear && { suggestion: after }),
        limit, value: clear ? after : null, key: slot + '-heading' })
    } else if (replace && !b.from && amounts(b.label).length) fields.unshift({ point: b.label, heading: true })
    for (const { n, point, heading } of fields) {
      const bound = heading ? null : b.pointSources?.[n]
      if (Number.isSafeInteger(bound) && bound !== index) continue
      const claimed = bound === index && linked
      const needle = compact(point)
      const matches = old.occurrences(needle)
      if (!matches.length && !linked) continue
      const others = claimed ? [] : (rest ?? session.records.map((_, i) => i).filter((i) => i !== index))
      const elsewhere = others.some((i) => other(i).occurrences(needle).length)
      const unique = matches.length === 1 && !elsewhere
      if (!linked && !unique) continue
      if (elsewhere && !matches.length) continue
      const quote = unique
        ? revisedQuote(point, needle, old.normalized, revised, matches[0])
        : undefined
      if (!quote && unique && revised.occurrences(needle).length) continue
      const number = linked && replace ? replace(point, unique ? [] : others.map(other)) : undefined
      const candidate = rename && claimed && point === rename.before ? rename.replacement : number ?? quote
      if (heading && number === undefined && !quote) continue
      // Leave unchanged, still-supported points alone, even in the same row.
      if (
        number !== null &&
        !candidate &&
        replace &&
        amounts(point).every((t) => revised.tokens.some((z) => equivalent(t, z)))
      )
        continue
      const limit = Math.max(
        heading ? fieldTextLimits.heading : fieldTextLimits.point,
        Array.from(point).length,
      )
      const value =
        candidate &&
        !(session.corrected && !claimed && !unique) &&
        safeText(candidate, policy) &&
        Array.from(candidate).length <= limit &&
        (heading ? canRename(session, b.label, candidate) : !b.points.includes(candidate))
          ? candidate
          : null
      entries.push({
        slot,
        n,
        heading,
        limit,
        topic: b.label,
        before: point,
        value,
        key: slot + '-' + (heading ? 'heading' : n),
      })
    }
  }
  if (!entries.length && !(hasSource && (replace || old.normalized === revised.normalized))) return null
  const review = entries.some((e) => !e.value)
  if (review && !entries.some(e => e.naming) && session.writer === 'excerpt' && !session.corrected) return null
  return { entries, review }
}

// Show the requirement before confirmation. This is not authority to
// save: correctedOutline checks the current session again on submission.
export function pendingNameHeading(session, plan, draft) {
  return plan?.entries.find(e => {
    if (!e.naming) return false
    const value = (draft.overrides?.[e.key] ?? e.value ?? '').trim()
    return !value || value === e.before || Array.from(value).length > e.limit ||
      !canRename(session, e.before, value) || !safeText(value, projectionPolicy(session))
  })
}

// Nothing from the presenter-only editor is stored or broadcast. Recheck the
// plan against the live record and commit only the selected point texts.
export function correctedOutline(session, draft, plan) {
  if (plan?.review && !draft.checked && plan.entries.some(e => e.naming))
    throw Error('请先核对名称对应的分支标题')
  if (!plan || (plan.review && !draft.checked)) return
  if (!plan.entries.length) return { outline: session.outline, sources: session.sources }
  const outline = [...session.outline]
  const policy = projectionPolicy(session)
  const renamed = new Set()
  for (const { slot, n, heading, limit, before, key, value, naming } of plan.entries) {
    const topic = outline[slot]
    const point = (draft.overrides?.[key] ?? value ?? before).trim()
    if (naming) {
      if (point === before) throw Error('请为新名称填写不重复的分支标题')
      renamed.add(slot)
    }
    if (point === before) continue
    if (!point || Array.from(point).length > limit)
      throw Error('请填写' + (heading ? '标题' : '要点') + '，最多 ' + limit + ' 字')
    if (!safeText(point, policy)) throw Error('请检查提纲中的姓名或非公开信息')
    if (heading) {
      if (!canRename(session, before, point) || outline.some((b) => b.label === point))
        throw Error('请使用不重复的分支标题')
      outline[slot] = { ...topic, label: point }
      continue
    }
    const points = [...topic.points]
    points[n] = point
    outline[slot] = { ...topic, points }
  }
  const patch = { outline, sources: session.sources }
  for (const [i, b] of outline.entries()) {
    const old = session.outline[i]
    if (b === old) continue
    if (new Set(b.points).size < b.points.length) throw Error('修改后有重复要点，请核对再更新')
    if (b.label !== old.label && Object.hasOwn(session.sources ?? {}, old.label)) {
      patch.sources = { ...patch.sources, [b.label]: session.sources[old.label] }
      delete patch.sources[old.label]
    }
    if (Object.hasOwn(session.photos ?? {}, old.label)) {
      const photo = session.photos[old.label]
      const anchor = photo?.anchor ? old.points.indexOf(photo.anchor) : -1
      if (b.label === old.label && (anchor < 0 || b.points[anchor] === photo.anchor)) continue
      patch.photos ??= { ...session.photos }
      delete patch.photos[old.label]
      // A search result or generated illustration selected for the previous
      // subject cannot serve as evidence about a newly spelled name.
      if (renamed.has(i) && photo?.automatic) continue
      patch.photos[b.label] = anchor < 0 ? photo : { ...photo, anchor: b.points[anchor] }
    }
  }
  return patch
}

// Use evidence from the newly computed public projection, never the
// transcript string as a focus id. A derived chart can replace a text point.
export function correctionTarget(graph, projection, row, points) {
  if (!row?.text || !projection?.publicIds || !points.size) return null
  const ids = new Set()
  for (const node of projection.knowledge.nodes) {
    if (node.refs?.some((ref) => ref.sourceId === row.sourceId && ref.revision === row.revision))
      ids.add(projection.publicIds.get(node.id))
  }
  const visible = graph.branches.flatMap((b) =>
    b.groups.flatMap((g) => g.items.filter((item) => item.id && ids.has(item.id))),
  )
  return visible.find((item) => points.has(item.text))?.id ?? (visible.length === 1 ? visible[0].id : null)
}
