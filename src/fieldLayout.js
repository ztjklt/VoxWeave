import { elapsedResult } from './elapsedFrame.js'
// World units are shared by the presenter, the audience and the exported map.
// A branch is an island in its own right. The title is document metadata.
import { disownedExcerpt, independentAlternative, separateDenial } from './motion/introContext.js'
import { framedPointWords } from './motion/pointWords.js'
import { pictureNames } from './motion/pictureNames.js'
import { unreliable, disputed, isQuestion } from './statementChecks.js'
import { artWithheld, blankDrawing, contextGuards, seriousPoint, numericPoint } from './pen/intent.js'
import { gestureIsAction, reactionFor } from './visuals.js'
import { conflicts, objectSlot, subjectCandidate } from './pen/naturalSubject.js'
import { roomActivity } from './pen/placeUse.js'
import { namingFragment } from './namingOrigin.js'
import { illustrationCue, inkSetting, livedAside, prefersSubject, presentedWord, unpicturedForeground, literalTopic, spokenStep, spreadDrawing, repeatsAction, sceneFigure } from './pen/library.js'
import { barePrintAction, isSharedMoment } from './pen/momentInSpeech.js'
import { isLiveGesture } from './pen/liveGesture.js'
import { afterGesture, landing, landingEvidence, possibleHandoff, sameOpening } from './pen/gestureArrival.js'
import { sketchablePlate } from './motion/plateInk.js'
import { repeatKey, sameTurnKey, outsideTitles } from './motion/utterance.js'
import { directWorkflow, documentInspection } from './motion/workflow.js'
import { measurePair } from './motion/measurePair.js'
import { seriesFor } from './series.js'
import { nativeTheme } from './visualIdentity.js'
import { canWriteMark, pictureFor, retainedPicture, spokenQuestion } from './motion/album.js'
import { isSubject } from './motion/partScore.js'
import { quotationEligible } from './motion/score.js'
import { backgroundUse, deferStockPrint } from './illustrationLexicon.js'
import { avoidSubstitute } from './sourceMedia.js'
import { objectArt, staticIllustrationLabel } from './fieldIllustrations.js'
import { catalogue, localPrints, plates } from './inkArt.js'
import { panelNameLead, motionPanel, ownedQuotation } from './motionScore.js'
import { excerptNumber } from './publicMap.js'
import { enclose, fitAddition, packTrees } from './fieldPacking.js'
import { routeConnections } from './fieldWires.js'
import { composeTopic, topicTitle } from './fieldComposition.js'
import { stackFieldLists } from './fieldLists.js'
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const glyphs = (s) => Array.from(s || '').reduce((n, c) => n + (/[ -~]/.test(c) ? 0.58 : 1), 0)
const textLines = (s, width) =>
  (s || '').split(/\r?\n/).reduce((rows, line) => rows + Math.max(1, Math.ceil(glyphs(line) / width)), 0)
export { enclose }
export function frameBox(a, b) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }
}
// Only literal, comparable quantities are eligible for automatic data marks.
// Do not assign meaning to IDs, dates, disclaimed values or an unlabelled pair.
const uncertain = (s) =>
  !s ||
  isQuestion(s) ||
  unreliable.test(s) ||
  disputed.test(s) ||
  /[?？]|没有|并非|有误|不到|上限|至少|小于|高于|未达|超过|大于|区间|范围|上下|左右|并不|不是|无法|约|疑似|近似|目标值|预期|预计|计划|不再/.test(
    s,
  )
export function factMark(s = '') {
  if (uncertain(s)) return null
  s = s.normalize('NFKC')
  if (/\d[,，]\d{3}|\d{7}|\.\d{3}|\d+\s*[-~～–—]\s*\d/.test(s)) return null
  const unit = '(分钟|小时|秒|天|公里|元|人|次|%)'
  const pair = s.match(
    new RegExp(
      '(?:^|[^\\d.负+-])(\\d+(?:\\.\\d+)?)\\s*' +
        unit +
        '?\\s*(减少了?到|下降了?到|降到|降至|增加了?到|升至|增至|升到|变成|变为|→|到|至)\\s*(\\d+(?:\\.\\d+)?)\\s*' +
        unit,
    ),
  )
  if (pair && pair[2] && pair[2] !== pair[5]) return null
  if (pair && !/^(到|至)$/.test(pair[3])) {
    const a = Number(pair[1]),
      b = Number(pair[4])
    if (
      !Number.isFinite(a + b) ||
      (pair[5] === '%' && (a > 100 || b > 100)) ||
      Math.max(String(a).length, String(b).length) > 6 ||
      Math.max(a, b) === 0 ||
      (/减|降/.test(pair[3]) && b > a) ||
      (/增|升/.test(pair[3]) && b < a)
    )
      return null
    return { kind: 'pair', a, b, unit: pair[5] }
  }
  const pc = s.match(/(?:^|[^\d.负+\-])(\d+(?:\.\d+)?)\s*%/)
  if (pc && +pc[1] <= 100 && s.split('%').length === 2 && !/涨|降|增|减|利率|波动/.test(s))
    return { kind: 'percent', value: +pc[1] }
  return null
}
// The planner, not the renderer, decides what can be drawn in v2. Reserve the
// same media column for a late illustration and for a text-only fallback.
// Measured bounds are a function of public text, never of image load state.
function measureFormula(item, width) {
  const { variables, values, central, result } = item.formula
  const entries = (variables || [])
    .filter((name) => values && Object.hasOwn(values, name) && values[name] != null)
    .map((name) => name + ' = ' + values[name])
  const bindings = entries.join('　·　')
  const label = item.text || ''
  const lines = (text, size) => textLines(text, Math.floor((width - 60) / (size * 1.12)))
  const body = Math.max(central ? 132 : 108, lines(label, 26) * 38)
  const footer =
    (bindings ? lines(bindings, 21) * 32 + 16 : 0) +
    (result != null ? lines('按公式计算　' + result + (item.formula.unit || ''), 26) * 38 + 16 : 0)
  return {
    ...item,
    label,
    bindings,
    equationHeight: body,
    kind: 'note',
    panel: true,
    w: width,
    h:
      body +
      80 +
      footer +
      (item.image ? 143 : 0) +
      (item.hasNotes ? 65 : 0) +
      (item.detail && item.detail !== label ? 24 + lines(item.detail, 21) * 30 : 0),
    font: clamp(Math.floor((width - 64) / Math.max(1, glyphs(label))), 26, central ? 60 : 47),
  }
}
const replaceablePrint = (p) => p.autoPhoto && localPrints.has(p.image) && !p.poster &&
  !p.artSlot && !p.generated && !p.hasNotes && !p.formula && !p.variable && !p.mark
// A spoken excerpt can drop a final full stop. Keep the underlying record
// intact but don't print the same sentence twice or reserve two rows for it.
// Questions, emphasis, numbers and all other differences remain significant.
export function panelCaption({ text, detail }) {
  if (typeof detail !== 'string' || detail === text) return ''
  if (typeof text === 'string' && text &&
    (detail === text + '。' || text === detail + '。')) return ''
  return detail
}
// When AI is the tool, keep the drawing of the actual work. Reuse
// the same disambiguation as the visible panel. Never free space for
// artwork from a longer, hidden sentence or replace an authored image.
const tasks = new Set(['receipt', 'wallet', 'search', 'captions', 'dialogue', 'workspace', 'program'])
function showTask(item) {
  if (item.image !== plates.ai || item.manual || item.manualPhoto || item.candidate ||
      item.approved || item.visuallyChecked || item.author || item.provider || item.source ||
      item.credit || item.license || item.reviewed || item.automatic === false) return false
  const art = objectArt({ ...item, kind: 'note', panel: true, label: item.text })
  return tasks.has(art?.kind)
}

const printTerms = new Map(catalogue.map(art => [art.src, art.tags]))
function backdropPrint(item) {
  if (!item.text || item.autoPhoto !== true || item.manual || item.manualPhoto || item.approved ||
      item.reviewed || item.candidate || item.source || item.credit || item.author || item.license ||
      item.provider || item.visuallyChecked) return false
  let matched = false
  const frame = elapsedResult(item.text)
  for (const word of printTerms.get(item.image) || []) {
    if (!word || word.length < 2) continue
    for (let at = item.text.indexOf(word); at >= 0; at = item.text.indexOf(word, at + 1)) {
      const inside = frame && at >= frame.start && at + word.length <= frame.end
      const tail = item.text.slice(at + word.length)
      if (!inside && !(frame && inkSetting(word, tail)) && !backgroundUse(item.text.slice(0, at), tail)) return false
      matched = true
    }
  }
  return matched
}

