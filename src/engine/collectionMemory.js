import { needsSections } from './longSession.js'

// A local ordering hint for large boards. Only structural addresses and a
// comparison key survive. It grants no access and cannot supply a label.
export function orderKey(text) {
  let a = 0x811c9dc5, b = 0x1b873593
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    a = Math.imul(a ^ code, 16777619)
    b = Math.imul(b ^ code, 0x5bd1e995)
  }
  return (a >>> 0).toString(36) + '-' + (b >>> 0).toString(36)
}

const digest = (id, checksum, groups) => orderKey(JSON.stringify([id, checksum, groups]))

export function packCollections(data, snapshot, projection) {
  const graph = projection?.graph
  if (!data.id || projection?.sessionId !== data.id || !graph || projection.failed ||
      projection.architecture || !projection.diagnostics?.subjects?.length || !needsSections(graph)) return
  const subjects = new Set(projection.diagnostics.subjects.map(s => s.id))
  const topics = new Map(data.outline.map(b => [projection.publicIds.get(b.topicId), b.topicId]))
  const groups = []
  for (const b of graph.branches) {
    if (!b.collection || !subjects.has(b.id)) continue
    const members = b.groups.map(g => topics.get(g.id))
    if (members.length < 3 || members.length > 6 || members.some(id => !id)) continue
    // The original structural address can differ from the first visible
    // branch after more sources arrive. Never use an ephemeral v-number.
    const owner = members.findIndex(id => projection.publicIds.get('\0subjects:' + b.label + ':' + id) === b.id)
    if (owner > 0) members.unshift(...members.splice(owner, 1))
    groups.push([orderKey(b.label), ...members])
  }
  if (groups.length) return { groups, digest: digest(data.id, snapshot.checksum, groups) }
}

export function collectionHints(data, snapshot = data.engineV2) {
  const memory = snapshot?.collections
  if (!memory || !data.id || !Array.isArray(memory.groups) ||
      memory.groups.length * 3 > data.outline.length || typeof snapshot.checksum !== 'string') return
  const topics = new Set(data.outline.map(b => b.topicId))
  const result = new Map()
  for (const entry of memory.groups) {
    if (!Array.isArray(entry) || entry.length < 4 || entry.length > 7) return
    const [token, ...ids] = entry
    if (typeof token !== 'string' || !/^[a-z0-9]{1,7}-[a-z0-9]{1,7}$/u.test(token)) return
    for (const id of ids) {
      if (typeof id !== 'string' || !/^t\d{1,9}$/u.test(id) || !topics.has(id) || result.has(id)) return
      result.set(id, token)
    }
  }
  if (memory.digest === digest(data.id, snapshot.checksum, memory.groups)) return result
}

// Only an explicit copy of this same validated archive may carry its order.
// Ordinary reopen never rebinds an id from another session.
export function sameArchiveSource(copy, original) {
  return !!copy.id && !!copy.engineV2 && !copy.needsReview && !original.needsReview &&
    copy.engineV2 === original.engineV2 && copy.records === original.records && copy.outline === original.outline
}

export function rebindCollections(copy, original) {
  const snapshot = copy.engineV2
  if (!sameArchiveSource(copy, original) || !snapshot.collections || !collectionHints(original)) return copy
  const groups = snapshot.collections.groups.map(group => group.slice())
  copy.engineV2 = {
    ...snapshot,
    collections: { groups, digest: digest(copy.id, snapshot.checksum, groups) },
  }
  return copy
}
