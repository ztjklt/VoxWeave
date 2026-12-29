import { illustrateRows, spokenQuestion } from './album.js'
import { speakerFeeling } from './feelings.js'
import { directWorkflow } from './workflow.js'
import { directSpeech } from './director.js'
import { describeChange, isSubject } from './partScore.js'

// Project a performance only from text that survived the public graph. Never
// read the presenter's transcript, notes, private deck or the previous graph.
// Rebuilding from retained facts also removes a corrected / withdrawn value.
export function stagePerformances(graph, order = [], directions, revised) {
  if (!graph.narrated || !['talk', 'auto'].includes(graph.sceneMode) || graph.bridge) return
  const rank = new Map(order.map((id, index) => [id, index]))
  const publicItems = graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items))
  const entries = publicItems
    .filter((p) => p.text)
    .sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity))
  const blocked = (p) =>
    p.private || p.withdrawn || p.draft || p.provisional || p.speakerReview ||
    p.mark ||
    p.formula ||
    p.variable ||
    p.poster ||
    (p.image && !p.autoPhoto) ||
    p.role === 'question' ||
    p.generated
  const rows = entries.map((p) => ({
    id: p.id,
    text: p.detail?.includes(p.text) ? p.detail : p.text,
    private: !!blocked(p),
  }))
  const primary = directSpeech(rows)
  const claimed = new Set(primary.map((s) => s.id))
  // Software and media nouns are often mentioned inside an aside. Restrict
  // the additional object pass to the words chosen for public display.
  const tools = directWorkflow(
    rows.map((row, i) => ({
      ...row,
      text: entries[i].text,
      private: row.private || claimed.has(row.id),
    })),
  )
  // Preserve the speaker's actual wording. A drawing can carry an aside
  // without losing its identity. A pure reaction gets its own map position.
  const feelings = new Map()
  const shots = [...primary, ...tools]
  const occupied = new Set(shots.map((s) => s.id))
  if (graph.speakerReactions ?? graph.reactions !== false)
    for (const row of rows) {
      if (row.private) continue
      const hit = speakerFeeling(row.text, directions?.get(row.id))
      if (!hit) continue
      const { mood, word } = hit
      feelings.set(row.id, { mood, word })
      if (!occupied.has(row.id))
        shots.push({
          id: row.id,
          owner: row.id,
          kind: 'aside',
          label: word,
          action: 'introduce',
          accent: word,
          items: [],
        })
    }
  if (!graph.theme || graph.theme === 'ink') illustrateRows(entries, rows, shots, feelings, directions)
  // A spoken excerpt with no visual subject gets a landscape quotation.
  // Keep it out of named branches, annotations and non-verbatim notes.
  if (graph.engineVersion === 2 && graph.theme === 'ink') {
    const occupied = new Set(shots.flatMap((s) => [s.id, s.owner]))
    let ordinal = 0
    for (const branch of graph.branches) {
      if (!/^片段\s*\d+$/u.test(branch.label)) continue
      for (const group of branch.groups)
        for (const p of group.items) {
          if (
            group.label ||
            occupied.has(p.id) ||
            blocked(p) ||
            p.private ||
            p.speakerReview ||
            p.provisional ||
            p.withdrawn ||
            p.draft ||
            p.image ||
            p.hasNotes ||
            p.listPart ||
            p.ordinal ||
            p.role !== 'claim' ||
            !p.text ||
            p.text.length < 6 ||
            p.text.length > 44 ||
            spokenQuestion(p.text) ||
            speakerFeeling(p.detail || p.text) ||
            /不公开|保密|撤回|不展示|不上屏|待核|改口|说错|更正|收回|私下|验证码|[?？]/u.test(
              p.detail || p.text,
            )
          )
            continue
          shots.push({
            id: p.id,
            owner: p.id,
            kind: 'spread',
            label: '',
            word: '',
            accent: '',
            picture: 'verse',
            action: 'introduce',
            items: [],
            variant: ordinal % 2 ? 'pond' : 'ridge',
            artSide: Math.floor(ordinal++ / 2) % 2 ? 'left' : 'right',
          })
        }
    }
  }
  const deskShots = new Set(tools)
  const parts = new Map(entries.map((p) => [p.id, p]))
  const targets = new Map()
  const owners = new Map()
  let correction
  for (const shot of shots) {
    const origin = parts.get(shot.owner),
      current = parts.get(shot.id)
    if (!origin || !current || blocked(origin) || blocked(current)) continue
    // A specific object owns the drawing throughout the passage. The other
    // source nodes keep their public wording and can still be selected.
    const last = owners.get(shot.owner)
    const changes = describeChange(shot, last)
    if (revised?.has(shot.id) && shot.id === graph.activeId && isSubject(shot)) {
      correction = {
        id: shot.id,
        owner: shot.owner,
        action: 'revise',
        phrase: current.text,
        accent: shot.accent,
        changed: changes.changed,
        relabelled: changes.relabelled,
        inspectIndex: null,
        lookup: '',
      }
    }
    owners.set(shot.owner, {
      ...shot,
      ...changes,
      phrase: current.text,
      ...(feelings.has(shot.id) && { feeling: feelings.get(shot.id) }),
      ...(deskShots.has(shot) && {
        steps: (last?.steps || 0) + (shot.action === 'expand' ? 1 : 0),
        previousSteps: last?.steps || 0,
      }),
      source: origin.text,
      ...(last && {
        priorCount: last.items.length,
        priorMain: last.main === shot.main ? last.main : null,
        priorFlip: last.flip || 0,
      }),
    })
    targets.set(shot.id, shot.owner)
  }
  if (!owners.size) return
  // Rebuild the complete object in its original public order, then highlight
  // the edited row. The new evidence may have arrived after later rows. No
  // old statement, private record or prior graph is needed to recover them.
  if (correction) {
    const complete = owners.get(correction.owner)
    owners.set(correction.owner, {
      ...complete, ...correction,
      priorCount: complete.items.length,
      priorMain: complete.main || null,
      priorFlip: complete.flip || 0,
      priorSeparated: !!complete.separated,
    })
  }
  graph.branches = graph.branches.map((b) => ({
    ...b,
    groups: b.groups.map((g) => ({
      ...g,
      items: g.items.map((p) =>
        owners.has(p.id)
          ? { ...p, performance: owners.get(p.id) }
          : targets.has(p.id)
            ? { ...p, actorId: targets.get(p.id), ...(feelings.has(p.id) && { feeling: feelings.get(p.id) }) }
            : p,
      ),
    })),
  }))
  if (targets.has(graph.activeId)) {
    const target = targets.get(graph.activeId)
    if (target !== graph.activeId) graph.activeId = target
  }
  alignExcerpts(graph)
}