function measurePanel(item, narrated=false, simple=false) {
  // Hand-picked originals and remote results keep their own slots. Only the
  // automatic stock fallback yields to a specific drawing or its veto.
  if (replaceablePrint(item) && (item.dictatedName || item.paperBlank ||
      (narrated && simple && backdropPrint(item)) || showTask(item) || deferStockPrint(item.text, item.detail) ||
      !staticIllustrationLabel(item.text, item.detail))) {
    const { image, autoPhoto, ...point } = item
    item = point
  }
  // The public slot, never its request status or decoded pixels, determines the
  // footprint. Keep the usual text column and allocate a 208 × 170 inset.
  const reserved = item.artSlot && !item.poster && !item.formula && !item.variable && !item.mark
  // A real asset sits beside its public caption. Long transcripts, numeric
  // graphics, formulas and notes keep their full-size dedicated layout.
  const caption = panelCaption(item)
  if (item.poster && item.image) {
    // The spoken location and a presenter-drawn box share a footprint.
    // Neither decoding a scan nor changing the detail should move the map.
    const label = item.text || ''
    const font = glyphs(label) <= 10 ? 35 : glyphs(label) <= 22 ? 29 : 25
    const rows = textLines(label, Math.floor(438 / (font * 1.1)))
    const extra = caption ? 20 + textLines(caption, 32) * 32 : 0
    return {
      ...item,
      label,
      detail: caption,
      kind: 'note',
      panel: true,
      ...(narrated && { folio: true }),
      w: 800,
      h: 450 + Math.max(0, rows - 1) * 46 + extra + (item.hasNotes ? 65 : 0),
      font,
    }
  }
  if(!reserved && narrated && item.image && !item.performance && !item.mark && !item.formula && !item.variable &&
     !item.hasNotes && !item.listPart && item.role!=='question' && item.text?.trim() &&
     glyphs(item.text)<=36 && glyphs(caption)<=48) {
    const size=glyphs(item.text)<=15?40:glyphs(item.text)<=24?34:29
    const h=Math.max(424, textLines(item.text,Math.floor(300/size))*size*1.4+
      (caption?textLines(caption,13)*32+26:0)+120)
    return {...item,label:item.text,detail:caption,kind:'note',panel:true,folio:true,w:800,h:Math.ceil(h),font:size}
  }
  if (!reserved && item.performance?.kind === 'spread' && item.performance.layout === 'map' && !item.poster)
    return { ...item, kind:'note', label:item.text, w:640, h:339.2, font:25.6, panel:true, visual:'performance' }
  if (!reserved && item.performance && !item.poster)
    return { ...item, kind:'note', label:item.text, w:800, h:424, font:32, panel:true, visual:'performance' }
  // Choose a mount before any request, without seeing its result, credit
  // or pixels. In a spoken map use more of the leaf for short captions.
  const scenery = !!(reserved && narrated && simple && !item.hasNotes &&
    !item.tag && !item.sceneLabel && !item.annotation && !caption &&
    !item.listPart && !item.opening && item.text && glyphs(item.text) <= 20)
  const width = reserved ? 556 : 480
  if (item.visual === 'formula' && item.formula) return measureFormula(item, width)
  const label = item.text || ''
  const size = glyphs(label)
  const font = scenery ? (size > 14 ? 27 : 30) : size > 32 ? 27 : size > 18 ? 29 : 32
  const series = item.mark?.kind === 'series' ? item.mark.values : null
  const lines = textLines(label, Math.floor((scenery ? 202 : series ? 432 : 282) / (1.08 * font)))
  const header = textLines(item.visualLabel || item.sceneLabel || item.tag, series ? 16 : 10)
  const body =
    Math.max(scenery ? 273 : reserved ? 170 : 132, Math.ceil(lines * font * 1.35 + 43 + (header - 1) * 27)) +
    (series ? 12 + series.length * 33 : 0)
  const detail = caption
  const extra = detail ? 24 + textLines(detail, 18) * 30 : 0
  return {
    ...item,
    label,
    detail,
    kind: 'note',
    panel: true,
    // Keep reserved media out of compact text lists and full-page performances.
    ...(scenery && { scenery: true }),
    ...(reserved && { visual: 'art', performance: undefined, actorId: undefined }),
    mark: item.mark || null,
    bar: null,
    font,
    w: width,
    h: body + extra + 47 + (item.hasNotes ? 65 : 0) + (item.image && item.mark ? 143 : 0),
  }
}
function measureNote(item, bar, blocked) {
  const mark = blocked ? null : factMark(item.text)
  const width = 408
  const picture = item.image || mark || item.mood
  const tag = item.sceneLabel || item.tag
  const measure = glyphs(item.text)
  const font = measure > 42 ? 24 : measure > 24 ? 27 : 31
  const cols = Math.max(1, Math.floor((width - (picture ? 182 : 55)) / (font * 1.07)))
  const lines = textLines(item.text, cols)
  const room = font * 1.4 * (lines + (measure > 26 ? 0.32 : 0))
  return {
    ...item,
    label: item.text || '',
    kind: 'note',
    mark,
    bar,
    font,
    w: width,
    h: Math.max(picture ? 160 : 111, Math.ceil(room + (tag ? 44 + textLines(tag, 10) * 28 : 42))),
  }
}

// The result and its equation keep their own public ids and share a column.
// New inputs join the equation directly, without moving the formula or
// suggesting that each variable is a separate child of the topic heading.
function formulaIsland(b, weight) {
  const [equation, ...inputs] = b.groups[0].items
  const formula = measureFormula(equation, 632)
  const hub = topicTitle({ ...b, core: true }, weight, inputs.length + 1)
  hub.y = -(formula.h + 80) / 2
  Object.assign(formula, { x: 0, y: (hub.h + 80) / 2, owner: b.id, linkTo: b.id, treeAxis: 'y' })
  const nodes = [hub, formula]
  for (let col = 0; col * 4 < inputs.length; col++) {
    const stack = inputs.slice(col * 4, col * 4 + 4).map((item) => {
      const n = measurePanel(item)
      const lines = Math.ceil(glyphs(n.label) / Math.floor(354 / (1.08 * n.font)))
      const header = Math.max(1, Math.ceil(glyphs(n.visualLabel) / 14)) * 27
      const detail = n.detail ? 24 + Math.ceil(glyphs(n.detail) / 15) * 30 : 0
      return {
        ...n,
        owner: b.id,
        linkTo: formula.id,
        w: 410,
        x: Math.max(formula.w, hub.w) / 2 + 160 + 205 + col * 540,
        h: Math.max(138, 59 + header + detail + Math.ceil(lines * n.font * 1.35)),
      }
    })
    let y = -(stack.reduce((sum, n) => sum + n.h, 0) + 44 * (stack.length - 1)) / 2
    for (const n of stack) {
      n.y = y + n.h / 2
      y += n.h + 44
      nodes.push(n)
    }
  }
  const { w, h } = enclose(nodes)
  return { id: b.id, nodes, hub, w, h, equation: formula.id }
}
function makeIsland(b, weight, modern, links, mode, narrated = false, simple = false) {
  if (
    modern &&
    b.groups.length === 1 &&
    !b.groups[0].label &&
    b.groups[0].items[0]?.visual === 'formula' &&
    b.groups[0].items[0].formula?.central &&
    b.groups[0].items.slice(1).every((item) => item.visual === 'variable')
  )
    return formulaIsland(b, weight)
  const paper = modern && narrated && simple && !b.arc && !b.collection
  const relationIds = paper && new Set((links || []).filter(e=> e.kind !== 'reference' && e.kind !== 'timeline')
    .flatMap(e=>[e.from,e.to]))
  function measureGroup(g) {
    const excluded = paper && new Set(relationIds)
    if (paper) for (const item of g.items) {
      if (item.visualLabel || item.tag || item.replyTo || item.hasNotes || item.artSlot ||
          panelNameLead(item,item.text,g.label || b.label) ||
          (panelCaption(item) && !/^片段\s*\d+$/u.test(g.label || b.label))) excluded.add(item.id)
    }
    const ink = mapInk(paper ? g.items : [], excluded)
    if (modern) return g.items.map(item => {
      const panel = measurePanel(item,narrated,simple)
      applyMapInk(panel,item,ink)
      if (panel.penKey || panel.paired) {
        panel.narratedExcerpt = true
        return panel
      }
      // After promotion, a numbered excerpt can move beneath a semantic
      // chapter. Keep its actual art and footprint there as well.
      if (narrated && !panel.artSlot && /^片段\s*\d+$/u.test(g.label || b.label) && motionPanel(panel)) {
        panel.narratedExcerpt = true
        sizeNarration(panel)
      }
      return panel
    })
    const label = g.label || b.label
    const statements = g.items.map((t) => t.text)
    const blocked = uncertain(label)
    const series =
      blocked || statements.some(uncertain) || g.items.some((t) => t.image)
        ? null
        : seriesFor(statements, label)
    // A shared baseline is justified only if every item and unit matched.
    // Never make one bar per comma or one chart from two unrelated figures.
    const bars =
      series?.values.length === g.items.length && !series.values.some((v) => v.unit === '%')
        ? series.values
        : null
    const max = bars && Math.max(...bars.map((v) => v.count))
    return g.items.map((t, i) => measureNote(t, max ? bars[i].count / max : null, blocked))
  }
  const scene = composeTopic(b, weight, links || [], measureGroup, mode)
  const { x, y, w, h } = enclose(scene.nodes)
  for (const node of scene.nodes) {
    node.x -= x
    node.y -= y
  }
  return { ...scene, w, h }
}
// Grow the grid around the first pair, adding columns in facing pairs and
// then filling the next rows. The first 4, 16, 36, … slots form squares.
// Slot coordinates never depend on how much of the meeting is still to come.
function slot(i) {
  const pair = Math.floor(i / 2)
  const ring = Math.floor(Math.sqrt(pair / 2))
  const k = pair - ring * ring * 2
  if (k < ring * 2) return { c: (k % ring) * 2 + (i % 2), r: ring * 2 + Math.floor(k / ring) }
  return { c: ring * 2 + (i % 2), r: k - ring * 2 }
}
// A new topic may select a vacant, near-by position. Existing topics keep
// their slots across renames and reordering; empty slots are reused by ID.
export function placeCores(graph, previous) {
  const ids = new Set(graph.branches.map((b) => b.id))
  const out = Object.create(null),
    occupied = new Set()
  for (const [id, k] of Object.entries(previous || {})) {
    if (
      ids.has(id) &&
      Number.isSafeInteger(k) &&
      k >= 0 &&
      !occupied.has(k) &&
      k < Math.max(8, ids.size * 2)
    ) {
      out[id] = k
      occupied.add(k)
    }
  }
  const owners = new Map()
  for (const b of graph.branches) {
    owners.set(b.id, b.id)
    for (const g of b.groups) {
      if (g.id) owners.set(g.id, b.id)
      for (const n of g.items) owners.set(n.id, b.id)
    }
  }
  const relatives = new Map()
  for (const e of graph.links || []) {
    if (graph.engineVersion === 2 && (e.kind === 'reference' || e.kind === 'local')) continue
    const from = owners.get(e.from),
      to = owners.get(e.to)
    if (!from || !to || from === to) continue
    for (const [a, b] of [
      [from, to],
      [to, from],
    ]) {
      if (!relatives.has(a)) relatives.set(a, new Set())
      relatives.get(a).add(b)
    }
  }
  for (const id of ids) {
    if (Object.hasOwn(out, id)) continue
    let best,
      low = Infinity
    const known = [...(relatives.get(id) || [])].filter((k) => Object.hasOwn(out, k))
    for (let i = 0; i < ids.size; i++) {
      if (occupied.has(i)) continue
      const p = slot(i)
      let cost = i * 0.51
      for (const neighbor of known) {
        const q = slot(out[neighbor])
        cost += Math.hypot((p.c - q.c) * 1.4, p.r - q.r)
      }
      if (cost < low) {
        low = cost
        best = i
      }
    }
    out[id] = best
    occupied.add(best)
  }
  return out
}
// A chronological excerpt is not a newly discovered concept. Keep its
// source label small and place consecutive excerpts in adjacent cells,
// walking the outer edge of a growing square. Previously occupied cells
// never change row or column when another batch arrives.
export const narratedMap = (graph) => !!(graph.narrated && graph.engineVersion === 2 &&
  nativeTheme(graph.theme || 'ink') === 'ink' && !['interview', 'debate'].includes(graph.sceneMode))

function sizeNarration(node) {
  node.w = 568
  node.h = glyphs(node.label) > 22 || glyphs(node.detail) > 25 ? 266 : 230
}

// Choose pen marks from the same public words in the chronological map and
// after regrouping. Keep generated keys ephemeral. A real asset, a sourced
// chart or an authored relationship always has first claim on its space.
// An empty receipt has no numbers to reveal. While introducing the
// physical stationery, show its drawing. The first amount, operation,
// linked detail or live preview restores the original structured object.
function bareReceipt(shot) {
  return shot?.kind === 'receipt' && shot.action === 'introduce' &&
    !shot.main && !shot.expected && !shot.statedTotal && !shot.items?.length &&
    !shot.lookup && shot.inspectIndex == null && !shot.picture && !shot.flip &&
    !shot.priorCount && !shot.changed?.length && !shot.relabelled?.length &&
    !/(?:金额|总额|合计|价格|明细|账目|数字|交易|一共|一笔|核对|查找|检查|细看|放大|展开|打开|原件|凭证|含税|[0-9０-９])/u.test(shot.phrase)
}

