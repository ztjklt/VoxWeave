import {
  sceneEvidenceSteps,
  sceneItems,
  sceneLead,
  withSceneLead,
  retractedImpact,
  interruptsPreview,
  pendingRebuildPromise,
  retainsInformation,
} from './sceneEvidence.js'
import { isQuestion, disputed } from './statementChecks.js'
import { normalizeFormulaNumber } from './engine/formulaSyntax.js'

// The only durable source for an illustration is the *projected* graph.
// Rebuild from scratch after undo, reclassification, redaction or a replay
// seek. A topic header may resolve a noun but cannot assert an event.
const topics = {
  wetland: /湿地|潮滩|红树|滩涂|[一二两三四五六七八九十百\d]条(?:原生态的?)?河[涌冲]/u,
  grove: /树林|森林|林地|林木|山林|林子|竹林|(?:一片|成片|大片|很多|大量|一群)(?:的)?(?:老|古|大)树|古树群/u,
  town: /老街|旧街|街区|老城|旧城|古城|古镇|老镇|老巷|古街|老房|老屋|老宅|古宅|古建|历史(?:建筑|文化区)|骑楼/u,
}
export const storyNoun = { wetland: '湿地', town: '老街', grove: '森林' }
// A regulation, or a comparison between conservation and urban planning,
// gives no new survey of the shoreline. Keep these on the map instead of
// opening a fresh, intact landscape after a discussion of damage.
const policyNotice =
  /(?:发文|出台了?(?:一个|一份)?文件|出了?(?:一个|一份)文件)[，,\s]*(?:就会|将|会)?加强对?[\p{Script=Han}]{2,7}(?:保护|监管|管理|治理)[。.!！]?$/u
function generalPolicy(text) {
  if (/原地|这里|这片|当地|砍伐|填埋|补种|推平/u.test(text)) return false
  if (policyNotice.test(text)) return true
  if (!/(?:湿地|滩涂|潮滩|红树林)的?保护(?!区)/u.test(text) ||
      /河[涌冲]|岸边|公顷|亩|砍|伐|填|铲|栽|修复|恢复|复绿|保留|受损|破坏|拆迁/u.test(text)) return false
  return /为什么|如何|怎么|意义|相似|相同|异同|类似|差别|区别|共同点/u.test(text) ||
    /^(?:我们)?(?:做|谈谈|讨论|说到)?(?:沿海|滨海)?(?:湿地|滩涂|潮滩|红树林)的?保护[。.!！]?$/u.test(text)
}
// A plan to pass under a neighbourhood and a plan to protect its
// buildings have distinct visual marks. Neither one is a completed job.
const routeText =
  /(?:走线|线路|路线|地铁|铁路|轨道|号线).{0,32}(?:穿过|穿越|经过|通过|下穿|途经)|(?:地铁|铁路|号线).{0,16}(?:规划|走线|线路)/u
