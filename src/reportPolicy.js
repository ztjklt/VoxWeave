import { projectionPolicy } from './stageRelations.js'
import { hiddenSpeech } from './speechRelations.js'
import { explicitRemoval, withholdScreen } from './withdrawal.js'

const { safe } = projectionPolicy({ outline: [] })

// This guard is shared by the report preview and the final model boundary.
// Generic speaker numbers are labels, never a reason to transmit a pending row.
export function reportText(text) {
  return typeof text === 'string' && !!text.trim() && !hiddenSpeech(text) &&
    !explicitRemoval.test(text.trim()) && !/(?:https?|javascript|data|file):|[<>\p{Cf}]/iu.test(text) &&
    (safe(text) || /^(?:原文)?(?:记录|片段|发言人)\s*\d{1,4}$/u.test(text))
}

function pending(row) {
  return !row || row.private || withholdScreen(row.heard) || row.visibility === 'private' || row.hidden || row.unverified || row.review ||
    row.withdrawn || row.partial || row.final === false ||
    row.draft || row.provisional || row.speakerReview || row.gapReview || row.captionCheck || row.checking
}

export function reportPending(row) {
  return !!(pending(row) || row.repair)
}

// An ASR self-correction can supply a local replacement when the speaker
// keeps such turns. Its raw text is still ineligible for model requests.
export function pendingProjection(row, cleanTurns) {
  return !!(pending(row) || (row.repair && (cleanTurns || row.repair.selfCorrection !== true ||
    row.repair.falseStart)))
}