// This projection may release a protected performance before mapInk.
// Carry a veto only. Never copy the print or the previous source text.
const heldScene = Symbol('source already occupied')
const heldPrint = Symbol('print present before projection')
const printPoint = new Set(['id','text','role','detail','performance'])

// New foreground decisions are limited to plain public excerpts. A
// protected slot may already have lost its performance during projection.
const ordinaryFields = new Set(['id','text','role','detail','cue','speaker','speakerId','who','final','performance'])
// planField decorates every plain line before either window sees it.
// Only the matched pair is inert. Keep every other property as a veto.
function plainFields(item, allowed) {
  const planned = item.visual === 'text' && item.mark === null
  return Object.keys(item).every(k => allowed.has(k) ||
    (planned && (k === 'visual' || k === 'mark')) ||
    (allowed === ordinaryFields && k === 'generated' && item.generated === false))
}
function mapInk(items, excluded, trail) {
  const pairs = new Set()
  const pen = new Map()
  const figures = new Map()
  const echoes = new Set()
  const emphasis = new Map()
  const used = new Set()
  const actors = new Set(items.map(item=>item.actorId).filter(Boolean))
  for (const item of items) {
    const prior = trail?.last
    if (trail) trail.last = undefined
    if (actors.has(item.id) || excluded?.has(item.id)) continue
    if (item.hasNotes || item.listPart || item.artSlot || item.formula || item.mark || item.variable ||
        item.poster || item.generated || (item.sceneLabel && !spokenStep(item)) || item.ordinal || item.actorId) continue
    const row = replaceablePrint(item) ? { ...item, image: undefined } : item
    if (measurePair(row) && glyphs(row.text) <= 42) {
      pairs.add(item)
      continue
    }
    // Resolve local media once for this projection. A temporary print
    // cannot displace a literal drawing or acquire a second owner.
    const shot = row.performance
    const slip = bareReceipt(shot)
    const printAction = shot?.kind==='print' && plainFields(item,printPoint) && barePrintAction(item,shot)
    if (shot && ((!slip && !printAction && shot.kind !== 'spread') || shot.id !== row.id || shot.owner !== row.id ||
        shot.source !== row.text || shot.phrase !== row.text || shot.live || shot.manual ||
        shot.feeling || shot.cover || shot.picture === 'scroll' || shot.items?.length)) continue
    if (glyphs(row.text) > 31 || !row.text || row.mood || row.dictatedName) continue
    const open = trail && !item.holdPenSubject && !trail.veto.has(item) && item[landing] !== false && !item[heldScene] &&
      plainFields(item,ordinaryFields) &&
      (!shot || (shot.action === 'introduce' && shot.label === shot.word && shot.accent === shot.word &&
        !artWithheld(shot) && Object.keys(shot).every(k => leadFields.has(k))))
    const source = row.detail || row.text
    const question = typeof source === 'string' && /[?？]/u.test(source) && /[?？]/u.test(outsideTitles(source))
    // A room anchoring a complete activity keeps its plate. Let the
    // plate validate the predicate before a participant can take over.
    // Carry only the local veto to the drawing pass, never the neighbour.
    if (shot?.picture === 'book' && roomActivity(shot.word,row.text)) {
      if ((trail && !open) || panelCaption(row)) figures.set(item, {...shot, paperQuiet:true})
      continue
    }
    if (question && !open) continue
    // The extractor may have kept just the opening question. Offer the
    // complete public quotation as a unit or keep the old card intact.
    const label = question && row.role === 'question' ? row.detail : row.text
    if (!label || (question && label.length > 31)) continue
    const panel = {...row, panel:true, kind:'note', label, w:640,
      [landing]:prior && landingEvidence(prior,row)}
    const replay = sameOpening(prior,row)
    const cue = illustrationCue(panel, replay ? undefined : used, open && question)
    if (item[heldScene] && isSharedMoment(cue?.id)) continue
    if (open && !question && !item[heldPrint] && shot?.word && Array.isArray(shot.items) &&
        (!cue || cue.word === shot.word) && row.text.includes('一') &&
        !blankDrawing(row) && staticIllustrationLabel(row.text, row.detail)) {
      const word = unpicturedForeground(row, shot)
      // Only the very same automatic scene can yield its own space.
      const automatic = word && pictureFor(row.text)
      if (automatic?.word === shot.word && automatic.picture === shot.picture &&
          !pictureFor(word) && !objectArt({ kind:'note', panel:true, label:word }) &&
          !catalogue.some(art => art.tags?.includes(word))) emphasis.set(item, word)
    }
    if (!cue || (printAction && cue.id!==printAction) || (slip && !['invoice','receiptRoll'].includes(cue.id))) continue
    const figure = open && shot && sceneFigure(row, cue)
    if (!figure && !cue.landed && shot?.picture && shot.picture !== 'verse' &&
        !prefersSubject(cue,shot,row.text,open ? row : undefined)) continue
    if (prior && ((replay && cue.id===prior.id) || (cue.landed && prior.done))) {
      trail.last = prior
      echoes.add(item)
      continue
    }
    if (trail) trail.last = afterGesture(prior,row,cue)
    if (figure) figures.set(item, figure)
    else pen.set(item,cue)
    used.add(cue.id)
  }
  return { pairs, pen, figures, echoes, emphasis }
}
function applyMapInk(n, item, {pairs, pen, figures, echoes, emphasis}) {
  delete n.paired
  delete n.penKey
  delete n.penWord
  delete n[landing]
  delete n[heldScene]
  delete n[heldPrint]
  delete n[objectSlot]
  if (figures.has(item) && n.performance && n.label === item.text) {
    n.performance = figures.get(item)
  } else if (pairs.has(item) || pen.has(item) || echoes.has(item)) {
    delete n.performance
    delete n.image
    delete n.autoPhoto
    delete n.folio
    if (echoes.has(item)) {
      n.paperBlank = true
      n.visual = 'text'
      return
    }
    if (pairs.has(item)) n.paired = true
    else {
      n.penKey = pen.get(item).id
      n.penWord = pen.get(item).word
      if (n.role === 'question') n.label = n.detail
      if (pen.get(item).landed) n[landing] = pen.get(item)[landing]
    }
    n.w = n.paired ? 640 : 632
    n.h = n.paired ? 300 : glyphs(n.label) > 22 ? 314 : 280
    n.visual = 'text'
  } else if (emphasis.has(item) && n.performance && n.label === item.text) {
    // Consume only the measured automatic scene. Keep all hit boxes.
    const word = emphasis.get(item)
    const text = typeSpread(n, true)
    Object.assign(n, text, {performance: {...text.performance, word, label:word, accent:word}})
  }
}

function excerptBlock(b, index, modern, narrated = false, simple = false, trail) {
  const items = b.groups.flatMap((g) => g.items)
  const ink = mapInk(narrated && simple && /^片段\s*\d+$/u.test(b.label) &&
    b.groups.length === 1 && !b.groups[0].label ? items : [], undefined, trail)
  const {pairs, pen} = ink
  // Only a generated subject tab can yield to the pair. Authored titles,
  // document photos, reservations and directed links keep their role.
  // speakingMap can already have released the original actor. The
  // generated title then lives on the branch while its performance no
  // longer lives on the point. Compare only the published ink word.
  const subject = items.length === 1 && pen.get(items[0])?.word
  const partOfSubject = b.subjectTitle && subject && subject !== b.subjectTitle &&
    subject.includes(b.subjectTitle) && items[0].text.includes(subject)
  const paintedTitle = b.subjectTitle && (b.subjectTitle === subject || partOfSubject &&
    items[0].text.indexOf(b.subjectTitle) === items[0].text.lastIndexOf(b.subjectTitle))
  if (paintedTitle || !partOfSubject && b.subjectTitle && items.some(p => p.performance?.label === b.subjectTitle &&
      (pairs.has(p) || pen.has(p) || (simple && narrated && !p.actorId &&
        (p.performance.kind === 'receipt' && !p.performance.items?.length ||
          p.performance.kind === 'idea' && p.text?.replace(/[。！!]$/u,'') === b.subjectTitle)))))
    b = { ...b, subjectTitle: undefined }
  const ring = Math.floor(Math.sqrt(index))
  const step = index - ring * ring
  const u = Math.min(ring, step),
    v = Math.min(ring, 2 * ring - step)
  const title = b.subjectTitle || b.label
  const labelWidth = Math.max(154, Math.ceil(glyphs(title) * 26) + 52)
  const hub = {
    id: b.id,
    owner: b.id,
    kind: 'core',
    compact: true,
    label: title,
    ...(b.subjectTitle && {sequenceLabel:b.label}),
    font: 25,
    w: narrated ? Math.max(180, labelWidth + 39) : labelWidth,
    h: narrated ? 72 : 58,
    x: 0,
    y: 0,
  }
  const nodes = [hub]
  const horizontal = narrated || items.length > 1
  let top = horizontal ? 0 : hub.h / 2 + 52
  for (const item of items) {
    const n = modern ? measurePanel(item,narrated,simple) : measureNote(item, null, false)
    applyMapInk(n,item,ink)
    // An illustrated excerpt may already have its exact headline on the
    // adjacent navigation node. In that case give this space to the full
    // sentence. Leave the source, hit target and overview label intact.
    const shot = n.performance
    delete n.sharedTitle
    if (narrated && shot?.kind === 'spread' && shot.picture && shot.picture !== 'verse' &&
      !shot.cover && !shot.feeling && !shot.live && b.subjectTitle &&
      b.subjectTitle === shot.word && shot.word === shot.label && shot.phrase?.includes(shot.word))
      n.sharedTitle = true
    // The animation belongs to the point's permanent footprint. Reserving
    // it at layout time keeps selection, routing and overview in agreement.
    if (narrated && n.actorId && !item.hasNotes) {
      n.annotation = true
      n.font = 25
      n.w = 592
      const aside = n.feeling?.word
      const note = aside && !n.label.includes(aside) ? aside + '　' + n.label : n.label
      n.h = Math.max(78, textLines(note, 19) * 36 + 34)
    } else if (!n.penKey && !n.paired && narrated && !n.artSlot && motionPanel(n)) sizeNarration(n)
    Object.assign(n, {
      x: horizontal ? (hub.w + n.w) / 2 + 102 : 0,
      y: top + n.h / 2,
      owner: b.id,
      compact: true,
      linkTo: b.id,
      treeAxis: horizontal ? 'x' : 'y',
    })
    top += n.h + 35
    nodes.push(n)
  }
  if (horizontal) hub.y = (top - 35) / 2
  const bounds = enclose(nodes)
  if (modern) hub.count = nodes.length - 1
  for (const n of nodes) {
    n.x -= bounds.x
    n.y -= bounds.y
  }
  return { id: b.id, index, hub, nodes, w: bounds.w, h: bounds.h, c: ring % 2 ? v : u, r: ring % 2 ? u : v }
}
// Pick a grid from measured trees, not from a fixed number of slots per row.
// Single-statement topics tend to be tall, while a two-wing tree is wide.
// Score the real row/column maxima at projection aspect ratio. Saved positions
// and explicit relationships take precedence over these initial suggestions.
function treeGrid(blocks) {
  let columns = 1
  let smallest = Infinity
  for (let count = 1; count <= blocks.length; count++) {
    const widths = [],
      heights = []
    for (const b of blocks) {
      const c = b.index % count,
        r = Math.floor(b.index / count)
      widths[c] = Math.max(widths[c] || 0, b.w + 152)
      heights[r] = Math.max(heights[r] || 0, b.h + 128)
    }
    const sum = (s) => s.reduce((a, b) => a + b, 0)
    const w = sum(widths) - 152,
      h = sum(heights) - 128
    const cost = Math.max(w, (h * 16) / 9) + (w + h) * 0.04
    if (cost < smallest) {
      smallest = cost
      columns = count
    }
  }
  for (const b of blocks) {
    b.c = b.index % columns
    b.r = Math.floor(b.index / columns)
  }
}
// Keep the speaker's public quotation in the same 800x424 frame even
// after topic promotion. Do not add a semantic performance to a question.
function spokenPage(item, index, chapter, title, guard, sober, reactions, adjacent) {
  // A switch to the full page must not restore a vetoed picture.
  if (automaticLead(item)) {
    const rejected = disownedExcerpt(item)
    if (rejected || item.paperProof || guard?.paperProof ||
        (blankDrawing(item) && (guard || sober || !reactions || !keepAlternative(item, title)))) {
      if (!rejected && !guard && !item.paperProof && !item.paperSober && !sober &&
          spokenEmphasis(item, title)) return typeSpread(item, false)
      const { performance, ...point } = item
      return { ...point, paperBlank: true, paperQuiet: true }
    }
  }
  // A screened source can already have lost its stock image. Do not
  // turn that absence into a quotation with a seal.
  if (item.paperBlank || item.paperProof) return item
  const shot = item.performance
  if (reactions && !sober && !guard && !adjacent?.has(item) && !item.paperSober &&
      !item.paperQuiet && !item.holdPenSubject && plainFields(item, ordinaryFields) &&
      ['garden', 'river'].includes(shot?.picture) && shot.kind === 'spread' &&
      shot.action === 'introduce' && shot.id === item.id && shot.owner === item.id &&
      shot.source === item.text && shot.phrase === item.text && !shot.layout &&
      Object.keys(shot).every(k => leadFields.has(k)) && !artWithheld(shot) && !blankDrawing(item)) {
    const cue = illustrationCue({ ...item, kind: 'note', panel: true, w: 640, label: item.text })
    const figure = cue && sceneFigure(item, cue)
    if (figure) return { ...item, performance: figure }
  }
  // A new line that contains only a name belongs on the lettering plate.
  // With its original lead still in the same sentence we can quote it.
  if (namingFragment(item.text) && (!item.detail || namingFragment(item.detail))) return item
  if (!['claim', 'question'].includes(item.role) || item.performance || item.actorId ||
    item.artSlot || item.image || item.poster || item.formula || item.variable || item.mark || item.generated ||
    item.listPart || item.ordinal || item.hasNotes || item.private || item.withdrawn ||
    item.provisional || item.draft || item.speakerReview || !item.text?.trim() ||
    glyphs(item.text)>52 || /私下|不公开|撤回|待核|验证码|保密|不上屏|不展示/u.test(item.detail || item.text)) return item
  const question = item.role==='question' || spokenQuestion(item.text)
  return {...item, performance:{
    id:item.id, owner:item.id, phrase:item.text, source:item.text, kind:'spread',
    action:'introduce', accent:'', label:'', word:'', picture:'verse', items:[],
    artSide:index % 2 ? 'left':'right', variant:question ? 'question':'quote',
    ...(chapter && canWriteMark(item, question) && { writeMark: true }),
  }}
}
const publicSerial = b => b && b.groups.length===1 && !b.groups[0].label && !b.arc && !b.collection &&
  Number(/^片段\s*(\d+)$/u.exec(b.label)?.[1])
