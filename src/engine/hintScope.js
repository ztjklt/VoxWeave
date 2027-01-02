import { publicHints } from '../terms.js'

const spelling = value => String(value ?? '').normalize('NFKC').toLowerCase().replace(/[\s\p{Cf}]/gu, '')
function entries(hints) {
  return new Set(publicHints(hints).split(/[,，、;；\r\n=＝/／]+/u).map(spelling).filter(Boolean))
}

// Only retain spellings from this session, never sentences, audio or a
// second source of grants. Explicit selections always come from the desk.
export function createHintScope(initial, priorTerms = []) {
  let active = entries(initial)
  const retired = new Set()
  // A saved desk can contain names whose bulk grant has expired. Do
  // not recover these from the saved transcript on the first refresh.
  for (const term of priorTerms) {
    for (const value of [term.name, term.reading]) {
      const name = spelling(value)
      if (name && !active.has(name)) retired.add(name)
    }
  }
  function update(hints) {
    const next = entries(hints)
    let removed = false
    for (const name of active) {
      if (next.has(name)) continue
      retired.add(name)
      removed = true
    }
    for (const name of next) retired.delete(name)
    active = next
    return removed
  }
  function filter(payload) {
    if (!retired.size || !payload) return payload
    function safe(fragment) {
      const text = typeof fragment === 'string' ? fragment : fragment?.text
      if (typeof text !== 'string') return false
      const key = spelling(text)
      for (const name of retired) if (key.includes(name)) return false
      return true
    }
    // Drop a whole offending fragment. Splicing words could assert a
    // different fact and could itself create a new recognition prompt.
    const next = { ...payload }
    if (Array.isArray(payload.recent)) next.recent = payload.recent.filter(safe)
    if (Array.isArray(payload.outline))
      next.outline = payload.outline.filter(row => safe(row?.label)).map(row =>
        Array.isArray(row?.points) ? { ...row, points: row.points.filter(safe) } : row)
    return next
  }
  return { update, filter }
}
