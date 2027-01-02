import { isPrivate } from '../src/meetingGraph.js'
import { glossary, publicHints } from '../src/terms.js'
import { explicitRemoval } from '../src/withdrawal.js'
import { buildAsrContext, reviewContext } from './asrContext.js'
import { privateTurn } from './topicEvents.js'

// A spelling substitution must not erase a restriction present in the
// original reading. Reuse the presenter's and the service's existing rules.
export const restrictedReading = text => !!text && (privateTurn(text) || isPrivate(text))

export function speechHints(hints) {
  // Check the whole entry, including aliases, before budget selection.
  // Keep delimiters so two neighbouring approved terms cannot fuse.
  return publicHints(hints).replace(/[^,，、;；\r\n]+/gu, entry =>
    restrictedReading(entry) || explicitRemoval.test(entry.trim()) ? '' : entry)
}

// A queued request can lose context but cannot acquire information that
// arrived after the audio. Intersect on every update, even change-and-undo.
export function retainedPrompt(prior, next, local = false) {
  if (prior.prompt === next.prompt) return prior
  const terms = prior.terms.filter(term => next.terms.includes(term))
  const approved = new Set(reviewContext(next).recent.map(row => row.text))
  const rows = reviewContext(prior).recent
  const recent = rows.filter(row => approved.has(row.text))
  if (local && terms.length === prior.terms.length && recent.length === rows.length) return prior
  // An extracted heading may contain punctuation that would create new
  // vocabulary entries if interpreted as a comma-separated alias list.
  const hints = terms.filter(term => !/[,，、;；\r\n=＝]/u.test(term)).join(',')
  const kept = buildAsrContext({ hints, recent }, { local })
  // A smaller list must not promote a formerly over-budget extracted term.
  return kept.terms.every(term => terms.includes(term)) ? kept : buildAsrContext({ hints }, { local })
}

export const vocabularyBook = ({ hints, custom }) => glossary([hints, custom].filter(Boolean).join(','))

const lostAlias = (next, word, spelling) => next.names.has(word) || next.aliases.get(word) !== spelling

export function lostVocabulary(prior, next) {
  for (const name of prior.names) if (!next.names.has(name)) return true
  for (const [word, spelling] of prior.aliases)
    if (spelling && !prior.names.has(word) && lostAlias(next, word, spelling)) return true
  return false
}

// Only an in-flight turn that actually used a local substitution needs to
// revisit it. Keep the decoder's commit snapshot immutable. A separate copy
// preserves the original matching rules, including protected longer names.
export function narrowAliases(turn, next) {
  const book = turn.allowedAliases ??= vocabularyBook(turn.vocabulary)
  for (const [word, spelling] of book.aliases) {
    if (lostAlias(next, word, spelling)) book.aliases.set(word, null)
  }
}