function adjacentVeto(branches) {
  const veto = new WeakSet()
  // Only inspect a neighbour for an actual tie or a possible question.
  let prior, mayFocus, serial
  for (const branch of branches) {
    const number = publicSerial(branch)
    if (!number || number !== serial + 1) prior = undefined
    serial = number
    if (!number) continue
    for (const item of branch.groups[0].items) {
      const possible = subjectCandidate(item)
      if (prior && possible && conflicts(prior)) veto.add(item)
      if (prior && mayFocus && conflicts(item)) veto.add(prior)
      prior = item
      mayFocus = possible
    }
  }
  return veto
}

function buildBlocks(graph) {
  const modern = graph.engineVersion === 2
  const order = placeCores(graph, graph.slots)
  const chronological = (b) =>
    (/^片段\s*\d+$/u.test(b.label) || excerptNumber(b.label)) && b.groups.every((g) => !g.label)
  const excerpts = graph.branches.length > 0 && graph.branches.every(chronological)
  const pages = !graph.simpleMotion && narratedMap(graph) && !graph.bridge && ['auto','talk'].includes(graph.sceneMode)
  const reactions = graph.reactions !== false && graph.speakerReactions !== false
  const adjacent = pages && reactions ? adjacentVeto(graph.branches) : null
  // Only chronological public excerpts can share the previous gesture.
  // No later turn can supply a gesture. An adjacent correction can
  // only veto a new subject on the current projection.
  const simple = graph.simpleMotion && !graph.bridge && ['talk', 'auto'].includes(graph.sceneMode)
  const trail = modern && simple && narratedMap(graph) ? {veto:adjacentVeto(graph.branches)} : null
  const blocks = graph.branches.map((branch, i) => {
    const chapter = pages && typeof branch.label === 'string' && !!branch.label.trim() && !chronological(branch)
    const guards = pages && branch.groups.some(g => g.items.some(automaticLead))
      ? contextGuards(branch.groups.flatMap(g => g.items)) : null
    const b = pages ? { ...branch, groups: branch.groups.map(g => {
      const sober = guards && (seriousPoint(branch.label) || seriousPoint(g.label))
      return { ...g, items: g.items.map((item, j) =>
        spokenPage(item, i + j, chapter, branch.label, guards?.get(item.id), sober, reactions, adjacent)) }
    }) } : branch
    // A single newly recognised concept must not reclassify every earlier
    // chronological excerpt or restart the presenter's spatial sequence.
    const serial = trail && publicSerial(b)
    if (trail) {
      if (!serial || serial!==trail.serial+1) trail.last = undefined
      trail.serial = serial
    }
    if (excerpts || (modern && chronological(b))) return excerptBlock(b, order[b.id], modern, narratedMap(graph),
      simple,serial ? trail : undefined)
    const weight = clamp(Number(graph.weights?.[b.id]) || 0, 0, 1)
    return {
      ...makeIsland(b, weight, modern, graph.links, graph.sceneMode, narratedMap(graph),
        simple),
      ...slot(order[b.id]),
      index: order[b.id],
    }
  })
  if (!excerpts) treeGrid(blocks)
  const widths = [],
    heights = []
  for (const b of blocks) {
    widths[b.c] = Math.max(widths[b.c] || 0, b.w + (excerpts ? 90 : 152))
    heights[b.r] = Math.max(heights[b.r] || 0, b.h + (excerpts ? 88 : 128))
  }
  function prefix(s, i) {
    return s.slice(0, i).reduce((n, v) => n + (v || 0), 0)
  }
  for (const b of blocks) {
    const side = b.c % 2 === 0 ? -1 : 1
    const anchor =
      b.hub.compact || b.composed
        ? prefix(widths, b.c) + widths[b.c] / 2
        : prefix(widths, b.c) + (side === -1 ? widths[b.c] - b.hub.w / 2 - 105 : b.hub.w / 2 + 105)
    const y = prefix(heights, b.r) + heights[b.r] / 2
    b.place = { x: anchor, y, side, w: b.w, h: b.h }
    if (b.composed && b.nodes[1]?.treeAxis) {
      // The first pair sits below its heading. A third item can grow
      // horizontal wings instead. Keep the same geometric origin through
      // that change so a presenter pointing at the first item never pans
      // onto empty space. Publish only the offsets, never the selection.
      b.place.startX = b.nodes[1].x
      b.place.startY = b.nodes[1].y
    }
  }
  return { order, blocks, excerpts }
}

// Relative constraints in world coordinates. A relation on a note still
// belongs to that note. Only its influence on the layout is lifted to the two
// surrounding regions. Repeated evidence must not turn into a stronger force.
const horizontal = new Set(['compare', 'parallel', 'rebut'])
const ordered = new Set(['progress', 'sequence', 'cause', 'condition'])
const upwards = new Set(['example', 'purpose', 'support', 'input'])
function neighbourhood(blocks, links) {
  const owners = new Map()
  for (const b of blocks) {
    if (b.hub.compact) continue
    for (const n of b.nodes) owners.set(n.id, b.id)
  }
  const around = new Map()
  const goals = new Map()
  for (const { from, to, kind } of links || []) {
    const source = owners.get(from),
      goal = owners.get(to)
    if (kind !== 'purpose' || !source || !goal || source === goal) continue
    if (!goals.has(goal)) goals.set(goal, new Set())
    goals.get(goal).add(source)
  }
  function attach(id, peer, dx, dy) {
    if (!around.has(id)) around.set(id, new Map())
    const key = JSON.stringify([peer, dx, dy])
    around.get(id).set(key, { peer, dx, dy })
  }
  for (const { from, to, kind } of links || []) {
    const a = owners.get(from),
      b = owners.get(to)
    if (!a || !b || a === b) continue
    // A single action reads towards its purpose. Several joint actions fan
    // out below the one shared goal, never a clique across all of them.
    const dx = ordered.has(kind) || (kind === 'purpose' && goals.get(b)?.size === 1) ? 1 : 0
    const dy = kind === 'contains' ? 1 : upwards.has(kind) && !dx ? -1 : 0
    if (!dx && !dy && !horizontal.has(kind)) continue
    attach(a, b, -dx, -dy)
    attach(b, a, dx, dy)
  }
  return around
}

