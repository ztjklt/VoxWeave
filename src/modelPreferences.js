import { prefKey, routes, usable } from './ai.js'

// This is a preference, never a spending grant. Keep minutes, individual
// toggles and per-session limits intact when switching all three routes.
export const talkModels = Object.freeze({ speech: 'aliyun', writer: 'deepseek', art: 'gemini' })

export function talkModelState(status, active) {
  const missing = Object.values(talkModels).filter(id => !usable(status, id))
  const matches = Object.entries(talkModels).every(([key, id]) => active?.[key] === id)
  return { missing, selected: matches && !missing.length }
}

export function saveModelChoices(changes, status, storage = globalThis.localStorage) {
  const entries = Object.entries(changes)
  if (!entries.length || entries.some(([key, id]) => !Object.hasOwn(routes[key]?.options || {}, id) ||
      (key !== 'minutes' && !usable(status, id)))) throw Error('选用的服务暂不可用，请先配置连接')
  const raw = storage.getItem(prefKey)
  let saved
  try { saved = raw ? JSON.parse(raw) : {} } catch { saved = {} }
  const previous = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}
  storage.setItem(prefKey, JSON.stringify({ ...previous, ...changes }))
}
