import { hasQuickGrant, releaseRecommendations } from './presentationGrant.js'
import { presentationHints } from './presentationMaterials.js'
import { accountScope, requestAccounts } from './accountScope.js'

// A canvas can retain local history and saved manual choices. Do not activate
// a previous session's bulk permission, including via its computed hint string.
export function reopenMaterials(desk, session) {
  const doc = desk?.presentation
  const released = hasQuickGrant(doc)
  if (!session.id || (!doc && session.manualHints == null)) return { desk }
  const fresh = releaseRecommendations(doc)
  const manual = session.manualHints ?? (doc ? '' : session.hints ?? '')
  return {
    desk: fresh !== doc ? { ...desk, presentation: fresh } : desk,
    released,
    hints: fresh && !desk.presentationOff ? presentationHints(fresh, manual) : manual,
    manualHints: manual,
  }
}

export function writingScope(session, source, token) {
  return { id: session.id, writer: session.writer, source, token, hints: session.hints,
    account: accountScope.identity(requestAccounts('outline', { provider: session.writer })),
    needsReview: session.needsReview, summaryReview: session.summaryReview }
}

export function scopeIsCurrent(scope, session, source, token) {
  if (!session) return false
  const now = writingScope(session, source, token)
  return Object.keys(now).every(key => scope[key] === now[key])
}