// Sample the available sides of the referenced islands, as well as nearby
// free edges in the same row or column (siblings of a shared goal). Reject
// overlaps first. Then weigh reading order, alignment, occluded paths and
// how much new peripheral space the camera would need to include.
function placeLinked(base, header, occupied, neighbours, free) {
  const { x, y, w, h } = base
  const gapX = (p) => (p.w + w) / 2 + 152
  const gapY = (p) => (p.h + h) / 2 + 128
  const bounds = enclose(occupied)
  let best,
    low = Infinity
  function consider(cx, cy) {
    if (!free(cx, cy)) return
    const dw = Math.max(0, Math.abs(cx - bounds.x) + (w - bounds.w) / 2)
    const dh = Math.max(0, Math.abs(cy - bounds.y) + (h - bounds.h) / 2)
    const span = Math.max(bounds.w + dw, (bounds.h + dh) * 1.6)
    let cost = 0
    for (const { p, dx, dy } of neighbours) {
      const u = (cx - p.x) / gapX(p),
        v = (cy - p.y) / gapY(p)
      const level = (cy + header - p.title) / gapY(p)
      cost += Math.hypot(u, v)
      if (dy) {
        cost += (dy * v < 0.9 ? 4 : 0) + Math.abs(u) * 0.48
      } else {
        cost += Math.min(3, Math.abs(level) * 2.8)
        // A long directed path can turn downwards at the end of a row.
        // Never prefer a backwards or upwards jump to a legible forward step.
        if (dx && dx * u < 0.9 && dx * v < 0.9) cost += 4
      }
      // Sample the open interval, not the endpoints of a shared fan.
      for (const q of occupied) {
        if (q === p) continue
        const t = clamp(
          ((q.x - p.x) * (cx - p.x) + (q.y - p.y) * (cy - p.y)) / ((cx - p.x) ** 2 + (cy - p.y) ** 2),
          0,
          1,
        )
        if (Math.abs(q.x - p.x - (cx - p.x) * t) < q.w / 2 && Math.abs(q.y - p.y - (cy - p.y) * t) < q.h / 2)
          cost += 1.8
      }
    }
    cost = cost / neighbours.length + (span - Math.max(bounds.w, bounds.h * 1.6)) / Math.max(500, w, h)
    if (occupied.length >= 3) cost += Math.max(0, (bounds.w + dw) / (bounds.h + dh) - 3.5) * 0.6
    cost += 0.025 * Math.hypot((cx - x) / w, (cy - y) / h)
    if (cost < low) {
      low = cost
      best = { x: cx, y: cy }
    }
  }
  consider(x, y)
  for (const { p, dy } of neighbours) {
    for (const sign of [-1, 1]) {
      consider(p.x + sign * gapX(p), p.title - header)
      consider(p.x, p.y + sign * gapY(p))
    }
    if (!dy) continue
    const row = p.y + dy * gapY(p)
    const adjacent = occupied
      .filter((q) => Math.abs(q.y - row) < (q.h + h) / 2)
      .sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x))
      .slice(0, 6)
    for (const q of adjacent) {
      for (const sign of [-1, 1]) consider(q.x + sign * gapX(q), row)
    }
  }
  return best
}

// A transcript can acquire named topics halfway through. Fitting every
// later excerpt to the new tree grid would send neighbouring sentences
// to opposite ends of a row. Prefer a free edge near the last public
// point while still considering the aspect ratio of the whole map.
function placeAfterSpeech(initial, prior, w, h, occupied, free) {
  const bounds = enclose(occupied)
  let best = initial, low = Infinity
  function consider(x, y) {
    const travel = Math.hypot(x - prior.x, y - prior.y)
    const outer = enclose([bounds, { x, y, w, h }])
    const span = Math.max(outer.w, outer.h * 16 / 9)
    const cost = travel + span * 0.8 + Math.hypot(x - initial.x, y - initial.y) * 0.035
    if (cost < low && free(x, y)) {
      low = cost
      best = { x, y }
    }
  }
  consider(initial.x, initial.y)
  // Bound the search on long talks. The original collision-free position
  // remains the fallback even when every nearby slot is occupied.
  const distance = (a) => Math.hypot(a.x - prior.x, a.y - prior.y)
  const neighbours = occupied.slice().sort((a, b) => distance(a) - distance(b)).slice(0, 12)
  for (const sign of [-1, 1]) {
    for (const p of [prior, ...neighbours]) {
      consider(p.x + sign * ((w + p.w) / 2 + 104), prior.y)
      consider(prior.x, p.y + sign * ((h + p.h) / 2 + 104))
    }
  }
  return best
}

// Preserve exact positions, not just row/column indices. A taller island
// should not move the rest of its row. If an island grows into its neighbour,
// consider the nearest free edge in each direction, with presenter locks first.
function stablePlaces(blocks, previous, lockedIds, links, mode, prior, fixedPoint) {
  const places = Object.create(null)
  const occupied = []
  const settled = new Map()
  const ties = neighbourhood(blocks, links)
  const locked = new Set(lockedIds)
  const mixed = prior?.activeId && blocks.some((b) => b.hub.compact) && blocks.some((b) => !b.hub.compact)
  const origin = mixed && blocks.find((b) => b.nodes.some((n) => n.id === prior.activeId))
  // Explicit chronological scenes and ungrouped transcripts keep their order.
  const heights = blocks.map((b) => b.h)
  const widths = blocks.map((b) => b.w)
  const pack =
    blocks.length >= 4 &&
    mode !== 'talk' &&
    mode !== 'interview' &&
    !blocks.some((b) => b.hub.compact) &&
    (Math.max(...heights) > Math.min(...heights) * 1.35 || Math.max(...widths) > Math.min(...widths) * 1.35)
  const growing = pack && blocks.some((b) => previous?.[b.id])
  const ranked = blocks.map((b) => {
    const old = previous?.[b.id]
    const known = old && [old.x, old.y].every(Number.isFinite) && Math.abs(old.side) === 1
    const base = known ? { ...b.place, x: old.x, y: old.y, side: old.side } : b.place
    // An explicit reading position can be on the second card or even the
    // heading. A late third statement may change this island's row layout.
    // Keep the selected point stationary only while its public owner lives.
    const fixed = known && prior && b.id === fixedPoint?.owner &&
      b.nodes.find((n) => n.id === fixedPoint.id)
    if (fixed && Number.isFinite(fixedPoint.x) && Number.isFinite(fixedPoint.y)) {
      base.x = fixedPoint.x - fixed.x * (b.composed ? 1 : old.side)
      base.y = fixedPoint.y - fixed.y
    } else if (
      known &&
      Number.isFinite(b.place.startX) &&
      Number.isFinite(old.startX) &&
      Number.isFinite(old.startY)
    ) {
      base.x += old.startX - b.place.startX
      base.y += old.startY - b.place.startY
    }
    const rank = !known ? 3 : b.nodes.some((n) => locked.has(n.id)) ? 0 : old.w >= b.w && old.h >= b.h ? 1 : 2
    return { b, base, rank, degree: ties.get(b.id)?.size || 0 }
  })
  ranked.sort((a, b) => a.rank - b.rank || (a.rank === 3 ? b.degree - a.degree : 0) || a.b.index - b.b.index)
  // In a fresh batch extend already placed components before seeding
  // another. Equal-degree topics in transcript order may be far apart in
  // the actual sequence. Earlier versions and presenter locks still win.
  const frontier = new Set()
  for (let i = 0; i < ranked.length; i++) {
    if (ranked[i].rank === 3 && ranked[i].degree && frontier.size && !frontier.has(ranked[i].b.id)) {
      let j = i + 1
      while (j < ranked.length && ranked[j].degree && !frontier.has(ranked[j].b.id)) j++
      if (j < ranked.length && ranked[j].degree) ranked.splice(i, 0, ...ranked.splice(j, 1))
    }
    const { b, base, rank } = ranked[i]
    frontier.delete(b.id)
    for (const { peer } of ties.get(b.id)?.values() || []) if (!settled.has(peer)) frontier.add(peer)
    const { x, y, side, w, h } = base
    const offset = (b.composed ? 1 : side) * enclose(b.nodes).x
    const center = x + offset
    const free = (cx, cy) =>
      !occupied.some(
        (p) => Math.abs(p.x - cx) < (p.w + w) / 2 + 76 && Math.abs(p.y - cy) < (p.h + h) / 2 + 76,
      )
    const neighbours = []
    if (rank === 3)
      for (const tie of ties.get(b.id)?.values() || []) {
        const p = settled.get(tie.peer)
        if (p) neighbours.push({ ...tie, p })
      }
    // All relations remain in the public map. Bound the number of candidate
    // alignments for a very large fan so live layout cannot stall a frame.
    const linked =
      neighbours.length &&
      placeLinked({ ...base, x: center }, b.hub.y, occupied, neighbours.slice(0, 12), free)
    let best = linked || { x: center, y }
    if (!linked && !free(center, y)) {
      let cost = Infinity
      // When a live board grows from two to four columns, the old second
      // row is still occupied. Fill newly available cells in the first row
      // before extending past the edge of the original projection.
      const bounds = rank === 3 && b.composed ? enclose(occupied) : null
      const tryPlace = (cx, cy) => {
        let distance = Math.hypot(cx - center, cy - y)
        if (bounds) {
          const outer = enclose([bounds, { x: cx, y: cy, w, h }])
          distance = Math.max(outer.w, (outer.h * 16) / 9) + distance * 0.05
        }
        if (distance < cost && free(cx, cy)) {
          best = { x: cx, y: cy }
          cost = distance
        }
      }
      if (bounds) for (const p of blocks) tryPlace(p.place.x, p.place.y)
      if (!Number.isFinite(cost))
        for (const p of occupied) {
          for (const sign of [-1, 1]) {
            tryPlace(p.x + sign * ((p.w + w) / 2 + 104), y)
            tryPlace(center, p.y + sign * ((p.h + h) / 2 + 104))
          }
        }
    }
    if (origin && rank === 3 && !linked && occupied.length) {
      // Follow a surviving point across a regroup, never a matching name.
      // An old placement is a geometric hint only and is never republished.
      const parent = places[origin.id]
      const point = origin.nodes.find((n) => n.id === prior.activeId)
      const from = parent ? {
        ...parent,
        x: parent.x + point.x * (origin.composed ? 1 : parent.side),
        y: parent.y + point.y,
      } : previous?.[prior.branches.find((branch) =>
        branch.id === point.id || branch.groups.some((g) =>
          g.id === point.id || g.items.some((item) => item.id === point.id),
        ),
      )?.id]
      if (from) best = placeAfterSpeech(best, from, w, h, occupied, free)
    }
    if (growing && rank === 3 && !linked && occupied.length) best = fitAddition(best, w, h, occupied, free)
    places[b.id] = { ...base, x: best.x - offset, y: best.y }
    const p = { ...best, w, h, title: best.y + b.hub.y }
    occupied.push(p)
    settled.set(b.id, p)
  }
  if (pack && !growing) packTrees(blocks, settled, ties, places)
  return places
}

