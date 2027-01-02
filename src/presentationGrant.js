import { transferPage, recheckPassages } from './pagePhrases.js'
import { individualCues } from './recommendedCards.js'
import { scanApproval } from './recommendedTerms.js'

// A grant is a snapshot of the choices shown to the speaker, not a switch
// that would also authorize future uploads. Chapter sharing stays independent.
export function applyRecommendations(doc, { terms, cards }) {
  const { allowTerm, allowCard } = scanApproval(doc)
  return recheckGrants({
    ...doc,
    terms: doc.terms.map((t) => {
      if (t.selected || t.excluded || !terms.has(t) || !allowTerm(t)) return t
      return { ...t, selected: true, quickGranted: true }
    }),
    cards: doc.cards.map((c) => {
      if (c.reviewReason || c.visibility !== 'private' || c.excluded || c.region || !cards.has(c) || !allowCard(c)) return c
      const cueHints = cards.get(c)
      return transferPage(c, { ...c, visibility: 'auto', quickGranted: true, ...(cueHints && { cueHints }) })
    }),
  })
}

export function manualTerm(term, selected) {
  const { quickGranted, excluded, ...rest } = term
  return { ...rest, selected, ...(!selected && { excluded: true }) }
}

export function manualCard(card, visibility) {
  const { quickGranted, cueHints, excluded, ...rest } = card
  return { ...rest, visibility, ...(visibility !== 'auto' && { excluded: true }) }
}

export function releaseRecommendations(doc, matches = () => true) {
  // Older cards can lack a visibility field. Carry the image across a
  // permission boundary, never the legacy implicit permission to show it.
  // Leave absent fields absent so a version-one document can still reopen.
  if (doc?.cards?.some(c => c.visibility === undefined && matches(c))) {
    doc = { ...doc, cards: doc.cards.map(c => c.visibility === undefined && matches(c)
      ? transferPage(c, { ...c, visibility: 'private' }) : c) }
  }
  if (!doc?.terms?.some((t) => t.quickGranted) && !doc?.cards?.some((c) => c.quickGranted)) return doc
  return {
    ...doc,
    terms: (doc.terms || []).map((t) => {
      if (!t.quickGranted || !matches(t)) return t
      const { quickGranted, ...rest } = t
      return { ...rest, selected: false }
    }),
    cards: (doc.cards || []).map((c) => {
      if (!c.quickGranted || !matches(c)) return c
      const { quickGranted, cueHints, ...rest } = c
      return transferPage(c, { ...rest, visibility: 'private' })
    }),
  }
}

// A removed chapter, a new conflict, or a negative choice can invalidate
// old suggestions. Never activate a new cue or alter a manual grant here.
export function recheckGrants(value) {
  const doc = recheckPassages(value, individualCues)
  if (!hasQuickGrant(doc)) return doc
  const { allowTerm, allowCard } = scanApproval(doc)
  const release = new Set()
  for (const term of doc.terms || []) if (term.quickGranted && !allowTerm(term)) release.add(term)
  for (const card of doc.cards || []) if (card.quickGranted && !allowCard(card)) release.add(card)
  return release.size ? releaseRecommendations(doc, item => release.has(item)) : doc
}

// Keep the original proposal while its checklist is open. Removing a term
// under the service's word limit must not silently invite a new term. The
// snapshot is local to this panel, is tied to an immutable document version,
// and is invalid as soon as the speaker edits/replaces the document.
export function reviewProposal(doc, plan) {
  return {
    doc,
    terms: new Map([...plan.terms].map((term) => [doc.terms.indexOf(term), term])),
    cards: new Map([...plan.cards].map(([card, cues]) => [doc.cards.indexOf(card), [card, cues]])),
    omitted: new Set(),
  }
}

