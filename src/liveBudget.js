// Per-open live session. A reservation is consumed before dispatch, even if the
// call fails. There is no token/price conversion and no shared credential count.
export const liveLimits = [0, 25, 60, 120, 200]
export const liveKinds = ['outline', 'repair', 'architecture', 'relations']

export function liveBudget(limit = 0) {
  return { limit: liveLimits.includes(limit) ? limit : 0, paused: false,
    counts: { outline: 0, repair: 0, architecture: 0, relations: 0 } }
}

export function usedLive(budget) {
  return liveKinds.reduce((total, key) => total + (budget?.counts?.[key] || 0), 0)
}

export function pausedBudget(value) {
  if (value === undefined) return undefined
  const saved = liveBudget(value?.limit)
  saved.paused = true
  if (!liveLimits.includes(value?.limit) ||
      liveKinds.some(key => !Number.isSafeInteger(value?.counts?.[key]) || value.counts[key] < 0 || value.counts[key] > 1e6)) {
    // A corrupt or unknown counter cannot grant more calls.
    return { ...saved, invalid: true }
  }
  for (const key of liveKinds) saved.counts[key] = value.counts[key]
  if (value.invalid || (saved.limit && usedLive(saved) > saved.limit)) saved.invalid = true
  if (value.needsLimit !== undefined) {
    if (value.needsLimit === true && !saved.limit && !usedLive(saved) && !value.earlierUnknown)
      saved.needsLimit = true
    else saved.invalid = true
  }
  if (value.earlierUnknown === true) {
    if (!saved.limit) saved.invalid = true
    else saved.earlierUnknown = true
  }
  return saved
}

// Some versions kept the transcript but did not store or round-trip
// counters. Missing history never signifies an unlimited allowance.
export function reopenedBudget(value) {
  return value === undefined ? { ...liveBudget(), paused: true, needsLimit: true } : pausedBudget(value)
}

// A version is an earlier point in this same canvas. Only a later ledger
// which accounts for every known attempt can replace it. A downgrade or
// divergent counters leave the trace readable but never reopen a paid lane.
export function versionBudget(version, working) {
  const prior = pausedBudget(version)
  const current = pausedBudget(working)
  if (!prior || (prior.needsLimit && !prior.invalid)) return current || prior
  if (current && !prior.invalid && !current.needsLimit && current.limit === prior.limit &&
      current.earlierUnknown === prior.earlierUnknown &&
      liveKinds.every(key => current.counts[key] >= prior.counts[key])) return current
  const known = usedLive(current) > usedLive(prior) ? current : prior
  return { ...known, invalid: true }
}

// Only a missing ledger can start a new, explicitly finite allowance.
// A known, damaged or exhausted ledger must not be reset this way.
export function startRestoredBudget(budget, limit) {
  if (!budget?.paused || !budget.needsLimit || !limit || !liveLimits.includes(limit)) return
  const saved = pausedBudget(budget)
  if (!saved.needsLimit || saved.invalid) return
  return { ...liveBudget(limit), earlierUnknown: true }
}

export function liveAvailability(budget) {
  const used = usedLive(budget)
  const remaining = budget?.needsLimit ? 0 : budget?.limit ? Math.max(0, budget.limit - used) : Infinity
  return { used, remaining, warning: remaining > 0 && remaining <= 5,
    blocked: !!budget?.invalid || !!budget?.paused || remaining === 0 }
}

export function reserveLive(budget, key) {
  if (!budget || !liveKinds.includes(key) || liveAvailability(budget).blocked) return null
  return { ...budget, counts: { ...budget.counts, [key]: budget.counts[key] + 1 } }
}