// A confirmed group can later be undone. Remember the last independent
// coordinates of its members and parent on the presenter only. Every entry
// expires with the group's public identity, and contains no labels or text.
const groupedPlaces = new WeakMap()
// The presenter may be reading the compact version of the same branch.
// Map the on-screen position back to the published geometry once. Feeding
// compact coordinates into the full layout directly accumulates a shift
// on every unrelated revision. A branch beginning with the second gesture
// needs the preceding handoff when re-measuring its actual footprint.
function publishedPosition(graph, blocks, point, places) {
  if (!point || !(point.simple || point.hideScenes)) return point
  const branch = graph.branches.find((b) => b.id === point.owner)
  const block = blocks.find((b) => b.id === point.owner)
  if (!branch || (!block?.composed && !block?.hub.compact)) return point
  const serial = point.simple && !point.hideScenes && publicSerial(branch)
  const prev = serial && graph.branches[graph.branches.indexOf(branch)-1]
  const pair = prev && publicSerial(prev)===serial-1 && possibleHandoff(prev.groups[0]?.items.at(-1))
  const base = { ...graph, branches: pair ? [prev,branch] : [branch] }
  const compact = point.simple ? speakingMap(base, !point.hideScenes) : { ...base, narrated: false }
  const visible = buildBlocks(compact).blocks.at(-1)
  const rendered = visible.nodes.find((n) => n.id === point.id)
  const source = block.nodes.find((n) => n.id === point.id)
  if (!rendered || !source) return
  const offset = (key) => (block.place[key] ?? 0) - (visible.place[key] ?? 0)
  // A transcript column mirrors the local horizontal axis on the left.
  // Use its actual saved side, since measuring one branch alone can give
  // it a different slot. Vertical offsets always use the same direction.
  const side = block.composed ? 1 : (places[block.id]?.side ?? block.place.side)
  return {
    ...point,
    x: point.x + (source.x - rendered.x) * side - offset('startX'),
    y: point.y + source.y - rendered.y - offset('startY'),
  }
}
// Publish only geometry for the *current* public IDs. Receivers can render
// the exact same world without having observed any of its earlier revisions.
export function stabilizeField(graph, previous, options = {}) {
  if (graph?.engineVersion !== 2) return graph
  return measureAndPlace(graph, previous, options).graph
}

// A compact projection needs both the placement and these exact measurements.
// Keep the blocks on this call stack only, never on the published graph.
function measureAndPlace(graph, previous, { lockedIds = [], fixedPoint } = {}) {
  const prior = previous?.engineVersion === 2 ? previous : null
  const saved = groupedPlaces.get(prior) || new Map()
  const pending = new Map()
  const slots = Object.assign(Object.create(null), prior?.slots || graph.slots)
  const places = Object.assign(Object.create(null), prior?.placements || graph.placements)
  for (const b of graph.branches) {
    for (const g of b.groups) {
      if (!g.label) continue
      if (saved.has(g.id)) pending.set(g.id, saved.get(g.id))
      else if (places[g.id])
        pending.set(g.id, { slot: slots[g.id], place: places[g.id], parent: b.id, parentPlace: places[b.id] })
    }
  }
  for (const b of graph.branches) {
    const restored = saved.get(b.id)
    if (!restored) continue
    slots[b.id] = restored.slot
    places[b.id] = restored.place
    if (restored.parentPlace) places[restored.parent] = restored.parentPlace
  }
  const measured = buildBlocks({ ...graph, slots })
  const { order, blocks } = measured
  const next = {
    ...graph,
    slots: order,
    placements: stablePlaces(
      blocks, places, lockedIds, graph.links, graph.sceneMode, prior, publishedPosition(graph, blocks, fixedPoint, places),
    ),
  }
  if (pending.size) groupedPlaces.set(next, pending)
  return { graph: next, measured }
}
// Preserve a specific public illustration as a map card. Generic quotations
// and naming pages have their own typography. Never re-use a stale drawing
// when a correction changes the phrase or its public owner.
function illustratedPoint(item, title) {
  const shot = item.performance
  return !item.paperBlank && shot?.kind === 'spread' && shot.id === item.id && shot.owner === item.id &&
    shot.picture && !['verse', 'scroll'].includes(shot.picture) && shot.word &&
    shot.phrase === item.text && shot.source === item.text && item.text?.includes(shot.word) &&
    !item.private && !item.withdrawn && !item.partial && !item.draft && !item.provisional &&
    item.final !== false && !item.speakerReview && !item.captionCheck && !item.gapReview &&
    !item.verifiedShort && !item.formula && !item.mark && !item.variable &&
    !item.generated && !item.listPart && !item.ordinal && item.role === 'claim' &&
    (shot.picture === 'ledger' || !numericPoint(item.text)) && literalTopic(shot.picture,item.text,shot.word,item.detail) &&
    !panelNameLead(item, item.text, title) && retainedPicture(item.text, item.detail, shot) &&
    (!item.image || replaceablePrint(item))
}
// A new, text-only projection may consume an existing automatic lead.
// Never accept a saved flag as authority, infer an accent, or repurpose
// a manually assigned plate, a workbench, a linked actor or an edit.
const leadFields = new Set(['id', 'owner', 'kind', 'action', 'word', 'label', 'accent', 'items',
  'picture', 'variant', 'layout', 'artSide', 'phrase', 'source'])
function automaticLead(item) {
  const shot = item.performance
  return shot?.kind === 'spread' && shot.action === 'introduce' && !!item.id && !artWithheld(item) &&
    typeof item.text === 'string' && typeof item.detail === 'string' && !!panelCaption(item) &&
    shot.id === item.id && shot.owner === item.id && shot.phrase === item.text && shot.source === item.text &&
    item.role === 'claim' && (!item.image || replaceablePrint(item)) &&
    !item.actorId && !item.manual && !item.manualPhoto && !item.live &&
    !item.candidate && !item.source && !item.credit && !item.license && !item.author && !item.provider &&
    !item.approved && !item.reviewed && !item.visuallyChecked && item.automatic !== false &&
    !item.artSlot && !item.poster && !item.hasNotes && !item.edited && !item.dictatedName &&
    !item.feeling && !item.mood && !artWithheld(shot) &&
    Object.keys(shot).every(k => leadFields.has(k)) && Object.hasOwn(pictureNames, shot.picture) &&
    Array.isArray(shot.items) && !shot.items.length && typeof shot.word === 'string' &&
    shot.word.length >= 2 && shot.word === shot.label && shot.word === shot.accent &&
    shot.picture !== 'scroll' && item.text.includes(shot.word) && shot.word !== item.text
}
function spokenEmphasis(item, title) {
  return !item.paperQuiet && illustratedPoint(item, title) &&
    (separateDenial(item.text, item.detail, item.performance.word) || framedPointWords(item))
}
// Only for an automatic, self-owned introduction. A new choice of
// illustration or a hand gesture still requires the ordinary checks.
function keepAlternative(item, title) {
  return !item.paperSober && !item.paperQuiet && !item.sceneLabel && !item.holdPenSubject &&
    illustratedPoint(item, title) && independentAlternative(item.text, item.detail, item.performance.word)
}
// This is a projection only. Never pass the original motif or detail to
// a renderer that could use them to look up another drawing.
function typeSpread(item, compact) {
  const { image, autoPhoto, ...point } = item
  const { id, owner, kind, action, items, phrase, source, word, label, accent } = point.performance
  return { ...point, paperBlank: true, paperQuiet: true, performance: {
    id, owner, kind, action, items, phrase, source, word, label, accent,
    picture: 'verse', variant: 'emphasis', paperQuiet: true, ...(compact && { layout: 'map' }),
  } }
}
// Keep the public points, images and links. A full-page performance otherwise
// fills the camera with one actor and hides the parent of the spoken point.
// These booleans live only on the current public projection. A preceding
// serious point can suppress a comic aside, never create one. Do not retain
// hidden text, look ahead, or allow stored flags to grant permissions.
function paperContext(graph, emphasis) {
  const disabled = graph.reactions === false || graph.speakerReactions === false
  const later = graph.speakerReactions === true && graph.reactions === false && Array.isArray(graph.spokenGestures)
    ? new Set(graph.spokenGestures) : null
  const branches = graph.branches.map(branch => {
    const fallback = contextGuards(branch.groups.flatMap(g=>g.items))
    return {
      ...branch,
      // Keep expressions on their own point. Before suppressing the
      // performance remove any generated chapter label derived from it.
      ...(branch.subjectTitle && /^片段\s*\d+$/u.test(branch.label) &&
        branch.groups.some(g => g.items.some(p => p.performance?.kind === 'aside' &&
          p.performance.label === branch.subjectTitle)) && { subjectTitle:undefined }),
      groups: branch.groups.map(group => {
        const chapter = seriousPoint(branch.label) || seriousPoint(group.label)
        return {
          ...group,
          items: group.items.map(item => {
            const local = fallback.get(item.id)
            const lead = automaticLead(item)
            const rejected = lead && disownedExcerpt(item)
            const blank = !!(item.paperProof || local?.paperProof || rejected ||
              (blankDrawing(item) && !(lead && !disabled && !chapter && !local?.paperSober &&
                keepAlternative(item, branch.label))))
            const held = blank || chapter || item.paperSober || local?.paperSober
            // Apply the normal drawing checks again after field planning.
            // A hand in fresh, complete speech can be drawn in isolation.
            // A mood, background or old illustration cannot use this path.
            const cue = !held && later?.has(item.id) && !item.holdPenSubject && !item.paperQuiet &&
              !item.mood && !item.feeling && !item.image && !item.artSlot && !item.actorId &&
              illustrationCue({...item,kind:'note',panel:true,w:640,label:item.text})
            const quiet = held || (disabled && !(cue && isLiveGesture(cue.id,cue.word)))
            if (!quiet && !blank) return item
            const next = { ...item, paperQuiet: true, paperBlank: blank }
            if (emphasis && blank && !chapter && !item.paperProof && !local?.paperProof &&
                !item.paperSober && !local?.paperSober && !rejected && lead &&
                spokenEmphasis(item, branch.label)) emphasis.add(next)
            delete next.mood
            // A speaker can name their own feeling in a screened replay. The
            // automatic library stays quiet, even when the literal aside stays.
            if (!blank && !chapter && !item.paperSober && !local?.paperSober &&
                graph.speakerReactions === true && graph.reactions === false) return next
            delete next.feeling
            if (next.performance?.kind === 'aside') delete next.performance
            else if (next.performance?.feeling) {
              const { feeling, ...shot } = next.performance
              next.performance = shot
            }
            return next
          }),
        }
      }),
    }
  })
  return { ...graph, branches }
}
// Only a fresh, self-owned quotation can replace a generic reaction.
// Keep authored fields and all media out, even if a later step drops them.
const objectFields = new Set([...ordinaryFields, 'mood', 'holdPenSubject'])
const asideFields = new Set(['id','owner','kind','action','label','accent','phrase','source','items','feeling'])

