import { group2, groupProviders } from './modelGroup.js'

// Versions are public counters, unrelated to a key, its suffix, or its owner.
// The local backend authenticates callers separately. A version only prevents
// a grant prepared for an older configuration from following a replacement.
export const accountProviders = ['aliyun', 'deepseek', 'openai', 'gemini']
export const accountHeader = 'x-zhiyu-account-version'
export const accountChanged = '服务账号已变更，请重新确认本场授权。已发送的内容无法撤回，仍可能计费。'

export function requestAccounts(action, input = {}) {
  if (['research-access', 'enrichment', 'prepare-outline', 'photo-intent', 'photo-review',
    'architecture', 'relations', 'analyze-topics'].includes(action)) {
    if (action === 'research-access' && input.action === 'revoke') return []
    return input.provider === group2 ? groupProviders : ['deepseek']
  }
  if (action === 'asset-review') return ['gemini']
  if (!['outline', 'transcript', 'cover', 'minutes', 'prepare', 'stage-keys', 'formula-review'].includes(action)) return []
  if (input.provider === group2) return groupProviders
  return accountProviders.includes(input.provider) ? [input.provider] : []
}

export function decodeAccountVersion(value) {
  if (typeof value !== 'string' || !/^[0-9a-f-]{36}(?:\.\d{1,12}){4}$/u.test(value)) return null
  const [server, ...revisions] = value.split('.')
  return { server, ...Object.fromEntries(accountProviders.map((p, i) => [p, Number(revisions[i])])) }
}

export function changedAccounts(before, after) {
  if (before?.server !== after?.server) return accountProviders
  return accountProviders.filter(p => before?.[p] !== after?.[p])
}

export function createAccountScope() {
  let token, state
  const listeners = new Set()
  const paused = new Set()
  function observe(value) {
    const next = decodeAccountVersion(value)
    if (!next || value === token) return
    // A slower status check from before the switch must not undo it.
    if (state?.server === next.server && accountProviders.some(p => next[p] < state[p])) return
    const changed = state && changedAccounts(state, next)
    token = value
    state = next
    if (changed?.length) for (const notify of [...listeners]) notify(changed)
  }
  function listen(fn) {
    listeners.add(fn)
    return () => listeners.delete(fn)
  }
  function capture(providers) {
    const initial = state
    const valid = () => !providers.some(p => paused.has(p)) &&
      (initial ? !changedAccounts(initial, state).some(p => providers.includes(p)) :
        !providers.some(p => state?.[p]))
    if (!valid()) throw Error(accountChanged)
    return { token, valid }
  }
  return {
    observe, listen, capture,
    identity: providers => state && providers.length
      ? [state.server, ...providers.map(p => state[p])].join('.') : '',
    pause: providers => providers.forEach(p => paused.add(p)),
    paused: provider => paused.has(provider),
    confirm: () => paused.clear(),
  }
}

export const accountScope = createAccountScope()

// Inventory is metadata only. Never prepare unrelated providers merely
// because an older Keychain entry exists. A group has explicit members.
export function stageProviders(status, choices) {
  if (!status?.keyPreparation) return []
  const ids = new Set(choices.flatMap(id => id === group2 ? groupProviders : [id]))
  return accountProviders.filter(id => ids.has(id) && status.credentials?.[id]?.enabled &&
    status.credentials[id].source === 'keychain')
}

export function liveKeyPlan(status, speech, writer, fill, animation) {
  const planner = speech && speech !== 'local' && (status?.asrAI || (animation && status?.animationAI)) &&
    ['deepseek', 'gemini', 'openai'].find(p => status?.[p])
  const ids = stageProviders(status, [speech, writer, fill?.grant?.provider, fill?.photos && 'deepseek', planner])
  return { ids, waiting: ids.some(p => status.credentials[p].deferred) }
}