export function toggleProposal(review, group, index) {
  if (!['terms', 'cards'].includes(group) || index < 0 || !review[group].has(index)) return review
  const source = group === 'terms' ? review.terms.get(index) : review.cards.get(index)[0]
  const id = group + index
  const omitted = new Set(review.omitted)
  const restore = omitted.delete(id)
  if (!restore) omitted.add(id)
  const items = [...review.doc[group]]
  items[index] = restore ? source : group === 'terms' ? manualTerm(source, false) : manualCard(source, 'private')
  // A later, individual decision takes precedence over a group undo.
  const batch = new Set(review.batch)
  if (group === 'cards') batch.delete(index)
  return { ...review, batch, omitted, doc: { ...review.doc, [group]: items } }
}

// Exclude the pending batch only. Prior grants, hand-picked images and
// opt-outs never enter it. Undo only what this operation changed. The set
// lives in this panel's review snapshot, never in the saved document.
export function toggleProposedImages(review) {
  const cards = [...review.doc.cards]
  const omitted = new Set(review.omitted)
  const batch = new Set()
  const undo = !!review.batch?.size
  for (const [i, [original]] of review.cards) {
    const key = 'cards' + i
    if (i < 0 || !cards[i] || original.visibility !== 'private' ||
        original.excluded || original.quickGranted) continue
    if (undo) {
      if (!review.batch.has(i) || !omitted.has(key) || !cards[i].excluded ||
          cards[i].visibility !== 'private' || cards[i].src !== original.src ||
          cards[i].id !== original.id) continue
      cards[i] = original
      omitted.delete(key)
    } else if (!omitted.has(key) && cards[i] === original) {
      batch.add(i)
      omitted.add(key)
      cards[i] = manualCard(original, 'private')
    }
  }
  if (!undo && !batch.size) return review
  return { ...review, omitted, batch, doc: { ...review.doc, cards } }
}

export function reviewedPlan(review, current) {
  // Recheck the remaining candidates, including cues which might have relied
  // on an excluded term. Never add a trigger that the speaker didn't see.
  const terms = new Set()
  const cards = new Map()
  for (const [i, term] of review.terms)
    if (!review.omitted.has('terms' + i) && current.terms.has(term)) terms.add(term)
  for (const [i, [card, hints]] of review.cards) {
    if (review.omitted.has('cards' + i) || !current.cards.has(card)) continue
    const valid = new Set((current.cards.get(card) || '').split('，'))
    const kept = (hints || '').split('，').filter((s) => valid.has(s)).join('，')
    // An unnamed card may have depended entirely on its now-removed cue.
    if (hints && !kept && !card.keywords && !card.title) continue
    cards.set(card, kept)
  }
  return { terms, cards }
}

// Editing a name changes what can leave the device. A prior selection, even
// a manual one, was for a different payload. Require an explicit new choice.
export function editTerm(term, patch) {
  if (Object.hasOwn(patch, 'selected')) return manualTerm(term, patch.selected)
  const next = { ...term, ...patch }
  return ['name', 'kind', 'reading', 'aliases', 'sectionId'].some(key => next[key] !== term[key])
    ? manualTerm(next, false)
    : next
}

export function hasQuickGrant(doc) {
  return !!(doc?.terms?.some(t => t.quickGranted) || doc?.cards?.some(c => c.quickGranted))
}

// Revoke from the committed snapshot only. Pending photos, selected terms and
// chapter text must never be accepted by a button whose purpose is revocation.
export function revokedChoice(original, enabled, offer, canSearch) {
  return {
    doc: releaseRecommendations(original),
    access: {
      photos: !!(canSearch && enabled?.photos),
      ...(enabled?.photoLimit !== undefined && { photoLimit: enabled.photoLimit }),
      grant: offer && enabled?.draw === offer.provider ? offer : null,
      limit: enabled?.limit ?? 0,
    },
  }
}

export function keepPrivateCopy(cards, index, part, id = crypto.randomUUID()) {
  const original = manualCard(cards[index], 'private')
  const copy = {
    ...original, ...part, id, visibility: 'private',
    title: original.title.slice(0, 74) + (part.reviewReason === 'masked' ? ' · 遮盖' : ' · 局部'),
    keywords: '',
  }
  return [...cards.slice(0, index), original, copy, ...cards.slice(index + 1)]
}