// A preview may wake an existing object or reserve space. It never contributes
// a value, changes a branch, creates an image request or enters an archive.
export function previewIntent(kind, previous, next) {
  if (
    !next ||
    !previous ||
    /撤回|暂不|不必|先不|不要|不公开|保密|可能|也许|如果|说错|不是|不对|[?？]/u.test(next)
  )
    return ''
  let i = 0
  while (i < next.length && next[i] === previous[i]) i++
  const stable = next.slice(Math.max(0, i - 28), i)
  if (
    kind === 'receipt' &&
    /第一笔|第二笔|第三笔|另一笔|两笔|第[123]笔|明细|\d+(?:\.\d+)?[元块]/u.test(stable)
  )
    return 'expand'
  if (kind === 'print' && /底色|线稿|图层|色块|分开|分层|背面/u.test(stable)) return 'expand'
  if (kind === 'software' && /展开|安装|插件|添加|接入|导入|打开|创建/u.test(stable)) return 'expand'
  if (kind === 'document' && /翻页|下一页|翻开|下一章|展开|打开/u.test(stable)) return 'expand'
  if (kind === 'media' && /回放|播放|剪辑|时间轴|预览|暂停|快进/u.test(stable)) return 'inspect'
  if (kind === 'idea' && /比如|但是|举个例子|对比|原因/u.test(stable)) return 'expand'
  if (/查账|核对|查找|搜不到|搜索|看细节|放大|细看|对账|查一?下/u.test(stable)) return 'inspect'
  return ''
}

// In a live excerpt, every few utterances normally start a numbered chapter.
// Keep a continuous object and its annotations together across such breaks.
// Structured topics, named groups and any directed relations remain untouched.
function alignExcerpts(graph) {
  if (graph.links?.length || graph.connections?.length || graph.affinities?.length) return
  const plain = graph.branches.filter(
    (b) =>
      /^片段\s*\d+$/u.test(b.label) &&
      b.groups.length === 1 &&
      !b.groups[0].label &&
      !b.collection &&
      !b.core,
  )
  const destination = new Map(),
    buckets = new Map()
  for (const b of plain) {
    buckets.set(b.id, [])
    for (const p of b.groups[0].items) if (p.performance) destination.set(p.id, b.id)
  }
  if (!destination.size) return
  // Preserve a selected navigation target, even when the only source item
  // in its chapter could otherwise travel to an earlier subject.
  if (plain.some((b) => b.id === graph.activeId || b.groups[0].id === graph.activeId)) return
  for (const b of plain) {
    for (const p of b.groups[0].items) {
      const target = destination.get(p.actorId)
      buckets.get(target || b.id).push(p)
    }
  }
  graph.branches = graph.branches.flatMap((b) => {
    const items = buckets.get(b.id)
    if (!items) return [b]
    if (!items.length) return []
    const lead = items.find((p) => p.performance)
    const key = lead && items.every((p) => p === lead || p.actorId === lead.id) && lead.performance.label
    return [{ ...b, ...(key && { subjectTitle: key }), groups: [{ ...b.groups[0], items }] }]
  })
}