// A generic smile is a fallback. Only a fully spoken first-person gag
// can take its place, and only when the original smile is reproducible
// from this very line. An edited mood, another actor or any media wins.
function specificSmile(item) {
  if (item.mood !== 'happy' || item.role !== 'claim' || item.holdPenSubject ||
      !plainFields(item,objectFields) || typeof item.detail !== 'string' ||
      !item.text?.startsWith('我') || item.text.length > 31 || reactionFor(item.detail) !== item.mood) return
  const { performance: shot, mood, ...point } = item
  if (!shot || artWithheld(item) || artWithheld(shot) || blankDrawing(item)) return
  if (shot.kind === 'aside') {
    if (shot.id !== item.id || shot.owner !== item.id || shot.action !== 'introduce' ||
        shot.source !== item.text || shot.phrase !== item.text || !Array.isArray(shot.items) || shot.items.length ||
        !Object.keys(shot).every(k => asideFields.has(k)) || shot.feeling?.mood !== 'joy' ||
        !Object.keys(shot.feeling).every(k => k === 'mood' || k === 'word') ||
        !shot.label || !item.detail.includes(shot.label) ||
        shot.accent !== shot.label || shot.feeling.word !== shot.label) return
  } else if (!ownedQuotation(shot,item.id,item.text) || shot.label !== '' || shot.accent !== '' ||
      shot.word !== '' || !Object.keys(shot).every(k => leadFields.has(k) || k === 'quotation')) return
  const body = item.detail.replace(/^(?:哈{2,6}|嘿{2,5}|嘻{2,5})[，,、 \t]+/u,'').replace(/[。！!]+$/u,'')
  if (body !== item.text) return
  const cue = illustrationCue({...point, kind:'note', label:point.text, panel:true, w:640})
  if (livedAside(cue?.id) && cue.word === point.text) return point
}
function quotationWord(item) {
  const shot = item.performance
  if (!plainFields(item, objectFields) || artWithheld(item) || artWithheld(shot) ||
      shot.word !== '' || shot.label !== '' || shot.accent !== '' ||
      !Object.keys(shot).every(k => leadFields.has(k) || k === 'quotation') ||
      typeof item.detail !== 'string' ||
      (item.mood && (!gestureIsAction(item.mood) || reactionFor(item.detail) !== item.mood))) return
  return presentedWord(item)
}
// Keep only an existing document inspection. Recheck both visible captions
// so a removed step, an assigned plate or a stale actor cannot revive it.
const deskStep = new Set([...ordinaryFields, 'actorId'])
const deskFields = new Set(['id', 'owner', 'kind', 'action', 'label', 'accent', 'items',
  'source', 'phrase', 'steps', 'previousSteps', 'priorCount', 'priorMain', 'priorFlip'])
