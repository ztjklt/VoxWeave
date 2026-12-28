import { artLimits } from './artPlan.js'
import { matchPresentation } from './presentationMatch.js'
import { forecast } from './meetingGraph.js'
import { hiddenSpeech } from './speechRelations.js'
import { disputed, isQuestion, unreliable } from './statementChecks.js'

export const maxCards = 24
export const maxImageData = 24 * 1024 * 1024
export const maxOutline = 20000
export const emptyPresentation = () => ({ outline: '', cards: [] })

// A damaged card must never silently resolve an ambiguous cue to a different
// poster. Discard the whole set on a bad restore, and never accept remote URLs.
export function safePresentation(doc) {
  if (
    typeof doc?.outline !== 'string' ||
    doc.outline.length > maxOutline ||
    !Array.isArray(doc.cards) ||
    doc.cards.length > maxCards
  )
    return
  const ids = new Set()
  const cards = []
  let remaining = maxImageData
  for (const card of doc.cards) {
    if (
      typeof card?.id !== 'string' ||
      !card.id ||
      card.id.length > 100 ||
      ids.has(card.id) ||
      typeof card.title !== 'string' ||
      card.title.length > 80 ||
      typeof card.keywords !== 'string' ||
      card.keywords.length > 300 ||
      typeof card.src !== 'string' ||
      card.src.length > remaining ||
      !/^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/u.test(card.src)
    )
      return
    const { id, title, keywords, src } = card
    ids.add(id)
    remaining -= src.length
    cards.push({ id, title, keywords, src })
  }
  return { outline: doc.outline, cards }
}

export const activePresentation = (desk) => (desk?.presentationOff ? undefined : desk?.presentation)

// Only a fresh, explicitly configured launch carries this one-use permission.
// The field is consumed before creating the session and is never archived.
export function launchArt(choice, canDraw) {
  if (!choice) return {}
  if (choice.presentation)
    return { desk: { presentation: choice.presentation }, startExploring: true, autoArt: false }
  const { library, autoArt, artLimit } = choice
  return {
    library,
    autoArt,
    ...(autoArt && canDraw && artLimits.includes(artLimit) && { startArtLimit: artLimit }),
  }
}

export function initialArtLimit({ id, showcase, autoArt }, desk, request) {
  return !id && !showcase && autoArt === true && !activePresentation(desk) && artLimits.includes(request)
    ? request
    : 0
}

function certain(text) {
  return (
    text &&
    !hiddenSpeech(text) &&
    !isQuestion(text) &&
    !unreliable.test(text) &&
    !disputed.test(text) &&
    !forecast({ text }) &&
    !/(?:当|等到?)(?:我|你|讲者|大家|主持人).{0,5}(?:说|讲|提到|听到)|听到.{1,30}(?:时|再|才)|(?:计划|准备|打算)(?:给大家)?(?:展示|出示|播放|放出|介绍)/u.test(
      text,
    ) &&
    !/[?？]|待定|不太确定|不一定|未必|还没|也可能|能不能|要不要|是否|将会|没有|并不|我(?:们)?(?:将|会|打算|准备)(?:给大家)?(?:展示|放|讲|介绍)|(?:接下来|下面|一会儿?|后面).{0,8}(?:将|会|准备|打算|想|再)/u.test(
      text,
    )
  )
}

export function presentationCue(text, cards, previousText) {
  if (!certain(text)) return null
  if (
    previousText &&
    /(?:不要|先别|先不|稍后|待会儿?|等会儿?|还没|未必|可能|假设|如果)(?:给大家)?(?:展示|播放|放|看|讲|介绍|再看)?[，,\s]*$/u.test(
      previousText,
    )
  )
    return null
  return matchPresentation(text, cards, { previousText: certain(previousText) ? previousText : '' })
}

function trimPosterCaption(target, heading) {
  if (!target.detail) return
  const caption = target.text.trim().replace(/[。！!]+$/u, '')
  const parts = /^([^：:]+)[：:]\s*(.+)$/u.exec(target.detail)
  const detail = parts && parts[1].trim() === heading ? parts[2] : target.detail.trim()
  if (!caption || !detail.startsWith(caption)) return
  // A verbatim excerpt may be the first clause of a longer voice final.
  // Keep the rest of the quote, without shortening paraphrases or matching
  // a partial word. The original transcript is untouched.
  const rest = detail.slice(caption.length)
  if (rest && !/^[。！!，,；;]/u.test(rest)) return
  const continuation = rest.replace(/^[。！!，,；;\s]+/u, '')
  if (continuation) target.detail = continuation
  else delete target.detail
}

// Work only from the final public nodes, after grouping and withdrawal.
// One per source and one copy per poster, even on a long walk back through
// the same material. Never attach a card object, title or file name.
export function placePosters(graph, cards, rows, sourceFor) {
  if (!cards?.length) return
  const points = new Map()
  const headings = new Map()
  for (const b of graph.branches)
    for (const g of b.groups)
      for (const p of g.items) {
        if (!p.text || p.formula || p.variable || p.mark || p.role === 'question') continue
        const row = sourceFor(p)
        if (!row || row.provisional || row.verifiedShort) continue
        if (!points.has(row)) points.set(row, [])
        points.get(row).push(p)
        headings.set(p, g.label || b.label)
      }
  const shown = new Map()
  const active = sourceFor({ id: graph.activeId })
  for (const [i, row] of rows.entries()) {
    const items = points.get(row)
    if (!items) continue
    const prev = rows[i - 1]
    const adjacent =
      points.has(prev) &&
      prev.order + 1 === row.order &&
      prev.speaker === row.speaker &&
      (prev.endMs == null || row.beginMs == null || row.beginMs - prev.endMs <= 3500)
    const card = presentationCue(row.text, cards, adjacent ? prev.text : '')
    if (!card) continue
    const target =
      items.length === 1 ? items[0] : items.find((p) => matchPresentation(p.text, cards) === card)
    if (!target) continue
    if (!shown.has(card)) {
      target.image = card.src
      target.poster = true
      delete target.generated
      delete target.autoPhoto
      delete target.mood
      trimPosterCaption(target, headings.get(target))
      shown.set(card, target.id)
    }
    if (row === active || row === rows.at(-1)) {
      graph.activeId = shown.get(card)
      delete graph.bridge
    }
  }
}
