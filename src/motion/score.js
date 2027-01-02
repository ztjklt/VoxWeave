import { contextGuards, artWithheld } from '../pen/intent.js'
import { illustrateRows, liveSourceSafe, mentionsPicture, spokenQuestion } from './album.js'
import { inspectingBill, receipt } from '../engine/receiptWords.js'
import { commentary, compactSpeech, deniedMotion, repeatKey, restrictedSpeech, unavailable } from './utterance.js'
import { reserveText } from '../illustrationLexicon.js'
import { avoidSubstitute } from '../sourceMedia.js'
import { disputed, unreliable } from '../statementChecks.js'
import { speakerFeeling } from './feelings.js'
import { directWorkflow } from './workflow.js'
import { directSpeech, subjectPreview } from './director.js'
import { recordGestureBlocked } from './recordGesture.js'
import { describeChange, isSubject } from './partScore.js'
import { measurePair } from './measurePair.js'
import { topicFragment } from '../topicBoundary.js'
import { namingFragment } from '../namingOrigin.js'

function invalidSource({ detail, text }) {
  if (!detail) return false
  if (restrictedSpeech(detail)) return true
  if (detail.includes(text)) return false
  return commentary(detail, true) || deniedMotion(detail) || disputed.test(detail) ||
    unreliable.test(detail) || spokenQuestion(detail) || reserveText(detail)
}

const blocked = (p) =>
  // A noun inside an unconfirmed name is not the object being shown.
  // Keep the original words available to the name plate and its editor.
  namingFragment(p.text) ||
  artWithheld(p) || unavailable(p) ||
  invalidSource(p) || avoidSubstitute(p.text) || avoidSubstitute(p.detail) ||
  p.mark ||
  p.formula ||
  p.variable ||
  p.poster ||
  (p.image && !p.autoPhoto) ||
  p.role === 'question' ||
  p.generated

// A detail or heading can be revised while the excerpt and id stay the same.
// Recheck the producer's public conditions when retaining a text performance.
export function quotationEligible(branch, group, p) {
  if (!/^片段\s*\d+$/u.test(branch.label) || group.label || blocked(p) || p.allowArt === false) return false
  const context = p.detail || p.text
  return !commentary(context) && !deniedMotion(context) && !reserveText(context) &&
    !unreliable.test(context) && !p.image && !p.hasNotes && !p.listPart && !p.ordinal &&
    p.role === 'claim' && !!p.text && p.text.length >= 6 && p.text.length <= 44 &&
    !mentionsPicture(p.text) && !spokenQuestion(p.text) && !speakerFeeling(context) &&
    !/不公开|保密|撤回|不展示|不上屏|待核|改口|说错|更正|收回|私下|验证码|[?？]/u.test(context)
}

// A locative fragment can justify leaving the camera alone. It cannot
// operate on a receipt or supply a link for a later amount. Keep only
// public IDs for this projection, outside the graph and its saved copies.
const stills = new WeakMap()
const recordMiss = /^(?:以往|往日|历史|之前|过去|先前)的?(?:记录|流水)(?:里面?|中|内)(?:还是?|也|都|一直|仍然)?[查搜找]不到[。.!]?$/u
export function receiptStill(graph) {
  const cue = stills.get(graph)
  if (cue && graph.activeId === cue.point) return cue.owner
}

function checkStill(graph, entries, rows, primary, guards, sameReceiptRun) {
  const point = rows.at(-1)
  if (!sameReceiptRun || rows.length < 3 || point.id !== graph.activeId ||
      !recordMiss.test(compactSpeech(point.text))) return
  const first = rows.at(-3), prior = rows.at(-2)
  const shot = primary.at(-1)
  if (shot?.kind !== 'receipt' || shot.owner !== first.id || shot.id !== prior.id ||
      shot.action !== 'inspect' || shot.lookup || !shot.main || shot.items.length ||
      primary.some(s => s.kind === 'receipt' && s.owner !== first.id) ||
      inspectingBill(compactSpeech(prior.text)) !== shot.label ||
      first.text.match(new RegExp(receipt, 'gu'))?.length !== 1) return
  for (const p of entries.slice(-3)) {
    if (guards.has(p.id) || blocked(p) || p.role !== 'claim' || p.manual || p.image || p.artSlot || p.hasNotes ||
        (p.detail && !p.detail.includes(p.text))) return
  }
  if (sameReceiptRun(first, prior, first.id) && sameReceiptRun(prior, point, first.id))
    stills.set(graph, { point: point.id, owner: first.id })
}

