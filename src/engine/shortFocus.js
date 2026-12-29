import { projectionPolicy } from '../stageRelations.js'
import { hiddenSpeech } from '../speechRelations.js'
import { publicTerms } from './publicTerms.js'
import { liveSourceSafe } from '../motion/album.js'

const withheldDraft = (row) =>
  !row?.partial || row.final || row.review || row.private || row.speakerReview || row.checked ||
  row.checking || row.captionCheck || row.replayed || row.withdrawn || row.draft ||
  row.imported || row.clipped || !liveSourceSafe(row.partial)

// Fun-ASR replaces its entire unfinished turn. Only a complete clause
// repeated in successive revisions may point to an already-public node.
// Nothing is promoted to the evidence journal, written to disk or sent out.
export function stableDraftFocus(graph, stage, previous, item) {
  if (
    !item?.replace ||
    !item.id ||
    item.id !== previous?.id ||
    withheldDraft(previous) ||
    withheldDraft(item) ||
    item.partial.length < 16 ||
    item.partial === previous.partial ||
    /(?:保密|不公开|不要|请勿|别记|撤回|更正|纠正|说错|口误|不是|假设|没有|据说|假如|如果|引用|转述|[“「])/u.test(
      item.partial,
    )
  )
    return null
  const sentences = item.partial.match(/[^，。！？!?；;\n]+[，。！!；;]/gu)
  const clause = sentences?.findLast(
    (s) =>
      s.length > 5 &&
      previous.partial.startsWith(item.partial.slice(0, item.partial.lastIndexOf(s) + s.length)),
  )
  if (!clause) return null
  const at = item.partial.lastIndexOf(clause) + clause.length
  if (item.partial.length - at > 30) return null
  const key = 'draft-' + item.id + '-' + at
  const prepared = prepareFocus(graph, stage, { text: clause, key })
  // A provisional reference cannot displace the current subject. An
  // explicit return travels through the confirmed caption path instead.
  // A legacy single-heading fixture has no activeId field. Live Studio
  // additionally requires an explicit activeId before calling this helper.
  const activeId = !Object.hasOwn(graph, 'activeId') && graph.branches.length === 1 &&
    !graph.branches[0].groups.length ? graph.branches[0].id : graph.activeId
  if (!prepared || !activeId || prepared.nodeId !== activeId) return null
  return { ...prepared, id: item.id, draft: true }
}

// This early path can only point to an existing public concept. No ASR word,
// minute, model or media request can be created by it.
export function prepareFocus(graph, stage, phrase) {
  if (['reported', 'restricted', 'sensitive', 'qualified'].includes(phrase?.scope)) return null
  const text = phrase?.text
  if (!graph || !stage || !text || text.length > 60 || stage.needsReview || stage.summaryReview) return null
  const policy = projectionPolicy(stage)
  if (
    !policy.safe(text) ||
    hiddenSpeech(text) ||
    /[0-9=＝<>%+\-*÷×^√Σ∑?？:：]|[一二三四五六七八九十百千万亿]+[元名人项张句次秒个万亿]|不是|没有|否认|撤回|说错|更正|保密|可能|假设|除以|分之|公式|定理|平方|等于|如果|名字|先生|女士|教授|老师|董事|经理|博士|大学|集团|公司|学院|(?:^|[，。])不/u.test(
      text,
    )
  )
    return null
  const options = [],
    fallback = []
  const terms = new Set(publicTerms(text))
  function consider(id, label, items) {
    if (!label || !policy.concept(label) || label.length < 2 || label.length > 12 || /\d/.test(label)) return
    const i = text.indexOf(label)
    if (
      i < 0 ||
      (/^[a-z]/i.test(label) &&
        (/[a-z]/i.test(text[i - 1] || '') || /[a-z]/i.test(text[i + label.length] || '')))
    )
      return
    items.push({ id, label })
  }
  function visit(id, label) {
    if (!label || !policy.safe(label) || hiddenSpeech(label)) return
    consider(id, label, options)
    if (terms.size)
      for (const term of publicTerms(label)) {
        if (terms.has(term)) consider(id, term, fallback)
      }
  }
  for (const b of graph.branches) {
    if (!b.collection) visit(b.id, b.label)
    for (const g of b.groups) {
      visit(g.id, g.label)
      for (const p of g.items) if (!p.formula && !p.variable && !p.mark) visit(p.id, p.text)
    }
  }
  const sorted = (options.length ? options : fallback).sort((a, b) => b.label.length - a.label.length)
  if (
    !sorted.length ||
    sorted.slice(1).some((o) => !sorted[0].label.includes(o.label) || sorted[0].label === o.label)
  )
    return null
  return { nodeId: sorted[0].id, term: sorted[0].label, key: phrase.key, revision: graph.revision }
}

export function focusForScreen(prepared, event, graph) {
  return prepared &&
    prepared.key === event?.key &&
    prepared.revision === graph?.revision &&
    event.action === 'verified' &&
    !event.math &&
    Number.isFinite(event.ms) &&
    event.ms >= 0 &&
    event.ms < 3200
    ? prepared.nodeId
    : null
}
