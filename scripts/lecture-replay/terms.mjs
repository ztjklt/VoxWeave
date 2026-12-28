import { glossary } from '../../src/terms.js'

// A spelling approved for this talk. Keep the original speaker track,
// source timestamps, raw recognition in the private transcript and IDs.
export const lectureTerms = '河涌=河冲/合冲'
const { correct } = glossary(lectureTerms)

export function withLectureTerms({ event, ...row }) {
  const adjusted = { ...event }
  if (event.partial) adjusted.partial = correct(event.partial)
  if (event.final) {
    adjusted.final = correct(event.final)
    if (adjusted.final !== event.final) adjusted.heard = event.heard || event.final
  }
  return { ...row, event: adjusted }
}

export function publicRevision(row) {
  const graph = structuredClone(row.graph)
  for (const branch of graph.branches) {
    if (branch.label !== '滨海湿地案例') continue
    for (const group of branch.groups) {
      group.label = correct(group.label)
      for (const point of group.items) {
        point.text = correct(point.text)
        if (point.detail) point.detail = correct(point.detail)
      }
    }
  }
  return { ...row, graph }
}