function inspectedDocument(item, group) {
  const shot = item.performance
  if (shot?.kind !== 'document' || shot.owner !== item.id || item.actorId || shot.source !== item.text ||
      !shot.accent || shot.items?.length || !Object.keys(shot).every(k => deskFields.has(k))) return false
  const step = shot.id === item.id ? item : group.items.find(p => p.id === shot.id)
  if (!step || (step !== item && (step.actorId !== item.id || step.performance)) ||
      shot.phrase !== step.text || documentInspection(step.text) !== shot.accent) return false
  const pair = step === item ? [item] : [item, step]
  if (pair.some(p => p.role !== 'claim' || !plainFields(p, deskStep) || blankDrawing(p) ||
      typeof p.detail !== 'string' || repeatKey(p.detail) !== repeatKey(p.text))) return false
  const check = directWorkflow(pair).at(-1)
  return check?.kind === 'document' && check.id === shot.id && check.owner === item.id &&
    check.action === shot.action && check.label === shot.label && check.accent === shot.accent
}
function speakingMap(graph, scenes, quotations) {
  let quoteVeto
  const plain = scenes && narratedMap(graph) && graph.theme === 'ink' && !graph.bridge &&
    ['auto', 'talk'].includes(graph.sceneMode)
  const keepText = quotations && plain
  // Use object identity for this pass only, never a saved id or flag.
  const emphasis = keepText ? new WeakSet() : null
  if (scenes && narratedMap(graph) && !graph.bridge) graph = paperContext(graph, emphasis)
  let activeId = graph.activeId
  // Data-bearing objects belong to the map in every motion mode. Replacing
  // them by the last sentence loses the earlier rows and their relationships.
  // The compact scene keeps its parent and spoken words in view together.
  const owners = new Set()
  if (scenes && narratedMap(graph)) for (const b of graph.branches)
    for (const group of b.groups) for (const p of group.items)
      if (!p.artSlot && !p.poster && !p.hasNotes &&
        ((!p.image && isSubject(p.performance) && p.performance.owner === p.id) ||
          (plain && publicSerial(b) && inspectedDocument(p, group)) ||
          (!graph.bridge && illustratedPoint(p, b.label)))) owners.add(p.id)
  const branches = graph.branches.map((branch) => ({
    ...branch,
    groups: branch.groups.map((group) => ({
      ...group,
      items: group.items.map((item) => {
        if (!item.performance && !item.actorId) return item
        if (emphasis?.has(item)) return typeSpread(item, true)
        if (plain && item.mood === 'happy' && publicSerial(branch) &&
            graph.reactions === true && graph.speakerReactions === true &&
            !(quoteVeto ??= adjacentVeto(graph.branches)).has(item)) {
          const smile = specificSmile(item)
          if (smile) return smile
        }
        if (owners.has(item.id)) {
          const { image, autoPhoto, ...point } = item
          // A contextual veto is projection-only. Pass no neighbouring text
          // or permissions to a plate when resolving its optional pen art.
          if (image || autoPhoto) point[heldPrint] = true
          // The planner marked an automatic library image, which this
          // projection just released. A real picture still keeps its slot.
          if (point.visual === 'image' && point.mark === null && replaceablePrint(item))
            point.visual = 'text'
          const performance = { ...item.performance, layout: 'map' }
          if (item.paperQuiet && performance.kind === 'spread') performance.paperQuiet = true
          return { ...point, performance }
        }
        if (owners.has(item.actorId) && !item.artSlot) return item
        const { performance, actorId, ...point } = item
        if (performance?.kind==='print' || performance?.picture==='river') point[heldScene] = true
        // Dropping a spread with a different owner or source cannot turn
        // the remaining excerpt into a free slot for a replacement pen.
        if (performance?.kind === 'spread' && performance.picture && performance.picture !== 'verse' &&
            (performance.id !== item.id || performance.owner !== item.id || performance.source !== item.text ||
             performance.phrase !== item.text || !item.text?.includes(performance.word))) point.paperBlank = true
        // Releasing an assigned role for text layout cannot turn it into
        // evidence for an interaction. Carry only the veto, never its text.
        if (actorId || (performance && (performance.manual || performance.live || performance.cover ||
            performance.image || performance.artSlot || performance.items?.length || artWithheld(performance) ||
            performance.action==='revise' || performance.owner!==item.id))) point[landing] = false
        if (plain && !actorId && !item.artSlot && ownedQuotation(performance, item.id, item.text) &&
            quotationEligible(branch, group, item)) {
          quotations?.set(item.id, performance)
          const word = publicSerial(branch) ? quotationWord(item) : undefined
          if (word !== undefined) {
            if (!word || item.holdPenSubject || (quoteVeto ??= adjacentVeto(graph.branches)).has(item))
              point.paperBlank = true
            else {
              delete point.mood
              point[objectSlot] = word
            }
          }
        }
        if (!item.artSlot && item.id === graph.activeId && performance?.id &&
            (!graph.livePointId || graph.livePointId === graph.activeId) && !graph.shortFocus)
          activeId = performance.id
        return point
      }),
    })),
  }))
  if (activeId !== graph.activeId && !branches.some((b) => b.groups.some((g) => g.items.some((p) => p.id === activeId))))
    activeId = graph.activeId
  return { ...graph, narrated: scenes && graph.narrated, simpleMotion: true, branches, activeId }
}
// An older snapshot may go straight to print, without re-running the
// selectors. Remove only known automatic art. A supplied page, a manual
// drawing, a credited result and the footprint of a lookup stay intact.
function sourceSnapshot(p) {
  const shot = p.performance
  // A previously automated spread can lose ownership after an edit.
  // A stale shot must not skip all source checks simply because it no
  // longer qualifies as a fresh introduction. Keep assigned art intact.
  if (shot?.kind === 'spread' && shot.action === 'introduce' && shot.id === p.id &&
      !shot.manual && !shot.live && !shot.cover && !shot.quotation && !shot.image &&
      !shot.artSlot && !shot.items?.length && !p.actorId && !p.manualPhoto && !p.poster &&
      !p.artSlot && (!p.image || replaceablePrint(p)) && p.detail && shot.source && shot.phrase &&
      (p.edited || p.manual || shot.owner !== p.id || shot.source !== p.text || shot.phrase !== p.text) &&
      blankDrawing(p)) {
    const { performance, ...point } = p
    return { ...point, paperBlank: true, paperQuiet: true }
  }
  // Text projections are never inputs. Reopening must start from the
  // original automatic decision, not from a previous frame's permission.
  if (shot?.kind === 'spread' && shot.picture === 'verse' && shot.variant === 'emphasis' &&
      !shot.manual && !p.manual && !p.image && !p.artSlot) {
    const { performance, ...point } = p
    return { ...point, paperBlank: true, paperQuiet: true }
  }
  // Old maps can retain an automatic illustration from before the name
  // was promoted. It must not displace the literal spelling notice.
  // Keep explicitly assigned art, linked objects and saved user choices.
  if (namingFragment(p.text) && shot && shot.id === p.id && shot.owner === p.id &&
      !p.actorId && !p.manual && !p.manualPhoto && !p.generated && !p.image &&
      !p.artSlot && !p.poster && !p.hasNotes && !shot.manual && !shot.live &&
      !shot.cover && !shot.image && !shot.artSlot && !shot.items?.length &&
      shot.action === 'introduce' && !shot.statedTotal && !shot.main) {
    const point = { ...p }
    delete point.performance
    return point
  }
  const spread = shot?.kind === 'spread' && !shot.manual && !shot.cover &&
    shot.id === p.id && shot.owner === p.id
  const slot = p.artSlot
  const local = (p.autoPhoto === true || p.pendingPrint || slot?.state === 'fallback') &&
    p.image && localPrints.has(p.image)
  if ((!spread && !local) ||
      (!avoidSubstitute(p.text) && !avoidSubstitute(p.detail) && !namingFragment(p.text))) return p
  const point = {...p, paperBlank:true, paperQuiet:true}
  if (spread) delete point.performance
  if (!local) return point
  const interim = slot?.kind === 'photo' && p.pendingPrint === true && slot.state === 'pending' &&
    Object.keys(slot).every(k => ['kind','state','wrapAt'].includes(k))
  const fallback = slot?.state === 'fallback' && ['photo','illustration'].includes(slot.kind) &&
    slot.credit === '本机贴图' &&
    Object.keys(slot).every(k => ['kind','state','wrapAt','credit'].includes(k))
  const automatic = (!slot && p.autoPhoto === true) || (p.autoPhoto === undefined && (interim || fallback))
  delete point.autoPhoto
  if (!automatic || p.poster || p.generated || p.generatedBy || p.manual || p.manualPhoto || p.hasNotes ||
      p.automatic === false || p.source || p.credit || p.license || p.author || p.provider ||
      p.approved || p.reviewed || p.visuallyChecked || p.candidate) return point
  delete point.image
  delete point.pendingPrint
  if (fallback) {
    point.artSlot = {...slot, state:'empty'}
    delete point.artSlot.credit
  }
  return point
}
// A previous projection may still own an illustration when a public
// point loses permission. Discard cached rendering instructions before
// *any* layout path, including static maps and full-scene exports.
function recheckArt(graph) {
  let dropped = false
  const branches = graph.branches.map(b => {
    let changed = false
    const groups = b.groups.map(g => {
      let dirty = false
      const items = g.items.map(p => {
        if (!artWithheld(p)) {
          const checked = sourceSnapshot(p)
          if (checked !== p) dirty = changed = dropped = true
          return checked
        }
        const point = {...p, paperBlank:true, paperQuiet:true}
        for (const k of ['mood','feeling','penKey','penWord','performance','artSlot',
          'image','autoPhoto','generated','poster','actorId']) delete point[k]
        dirty = changed = dropped = true
        return point
      })
      return dirty ? {...g,items} : g
    })
    return changed ? {...b, subjectTitle:undefined, groups} : b
  })
  return dropped ? {...graph,branches} : graph
}
// A full spread and a fallback pen card can contain exactly the same
// illustration. Suppress only the latter, after measuring both cards.
// Do not rotate to a different picture or change any public source.
function repeatedInk(graph,byId) {
  let last, serial
  for (const b of graph.branches) {
    const number = Number(/^片段\s*(\d+)$/u.exec(b.label)?.[1])
    if (!number || number!==serial+1) last=undefined
    serial=number
    if (!number || b.groups.length!==1 || b.groups[0].label) {
      last=undefined
      continue
    }
    for (const point of b.groups[0].items) {
      if (artWithheld(point)) continue
      const n = byId.get(point.id)
      if (!n?.compact || n.role!=='claim' || n.label!==point.text || !n.label ||
          n.image || n.artSlot || n.actorId || n.paired || n.replyTo || n.manual || n.hasNotes ||
          n.performance?.manual || n.performance?.live || n.performance?.cover || blankDrawing(point)) {
        last=undefined
        continue
      }
      const turn = sameTurnKey(point.detail || point.text,point.text)
      if (last && last.speakerId===point.speakerId &&
          last.speaker===point.speaker && last.who===point.who) {
        const old = last.node
        const id = last.turn===turn && !n.performance &&
          (old.penKey || (sketchablePlate(old.performance) && spreadDrawing(old.performance)?.[0]))
        // An explicit "look again" can repeat even the exact same sentence.
        const exact = id && (!n.penKey || (n.penKey===id && !illustrationCue(n,new Set([id]))))
        if (!n[landing] && (exact || (old.penKey && repeatsAction(n,old.penKey)))) {
          delete n.penKey
          delete n.penWord
          if (n.performance) {
            delete n.performance
            delete n.sharedTitle
            n.visual='text'
          }
          n.paperBlank = true
          continue
        }
      }
      last={turn,node:n,speakerId:point.speakerId,speaker:point.speaker,who:point.who}
    }
  }
}
export function layoutField(graph, {scenes = true, simpleMotion = false} = {}) {
  if (graph?.engineVersion === 2 && graph.branches) graph = recheckArt(graph)
  // Keep the public reference only for this layout pass. Size and pack the
  // text before associating the action, so it never allocates an art panel.
  const quotations = simpleMotion && scenes ? new Map() : null
  const placed = simpleMotion && graph.engineVersion === 2
    ? measureAndPlace(speakingMap(graph, scenes, quotations))
    : !scenes && narratedMap(graph) ? measureAndPlace({ ...graph, narrated: false }) : null
  if (placed) graph = placed.graph
  const { order, blocks, excerpts } = placed?.measured || buildBlocks(graph)
  const modern = graph.engineVersion === 2
  const placements =
    (modern && graph.placements) || stablePlaces(blocks, null, [], graph.links, graph.sceneMode)
  const nodes = [],
    links = [],
    zones = []
  for (const b of blocks) {
    const { side, x: anchor, y } = placements?.[b.id] || b.place
    stackFieldLists(b, graph)
    for (const n of b.nodes) {
      n.side = side
      n.index = b.index
      n.x = anchor + (b.composed ? 1 : side) * n.x
      n.y += y
      const quote = quotations?.get(n.id)
      if (quote && !n.paired && !n.penKey && n.kind === 'note' && n.panel && !n.performance && n.label === quote.phrase)
        n.performance = { ...quote, layout: 'map' }
      nodes.push(n)
      // The local tree records ownership, independent of semantic edges.
      // A collection is a navigational grouping, not a claim of causality.
      if (n.linkTo) {
        const reference = b.hub.collection && !b.arc && n.kind === 'group'
        links.push({
          from: n.linkTo,
          to: n.id,
          kind: reference ? 'reference' : 'local',
          label: reference ? '同谈' : n.linkTo === n.replyTo ? '回应' : '',
          implicit: !reference,
        })
      }
    }
    if (b.hub.compact)
      zones.push({ id: 'clip-' + b.id, index: b.index, owner: b.id, ...enclose(b.nodes, 17) })
    if (b.composed) {
      zones.push({
        id: 'scene-' + b.id,
        index: b.index,
        owner: b.id,
        composition: true,
        priority: b.hub.priority,
        ...enclose(b.nodes, 30),
      })
    }
    for (const id of new Set(b.nodes.map((n) => n.inside).filter(Boolean))) {
      const group = b.nodes.filter((n) => n.inside === id)
      for (const column of new Set(group.map((n) => n.column))) {
        const local = group.filter((n) => n.column === column)
        zones.push({
          id: id + '-' + column,
          index: b.index,
          owner: id,
          composition: b.composed,
          section: b.composed,
          ...(b.arc ? { arc: true } : {}),
          ...enclose(local, b.arc ? 29 : 14),
        })
      }
    }
  }
  if (!nodes.length) {
    const title = graph.title || '现场记录'
    const hit = !graph.simpleMotion && narratedMap(graph) && !graph.cover && ['auto','talk'].includes(graph.sceneMode) &&
      title.length <= 26 && !avoidSubstitute(title) && pictureFor(title)
    nodes.push({
      id: 'root',
      label: graph.title || '现场记录',
      image: graph.cover,
      kind: 'core',
      owner: 'root',
      index: 0,
      x: 0,
      y: 0,
      w: 940,
      h: 150 + Math.max(1, Math.ceil(glyphs(graph.title) / (graph.cover ? 10 : 14))) * 84,
      opening: true,
      font: 60,
      ...(hit && {w:800,h:424,performance:{
        id:'root',owner:'root',kind:'spread',picture:hit.picture,word:hit.word,
        action:'introduce',label:hit.word,phrase:title,cover:true
      }}),
    })
  } else if (graph.cover) {
    // A supplied cover belongs to the document, never to the ancestry of
    // one of its trees. Its real bounds participate in overview and export.
    const bounds = enclose(nodes)
    const h = Math.max(212, 68 + Math.ceil(glyphs(graph.title) / 11) * 70)
    nodes.push({
      id: 'root',
      kind: 'core',
      owner: 'root',
      cover: true,
      opening: false,
      index: 0,
      label: graph.title || '现场记录',
      image: graph.cover,
      font: 52,
      w: 900,
      h,
      x: bounds.x,
      y: bounds.y - (bounds.h + h) / 2 - 98,
    })
  }
  const byId = new Map(nodes.map((n) => [n.id, n]))
  if (simpleMotion && scenes && modern && narratedMap(graph) && !graph.bridge &&
      ['auto','talk'].includes(graph.sceneMode)) repeatedInk(graph,byId)
  const known = new Set(),
    valid = []
  // An explicit relationship carries more information than an island's
  // implicit spoke, even when the semantic arrow points back to the core.
  const pair = (a, b) => JSON.stringify(a < b ? [a, b] : [b, a])
  const semantic = new Set()
  const inputs = new Set()
  const captions = new Set()
  for (const e of graph.links || []) {
    const source = byId.get(e.from),
      target = byId.get(e.to)
    if (!source || !target || e.kind === 'local') continue
    semantic.add(pair(e.from, e.to))
    if (
      source.owner === target.owner &&
      source.visual === 'variable' &&
      target.formula &&
      (e.kind === 'input' || e.kind === 'example')
    )
      inputs.add(e.from)
  }
  if (graph.sceneMode === 'interview') {
    for (const n of nodes) {
      if (!n.replyTo || n.linkTo === n.replyTo || semantic.has(pair(n.id, n.replyTo))) continue
      if (byId.get(n.replyTo)?.kind === 'note')
        links.push({ from: n.replyTo, to: n.id, kind: 'reference', label: '回应' })
    }
  }
  for (const e of [...links, ...(graph.links || [])]) {
    if (e.kind === 'local' && (semantic.has(pair(e.from, e.to)) || inputs.has(e.to))) continue
    const key = e.from + '|' + e.to + '|' + e.kind
    if (e.from !== e.to && byId.has(e.from) && byId.has(e.to) && !known.has(key)) {
      known.add(key)
      // A bundle of inputs converges on the same side of the equation.
      // Keep every dependency, but label a shared operation only once.
      if (inputs.has(e.from) && byId.get(e.to).formula) {
        const operation = e.to + '|' + e.label
        const caption = byId.get(e.to).formula.central && !captions.has(operation)
        valid.push(caption ? e : { ...e, label: '' })
        captions.add(operation)
      } else valid.push(e)
    }
  }
  // Dotted thread = succession of public fragments, never a semantic
  // relationship. Do not bridge gaps in numbering or cross named topics.
  if (narratedMap(graph)) {
    let last
    for (const block of blocks) {
      const hub = block.hub
      const serial = hub.compact && /^片段\s*(\d+)$/u.exec(hub.sequenceLabel || hub.label)?.[1]
      if (last && serial && Number(serial) === last.serial + 1 && !semantic.has(pair(last.id, hub.id)))
        valid.push({ from: last.id, to: hub.id, implicit: true, kind: 'timeline', label: '' })
      last = serial && { id: hub.id, serial: Number(serial) }
    }
  }
  const wires = routeConnections(valid, nodes, byId)
  const extent = enclose([...nodes, ...wires.flatMap((w) => w.bounds)], 12)
  const active = byId.get(graph.activeId)
  const compact = excerpts || (modern && !!active?.compact)
  const newest =
    compact &&
    active?.kind === 'core' &&
    nodes.findLast((n) => n.kind === 'note' && n.owner === active.id && n.label)
  const world = {
    byId,
    nodes,
    wires,
    extent,
    zones,
    activeId: newest?.id || graph.activeId,
    order,
    excerpts: compact,
    ...(simpleMotion && { simpleMotion: true }),
    ...(!scenes && { hideScenes: true }),
    ...(narratedMap(graph) && {narration:true}),
  }
  if (modern) {
    world.engineVersion = 2
    world.revision = graph.revision
    world.aliases = graph.aliases
    world.companions = (graph.companions || []).filter((id) => byId.has(id))
    const bridge = graph.bridge
    if (
      bridge?.focus &&
      bridge.focus === world.activeId &&
      byId.has(bridge.focus) &&
      bridge.from !== bridge.to &&
      [bridge.from, bridge.to].every((id) => byId.get(id)?.kind === 'core') &&
      typeof bridge.label === 'string' &&
      bridge.label.length <= 24 &&
      bridge.label.trim()
    )
      world.bridge = bridge
  }
  return world
}