const railTopic = /地铁|铁路|轨道|号线/u
export const differentRoute = /河流|河道|小河|河涌|公路|道路|管道|管线|水管|排水管|电缆|电线|光缆|光纤|步道|公交|骑行|走路|徒步|游客|游览|旅游路线|改线/u
const tentativeRail = /听说|据说|转述|据称|引述|传言|取消|尚待|暂缓|存疑|避免|否认|禁止|传闻|可能|也许|据悉|假如|要是|[“”「」"']/u
export const railIntroduction = (text) => typeof text === 'string' && railTopic.test(text) &&
  /(?:地铁|铁路|轨道交通|号线)(?:的?(?:走线|线路|路线|规划|项目))?[，,。！!\s]*$/u.test(text) &&
  !differentRoute.test(text) && !interruptsPreview(text) && !tentativeRail.test(text)

const routeSubject = /^(?:这个|这条|这|该|本)?(?:(?:[\d一二三四五六七八九十]+号线的?)?(?:地铁|铁路|轨道交通)(?:的?(?:走线|线路|路线))?|(?:走线|线路|路线)|[\d一二三四五六七八九十]+号线)$/u
const districtSuffix = /(?:这样的|的)?(?:一[个片处])?(?:历史文化街区|历史街区|历史文化区域|历史文化区|老街区?|老城区|旧街区)[。！!，,]?$/u

// While the district is already on screen, only add a stroke over the
// existing miniature. A named location must match the current public
// note. “这个路线” alone says nothing about the type of transport.
export function routeOnTown(text, label, recentRail = false) {
  if (!label || !text || interruptsPreview(text) || differentRoute.test(text) || tentativeRail.test(text)) return false
  const line = text.replace(/\s+/gu, '').replace(/^(?:而且|另外)[，,]?/u, '')
  const [subject, destination, extra] = line.split(/(?:刚好|正好)?(?:将会|会|将|拟|计划)(?:从|要)?(?:穿过|下穿|穿越|经过|途经)/u)
  if (!destination || extra !== undefined || !routeSubject.test(subject) || !districtSuffix.test(destination)) return false
  if (!recentRail && !railTopic.test(subject) && !railIntroduction(label)) return false
  const place = destination.replace(districtSuffix, '')
  return !place || /^(?:这片|这个|这里)$/u.test(place) ||
    (/^[\p{Script=Han}]{2,8}$/u.test(place) && !/另外|另一|其他|别的|原来/u.test(place) && label.includes(place))
}
export function followsRailPlan(text, lead) {
  // “其中四条会穿过…” needs the adjacent public railway reference.
  // A count by itself doesn't distinguish a rail line from a waterway.
  return !!lead && railTopic.test(lead) && !differentRoute.test(lead + text) &&
    !interruptsPreview(lead) && !interruptsPreview(text) &&
    /^(?:而且|而)?(?:其中的?|这里面|这)[一二两三四五六七八九十百\d]+条(?:是|都)?(?:将|会|计划|拟|准备)(?:要|从)?(?:穿过|穿越|经过|下穿|途经)/u.test(text) &&
    /历史(?:文化)?(?:街区|城区|区域|保护区)|历史文化区|老街|旧街/u.test(text)
}
const riskText =
  /(?:可能|需要?|面临|涉及|预计|计划|准备|拟|担心|将要?|恐怕).{0,12}拆(?:迁|除|掉|毁)|拆迁范围包括/u
const keepText =
  /(?:决定|将|原地|明确|已经?|确认|最终|获准|答应)(?:予以|原地|会|要)?保留|保留下来|(?:不再|不会|不用|决定不)拆(?:迁|除|掉|毁)/u
function planning(text) {
  if (
    isQuestion(text) ||
    disputed.test(text) ||
    /如果|假设|谣言|并非|更正|口误|听说|传闻|没有证据|不确定|不是|否认/u.test(text)
  )
    return {}
  return {
    route: routeText.test(text) && !differentRoute.test(text) && !/不(?:应|会|再)?穿|不应从|禁止|避开|取消/u.test(text),
    protection:
      keepText.test(text) &&
      !retainsInformation(text) &&
      !/若|能否|是否|未|不一定|没有|可能|取消|希望/u.test(text)
        ? 'keep'
        : riskText.test(text) && !/没有|并不|不需要|避免|不必/u.test(text)
          ? 'risk'
          : undefined,
  }
}
export function initialStory(subject) {
  return {
    subject,
    water: 'intact',
    trees: 'intact',
    site: 'intact',
    phase: 'intact',
    signal: 'mention',
    impact: 'site',
  }
}
export function advanceStory(before, steps) {
  const next = { ...before }
  delete next.rows
  delete next.alsoWater
  for (const { subject, signal, impact, phase, action } of steps) {
    if (subject !== next.subject || signal === 'mention') continue
    // An aside about a former state is not an instruction to rewind.
    if (phase === 'intact' && next.phase !== 'intact') continue
    next.signal = signal
    next.impact = impact
    delete next.plan
    if (signal === 'plan' && action) next.plan = action
    if (signal !== 'fact' || !phase) continue
    next.phase = phase
    if (subject !== 'wetland') continue
    // Grading the bank does not establish that a tributary was filled or
    // a tree felled. Whole-site recovery can conclude both earlier losses.
    if (impact === 'site') next.site = phase
    const wholeRecovery = impact === 'site' && phase === 'restored'
    if (impact === 'both' || impact === 'trees' || wholeRecovery) next.trees = phase
    if (impact === 'both' || impact === 'water' || wholeRecovery) next.water = phase
  }
  return next
}
function publicItem(p) {
  return p && !p.hidden && !p.withdrawn && !p.private
}
function eligible(p) {
  return publicItem(p) && p.id && typeof p.text === 'string' && !p.formula && !p.poster
}

// A live outline can split one place into "生态破坏", "河涌保护" and a
// later undertaking. Only join an explicit return to one established loss.
// Never treat the topic title, a common noun, or the order of the layout
// as evidence that work took place.
const resetSite =
  /另[一有个]|别处|异地|其他|换个|下一个|第二[片处个]|新[的建]?湿地|回到.{0,8}(?:街|区|口)|[东南西北]区|[村镇市县省]的?(?:另|湿地|河涌|红树)|撤回|说错|更正|不对|并未|其实没/u
const liveTerrain = new WeakMap()
export const wetlandBackdrop = (stories) => liveTerrain.get(stories)
function countValue(raw) {
  // “一两亩” and “两三条” express a range, not 12 or 23.
  if (/[一二两三四五六七八九]{2}/u.test(raw)) return null
  return normalizeFormulaNumber(raw)
}
export function wetlandLabel(label) {
  return label.replace(
    /(?<![\d.])[零〇一二两三四五六七八九十百千万]+(?=多?(?:亩的?红树|条(?:原生态的?)?河涌))/gu,
    (n) => countValue(n) ?? n,
  )
}
function area(step) {
  // A largely felled stand's size is not the acreage actually cut.
  if (!step?.quantity?.endsWith('亩') || step.extent) return
  return countValue(step.quantity.replace(/^(大概|大约|约)/u, '').slice(0, -1))
}
export function sameShore(text, steps, backdrop) {
  if (!backdrop || resetSite.test(text)) return false
  const planting = steps.find((s) => s.action === 'plant')
  if (planting)
    return !!backdrop.area && area(planting) === backdrop.area && /重建|原地|这里|这个地方/u.test(text)
  return steps.some(
    (s) =>
      (s.signal === 'survivor' || s.action === 'keep') &&
      ((s.impact === 'water' && /(?:原地|剩|还活着)/u.test(text) && /条(?:原生态的?)?河[涌冲]/u.test(text)) ||
        (s.impact === 'trees' && /两岸|沿岸|岸边/u.test(text) && /亩的?红树/u.test(text))),
  )
}

function joinPublicNotes(index, order, notes) {
  let backdrop, at
  for (const [i, id] of order.entries()) {
    const note = notes.get(id)
    if (!note) continue
    const { p, steps, context } = note
    const story = index.get(id)
    if (story?.subject === 'town' && story.phase === 'intact' && !story.route &&
        followsRailPlan(p.text, notes.get(order[i - 1])?.p.text)) {
      index.set(id, { ...story, route: true, protection: undefined, signal: 'mention' })
    }
    const changed = resetSite.test(context + p.text) || retractedImpact(p.text)
    if (i - at > 18 || changed) backdrop = null
    if (story?.subject !== 'wetland') continue
    story.live = true
    const change = steps.findLast((s) => s.subject === 'wetland' && s.signal === 'fact' && s.phase)
    if (change) {
      backdrop = null
      if (
        !changed &&
        change.action === 'cut' &&
        story.trees === 'damaged' &&
        story.water === 'damaged' &&
        /红树/u.test(p.text) &&
        area(change)
      ) {
        at = i
        const { site, trees, water } = story
        const size = area(change)
        backdrop = {
          key: JSON.stringify([id, size, site]),
          artKey: story.key,
          area: size,
          terrain: { site, trees, water, phase: 'damaged' },
        }
      }
    } else if (story.phase === 'intact' && sameShore(p.text, steps, backdrop)) {
      // The observation and the promise have their own public note
      // identities. Only the drawing remains on the same piece of land.
      Object.assign(story, backdrop.terrain, { artKey: backdrop.artKey })
    }
  }
  if (backdrop) liveTerrain.set(index, backdrop)
}

export function storiesFor(graph) {
  const index = new Map()
  if (graph?.engineVersion !== 2) return index
  const live = Array.isArray(graph.storyOrder) && new Map()
  for (const b of graph.branches || []) {
    if (!publicItem(b)) continue
    const points = []
    for (const group of b.groups || [])
      if (publicItem(group)) for (const p of group.items || []) if (eligible(p)) points.push({ p, group })
    if (points.every(({ p }) => Number.isFinite(p.cue))) points.sort((a, b) => a.p.cue - b.p.cue)
    const bySubject = new Map()
    const turns = new Map()
    const cityNotes = new Map()
    let lastWetlandCue
    let last,
      previous,
      lead = ''
    for (const { p, group } of points) {
      const context = [b.label, group.label].filter(Boolean).join(' ')
      if (generalPolicy(p.text)) {
        lead = ''
        previous = null
        if (live && !p.mark) live.set(p.id, { p, steps: [], context })
        continue
      }
      const retract = retractedImpact(p.text)
      const steps = sceneEvidenceSteps(withSceneLead(retract ? '' : lead, p.text), context, {
        actions: true,
        quantities: !!live,
      })
      if (live && !p.mark) live.set(p.id, { p, steps, context })
      lead = sceneLead(p.text)
      // ASR may split “不对，河涌一条也没填” into the next point. Replay
      // only the preceding loss, preserving its other clauses, earlier
      // evidence, and the original snapshot for anyone seeking backwards.
      if (retract && previous?.subject === 'wetland') {
        const i = previous.steps.findLastIndex(
          (s) => s.subject === 'wetland' && s.impact === retract && s.phase === 'damaged',
        )
        if (i >= 0) {
          const restored = advanceStory(
            previous.before,
            previous.steps.filter((_, j) => j !== i),
          )
          bySubject.set('wetland', restored)
          const turn = turns.get(Number.isFinite(p.cue) ? p.cue : group)
          if (turn?.at(-1)?.id === previous.id) turn.pop()
        }
      }
      const direct = steps.findLast(
        (s) => topics[s.subject].test(p.text) || topics[s.subject].test(context) || bySubject.has(s.subject),
      )
      // Do not turn an unrelated reference to a single tree, a generic
      // demolition or a waterway into a whole location.
      const town = planning(p.text)
      const urban =
        bySubject.has('town') &&
        (town.route || town.protection) &&
        /街|拆迁|地铁|纪念馆|图书馆|古建|铁路|走线|历史文化区/u.test(context + p.text)
      // A date can be the final line under a survey heading. It keeps
      // the established backdrop, but is never evidence for an action.
      const datedSurvey =
        !direct &&
        previous?.group === group &&
        previous.subject === 'wetland' &&
        previous.steps.some((s) => s.subject === 'wetland') &&
        /^(?:可是|然而|但是?)?(?:去到|等到|到了?|再到)?[零〇一二三四五六七八九\d]{4}年(?:的?时候)?(?:就|已经)?变成了?这样[。！!]?$/u.test(
          p.text,
        )
      const subject =
        direct?.subject ||
        (urban ? 'town' : datedSurvey || (last && topics[last].test(context)) ? last : null)
      previous = null
      if (
        !subject ||
        (!bySubject.has(subject) &&
          !topics[subject].test(p.text) &&
          !steps.some((s) => s.subject === subject && s.phase))
      )
        continue
      const before = bySubject.get(subject) || initialStory(subject)
      const state = advanceStory(before, steps)
      // Carry physical changes forward. A highlight or proposal belongs to
      // the observation that introduced it, not to a later policy discussion.
      if (
        subject === 'wetland' &&
        ['survivor', 'plan', 'risk'].includes(state.signal) &&
        (!Number.isFinite(p.cue) || p.cue !== lastWetlandCue) &&
        !steps.some((step) => step.subject === subject && step.signal !== 'mention')
      ) {
        state.signal = state.phase === 'intact' ? 'mention' : 'fact'
        delete state.plan
      }
      if (subject === 'wetland') lastWetlandCue = p.cue
      previous = { id: p.id, before, steps, subject, group }
      if (subject === 'town') {
        if (town.route) state.route = true
        if (state.phase !== 'intact') delete state.protection
        else if (town.protection) state.protection = town.protection
        if (!p.mark && town.protection) {
          const slot = town.protection === 'keep' ? 'keep' : /拆迁范围包括/u.test(p.text) ? 'scope' : 'risk'
          cityNotes.set(slot, p.id)
        }
      }
      state.key = b.id + '/' + subject
      bySubject.set(subject, state)
      last = subject
      // A route-only point can concern a different part of the line.
      // Keep the earlier decision for a return to the whole district.
      const routeOnly = subject === 'town' && town.route && !town.protection && state.phase === 'intact'
      const focus = routeOnly ? { ...state, protection: undefined, signal: 'mention' } : state
      if (!p.mark) index.set(p.id, focus)
      // Keep public ids in spoken order, even if the writer split the
      // clauses of one sentence across several neighbouring groups.
      if (subject === 'wetland' && !p.mark) {
        // A live microphone has no playable timecode. Only its own public
        // group may supply adjacent rows, never another untimed branch.
        const key = Number.isFinite(p.cue) ? p.cue : group
        const turn = turns.get(key) || []
        turns.set(key, turn)
        const observed = steps.findLast((s) => s.subject === subject)
        turn.push({ id: p.id, signal: observed?.signal, impact: observed?.impact })
        const matching = turn.filter(
          (item) => item.signal === state.signal && ['plan', 'fact'].includes(item.signal),
        )
        const rows = matching.length >= 2 && matching.at(-1).id === p.id ? matching : turn
        if (rows.length > 1 && rows.length <= 4) state.rows = rows.map((item) => item.id)
        if (state.rows && state.signal === 'survivor' && state.impact === 'trees' &&
            rows.some((item) => item.signal === 'survivor' && item.impact === 'water'))
          state.alsoWater = true
      }
      // Selecting a section reviews the last public state in that section.
      // A branch outside its own subject never inherits a passing example.
      if (group.id && topics[subject].test(group.label)) index.set(group.id, focus)
      if (b.id && topics[subject].test(b.label)) index.set(b.id, state)
    }
    // A return to an urban project may focus the core instead of a note.
    // Require both a publicly established neighbourhood and an actual
    // planning point. An unrelated wetland aside must not take its place.
    const city = bySubject.get('town')
    if (b.id && city && b.collection && /拆迁|街区改造|旧城改造/u.test(b.label) && cityNotes.size) {
      const rows = ['risk', 'scope', 'keep']
        .map((k) => cityNotes.get(k))
        .filter(Boolean)
        .slice(-2)
      index.set(b.id, { ...city, ...(rows.length >= 2 && { rows }) })
    }
  }
  if (live) joinPublicNotes(index, graph.storyOrder, live)
  return index
}

// Only a counted waterway in a wetland note is unambiguous. Keep the
// graph, transcript, quotations and unrelated senses of 冲 untouched.
export function storyNode(node, story) {
  if (node.kind !== 'note' || story?.subject !== 'wetland' || !node.label || node.formula || node.mark)
    return node
  let label = node.label
    .replace(
      /([一二两三四五六七八九十百千\d]+多?条(?:原生态的?)?)河冲(?=$|[，。；、]|基本|都|给|被|填|原地|保留|还活着)/gu,
      '$1河涌',
    )
    .replace(/河涌(基本上?)?给填埋/gu, '河涌$1被填埋')
  if (story.live) label = wetlandLabel(label)
  return label === node.label ? node : { ...node, label }
}

const partialFill = /(给|被)填(?:满)?了?(?=[，,。]|$)/u
// “暂不拆迁” negates demolition. Require an independent, definite
// retention clause in the same final. Do not relax negation elsewhere.
const venue = /(?:[\p{Script=Han}]{1,5}(?:区|市|县|镇))?(?:图书馆|[\p{Script=Han}]{0,4}纪念馆|老宅|老房|民居|(?:古|历史)建筑)/u
const holdDecision = new RegExp(
  '^(' + venue.source + '(?:[和与跟及、]' + venue.source + ')?(?:其实)?(?:也|都)?(?:将会?|就?会|决定)(?:原地)?保留(?:下来)?)[，,。]?暂不拆迁(.*)$',
  'u',
)
const stationUpdate = /^(?:[，,。]?(?:而且|同时|另外)(?:它们?)?(?:那个|这个)?(?:车站|地铁站|线路|站点)(?:的规划)?(?:将|会)?重新(?:再)?规划(?:[，,]?征求公众意见)?)?[。！!]?$/u
function buildingHold(text) {
  const line = text.replace(/\s+/gu, '').replace(/^地铁方面公布了[，,]/u, '')
  const hold = holdDecision.exec(line)
  if (!hold || !stationUpdate.test(hold[2])) return
  if (interruptsPreview(hold[1]) || /[将能]否|据|传言|传闻|说|表示|希望|但愿|愿望|盼|待定|争取|建议|考虑|要求|可能|应该|可以|恐怕|预计|计划|提议|提出|消息|同意|反对|避免|禁止|否认|取消|暂缓|尚待|存疑|撤销|听到|拆迁|拆掉|引述|转述/u.test(hold[1])) return
  return hold[1]
}
// "上面有大概…" starts a new count after a complete predicate. Until
// its noun arrives, do not read the estimate as doubt about that predicate.
const nextEstimate = /(?<=(?:推平|铲平|填平|填埋|砍掉|砍伐)了?)[，,。]?(?:上面|岸边|两岸|沿岸)(?:还|又)?有(?:大概|大约|约)[，,。]?$/u
// A second noun can precede its verb by several seconds. Follow the
// speaker's gaze without assigning that stand a fate or an affected area.
const canopyMention = /(?:推平|铲平|填平|填埋)了?[，,。]?(?:(?:上面|岸边|两岸|沿岸)?(?:还|又)?有)?(?:大概|大约|约)?[零〇一二两三四五六七八九十百千万\d]+多?亩的?红树林?(?:给|被)?[，,。]?$/u
const uncertainPlanting = /补[\p{Script=Han}]?(?:约|大概|大约)?[零〇一二两三四五六七八九十百千万\d]+多?亩的?红树林?[，,。]?$/u
export function storyAccent(text, story, draft = false, town) {
  if (!text || !story) return null
  if (generalPolicy(text)) return null
  if (town && story.subject === 'town' && story.phase === 'intact' && !story.route && !story.protection &&
      routeOnTown(text, town.label, town.recentRail))
    return { kind: 'route', action: 'route', items: [{ key: 'town-route', label: '线路拟穿过街区' }] }
  const hold = story.subject === 'town' && text.includes('暂不拆迁')
  if (hold) {
    if (draft) return null
    text = buildingHold(text)
    if (!text) return null
  }
  const parse = (line) =>
    sceneEvidenceSteps(line, storyNoun[story.subject], {
      actions: true,
      quantities: true,
      inventory: story.subject === 'wetland' && story.phase === 'intact',
    }).filter((s) => s.subject === story.subject && s.signal !== 'mention')
  let steps = parse(draft && story.subject === 'wetland' ? text.replace(nextEstimate, '') : text)
  // A recogniser can briefly lose the verb in a second promise. Keep
  // only the preceding explicit retention, not a new inferred action.
  if (draft && story.subject === 'wetland' && steps.at(-1)?.signal === 'plan' &&
      !steps.at(-1).action && steps.at(-2)?.action === 'keep' && !interruptsPreview(text)) {
    const unfinished = uncertainPlanting.exec(text)
    if (unfinished && pendingRebuildPromise(text.slice(0, unfinished.index))) steps.pop()
  }
  // An unfinished “被填” can lead into “被填满了水”. Require the
  // same grammatical evidence as a fill, but only trace the tributaries.
  if (draft && story.subject === 'wetland' && partialFill.test(text)) {
    const probe = parse(text.replace(partialFill, '$1填埋'))
    if (probe.at(-1)?.action === 'fill') {
      steps = probe.slice(0, -1)
      steps.push({ subject: 'wetland', impact: 'water', signal: 'trace', action: 'trace' })
    }
  }
  const evidence = steps.at(-1)
  // “口头承诺三条河涌…” establishes a subject before it establishes a
  // predicate. It can replace a stale policy card, never imply protection.
  if (!evidence && draft && story.subject === 'wetland' && !interruptsPreview(text)) {
    // A counted fragment can replace the previous subject before the noun
    // is clear. It never becomes a numbered fact or changes the drawing.
    const counting =
      /(?:当时|原本|以前|原先|过去|从前)(?:是|大概|约|一共|共有|有)*([一二两三四五六七八九十百千\d]{1,6}条)(原生态的?(?:合冲|河)?)?$/u.exec(
        text,
      )
    if (
      story.phase === 'intact' &&
      counting &&
      (counting[2] || /(?:评估|调查|统计|清点)(?:过|时|发现)?[，,。]?$/u.test(text.slice(0, counting.index)))
    )
      return { kind: 'inventory', action: 'inventory', count: counting[1], items: [], layers: '', steps: [] }
    const pending = /口头承诺[，,：:]?([一二两三四五六七八九十\d]{0,4})(?:条(河[涌冲]?)(?:原地)?)?$/u.exec(
      text,
    )
    if (pending && sceneLead(text.slice(0, pending.index + 4)) === '计划。') {
      const [, qty, river] = pending
      const items = river?.length === 2 ? [{ key: 'topic-water', label: qty + '条河涌' }] : []
      return { kind: 'agenda', action: 'agenda', items, layers: '', steps: [] }
    }
  }
  if (!evidence || evidence.phase === 'intact') return null
  const { impact, signal, phase } = evidence
  const affected = impact === 'both' ? ['water', 'trees'] : [impact]
  const targets = new Set(signal === 'trace' ? [] : affected)
  if (story.subject === 'wetland' && (phase === 'damaged' || signal === 'trace')) {
    for (const step of steps) {
      if (step.subject !== 'wetland' || step.signal !== 'fact') continue
      for (const part of step.impact === 'both' ? ['water', 'trees'] : [step.impact]) {
        if (step.phase === 'damaged') targets.add(part)
        else targets.delete(part)
      }
    }
  }
  if (signal === 'fact') {
    for (const part of targets)
      if ((story.subject === 'wetland' ? story[part] : story.phase) === phase) targets.delete(part)
    if (!targets.size) return null
  }
  const kind = signal === 'plan' && evidence.action === 'plant' ? 'plant' : phase || signal
  const mark = { impact, kind, layers: [...targets].sort().join(' '), action: evidence.action }
  if (story.subject === 'wetland') {
    if (draft && story.trees === 'intact' && ['grade', 'fill'].includes(evidence.action) &&
        !targets.has('trees') && canopyMention.test(text) && !interruptsPreview(text))
      mark.canopy = true
    mark.items = evidence.action ? sceneItems(steps, text) : []
    if (story.live) mark.items = mark.items.map((item) => ({ ...item, label: wetlandLabel(item.label) }))
    mark.steps = steps
  } else if (story.subject === 'town' && signal === 'plan' && evidence.action === 'keep') {
    if (!/老街|街区|老城|老宅|老房|建筑|房子|房屋|图书馆|纪念馆|民居/u.test(text) || /但愿|希望|愿望/u.test(text)) return null
    mark.items = [{ key: 'town-keep', label: '拟保留建筑' }]
    if (hold) mark.items.push({ key: 'town-hold', label: '暂不拆迁' })
  }
  return mark
}

export function previewCity(story, accent) {
  if (!accent || story.phase !== 'intact') return story
  if (story.subject === 'town' && accent.kind === 'route') return { ...story, route: true }
  if (accent.kind === 'risk')
    return { ...story, signal: 'risk', protection: story.subject === 'town' ? 'risk' : undefined }
  if (story.subject === 'town' && accent.kind === 'plan' && accent.action === 'keep')
    return { ...story, signal: 'plan', protection: 'keep' }
  return story
}

// The final transcript can finish a gesture before the shared map catches
// up. It lives only on the active screen and can still be withdrawn.
export function previewWetland(story, accent) {
  if (!accent) return story
  if (accent.final && accent.steps)
    return advanceStory(
      story,
      accent.steps.filter((step) => !['survey', 'trace'].includes(step.signal)),
    )
  // Let explicit partials finish filling the tributaries before the next
  // clause. An ambiguous or retracted partial still gets no fill at all.
  if (
    accent.kind === 'damaged' &&
    accent.layers.includes('water') &&
    accent.steps?.some((s) => s.action === 'fill')
  )
    return { ...story, water: 'damaged' }
  if (accent.kind === 'plant') return { ...story, plan: 'plant', signal: 'plan', impact: accent.impact }
  if (accent.kind === 'plan' || accent.kind === 'risk' || accent.kind === 'survivor')
    return { ...story, signal: accent.kind, plan: accent.action, impact: accent.impact }
  if (!accent.final) return story
  const steps = accent.layers.split(' ').map((impact) => ({
    subject: 'wetland',
    signal: 'fact',
    phase: accent.kind,
    impact,
  }))
  return advanceStory(story, steps)
}

export function storyLegend(s) {
  if (s.subject === 'town' && s.phase === 'intact') {
    if (s.protection === 'keep') return '拟保留建筑'
    if (s.protection === 'risk') return '拆迁范围'
    if (s.route) return '线路规划'
  }
  if (s.signal === 'plan') {
    if (s.plan === 'plant') return '补种计划'
    if (s.plan === 'keep')
      return s.impact === 'water' ? '拟保留水道' : s.impact === 'trees' ? '拟保留林木' : '保留计划'
    return '规划设想'
  }
  if (s.signal === 'risk') return '潜在影响'
  if (s.signal === 'survivor')
    return s.impact === 'water' ? '留存的水道' : s.impact === 'trees' ? '留存的树木' : '保留下来的部分'
  if (s.subject !== 'wetland')
    return {
      town: { intact: '街巷风貌', damaged: '街区受损', repairing: '正在修缮', restored: '修缮之后' },
      grove: { intact: '林地风貌', damaged: '林木受损', repairing: '正在复植', restored: '林地恢复' },
    }[s.subject][s.phase]
  if (s.phase === 'repairing') return s.impact === 'trees' ? '补种新苗' : '修复进行中'
  if (s.phase === 'restored')
    return s.impact === 'trees' ? '林木恢复' : s.impact === 'water' ? '水道恢复' : '湿地恢复'
  if (s.water === 'damaged' && s.trees === 'damaged') return '湿地受损'
  if (s.water === 'damaged') return '水道受损'
  if (s.trees === 'damaged') return '林木受损'
  if (s.site === 'damaged') return '岸地受损'
  return '湿地风貌'
}