// Project a performance only from text that survived the public graph. Never
// read the presenter's transcript, notes, private deck or the previous graph.
// Rebuilding from retained facts also removes a corrected / withdrawn value.
export function stagePerformances(graph, order = [], directions, revised, sameReceiptRun, names, lineSpeaker) {
  stills.delete(graph)
  if (!graph.narrated || !['talk', 'auto'].includes(graph.sceneMode) || graph.bridge) return
  const rank = new Map(order.map((id, index) => [id, index]))
  const publicItems = graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items))
  const entries = publicItems
    .filter((p) => p.text)
    .sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity))
  const guards = contextGuards(entries)
  const rows = entries.map((p) => ({
    id: p.id,
    text: typeof p.detail === 'string' && p.detail.includes(p.text) ? p.detail : p.text,
    excerpt: p.text,
    private: !!blocked(p),
    ...((guards.has(p.id) || revised?.has(p.id) || recordGestureBlocked(p, !sameReceiptRun) ||
      (p.detail && (typeof p.detail !== 'string' || !p.detail.includes(p.text)))) &&
      { noRecordGesture: true }),
    ...(names?.get(p.id)?.text === p.text && { receiptNames: names.get(p.id).names }),
  }))
  const quiet = new Set()
  const primary = directSpeech(rows, quiet, sameReceiptRun, lineSpeaker)
  const claimed = new Set(primary.map((s) => s.id))
  // Software and media nouns are often mentioned inside an aside. Restrict
  // the additional object pass to the words chosen for public display.
  const tools = directWorkflow(
    rows.filter(row => !quiet.has(row.id)).map(row => ({
      id: row.id,
      text: row.excerpt,
      context: row.text !== row.excerpt ? row.text : undefined,
      private: row.private || claimed.has(row.id),
    })),
  )
  // Preserve the speaker's actual wording. A drawing can carry an aside
  // without losing its identity. A pure reaction gets its own map position.
  const feelings = new Map()
  const shots = [...primary, ...tools]
  const occupied = new Set(shots.map((s) => s.id))
  // Screened replays may forbid cached reactions while allowing a fresh
  // literal feeling from the exact public words. Never infer a joke from it.
  if (graph.speakerReactions ?? (graph.reactions !== false))
    for (const row of rows) {
      if (row.private || guards.has(row.id) || quiet.has(row.id) || commentary(row.text)) continue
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
  if (!graph.theme || graph.theme === 'ink') {
    const available = rows.map(row => quiet.has(row.id) ? { ...row, private:true } : row)
    illustrateRows(entries, available, shots, feelings, directions, graph.engineVersion === 2)
  }
  // A spoken excerpt with no visual subject gets a landscape quotation.
  // Keep it out of named branches, annotations and non-verbatim notes.
  if (graph.engineVersion === 2 && graph.theme === 'ink') {
    const occupied = new Set(shots.flatMap((s) => [s.id, s.owner]))
    let ordinal = 0
    for (const branch of graph.branches) {
      for (const group of branch.groups)
        for (const p of group.items) {
          if (occupied.has(p.id) || quiet.has(p.id) || !quotationEligible(branch, group, p))
            continue
          shots.push({
            id: p.id,
            owner: p.id,
            kind: 'spread',
            label: '',
            word: '',
            accent: '',
            picture: 'verse',
            quotation: true,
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
      // The painter already renders this lead as a spread. Expose that
      // same shape to the compact map instead of discarding its drawing.
      // A later control step still uses the workbench and its original id.
      ...(deskShots.has(shot) && shot.picture && shot.picture !== 'verse' &&
        shot.id === shot.owner && shot.action === 'introduce' &&
        { kind: 'spread', label: shot.word, accent: shot.word }),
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
  // In-place reprojection must also remove a formerly generated picture
  // when a correction, privacy veto or a repeated subject now leaves type.
  // Leave authored assets, controls and the speaker's text intact.
  // An old lookup may already have been followed by another action. Its
  // links still belong to this generated receipt until rebuilt below.
  const priorReceipts = new Set()
  for (const p of publicItems) {
    const s = p.performance
    if (s?.kind === 'receipt' && !s.manual && !s.picture && s.owner === p.id &&
        s.id != null && s.id !== p.id && typeof s.source === 'string' && typeof s.phrase === 'string')
      priorReceipts.add(p.id)
  }
  const previousArt = (p) => {
    const s = p.performance
    if (s?.kind === 'receipt' && priorReceipts.has(p.id)) return true
    return s?.kind === 'spread' && s.picture && s.picture !== 'verse' &&
      s.id === p.id && s.owner === p.id && s.action === 'introduce' &&
      typeof s.source === 'string' && typeof s.phrase === 'string'
  }
  // Context also crosses excerpts without any directed shot. Publish the
  // veto in that case, and clear old flags if the public source changed.
  const directed = owners.size || publicItems.some(previousArt)
  if (!directed && !guards.size && !publicItems.some(p => p.paperSober || p.paperProof)) return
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
    ...(/^片段\s*\d+$/u.test(b.label) && b.subjectTitle && b.groups.length === 1 && !b.groups[0].label &&
      b.groups[0].items.some(p => previousArt(p) && p.performance.label === b.subjectTitle) &&
      { subjectTitle: undefined }),
    groups: b.groups.map((g) => ({
      ...g,
      items: g.items.map((p) => {
        if (p.paperSober || p.paperProof) {
          p = { ...p }
          delete p.paperSober
          delete p.paperProof
        }
        if (guards.has(p.id)) p = { ...p, ...guards.get(p.id) }
        // A removed inspection can leave its old actor on a newly
        // independent quote or on a row that is no longer public.
        if (priorReceipts.has(p.actorId) && targets.get(p.id) !== p.actorId) {
          p = { ...p }
          delete p.actorId
        }
        if (owners.has(p.id)) return { ...p, performance: owners.get(p.id) }
        if (previousArt(p) || (p.performance?.quotation && p.performance.owner === p.id &&
            owners.get(targets.get(p.id))?.kind === 'receipt')) {
          p = { ...p }
          delete p.performance
        }
        return targets.has(p.id)
          ? { ...p, actorId: targets.get(p.id), ...(feelings.has(p.id) && { feeling: feelings.get(p.id) }) }
          : p
      }),
    })),
  }))
  if (targets.has(graph.activeId)) {
    const target = targets.get(graph.activeId)
    if (target !== graph.activeId) graph.activeId = target
  }
  if (!targets.has(graph.activeId) || owners.get(graph.activeId)?.quotation)
    checkStill(graph, entries, rows, primary, guards, sameReceiptRun)
  if (directed) alignExcerpts(graph)
}

// A preview may wake an existing object or reserve space. It never contributes
// a value, changes a branch, creates an image request or enters an archive.
export function previewIntent(kind, previous, next, currentPhrase) {
  if (
    !next ||
    !previous ||
    !liveSourceSafe(next) || !liveSourceSafe(previous) ||
    (currentPhrase && repeatKey(currentPhrase).startsWith(repeatKey(next))) ||
    deniedMotion(next) || deniedMotion(previous) ||
    /撤回|暂不|不必|先不|不要|不公开|保密|可能|也许|如果|说错|不是|不对|[?？]/u.test(next)
  )
    return ''
  let i = 0
  while (i < next.length && next[i] === previous[i]) i++
  const stable = next.slice(Math.max(0, i - 28), i)
  if (kind === 'receipt' || kind === 'print' || kind === 'idea')
    return subjectPreview(kind, stable, next)
  if (kind === 'software' && /展开|安装|插件|添加|接入|导入|打开|创建/u.test(stable)) return 'expand'
  if (kind === 'document' && /翻页|下一页|翻开|下一章|展开|打开/u.test(stable)) return 'expand'
  if (kind === 'media' && /回放|播放|剪辑|时间轴|预览|暂停|快进/u.test(stable)) return 'inspect'
  if (['software', 'media', 'document'].includes(kind) && /核对|查找|搜索|看细节|放大|细看/u.test(stable))
    return 'inspect'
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
    // An illustration may match one member of a pair or just part of
    // its noun. Neither member is the heading for both. Let the tab keep
    // its original number even after the layout releases the illustration.
    const singleSubject = lead && items.every((p) => p === lead || p.actorId === lead.id)
    const key = singleSubject && !(items.length === 1 && measurePair(lead)) && lead.performance.label
    const title = key && topicFragment(key, lead.text) ? undefined : key
    return [{ ...b, ...(title && { subjectTitle: title }), groups: [{ ...b.groups[0], items }] }]
  })
}
