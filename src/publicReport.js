import { publicSession } from './legacyPublication.js'
import { excerptHeading, excerptNumber, excerptOffset, publicImageCredit, publicImageSource } from './publicMap.js'

// The local outline follows the same source checks as a public report.
// Some older excerpts have a display-only serial appended to a speaker
// number. Never expose that combined label to a provider.
export function transcriptTopics(live, hideNames = false) {
  if (live.needsReview || live.summaryReview) return []
  const { visible, hidden, branches, allowed, headingAllowed } =
    publicSession({ ...live, hideNames: live.hideNames || hideNames })
  const offset = excerptOffset(live.outline)
  return branches.flatMap((branch, i) => {
    const byline = excerptNumber(branch.label)
    const refs = live.sources?.[branch.label] || []
    let label = branch.label
    if (hidden && (byline || branch.from)) {
      label = excerptHeading(branch, i, offset)
    } else if (!headingAllowed(branch)) {
      if (!byline) return []
      const name = label.replace(/·\d+$/u, '')
      const confirmed = /^发言人[1-9]$/u.test(name) && name === branch.from && allowed(name) &&
        refs.length > 0 && refs.every((n) => visible[n]?.speaker === name)
      label = confirmed ? name + ' · ' + excerptHeading(branch, i, offset) : excerptHeading(branch, i, offset)
    }
    return [{ label, points: branch.points, text: [label, ...branch.points].join(' · ') }]
  })
}

// Derive exports and AI minutes from the same public facts. Do not copy the
// whole session: reviews, drafts, rejected pictures and utterances belong to
// the presenter's local archive even if the displayed map has no points yet.
export function publicReport(live) {
  const outline = live.outline || []
  const { view, visible: records, blocked, allowed, hidden, title, subtitle, branches: visible, headingAllowed } =
    publicSession(live)
  const rows = [], indices = []
  for (const [i, row] of records.entries()) {
    if (blocked.has(i)) continue
    indices.push(i)
    rows.push({
      text: row.text,
      speaker: row.speaker == null ? undefined : hidden ? '' : row.speaker,
      at: row.at ?? undefined,
    })
  }
  const offset = excerptOffset(outline)
  const branches = []
  if (!live.needsReview && !live.summaryReview) {
    for (const [i, branch] of visible.entries()) {
      const anonymous = hidden && (branch.from || excerptNumber(branch.label))
      if (!anonymous && !headingAllowed(branch)) continue
      branches.push({
        label: anonymous ? excerptHeading(branch, i, offset) : branch.label,
        points: branch.points,
      })
    }
  }
  // Do not fall back to an old outline when all the transcript was withheld.
  if (!records.length) {
    for (const branch of branches)
      rows.push({ text: [branch.label, ...branch.points].join('，'), at: '', speaker: '' })
  }
  const reduced = blocked.size || branches.length !== outline.length ||
    view.fallback.outline !== outline || live.needsReview || live.summaryReview
  const sources = reduced ? [] : [live.cover && { ...live.coverSource, src: live.cover }, ...Object.entries(live.photos || {})
    .filter(([label]) => branches.some(b => b.label === label)).map(([, photo]) => photo)]
    .filter(photo => photo && (!photo.src || publicImageSource(photo.src)))
    .map(photo => publicImageCredit(photo, allowed, true)).filter(Boolean)
  const validGroup = group => Array.isArray(group.children) && group.children.every(i => branches[i]) &&
    (group.ref == null || records[group.ref])
  const structure = reduced ? {} : {
    groups: live.structure?.groups?.filter(g => allowed(g.label) && validGroup(g)),
    links: live.structure?.links?.filter(l => allowed(l.concept) && allowed(l.relation) && validGroup(l)),
  }
  return {
    title, subtitle, rows, indices, outline: branches, structure, sources,
    recorded: !!records.length, omitted: blocked.size, hidden: !!hidden,
  }
}
