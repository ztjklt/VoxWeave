// Non-serializable, local to one listening surface. Remember only drawing
// ids, never draft text. A discarded turn cannot affect the permanent map.
const sessions = new WeakMap()
export function sketchMemory(channel) {
  if (sessions.has(channel)) return sessions.get(channel)
  const times = new Map()
  function remember(picture, now) {
    if (!picture || picture === 'verse') return
    times.delete(picture)
    times.set(picture, now)
    if (times.size > 5) times.delete(times.keys().next().value)
  }
  function recent(now) {
    for (const [key, time] of times) if (now - time > 60000 || now < time) times.delete(key)
    return [...times.keys()].reverse()
  }
  // At finalization only the drawing's clock crosses the camera move.
  // A new noun, a late arrival or a different channel always starts fresh.
  let previous
  function release(picture, start, end) {
    previous = { picture, start, end }
  }
  function resume(picture, now) {
    if (!picture || previous?.picture !== picture || now < previous.end || now - previous.end > 550) return 0
    const age = (now - previous.start) / 1000
    previous = undefined
    return Math.max(0, age)
  }
  const state = { remember, recent, release, resume }
  sessions.set(channel, state)
  return state
}
